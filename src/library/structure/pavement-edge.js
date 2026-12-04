// 포장 가장자리: 광장 둘레를 두르는 연석(낮은 턱)과 배수구 격자. 연석은 단면(모서리 깎인 사다리꼴)을 경로 따라 쓸어 만든 띠이고,
// 돌 이음(줄눈)은 정점색으로 어둡게 칠한다. 배수구는 인스턴싱한다는 뜻. 시드·크기만 받는 순수 함수(R26).
// 근거: N서울타워 로드뷰의 광장 가장자리 낮은 턱. 연석 높이 폭은 눈대중이라 추정. 해운대·전주 골목 포장도 같은 부품을 쓸 수 있다
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng.js';

const CONCRETE = new THREE.Color(0x8d8b86);
const GRATE = new THREE.Color(0x2f3236);

/**
 * 연석 띠 지오메트리. path 는 (x,z) 점열(안쪽이 왼쪽이 되는 방향), width·height 는 단면, stone 은 연석 한 개 길이(m)라는 뜻.
 * 단면은 아래가 땅에 1cm 묻히고 윗모서리가 2cm 깎인 모양이다. 돌 이음마다 1cm 폭을 어둡게 칠한다
 */
export function curbStripGeometry({ path, width = 0.4, height = 0.14, stone = 2, seed = 1, groundAt = () => 0 }) {
  const rng = new Rng(seed);
  const hw = width / 2, bevel = 0.02, sink = 0.04;
  // 단면 점: [가로 위치, 높이] 왼쪽 바닥 → 왼쪽 위 → 윗면 → 오른쪽 위 → 오른쪽 바닥
  const prof = [[-hw, -sink], [-hw, height - bevel], [-hw + bevel, height], [hw - bevel, height], [hw, height - bevel], [hw, -sink]];
  // 호 길이에 맞춰 샘플: 돌 이음마다 (경계 직전, 직후) 두 링을 더 둔다
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const L = cum[cum.length - 1];
  const at = (s) => {
    let k = 0;
    while (k < path.length - 2 && cum[k + 1] < s) k++;
    const dx = path[k + 1][0] - path[k][0], dz = path[k + 1][1] - path[k][1], len = Math.hypot(dx, dz) || 1;
    const t = Math.min(1, Math.max(0, (s - cum[k]) / len));
    return { x: path[k][0] + dx * t, z: path[k][1] + dz * t, nx: -dz / len, nz: dx / len };
  };
  const rings = [];
  const nStone = Math.max(1, Math.round(L / stone));
  for (let i = 0; i < nStone; i++) {
    const a = (L * i) / nStone, b = (L * (i + 1)) / nStone;
    const tone = 0.9 + rng.next() * 0.2;
    const J = 0.006;
    if (i === 0) rings.push({ s: a, tone, joint: 1 });
    rings.push({ s: a + J, tone, joint: 0 });
    rings.push({ s: b - J, tone, joint: 0 });
    rings.push({ s: b, tone, joint: 1 });
  }
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  rings.forEach((r) => {
    const p = at(r.s);
    const g = groundAt(p.x, p.z);
    c.copy(CONCRETE).multiplyScalar(r.joint ? 0.45 : r.tone);
    for (const [u, v] of prof) {
      pos.push(p.x + p.nx * u, g + v, p.z + p.nz * u);
      col.push(c.r, c.g, c.b);
    }
  });
  const m = prof.length;
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < m - 1; k++) {
      const a = i * m + k, b = (i + 1) * m + k;
      idx.push(a, b + 1, b, a, a + 1, b + 1);   // 감는 방향은 바깥(윗면은 위)이 앞면이 되게
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** 배수구 격자 한 개: 어두운 받침판 위에 가로 살 넷. 0.55 x 0.34m, 밑이 y=0 이라는 뜻 */
export function drainGrateGeometry() {
  const parts = [];
  const plate = new THREE.CylinderGeometry(0.3, 0.3, 0.012, 4, 1).rotateY(Math.PI / 4).scale(1.3, 1, 0.8);
  parts.push(plate);
  for (let i = 0; i < 4; i++) parts.push(new THREE.CylinderGeometry(0.014, 0.014, 0.46, 5, 1, true).rotateZ(Math.PI / 2).translate(0, 0.016, -0.105 + i * 0.07));
  const list = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
    const a = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < a.length; i += 3) { a[i] = GRATE.r; a[i + 1] = GRATE.g; a[i + 2] = GRATE.b; }
    n.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return n;
  });
  return mergeGeometries(list, false);
}

/** 경로 따라 gap 마다 배수구를 놓을 자리. 반환 [{x, z, yaw}] 이고 inset 만큼 경로의 왼쪽 안쪽으로 들인다는 뜻 */
export function drainSpots({ path, gap = 18, inset = 0.5, seed = 1 }) {
  const rng = new Rng(seed);
  const out = [];
  let acc = rng.range(0, gap * 0.5);
  for (let i = 1; i < path.length; i++) {
    const dx = path[i][0] - path[i - 1][0], dz = path[i][1] - path[i - 1][1], len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    let s = acc;
    while (s < len) {
      const t = s / len;
      out.push({ x: path[i - 1][0] + dx * t - (dz / len) * inset, z: path[i - 1][1] + dz * t + (dx / len) * inset, yaw: Math.atan2(-dz, dx) });
      s += gap;
    }
    acc = s - len;
  }
  return out;
}
