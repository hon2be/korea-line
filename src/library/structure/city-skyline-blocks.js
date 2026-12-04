// 도시 원경 블록 부품: 시드와 크기·구역표만 받아 건물 배치(순수 데이터)와 지오메트리를 돌려준다는 뜻.
// 명소 번호·이름은 안 박는다. 땅 높이·막을 자리는 부른 쪽이 함수로 넘긴다 (R26). 재질은 material/city-night 가 맡는다.
// 칸마다 해시로 난수를 뽑아서 칸 순서가 바뀌어도 같은 건물이 선다는 뜻 (R20 결정론)
import * as THREE from 'three/webgpu';
import { hashFloat } from '../../core/rng.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gauss = (u1, u2) => Math.sqrt(-2 * Math.log(Math.max(1e-6, u1))) * Math.cos(Math.PI * 2 * u2);

// 파사드 색: 콘크리트 · 회색 · 베이지 · 청회색 유리 · 짙은 유리. 높은 건물일수록 유리 쪽이라는 뜻
const FACADE = [0xb9b1a4, 0x9da0a3, 0xc6bca8, 0xa8a398, 0x6f8392, 0x56626d];

/**
 * 밑면 없는 상자 하나. 바닥이 y=0, 위가 y=1, 가로세로 ±0.5 인 단위 상자라는 뜻.
 * 인스턴스 행렬이 크기를 주고, 재질은 geometry 의 법선으로 면 방향을 가른다
 */
