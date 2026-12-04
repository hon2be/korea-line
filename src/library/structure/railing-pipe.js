// 금속 파이프 난간과 접이식 차단기. 길 따라 세우는 반복 부품이라 전부 InstancedMesh 이고,
// 자리 계산(plan)은 시드·크기만 받는 순수 함수라서 순천만 데크·보성 전망대 난간도 같은 부품을 쓸 수 있다는 뜻 (R26).
// 모양 근거: N서울타워 로드뷰의 가는 알루미늄 파이프 난간과 노랑검정 사선띠 접이식 차단기. 치수는 눈대중이라 추정.
// 좌표: 입력 경로는 (x, z) 점열, 높이는 groundAt(x, z) 위. 노랑검정 사선띠는 재질(material/props-paint.js)이 그린다
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng.js';

const ALU = new THREE.Color(0x9ba1a8);      // 알루미늄 파이프
const IRON = new THREE.Color(0x3a3d41);     // 검은 도장 철 (발판·플랜지)

/** 지오메트리 전체에 정점색 한 가지를 입힌다는 뜻 */
function paint(geo, color) {
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = color.r; a[i * 3 + 1] = color.g; a[i * 3 + 2] = color.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/** 합칠 지오메트리의 속성을 맞춘다는 뜻 (인덱스 없애고 uv 만 남김) */
const flat = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k); return n; };
const merged = (list) => mergeGeometries(list.map(flat), false);

/** 난간 기둥 한 개(원기둥 + 둥근 머리 + 밑 플랜지). 밑이 y=0 이라는 뜻 */
export function pipePostGeometry({ height = 1.05, r = 0.032, sides = 8 } = {}) {
  const shaft = paint(new THREE.CylinderGeometry(r, r, height, sides, 1, true).translate(0, height / 2, 0), ALU);
  const cap = paint(new THREE.SphereGeometry(r * 1.15, sides, 2, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, height, 0), ALU);
  const flange = paint(new THREE.CylinderGeometry(r * 2.3, r * 2.5, 0.025, sides).translate(0, 0.0125, 0), IRON);
  return merged([shaft, cap, flange]);
}

/** 가로 파이프 한 줄: 길이 1 짜리가 +x 방향으로 뻗는다. 인스턴스가 x 로만 늘려 쓴다는 뜻 (끝은 기둥 속에 묻혀서 마개가 없다) */
export function pipeRailGeometry({ r = 0.021, sides = 6 } = {}) {
  return paint(new THREE.CylinderGeometry(r, r, 1, sides, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0), ALU);
}

/**
 * 접이식 차단기 한 틀. 가로 1.7m · 높이 0.72m, 양 끝 기둥에 가로 파이프 셋이 걸린다는 뜻.
 * 기둥과 파이프를 따로 돌려줘서 기둥에만 사선띠 재질을 입힌다. 원점은 틀 가운데 바닥
 */
export function foldBarrierGeometry({ length = 1.7, height = 0.72 } = {}) {
  const hl = length / 2;
  const posts = [];
  for (const sx of [-hl, hl]) {
    posts.push(new THREE.CylinderGeometry(0.042, 0.042, height, 12).translate(sx, height / 2, 0));
    posts.push(new THREE.SphereGeometry(0.046, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(sx, height, 0));
    // 접이식이라 밑에 벌어진 발이 달린다
    posts.push(new THREE.CylinderGeometry(0.02, 0.02, 0.34, 6).rotateX(Math.PI / 2).translate(sx, 0.02, 0));
  }
  const rails = [];
  for (const y of [0.26, 0.46, 0.66]) {
    rails.push(new THREE.CylinderGeometry(0.018, 0.018, length, 8).rotateZ(Math.PI / 2).translate(0, y, 0));
  }
  return { posts: paint(merged(posts), ALU), rails: paint(merged(rails), ALU) };
}

/** 점열을 일정한 간격으로 다시 찍는다는 뜻 (호 길이 기준). 반환: [{x, z, tx, tz}] 점과 진행 방향 */
export function resamplePath(path, gap, closed = false) {
  const pts = closed ? [...path, path[0]] : path;
  const seg = [], cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1];
    seg.push([dx, dz]);
    cum.push(cum[i - 1] + Math.hypot(dx, dz));
  }
  const L = cum[cum.length - 1];
  const n = Math.max(1, Math.round(L / gap));
  const out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    if (closed && i === n) break;
    const s = (L * i) / n;
    while (k < seg.length - 1 && cum[k + 1] < s) k++;
    const t = (s - cum[k]) / Math.max(1e-6, cum[k + 1] - cum[k]);
    const len = Math.hypot(seg[k][0], seg[k][1]) || 1;
    out.push({ x: pts[k][0] + seg[k][0] * t, z: pts[k][1] + seg[k][1] * t, tx: seg[k][0] / len, tz: seg[k][1] / len });
  }
  return { points: out, length: L };
}

