// 중경 나무: 소나무·느티나무·회화나무를 InstancedMesh 로 심는다는 뜻.
// 가까운 나무는 몸통에 잎덩이를 층층이 쌓은 모델, 먼 나무는 덩어리 두세 개짜리 단순 모델로 바꾼다
import * as THREE from 'three/webgpu';
import { float, vec2, mix, smoothstep, texture, length, positionWorld, cameraPosition } from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng.js';
import { createNoise } from '../core/noise.js';

const color = (hex) => new THREE.Color(hex);

/** 울퉁불퉁한 잎덩이 하나. 납작하게 눌러 소나무 층, 둥글게 두어 활엽수 가지 뭉치로 쓴다는 뜻 */
function clump({ x, y, z, rx, ry, rz, tone, seed, detail = 2, bump = 0.22 }) {
  const { fbm } = createNoise(seed);
  const geo = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'));
  const p = geo.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    const n = 1 + bump * fbm(vx * 2.1 + seed, vy * 2.1 + vz * 2.1, 2);
    p.setXYZ(i, vx * n * rx, vy * n * ry, vz * n * rz);
    // 아래쪽과 안쪽은 그늘이 져서 어둡고 윗면은 밝다는 뜻
    const lit = 0.62 + 0.5 * (vy * 0.5 + 0.5);
    c.copy(tone).multiplyScalar(lit * (0.92 + 0.16 * fbm(vx * 4 + 3, vz * 4 + vy * 3, 2)));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.translate(x, y, z);
  geo.computeVertexNormals();
  return geo;
}