export function cityBlockGeometry() {
  const pos = [], nor = [];
  const quad = (a, b, c, d, n) => { for (const i of [a, b, c, a, c, d]) { pos.push(...i); nor.push(...n); } };
  const p = (x, y, z) => [x, y, z];
  quad(p(-0.5, 0, 0.5), p(0.5, 0, 0.5), p(0.5, 1, 0.5), p(-0.5, 1, 0.5), [0, 0, 1]);
  quad(p(0.5, 0, -0.5), p(-0.5, 0, -0.5), p(-0.5, 1, -0.5), p(0.5, 1, -0.5), [0, 0, -1]);
  quad(p(0.5, 0, 0.5), p(0.5, 0, -0.5), p(0.5, 1, -0.5), p(0.5, 1, 0.5), [1, 0, 0]);
  quad(p(-0.5, 0, -0.5), p(-0.5, 0, 0.5), p(-0.5, 1, 0.5), p(-0.5, 1, -0.5), [-1, 0, 0]);
  quad(p(-0.5, 1, 0.5), p(0.5, 1, 0.5), p(0.5, 1, -0.5), p(-0.5, 1, -0.5), [0, 1, 0]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return geo;
}

/**
 * 건물 배치. 거리 띠마다 칸 크기를 달리해서 먼 곳은 듬성하게(건물도 칸에 맞춰 커진다) 놓는다는 뜻.
 *   bands  [{ from, to, cell }]            중심에서의 거리(m)와 칸 크기
 *   zones  [{ x, z, r, dens, h, max, yaw, glass }]  번화가 하나. 반경 r 안에서 밀도 dens(0~1), 평균 높이 h, 최고 max, 방향 yaw(도), 유리 비율 glass
 *   base   { dens, h, decay }              구역 밖 바탕 밀도와 높이. decay 는 밀도가 절반 되는 거리(m)
 *   groundAt(x,z)  땅 높이 / allow(x,z)  지을 수 있는 자리인지 / maxSlope  경사 상한
 *   sectors  방위로 나눌 조각 수 (화면 밖 조각을 통째로 건너뛰려는 것)
 * 돌려주는 값: sectors 조각마다 { count, matrix(16개씩), color(3개씩), blk(4개씩: 폭·높이·깊이·씨앗) }
 */
export function cityBlocksLayout({ seed, bands, zones, base, groundAt, allow = () => true, maxSlope = 0.22, sectors = 12 }) {
  const out = Array.from({ length: sectors }, () => ({ m: [], c: [], b: [] }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  const put = (x, y, z, yaw, w, h, d, hex, tone, sd) => {
    q.setFromAxisAngle(up, yaw);
    m4.compose(pos.set(x, y, z), q, sc.set(w, h, d));
    const s = out[Math.min(sectors - 1, Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * sectors))];
    s.m.push(...m4.elements);
    col.setHex(hex).multiplyScalar(tone);
    s.c.push(col.r, col.g, col.b);
    s.b.push(w, h, d, sd);
  };

  bands.forEach((band, bi) => {
    const { from, to, cell } = band;
    const n = Math.ceil(to / cell);
    for (let ix = -n; ix <= n; ix++) {
      for (let iz = -n; iz <= n; iz++) {
        const r1 = (k) => hashFloat(ix * 7 + bi, iz * 13 + k, seed);
        const x = (ix + 0.5 + (r1(1) - 0.5) * 0.5) * cell;
        const z = (iz + 0.5 + (r1(2) - 0.5) * 0.5) * cell;
        const dist = Math.hypot(x, z);
        if (dist < from || dist >= to) continue;
        // 가장 센 번화가가 이 칸의 성격(높이·방향)을 정한다는 뜻
        let w = base.dens * Math.pow(0.5, dist / base.decay), zone = null;
        for (const zn of zones) {
          const zw = zn.dens * smooth(1.05, 0.3, Math.hypot(x - zn.x, z - zn.z) / zn.r);
          if (zw > w) { w = zw; zone = zn; }
        }
        if (r1(3) > w) continue;
        if (!allow(x, z)) continue;
        const gy = groundAt(x, z);
        const gs = Math.max(Math.abs(groundAt(x + 9, z) - gy), Math.abs(groundAt(x, z + 9) - gy)) / 9;
        if (gs > maxSlope) continue;
        const mean = zone ? zone.h : base.h, cap = zone ? zone.max : base.h * 3.5;
        // 높이는 로그정규 분포라서 낮은 건물이 많고 가끔 높은 건물이 솟는다는 뜻
        const h = Math.min(cap, Math.max(7, mean * Math.exp(0.55 * gauss(r1(4), r1(5)) - 0.15)));
        const fw = cell * (0.52 + 0.34 * r1(6)) * (h > 90 ? 0.8 : 1);
        const fd = cell * (0.52 + 0.34 * r1(7)) * (h > 90 ? 0.8 : 1);
        const yaw = ((zone?.yaw ?? 0) * Math.PI) / 180 + (r1(8) - 0.5) * 0.12;
        const glassy = h > 60 || r1(9) < (zone?.glass ?? 0.12);
        const hex = glassy ? FACADE[4 + Math.floor(r1(10) * 2)] : FACADE[Math.floor(r1(10) * 4)];
        const tone = 0.82 + 0.3 * r1(11);
        const sd = r1(12);
        put(x, gy - 1.2, z, yaw, fw, h + 1.2, fd, hex, tone, sd);
        // 높은 건물은 옥상에 작은 기계실 단을 한 층 더 얹는다는 뜻
        if (h > 55 && r1(13) < 0.55) put(x, gy + h - 0.2, z, yaw, fw * 0.58, h * 0.1, fd * 0.58, 0x8a8d90, 0.9, r1(14));
      }
    }
  });

  return out.map((s) => ({
    count: s.m.length / 16,
    matrix: new Float32Array(s.m),
    color: new Float32Array(s.c),
    blk: new Float32Array(s.b),
  }));
}

/**
 * 도시 바닥. 가운데가 촘촘하고 바깥이 성긴 원판이라는 뜻(반지름 제곱 간격). 높이와 밤 불빛 정도(litAt)는 부른 쪽이 함수로 준다
 */
export function cityGroundGeometry({ heightAt, litAt = () => 1, rMax, rings = 90, steps = 240 }) {
  const cols = steps, count = cols * (rings + 1);
  const pos = new Float32Array(count * 3), lit = new Float32Array(count);
  let k = 0;
  for (let j = 0; j <= rings; j++) {
    const r = rMax * (j / rings) ** 2;
    for (let i = 0; i < cols; i++) {
      const a = (i / cols) * Math.PI * 2;
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      lit[k / 3] = litAt(x, z);
      pos[k++] = x; pos[k++] = heightAt(x, z); pos[k++] = z;
    }
  }
  const idx = [];
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * cols + i, b = j * cols + ((i + 1) % cols), c = a + cols, d = b + cols;
      idx.push(a, c, b, b, c, d);   // 위에서 봤을 때 앞면이 하늘을 보게 감는다는 뜻
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('lit', new THREE.BufferAttribute(lit, 1));   // 0 이면 밤에도 어두운 땅(공원·강둑·산), 1 이면 시가지라는 뜻
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 강 띠. 중심선 centerAt(x)=z 를 따라 동서로 길게 뻗은 얇은 판이라는 뜻. 높이는 yAt(x) 라서 물이 강을 따라 높이가 바뀐다. 물 시뮬레이션이 아니라 평면이다.
 * 물가는 위에서 x 를 따라 잘게 끊어 그린다. uv.x 는 강을 따라 간 거리(m), uv.y 는 -1(남쪽 둑)~1(북쪽 둑)
 */
export function riverBandGeometry({ centerAt, halfWidthAt, yAt, x0, x1, step = 40 }) {
  const n = Math.ceil((x1 - x0) / step);
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const x = x0 + i * step, c = centerAt(x), hw = halfWidthAt(x), y = yAt(x);
    pos.push(x, y, c - hw, x, y, c + hw);
    uv.push(x, -1, x, 1);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));
  geo.setIndex(idx);
  return geo;
}