/**
 * 난간 자리 계산. path 는 (x,z) 점열, gap 은 기둥 간격(m)이라는 뜻.
 * 반환: posts[{x,y,z}] 와 rails[{a,b,y}] (두 기둥 사이 가로 파이프 한 줄, 높이 y 는 기둥 밑 기준)
 */
export function pipeRailingPlan({ path, closed = false, gap = 2.2, height = 1.05, railHeights = [0.36, 0.7, 1.02], groundAt = () => 0, seed = 1 }) {
  const rng = new Rng(seed);
  const { points } = resamplePath(path, gap, closed);
  const posts = points.map((p) => ({ x: p.x, y: groundAt(p.x, p.z), z: p.z, yaw: Math.atan2(-p.tz, p.tx), jitter: rng.range(-0.01, 0.01) }));
  const rails = [];
  const last = closed ? posts.length : posts.length - 1;
  for (let i = 0; i < last; i++) {
    const a = posts[i], b = posts[(i + 1) % posts.length];
    for (const h of railHeights) rails.push({ ax: a.x, ay: a.y + h, az: a.z, bx: b.x, by: b.y + h, bz: b.z });
  }
  return { posts, rails, height };
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _x = new THREE.Vector3(1, 0, 0), _d = new THREE.Vector3();

/** plan 을 InstancedMesh 두 개(기둥·가로 파이프)로 만든다는 뜻. mats.pipe 는 정점색 재질이다 */
export function buildPipeRailing(plan, mats, { name = 'railing-pipe', postR = 0.032, railR = 0.021 } = {}) {
  const g = new THREE.Group();
  g.name = name;
  const post = new THREE.InstancedMesh(pipePostGeometry({ height: plan.height, r: postR }), mats.pipe, plan.posts.length);
  plan.posts.forEach((p, i) => { _m.makeTranslation(p.x, p.y, p.z); post.setMatrixAt(i, _m); });
  post.instanceMatrix.needsUpdate = true;
  post.computeBoundingSphere();
  post.castShadow = true;
  post.name = `${name}-posts`;
  g.add(post);
  if (plan.rails.length) {
    const rail = new THREE.InstancedMesh(pipeRailGeometry({ r: railR }), mats.pipe, plan.rails.length);
    plan.rails.forEach((r, i) => {
      _p.set(r.ax, r.ay, r.az);
      _d.set(r.bx - r.ax, r.by - r.ay, r.bz - r.az);
      const len = _d.length();
      _q.setFromUnitVectors(_x, _d.normalize());
      _s.set(len, 1, 1);
      _m.compose(_p, _q, _s);
      rail.setMatrixAt(i, _m);
    });
    rail.instanceMatrix.needsUpdate = true;
    rail.computeBoundingSphere();
    rail.castShadow = false;   // 가는 가로 파이프 그림자는 안 보여서 그림자 패스에서 뺀다는 뜻
    rail.name = `${name}-rails`;
    g.add(rail);
  }
  return g;
}

/** 접이식 차단기 여러 틀을 놓는다는 뜻. spots: [{x, y, z, yaw}]. mats.pipe 는 정점색 재질, mats.hazard 는 사선띠 기둥 재질 */
export function buildFoldBarriers(spots, mats, { name = 'fold-barriers', length = 1.7, height = 0.72 } = {}) {
  const g = new THREE.Group();
  g.name = name;
  const geo = foldBarrierGeometry({ length, height });
  const posts = new THREE.InstancedMesh(geo.posts, mats.hazard, spots.length);
  const rails = new THREE.InstancedMesh(geo.rails, mats.pipe, spots.length);
  spots.forEach((s, i) => {
    _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw);
    _m.compose(_p.set(s.x, s.y, s.z), _q, _s.set(1, 1, 1));
    posts.setMatrixAt(i, _m);
    rails.setMatrixAt(i, _m);
  });
  for (const mesh of [posts, rails]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.castShadow = true; g.add(mesh); }
  posts.name = `${name}-posts`; rails.name = `${name}-rails`;
  return g;
}