/** 위로 갈수록 가늘어지는 줄기. 살짝 휘고 색은 한 가지라는 뜻 */
function limb({ from, to, r0, r1, tone, seg = 6 }) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, seg, 3, true).deleteAttribute('uv');
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  geo.applyQuaternion(q);
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5);
  geo.translate(mid.x, mid.y, mid.z);
  const p = geo.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { colors[i * 3] = tone.r; colors[i * 3 + 1] = tone.g; colors[i * 3 + 2] = tone.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

const toNonIndexed = (g) => (g.index ? g.toNonIndexed() : g);
const merge = (list) => mergeGeometries(list.map(toNonIndexed), false);

/** 소나무: 붉은 갈색 줄기가 휘어 오르고, 가지 끝마다 납작한 잎 뭉치가 구름처럼 얹힌다는 뜻 */
function pineModel(seed, near) {
  const rng = new Rng(seed);
  const bark = color(0x6a4733), needle = color(0x2f4b3a);
  const parts = [];
  const H = rng.range(10, 13);
  const bend = rng.range(-1.6, 1.6);
  const pts = [0, 1, 2, 3, 4].map((k) => new THREE.Vector3(Math.sin(k * 0.9 + seed) * 0.35 + bend * (k / 4) ** 2, (k / 4) * H, Math.cos(k * 0.8) * 0.3));
  for (let k = 0; k < 4; k++) parts.push(limb({ from: pts[k], to: pts[k + 1], r0: 0.4 * (1 - k * 0.2), r1: 0.4 * (1 - (k + 1) * 0.2) + 0.05, tone: bark, seg: near ? 7 : 5 }));
  const tufts = near ? 9 : 4;
  for (let k = 0; k < tufts; k++) {
    const t = near ? 0.5 + (k / (tufts - 1)) * 0.5 : 0.62 + k * 0.12;
    const i = Math.min(3, Math.floor(t * 4));
    const base = pts[i].clone().lerp(pts[i + 1], (t * 4) % 1);
    const a = rng.range(0, Math.PI * 2);
    const off = (1.2 + (1 - t) * 6.5) * rng.range(0.5, 1.1);
    const w = rng.range(1.5, 2.5) * (1.1 - t * 0.35);
    const tip = new THREE.Vector3(base.x + Math.cos(a) * off, base.y + rng.range(-0.2, 0.9), base.z + Math.sin(a) * off);
    parts.push(clump({
      x: tip.x, y: tip.y, z: tip.z, rx: w * 1.35, ry: w * 0.62, rz: w * 1.35,
      tone: needle.clone().multiplyScalar(rng.range(0.82, 1.22)), seed: seed * 7 + k, detail: near ? 1 : 0, bump: near ? 0.38 : 0.3,
    }));
    if (near) parts.push(limb({ from: base, to: new THREE.Vector3(tip.x * 0.98, tip.y - 0.3, tip.z * 0.98), r0: 0.13, r1: 0.05, tone: bark, seg: 4 }));
  }
  return merge(parts);
}

/** 활엽수: 굵은 줄기가 갈라지고 작은 잎덩이 여럿이 둥글게 모여 꽃양배추 같은 수관을 이룬다는 뜻 */
function broadleafModel(seed, near, { spread, trunkH, tone, blobs }) {
  const rng = new Rng(seed);
  const bark = color(0x5a4a3c);
  const parts = [];
  const fork = new THREE.Vector3(0, trunkH, 0);
  parts.push(limb({ from: new THREE.Vector3(0, 0, 0), to: fork, r0: 0.62, r1: 0.45, tone: bark, seg: near ? 8 : 5 }));
  const arms = near ? 4 : 2;
  for (let k = 0; k < arms; k++) {
    const a = (k / arms) * Math.PI * 2 + rng.range(0, 1);
    const tip = new THREE.Vector3(Math.cos(a) * spread * 0.4, trunkH + spread * rng.range(0.4, 0.62), Math.sin(a) * spread * 0.4);
    if (near) parts.push(limb({ from: fork, to: tip, r0: 0.3, r1: 0.12, tone: bark, seg: 5 }));
  }
  const count = near ? blobs : Math.max(3, Math.round(blobs / 4));
  for (let k = 0; k < count; k++) {
    const a = rng.range(0, Math.PI * 2);
    // 가장자리일수록 낮고 가운데일수록 높은 둥근 지붕 모양으로 자리를 잡는다는 뜻
    const ring = Math.sqrt(rng.next()) * spread * 0.55;
    const dome = Math.sqrt(Math.max(0, 1 - (ring / (spread * 0.62)) ** 2));
    const h = trunkH + spread * (0.32 + 0.62 * dome) + rng.range(-0.5, 0.5);
    const r = spread * rng.range(0.19, 0.3) * (near ? 1 : 1.6);
    parts.push(clump({
      x: Math.cos(a) * ring, y: h, z: Math.sin(a) * ring, rx: r, ry: r * 0.8, rz: r,
      tone: tone.clone().multiplyScalar(rng.range(0.8, 1.2)).offsetHSL(rng.range(-0.02, 0.02), 0, 0),
      seed: seed * 11 + k, detail: near ? 1 : 0, bump: near ? 0.3 : 0.25,
    }));
  }
  return merge(parts);
}

/** 나무 재질: 정점색 위에 잎 알갱이 무늬를 얹고, 멀수록 알갱이를 지워 평균색만 남긴다는 뜻 */
function treeMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0, vertexColors: true });
  const tex = texture(textures.noise);
  const p = positionWorld;
  const dist = length(p.sub(cameraPosition));
  const leaf = tex.sample(vec2(p.x.add(p.y.mul(0.6)), p.z.add(p.y.mul(0.4))).div(8)).b;
  const lump = tex.sample(vec2(p.x.add(p.y.mul(0.5)), p.z).div(32)).a;
  const near = float(1).sub(smoothstep(40, 220, dist));
  const mid = float(1).sub(smoothstep(160, 700, dist));
  m.colorNode = mix(float(1), mix(float(0.74), float(1.22), leaf), near).mul(mix(float(1), mix(float(0.86), float(1.14), lump), mid));
  return m;
}

/** 후보 자리를 뿌린다. 가까이 떨어진 나무는 솎아 낸다는 뜻 */
function scatter({ seed, count, inner, outer, density, keepOut, spacing, centerBias = 0 }) {
  const rng = new Rng(seed);
  const cell = spacing, grid = new Map();
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 60) {
    const a = rng.range(0, Math.PI * 2);
    const r = inner + (outer - inner) * Math.pow(rng.next(), 1 - centerBias);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (keepOut(x, z) || rng.next() > density(x, z)) continue;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    let clash = false;
    for (let i = -1; i <= 1 && !clash; i++) for (let j = -1; j <= 1; j++) {
      const q = grid.get(`${cx + i},${cz + j}`);
      if (q && Math.hypot(q[0] - x, q[1] - z) < spacing) { clash = true; break; }
    }
    if (clash) continue;
    grid.set(`${cx},${cz}`, [x, z]);
    out.push([x, z, rng.next()]);
  }
  return out;
}

/**
 * 조정 바깥 숲과 행각 뒤 나무. keepOut 은 건물·마당 자리라는 뜻.
 * 반환 group 안에 가까운 나무 3종(+그림자)과 먼 나무 3종이 들어 있다
 */
export function buildTrees({ textures, keepOut }) {
  const group = new THREE.Group();
  group.name = 'trees';
  const material = treeMaterial(textures);
  const { fbm } = createNoise(404);

  // 숲은 덩어리로 자란다는 뜻: 큰 노이즈로 빽빽한 곳과 빈 풀밭을 가른다
  const grove = (x, z) => 0.5 + 0.5 * fbm(x * 0.006 + 20, z * 0.006 - 5, 3);
  const soft = (lo, hi, x) => { const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
  const nearDensity = (x, z) => {
    const d = Math.hypot(x, z);
    // 빽빽한 숲 덩어리와 풀밭 사이에 외톨이 나무만 드문드문 서게 한다는 뜻
    const stand = soft(0.5, 0.64, grove(x, z)) * 0.95 + 0.05;
    return stand * Math.min(1, 0.25 + d / 200) * (z < -20 ? 1.2 : 1);
  };
  const farDensity = (x, z) => soft(0.4, 0.58, grove(x, z)) * 0.95 + 0.05;

  const nearPts = scatter({ seed: 11, count: 560, inner: 75, outer: 320, density: nearDensity, keepOut, spacing: 5.8, centerBias: 0.1 });
  const farPts = scatter({ seed: 17, count: 2100, inner: 320, outer: 1100, density: farDensity, keepOut, spacing: 11 });

  // 화면 가장자리를 잡아 주는 큰 소나무: 행각 바깥에서 마당 쪽으로 가지를 뻗는 자리라는 뜻
  const anchors = [[-84, 58], [88, 44], [-96, -8], [96, 96]];
  for (const [ax, az] of anchors) {
    for (let i = nearPts.length - 1; i >= 0; i--) if (Math.hypot(nearPts[i][0] - ax, nearPts[i][1] - az) < 9) nearPts.splice(i, 1);
    nearPts.push([ax, az, 0.05]);
  }

  // 종류마다 모양 변주를 두 벌씩 만든다는 뜻 (같은 나무만 반복돼 보이지 않게)
  const kinds = [
    { name: 'pine', share: 0.58, make: (s, n) => pineModel(s, n), tint: [0x2d4a3a, 0x365540, 0x2a4437] },
    { name: 'zelkova', share: 0.26, make: (s, n) => broadleafModel(s, n, { spread: 14, trunkH: 4.5, blobs: 18, tone: color(0x56653a) }), tint: [0x56653a, 0x676a38, 0x4a5e38, 0x6c6336, 0x56653a] },
    { name: 'sophora', share: 0.16, make: (s, n) => broadleafModel(s, n, { spread: 10, trunkH: 3.8, blobs: 14, tone: color(0x3d5532) }), tint: [0x3d5532, 0x486036, 0x4f6538] },
  ];

  const build = (pts, near, castShadow) => {
    // 종류는 난수 꼬리표(p[2])의 구간으로 나눈다는 뜻
    let lo = 0;
    for (const k of kinds) {
      const hi = lo + k.share;
      const mine = pts.filter((p) => p[2] >= lo && p[2] < (k === kinds[kinds.length - 1] ? 1.01 : hi));
      lo = hi;
      const variants = near ? 2 : 1;
      for (let v = 0; v < variants; v++) {
        const list = mine.filter((_, i) => i % variants === v);
        if (!list.length) continue;
        const geo = k.make(31 + v * 17 + k.name.length, near);
        const inst = new THREE.InstancedMesh(geo, material, list.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
        const rng = new Rng(900 + v + (near ? 7 : 0) + k.name.length);
        const c = new THREE.Color();
        list.forEach((p, i) => {
          const sc = rng.range(0.6, 1.45) * (near ? 1 : rng.range(0.9, 1.5));
          q.setFromEuler(new THREE.Euler(rng.range(-0.05, 0.05), rng.range(0, Math.PI * 2), rng.range(-0.05, 0.05), 'YXZ'));
          pos.set(p[0], 0, p[1]);
          s.set(sc * rng.range(0.9, 1.15), sc, sc * rng.range(0.9, 1.15));
          m4.compose(pos, q, s);
          inst.setMatrixAt(i, m4);
          // 정점색에 곱해지는 값이라 1 근처로 두고, 나무마다 톤만 살짝 달라지게 한다는 뜻
          const t = new THREE.Color(rng.pick(k.tint)), base = new THREE.Color(k.tint[0]);
          c.set(t.r / base.r, t.g / base.g, t.b / base.b).multiplyScalar(rng.range(0.92, 1.08));
          inst.setColorAt(i, c);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = castShadow;
        inst.receiveShadow = false;
        inst.frustumCulled = false;
        inst.name = `${near ? 'near' : 'far'}-${k.name}-${v}`;
        group.add(inst);
      }
    }
  };
  build(nearPts, true, true);
  build(farPts, false, false);
  group.userData.count = nearPts.length + farPts.length;
  return group;
}
