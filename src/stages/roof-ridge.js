// 마루와 장식. 용마루·내림마루·추녀마루를 적새(기와를 쌓은 둥근 단면) 곡선 관으로 덮고, 취두·용두·잡상을 올린다는 뜻
import * as THREE from 'three/webgpu';
import { Mesh3, rrect, dome, sweep, rgb, hash2, clamp, smooth } from './roof-util.js';
import { roofClay, roofPlaster } from './roof-mat.js';
import { ridgeOrnamentSets, japsangKind, ORNAMENT_LOD } from '../library/structure/roof-ornament.js';
import { ridgeCapModel, ridgeCapChunks, RIDGECAP_LOD } from '../library/architecture/roof-ridgecap.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// 잡상 모델은 높이 0.6~0.76m 로 구워서, 실물(고궁박물관 소장 306~322mm, 손행자 약 400mm)에 맞추는 배율이라는 뜻
const JAPSANG_SCALE = 0.55;

// 적새 단면 한 벌. 폭 1 기준이고 sc 를 곱해 키운다는 뜻
// 맨 아래는 어두운 착고 기와, 그 위로 흰 양성바름 세 단이 좁아지며 쌓이고, 맨 위는 둥근 덮개 기와
const DARK_C = rgb(0x383c42), CAP_C = rgb(0x40444a);
const courses = (hi) => ({
  dark: [
    { pts: rrect(0, -0.12, 1.08, 0.24, 0.05, hi ? 2 : 1), c: DARK_C },
    { pts: dome(0, 0.52, 0.31, hi ? 8 : 4, 0.92), c: CAP_C },
  ],
  white: [
    { pts: rrect(0, 0.07, 0.99, 0.17, 0.065, hi ? 2 : 1), c: [1, 1, 1] },
    { pts: rrect(0, 0.22, 0.89, 0.17, 0.065, hi ? 2 : 1), c: [1, 1, 1] },
    { pts: rrect(0, 0.37, 0.79, 0.17, 0.065, hi ? 2 : 1), c: [1, 1, 1] },
  ],
});

/** 곡선 path 를 따라 적새를 쌓는다. 어두운 기와는 dark, 흰 회반죽은 white 메시에 담는다는 뜻 */
function ridgeTube(dark, white, path, sc, hi, { taper = null, whiteTint = null } = {}) {
  const scale = (i, t) => sc * (taper ? taper(t) : 1);
  const C = courses(hi);
  for (const c of C.dark) sweep(dark, path, c.pts, (i, t, k) => [c.c[0] * (0.8 + 0.2 * Math.sin(k)), c.c[1], c.c[2]], { scale, uv: true });
  // whiteTint 가 있으면 흰 단 색을 그 값으로 칠한다는 뜻 (먼 단계는 흙 재질 하나로 합쳐 그리니 회반죽 색을 정점색으로 준다)
  for (const c of C.white) sweep(white, path, c.pts, whiteTint ? c.c.map((q, i) => q * whiteTint[i]) : c.c, { scale, uv: !!whiteTint });
}

/** (x,z) 점 목록을 곡면 위 점으로 바꿔 y 를 조금 낮춘다는 뜻 */
const lift = (S, list, mode, dy = -0.06) => list.map(([x, z, m]) => S.P(x, z, m ?? mode, V(), dy));

/** 용마루·내림마루·추녀마루 경로. 같은 경로를 마루 관과 풍판이 같이 쓴다는 뜻 */
export function ridgePaths(S, step = 0.3) {
  // 용마루: 가운데 선, 양끝이 살짝 들린다
  const ridge = [];
  const nr = Math.max(4, Math.ceil((2 * S.rl) / step));
  for (let i = 0; i <= nr; i++) ridge.push([-S.rl + (2 * S.rl * i) / nr, 0, 'f']);
  const hips = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pts = [];
      if (S.hasGable) {
        const n = Math.max(4, Math.ceil(S.zp / step));
        for (let i = 0; i < n; i++) pts.push([sx * S.rl, (sz * S.zp * i) / n, 'f']);      // 내림마루: 합각 벽 위 가장자리
      }
      const nc = Math.max(4, Math.ceil((S.gOff * 1.42) / step));
      for (let k = 0; k <= nc; k++) pts.push([sx * (S.rl + (S.gOff * k) / nc), sz * (S.zp + (S.gOff * k) / nc), 'h']);   // 추녀마루
      hips.push({ sx, sz, pts });
    }
  }
  return { ridge, hips };
}

// ---------- 취두 · 용두 · 잡상 ----------
const _Q = new THREE.Quaternion(), _E = new THREE.Euler();
/** 이동·회전·크기를 한 행렬로 묶는다는 뜻 */
const place = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(V(x, y, z), _Q.clone().setFromEuler(_E.clone().set(rx, ry, rz)), V(sx, sy, sz));
/** 기본 도형을 색(tint)과 함께 메시에 붙인다는 뜻 */
const part = (m, geo, matrix, c) => { geo.deleteAttribute('uv'); m.addGeo(geo, matrix, c); geo.dispose(); };

function extrudeProfile(shape, depth, bevel, colorFn, lo = false) {
  // lo 는 멀리서 보는 단순형이라는 뜻 (곡선 조각과 모서리 깎기를 줄인다)
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: lo ? 1 : 2, curveSegments: lo ? 3 : 6 });
  g.deleteAttribute('uv');
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const c = colorFn(p.getX(i), p.getY(i), p.getZ(i)); col.set(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.translate(0, 0, -depth / 2);
  return g;
}

const circ = (r, n = 6) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r]);
/** 정점 색을 줄 수 있는 단순 모양 스윕이라는 뜻. 끝으로 갈수록 가늘어진다 */
const tube = (m, pts, r, c, { taper = 0.85, n = 6 } = {}) => sweep(m, pts.map((q) => V(q[0], q[1], q[2])), circ(r, n), c, { caps: true, scale: (i, t) => 1 - taper * t });
/** Shape 를 (s,y) 윤곽으로 만들고 hinge 를 축으로 open 라디안만큼 돌린다는 뜻 (아래턱을 벌리는 데 쓴다) */
function shapeOf(list, hinge = null, open = 0) {
  const s = new THREE.Shape();
  const cs = Math.cos(open), sn = Math.sin(open);
  const T = ([x, y]) => (hinge ? [hinge[0] + (x - hinge[0]) * cs + (y - hinge[1]) * sn, hinge[1] - (x - hinge[0]) * sn + (y - hinge[1]) * cs] : [x, y]);
  const pt = (q) => T(q);
  list.forEach((seg, i) => {
    if (seg.length === 2) { const [x, y] = pt(seg); if (i === 0) s.moveTo(x, y); else s.lineTo(x, y); }
    else { const a = pt([seg[0], seg[1]]), b = pt([seg[2], seg[3]]), c = pt([seg[4], seg[5]]); s.bezierCurveTo(a[0], a[1], b[0], b[1], c[0], c[1]); }
  });
  return s;
}

/**
 * 윤곽(Shape)을 둥근 단면으로 부풀린다는 뜻. 압출은 위에서 보면 네모 판이라서, 윤곽의 위아래(또는 좌우) 폭을 따라 타원 고리를 쌓아 머리와 몸통을 둥글게 만든다.
 *  - axis 'x' 면 윤곽의 x 를 따라 한 칸씩, 'y' 면 y 를 따라 쌓는다. W(c) 는 윤곽 밖 방향(앞뒤) 반폭, rib(c) 는 비늘 요철 배율, shift(c) 는 몸이 휘는 정도
 *  - 결과 좌표는 윤곽 좌표 그대로 (X, Y, 폭은 Z). 안쪽을 보는 면이 되면 부피 부호를 보고 한 번에 뒤집는다
 */
function loft(shape, { axis = 'x', N = 14, K = 12, W, rib = null, shift = null, colorFn, exp = 0.85 }) {
  const pts = shape.getPoints(24);
  const mainOf = axis === 'x' ? (q) => q.x : (q) => q.y, crossOf = axis === 'x' ? (q) => q.y : (q) => q.x;
  let c0 = 1e9, c1 = -1e9;
  for (const q of pts) { c0 = Math.min(c0, mainOf(q)); c1 = Math.max(c1, mainOf(q)); }
  const eps = (c1 - c0) * 0.004;
  const ext = (c) => {
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], ma = mainOf(a), mb = mainOf(b);
      if ((ma - c) * (mb - c) > 0 || ma === mb) continue;
      const v = crossOf(a) + ((c - ma) / (mb - ma)) * (crossOf(b) - crossOf(a));
      lo = Math.min(lo, v); hi = Math.max(hi, v);
    }
    return [lo, hi];
  };
  const m = new Mesh3();
  const rings = [];
  for (let i = 0; i <= N; i++) {
    const c = c0 + eps + ((c1 - c0 - 2 * eps) * i) / N;
    const [lo, hi] = ext(c);
    if (hi < lo) continue;
    const f = rib ? rib(c) : 1;
    const mid = (lo + hi) / 2 + (shift ? shift(c) : 0), half = ((hi - lo) / 2) * f, w = W(c) * f;
    const ring = [];
    for (let k = 0; k < K; k++) {
      const a = (k / K) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      const u = Math.sign(ca) * Math.pow(Math.abs(ca), exp), v = Math.sign(sa) * Math.pow(Math.abs(sa), exp);
      const X = axis === 'x' ? c : mid + half * u, Y = axis === 'x' ? mid + half * v : c, Z = axis === 'x' ? w * u : w * v;
      ring.push(m.v(X, Y, Z, colorFn(X, Y, Z)));
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < K; k++) {
    const k2 = (k + 1) % K;
    m.tri(rings[i][k], rings[i][k2], rings[i + 1][k]); m.tri(rings[i][k2], rings[i + 1][k2], rings[i + 1][k]);
  }
  for (const [ri, flip] of [[0, true], [rings.length - 1, false]]) {
    const ring = rings[ri];
    const ids = ring.map((id) => m.v(m.pos[id * 3], m.pos[id * 3 + 1], m.pos[id * 3 + 2], [m.col[id * 3], m.col[id * 3 + 1], m.col[id * 3 + 2]]));
    let cx = 0, cy = 0, cz = 0;
    ring.forEach((id) => { cx += m.pos[id * 3]; cy += m.pos[id * 3 + 1]; cz += m.pos[id * 3 + 2]; });
    const cc = m.v(cx / K, cy / K, cz / K, [m.col[ring[0] * 3], m.col[ring[0] * 3 + 1], m.col[ring[0] * 3 + 2]]);
    for (let k = 0; k < K; k++) { const k2 = (k + 1) % K; if (flip) m.tri(cc, ids[k2], ids[k]); else m.tri(cc, ids[k], ids[k2]); }
  }
  // 부피 부호가 음수면 안쪽을 보는 것이라 전체를 뒤집는다는 뜻
  let vol = 0;
  const P = m.pos;
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
    vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  if (vol < 0) for (let t = 0; t < m.idx.length; t += 3) { const q = m.idx[t + 1]; m.idx[t + 1] = m.idx[t + 2]; m.idx[t + 2] = q; }
  return m;
}

/**
 * 용 머리 하나를 m 에 쌓는다는 뜻. 앞이 +z, 위가 +y. 크기는 코끝이 z=1.08 쯤.
 * 윗머리(이마 · 사자코 · 눈두덩), 벌어진 아래턱, 송곳니, 혀, 곡선 뿔, 수염, 목덜미 갈기를 각각 다른 덩어리로 뽑아 입 · 뿔 · 수염 · 갈기 윤곽이 보이게 한다
 */
function dragonHead(m, { open = 0.3, tone = [0.03, 0.034, 0.04], lite = [0.07, 0.078, 0.09], lo = false } = {}) {
  const k = (c, f) => c.map((q) => q * f);
  const skull = shapeOf([
    [-0.55, 0.14], [0.1, 0.2], [0.9, 0.25],
    [0.98, 0.25, 1.1, 0.3, 1.09, 0.42],                  // 코끝 아래
    [1.08, 0.55, 0.96, 0.64, 0.85, 0.6],                 // 사자코 불룩
    [0.76, 0.57, 0.7, 0.5, 0.64, 0.6],                   // 콧등 오목
    [0.62, 0.82, 0.42, 0.98, 0.14, 0.94],                // 눈두덩 · 이마 · 정수리
    [-0.14, 0.9, -0.4, 0.78, -0.55, 0.64], [-0.55, 0.14],
  ]);
  // 윗머리는 압출 대신 둥근 단면으로 부풀린다. 입 안쪽(윗턱 아래)은 붉은 입천장으로 둥글게
  const mouthRed = [0.13, 0.025, 0.02];
  const sk = loft(skull, {
    axis: 'x', N: lo ? 7 : 16, K: lo ? 8 : 14,
    W: (s2) => 0.23 * (1 - 0.3 * smooth(0.55, 1.1, s2)) * (0.6 + 0.4 * smooth(-0.56, -0.2, s2)),
    colorFn: (x, y) => (y < 0.3 && x > -0.1 ? k(mouthRed, 0.8 + 0.5 * smooth(0, 0.3, y)) : k(tone, 0.8 + 0.35 * smooth(0.1, 0.95, y))),
  });
  const g = sk.toGeometry();
  g.rotateY(-Math.PI / 2);
  m.addGeo(g, new THREE.Matrix4());
  // 아래턱: 윗머리와 따로 압출해 힌지(뒤쪽 -0.2, 0.17)에서 벌린다
  const jaw = new Mesh3();
  const hinge = [-0.2, 0.17];
  const lowShape = shapeOf([
    [-0.35, 0.17], [0.1, 0.16], [0.88, 0.16],
    [1.0, 0.16, 1.05, 0.05, 0.94, -0.06],                 // 턱끝
    [0.7, -0.14, 0.2, -0.16, -0.1, -0.1], [-0.35, -0.02], [-0.35, 0.17],
  ], hinge, open);
  const gj = loft(lowShape, {
    axis: 'x', N: lo ? 6 : 14, K: lo ? 8 : 12,
    W: (s2) => 0.18 * (1 - 0.35 * smooth(0.6, 1.0, s2)) * (0.65 + 0.35 * smooth(-0.4, 0, s2)),
    colorFn: (x, y) => (y > 0.05 ? k(mouthRed, 0.9) : k(tone, 0.75 + 0.3 * smooth(-0.2, 0.2, y))),
  }).toGeometry();
  gj.rotateY(-Math.PI / 2);
  jaw.addGeo(gj, new THREE.Matrix4());
  const lowPt = (z, y) => { const c = Math.cos(open), s2 = Math.sin(open); return [hinge[0] + (z - hinge[0]) * c + (y - hinge[1]) * s2, hinge[1] - (z - hinge[0]) * s2 + (y - hinge[1]) * c]; };
  const bone = [0.3, 0.27, 0.22], red = [0.22, 0.03, 0.025], dark = [0.006, 0.006, 0.007];
  if (lo) {
    // 멀리서는 윗머리 · 아래턱 · 뿔 둘 · 눈 둘만 남긴다는 뜻
    m.addGeo(jaw.toGeometry(), new THREE.Matrix4());
    for (const sx of [-1, 1]) {
      part(m, new THREE.SphereGeometry(0.12, 5, 4), place(sx * 0.2, 0.69, 0.47), [0.3, 0.27, 0.21]);
      tube(m, [[sx * 0.15, 0.86, 0.04], [sx * 0.26, 1.2, -0.42], [sx * 0.3, 1.22, -0.78]], 0.07, lite, { taper: 0.88, n: 4 });
    }
    return m;
  }
  // 윗니 · 아랫니: 송곳니는 크게, 나머지는 작은 톱니
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = 0.3 + i * 0.12, big = i === 3 || i === 5;
      const h = big ? 0.2 : 0.075, r = big ? 0.038 : 0.022;
      part(m, new THREE.ConeGeometry(r, h, 5), place(sx * 0.125, 0.24 - h / 2, z, Math.PI, 0, 0), bone);
      const [lz, ly] = lowPt(z + 0.05, 0.16 + (big ? 0.07 : 0.03));
      part(jaw, new THREE.ConeGeometry(r * 0.85, big ? 0.15 : 0.065, 5), place(sx * 0.1, ly, lz, open * 0, 0, 0), bone);
    }
  }
  // 혀: 아래턱 위에서 길게 내밀고 끝이 말려 내려간다
  const tg = [lowPt(0.0, 0.2), lowPt(0.35, 0.22), lowPt(0.8, 0.2), lowPt(1.05, 0.1)].map(([z, y]) => V(0, y, z));
  sweep(jaw, tg, rrect(0, -0.012, 0.15, 0.03, 0.01, 1), red, { caps: true, scale: (i, t) => 1 - 0.4 * t });
  // 턱수염: 턱 밑에서 아래로 늘어진 뿔 세 개
  for (let i = 0; i < 3; i++) { const [lz, ly] = lowPt(0.55 + i * 0.16, -0.12); part(jaw, new THREE.ConeGeometry(0.045, 0.28 - i * 0.04, 5), place(0, ly - 0.12, lz, Math.PI, 0, 0), lite); }
  m.addGeo(jaw.toGeometry(), new THREE.Matrix4());

  for (const sx of [-1, 1]) {
    // 눈: 불거진 눈알 + 눈동자 + 둥글게 휘어 덮은 눈썹뼈
    part(m, new THREE.SphereGeometry(0.125, 10, 8), place(sx * 0.2, 0.69, 0.47), [0.3, 0.27, 0.21]);
    part(m, new THREE.SphereGeometry(0.065, 8, 6), place(sx * 0.29, 0.7, 0.55), dark);
    tube(m, [[sx * 0.08, 0.84, 0.24], [sx * 0.26, 0.92, 0.48], [sx * 0.3, 0.84, 0.76]], 0.065, lite, { taper: 0.5 });
    // 콧구멍 · 콧수염 두 가닥(길게 휘어 뒤로 날린다)
    part(m, new THREE.SphereGeometry(0.06, 6, 5), place(sx * 0.15, 0.46, 1.03), dark);
    tube(m, [[sx * 0.14, 0.38, 0.98], [sx * 0.42, 0.28, 0.86], [sx * 0.72, 0.1, 0.55], [sx * 0.92, -0.2, 0.15], [sx * 0.94, -0.52, -0.25]], 0.022, lite, { taper: 0.7, n: 5 });
    // 뿔: 이마 뒤에서 휘어 올라가 뒤로 젖힌다
    tube(m, [[sx * 0.15, 0.86, 0.04], [sx * 0.21, 1.06, -0.14], [sx * 0.26, 1.2, -0.42], [sx * 0.3, 1.22, -0.78]], 0.07, lite, { taper: 0.88, n: 7 });
    // 볼 비늘: 광대 쪽에 솟은 뿔 둘
    for (let i = 0; i < 2; i++) part(m, new THREE.ConeGeometry(0.05, 0.16, 5), place(sx * 0.18, 0.4 + i * 0.1, 0.1 - i * 0.12, 0, 0, sx * -1.1), lite);
  }
  // 콧등에서 이마로 이어지는 한가운데 능선 (정면에서 얼굴 가운데 선이 보이게 한다는 뜻)
  tube(m, [[0, 0.62, 0.96], [0, 0.7, 0.74], [0, 0.9, 0.48], [0, 0.98, 0.16]], 0.07, lite, { taper: 0.3, n: 6 });
  // 목덜미 갈기: 뒤로 갈수록 작아지며 말려 올라가는 불꽃 모양 뿔 다섯 개
  for (let i = 0; i < 5; i++) {
    const z0 = 0.1 - i * 0.14, y0 = 0.9 - i * 0.06, L = 0.42 - i * 0.05;
    tube(m, [[0, y0, z0], [0, y0 + L * 0.5, z0 - L * 0.28], [0, y0 + L * 0.75, z0 - L * 0.7], [0, y0 + L * 0.5, z0 - L * 1.1]], 0.1 - i * 0.01, lite, { taper: 0.9, n: 6 });
  }
  return m;
}

/** 취두: 용마루 끝에 서는 큰 장식. 비늘 몸통이 올라가 꼭대기에서 용 머리가 안쪽으로 입을 벌려 용마루를 문다는 뜻. +x 가 바깥, 폭은 z */
export function chiduGeo(lo = false) {
  const s = shapeOf([
    [-0.5, 0], [0.62, 0],
    [0.78, 0.35, 0.74, 0.8, 0.62, 1.15],                   // 바깥 배
    [0.54, 1.4, 0.46, 1.6, 0.36, 1.74],                    // 목
    [-0.05, 1.74],
    [-0.2, 1.5, -0.38, 1.2, -0.46, 0.8],
    [-0.5, 0.5, -0.52, 0.25, -0.5, 0],
  ]);
  const lite = [0.07, 0.078, 0.09];
  // 몸통: 윤곽을 둥근 단면으로 부풀리고, 높이를 따라 비늘 요철(톱니 단면)과 몸이 휘는 곡선을 준다. 비늘 줄마다 청회 · 갈회 · 녹회 톤이 번갈아 바뀐다는 뜻
  const TONES = [[0.018, 0.028, 0.048], [0.075, 0.05, 0.034], [0.026, 0.062, 0.045], [0.06, 0.056, 0.064]];
  const body = loft(s, {
    axis: 'y', N: lo ? 12 : 34, K: lo ? 8 : 14,
    W: (y) => 0.31 - 0.11 * smooth(0.3, 1.7, y),
    shift: (y) => 0.09 * Math.sin((y / 1.74) * Math.PI) + 0.05 * Math.sin((y / 1.74) * Math.PI * 2),
    rib: lo ? null : (y) => { const f = (y / 0.22) % 1; return 1 + 0.1 * (f < 0.3 ? f / 0.3 : 1 - (f - 0.3) / 0.7) * smooth(0.1, 0.4, y) * (1 - smooth(1.5, 1.7, y)); },
    colorFn: (x, y) => { const row = Math.floor(y / 0.22), t = TONES[((row % 4) + 4) % 4], f = (y / 0.22) % 1, k = 0.75 + 0.3 * smooth(0, 2, y) + 0.25 * (1 - Math.abs(f - 0.3)); return [t[0] * k, t[1] * k, t[2] * k]; },
  });
  const m = new Mesh3();
  m.addGeo(body.toGeometry(), new THREE.Matrix4());
  // 등지느러미: 바깥 등줄기에서 뒤로 휘며 솟는 불꽃 뿔 다섯 개
  const pts = s.getPoints(24);
  const outer = (y) => { let hi = -9; for (const q of pts) if (Math.abs(q.y - y) < 0.1) hi = Math.max(hi, q.x); return hi + 0.09 * Math.sin((y / 1.74) * Math.PI) + 0.05 * Math.sin((y / 1.74) * Math.PI * 2); };
  for (let i = 0; i < (lo ? 0 : 5); i++) {
    const y0 = 0.3 + i * 0.3, x0 = outer(y0) - 0.04;
    tube(m, [[x0, y0, 0], [x0 + 0.12, y0 + 0.14, 0], [x0 + 0.22, y0 + 0.34, 0], [x0 + 0.2, y0 + 0.55, 0]], 0.09 - i * 0.008, lite, { taper: 0.9, n: 6 });
  }
  // 용 머리: 목 위에 얹고 안쪽(-x)으로 숙여 입을 벌린다
  const head = new Mesh3();
  dragonHead(head, { open: 0.34, lo });
  const hg = head.toGeometry();
  const T = new THREE.Matrix4().compose(V(0.12, 1.8, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0.16, 'YXZ')), V(0.8, 0.8, 0.8));
  m.addGeo(hg, T);
  return m.toGeometry();
}

/** 용두: 추녀마루 끝에 바깥으로 내민 용 머리. +z 가 바깥. 벌린 입 · 송곳니 · 뿔 · 수염 · 갈기 윤곽이 도드라진다는 뜻 */
export function yongduGeo(lo = false) {
  const m = new Mesh3();
  dragonHead(m, { open: 0.26, lo });
  return m.toGeometry();
}

/**
 * 잡상: 추녀마루에 줄지어 앉는 작은 신상. 앉은 몸통 · 어깨 · 팔 · 무릎 · 관을 정면 윤곽 하나로 뽑고, 큰 이목구비와 손에 든 물건을 얹는다는 뜻. +z 가 앞.
 * kind 0 여의봉(긴 막대) · 1 칼 · 2 표주박 — 지붕에서 번갈아 놓아 같은 얼굴만 늘어서지 않게 한다 (손에 든 물건은 일반 규범 기반 추정)
 */
export function japsangGeo(kind = 0, lo = false) {
  const half = [
    [0.17, 0], [0.17, 0.06], [0.13, 0.07], [0.16, 0.14], [0.14, 0.22], [0.11, 0.26],
    [0.2, 0.28], [0.245, 0.36], [0.2, 0.43], [0.12, 0.45], [0.075, 0.48],
    [0.1, 0.51], [0.115, 0.58], [0.11, 0.66], [0.145, 0.68], [0.12, 0.73], [0.08, 0.79], [0, 0.82],
  ];
  const P = [...half, ...half.slice(1, -1).reverse().map(([x, y]) => [-x, y]), [-0.17, 0]];
  const s = new THREE.Shape();
  s.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) s.lineTo(P[i][0], P[i][1]);
  const depth = 0.13;
  const body = [0.05, 0.047, 0.043], cap = [0.022, 0.022, 0.026], base = [0.035, 0.037, 0.042];
  const g = extrudeProfile(s, depth, lo ? 0.014 : 0.027, (x, y) => (y < 0.07 ? base : y > 0.66 ? cap : body), lo);   // 모서리를 크게 깎아 쿠키 틀 같은 직각 단면을 없앤다는 뜻
  const m = new Mesh3();
  m.addGeo(g, new THREE.Matrix4());
  const wood0 = [0.07, 0.04, 0.025];
  const face = [0.1, 0.085, 0.07], eye = [0.012, 0.012, 0.012], white = [0.22, 0.2, 0.17], lip = [0.16, 0.03, 0.025];
  const zf = depth / 2 + 0.027 + 0.032;   // 얼굴 앞면 (불룩한 얼굴판 위)
  if (lo) {
    // 멀리서는 윤곽 압출 + 막대 하나만 (얼굴 · 손 · 장신구는 생략)
    if (kind === 0) part(m, new THREE.CylinderGeometry(0.014, 0.014, 0.62, 4), place(0.235, 0.36, 0.115), wood0);
    return m.toGeometry();
  }
  part(m, new THREE.SphereGeometry(0.075, 7, 5), place(0, 0.3, 0.06, 0, 0, 0, 1, 1.1, 0.8), body);                    // 배
  part(m, new THREE.BoxGeometry(0.3, 0.025, 0.02), place(0, 0.4, 0.08), [0.06, 0.04, 0.03]);                           // 가슴 띠
  part(m, new THREE.SphereGeometry(1, 10, 8), place(0, 0.6, 0.045, 0, 0, 0, 0.1, 0.115, 0.075), face);                // 불룩한 얼굴판 (이목구비가 판 위에 솟는다는 뜻)
  part(m, new THREE.SphereGeometry(1, 8, 6), place(0, 0.5, 0.05, 0, 0, 0, 0.1, 0.045, 0.06), face);                  // 턱
  for (const sx of [-1, 1]) {
    part(m, new THREE.SphereGeometry(0.065, 6, 5), place(sx * 0.12, 0.14, 0.07), body);                                // 무릎
    part(m, new THREE.SphereGeometry(0.026, 7, 6), place(sx * 0.047, 0.605, zf, 0, 0, 0, 1, 0.8, 0.5), white);        // 눈
    part(m, new THREE.SphereGeometry(0.013, 6, 5), place(sx * 0.047, 0.605, zf + 0.009), eye);                          // 눈동자
    part(m, new THREE.BoxGeometry(0.072, 0.016, 0.02), place(sx * 0.05, 0.64, zf, 0, 0, sx * -0.28), cap);            // 눈썹
    part(m, new THREE.SphereGeometry(0.03, 6, 5), place(sx * 0.118, 0.585, 0.02, 0, 0, 0, 0.5, 1.2, 1), face);         // 귀
    part(m, new THREE.SphereGeometry(0.045, 6, 5), place(sx * 0.235, 0.34, 0.07), face);                               // 손
  }
  part(m, new THREE.ConeGeometry(0.026, 0.06, 5), place(0, 0.575, zf + 0.02, Math.PI / 2, 0, 0), face);                // 코
  part(m, new THREE.BoxGeometry(0.075, 0.014, 0.014), place(0, 0.535, zf), lip);                                       // 입
  part(m, new THREE.BoxGeometry(0.2, 0.025, 0.17), place(0, 0.665, 0), cap);                                           // 관 챙
  part(m, new THREE.BoxGeometry(0.1, 0.05, 0.1), place(0, 0.8, 0.0), cap);                                             // 관 윗부분
  // 손에 든 물건: 오른손(+x)에 쥔다
  const steel = [0.2, 0.21, 0.23], wood = [0.07, 0.04, 0.025];
  const hand = V(0.235, 0.34, 0.07);
  if (kind === 0) {
    part(m, new THREE.CylinderGeometry(0.014, 0.014, 0.62, 6), place(hand.x, 0.36, hand.z + 0.045), wood);
    part(m, new THREE.SphereGeometry(0.034, 7, 6), place(hand.x, 0.68, hand.z + 0.045), [0.2, 0.15, 0.04]);
  } else if (kind === 1) {
    part(m, new THREE.BoxGeometry(0.036, 0.42, 0.008), place(hand.x, 0.58, hand.z + 0.05), steel);
    part(m, new THREE.ConeGeometry(0.018, 0.05, 4), place(hand.x, 0.815, hand.z + 0.05, 0, 0, 0, 1, 1, 0.25), steel);
    part(m, new THREE.BoxGeometry(0.11, 0.02, 0.025), place(hand.x, 0.38, hand.z + 0.05), wood);
  } else {
    part(m, new THREE.SphereGeometry(0.055, 8, 6), place(hand.x, 0.27, hand.z + 0.05), [0.15, 0.1, 0.03]);
    part(m, new THREE.SphereGeometry(0.036, 7, 6), place(hand.x, 0.345, hand.z + 0.05), [0.15, 0.1, 0.03]);
    part(m, new THREE.CylinderGeometry(0.01, 0.014, 0.05, 5), place(hand.x, 0.39, hand.z + 0.05), wood);
  }
  return m.toGeometry();
}

/**
 * 마루 전체를 만들어 Group 으로 돌려준다는 뜻.
 *  - top: 용마루를 올릴지 (맨 위 지붕만), jab: 잡상 개수, gable 이면 풍판과 합각 틀도 붙인다
 */
export function buildRidges(S, M, { top = true, jab = 7, seed = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'ridges';
  const wood = new Mesh3(), dark2 = new Mesh3();
  const { hips } = ridgePaths(S, 0.3);
  const hipSc = top ? 0.72 : 0.78;

  const chidu = [], yongdu = [], jabs = [[], [], []], jabsNew = [[], [], [], [], [], [], []];   // jabsNew 는 블렌더 잡상 일곱 종(대당사부·손행자·저팔계·사화상·이귀박·이구룡·마화상)이라는 뜻
  // geo 는 상세형, lo 는 멀리(70m 밖, 지붕 가운데 기준) 보는 단순형이라는 뜻
  const mk = (geo, list, mat, lo = null) => {
    if (!list.length) return;
    const one = (g) => {
      const im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((mtx, i) => im.setMatrixAt(i, mtx));
      im.instanceMatrix.needsUpdate = true; im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false;
      return im;
    };
    if (!lo) { group.add(one(geo)); return; }
    const l = new THREE.LOD();
    l.addLevel(one(geo), 0);
    l.addLevel(one(lo), 70, 0.08);
    group.add(l);
  };

  // 적새 관: 가까이는 단면을 촘촘히, 멀리는 듬성하게 두 벌 만들어 LOD 로 바꾼다는 뜻
  const tubes = (hi) => {
    const d = new Mesh3(), w = new Mesh3();
    const { ridge, hips: hp } = ridgePaths(S, hi ? 0.45 : 0.9);
    if (top) ridgeTube(d, w, lift(S, ridge, 'f', -0.1), 1.25, hi);
    for (const h of hp) ridgeTube(d, w, lift(S, h.pts, 'h', -0.07), hipSc, hi, { taper: (t) => 1 - 0.1 * smooth(0.6, 1, t) });
    return { d, w };
  };
  // 블렌더 적새 마디(착고·양성바름·덮개 기와)가 읽혔으면 마루를 5m 묶음으로 나눠 묶음마다 LOD 를 둔다는 뜻.
  // 가까이(10m 안)는 블렌더 마디를 곡선에 휘어 이은 것, 그 밖은 옛 단면 스윕(촘촘 → 듬성)이 같은 구간을 그린다. 안 읽혔으면(?ridgecap=old 포함) 옛 방식 그대로
  const capModel = ridgeCapModel(M.textures);
  if (capModel) {
    const { ridge: r0, hips: h0 } = ridgePaths(S, 0.45);
    const paths = [];
    if (top) paths.push({ pts: lift(S, r0, 'f', -0.1), sc: 1.25, taper: null });
    for (const h of h0) paths.push({ pts: lift(S, h.pts, 'h', -0.07), sc: hipSc, taper: (t) => 1 - 0.1 * smooth(0.6, 1, t) });
    const darkMat = roofClay({ double: true }), whiteMat = roofPlaster(), seamMat = roofClay({ double: true, seams: true });
    const meshesOf = (list) => {
      const g = new THREE.Group();
      for (const [geo, mat] of list) { if (!geo) continue; const me = new THREE.Mesh(geo, mat); me.castShadow = false; me.receiveShadow = true; g.add(me); }
      return g;
    };
    paths.forEach((pth, pi) => {
      const rc = ridgeCapChunks(capModel, pth.pts, { sc: pth.sc, taper: pth.taper, seed: seed + pi });
      // 2단 LOD: 마루 하나가 멀면(52m 밖) 합친 단순 관 한 덩이만 그리고, 가까우면 5m 묶음마다 상세 · 촘촘 · 듬성 LOD 를 켠다는 뜻 (그리기 호출을 묶음 수만큼 늘리지 않으려는 것)
      const near = new THREE.Group();
      const C0 = new THREE.Vector3();
      pth.pts.forEach((p) => C0.add(p));
      C0.multiplyScalar(1 / pth.pts.length);
      for (const ch of rc.chunks) {
        const lod = new THREE.LOD();
        lod.position.copy(ch.center);
        lod.addLevel(meshesOf([[ch.dark, darkMat], [ch.white, whiteMat]]), 0);
        const tp = pth.taper ? (t) => pth.taper((ch.s0 + t * (ch.s1 - ch.s0)) / rc.len) : null;   // 묶음 안 길이비율을 마루 전체 길이비율로 되돌린다는 뜻
        for (const [step, hi, dist] of [[0.45, true, RIDGECAP_LOD.mid], [0.9, false, RIDGECAP_LOD.far]]) {
          const d = new Mesh3(), w = new Mesh3();
          ridgeTube(d, w, rc.sample(ch.s0, ch.s1, step), pth.sc, hi, { taper: tp });
          const gd = d.toGeometry(), gw = w.toGeometry();
          gd?.translate(-ch.center.x, -ch.center.y, -ch.center.z); gw?.translate(-ch.center.x, -ch.center.y, -ch.center.z);
          lod.addLevel(meshesOf([[gd, seamMat], [gw, whiteMat]]), dist, 0.1);
        }
        near.add(lod);
      }
      const fm = new Mesh3();
      ridgeTube(fm, fm, rc.sample(0, rc.len, 0.9), pth.sc, false, { taper: pth.taper, whiteTint: [0.87, 0.85, 0.79] });
      const fg = fm.toGeometry();
      fg?.translate(-C0.x, -C0.y, -C0.z);
      near.position.set(-C0.x, -C0.y, -C0.z);
      const holder = new THREE.Group();
      holder.add(near);
      const top = new THREE.LOD();
      top.position.copy(C0);
      top.addLevel(holder, 0);
      top.addLevel(meshesOf([[fg, seamMat]]), 52, 0.1);
      group.add(top);
    });
  } else {
    const lodRidge = new THREE.LOD();
    for (const [hi, dist] of [[true, 0], [false, 45]]) {
      const { d, w } = tubes(hi);
      const g = new THREE.Group();
      for (const [mesh, mat] of [[d, roofClay({ double: true, seams: true })], [w, roofPlaster()]]) {
        const geo = mesh.toGeometry();
        if (!geo) continue;
        const me = new THREE.Mesh(geo, mat);
        me.castShadow = false; me.receiveShadow = true;
        g.add(me);
      }
      lodRidge.addLevel(g, dist, hi ? 0 : 0.1);
    }
    group.add(lodRidge);
  }

  // 용마루 양끝 취두, 추녀마루 끝 용두, 추녀마루 위 잡상 줄
  if (top) {
    for (const s of [-1, 1]) {
      const e = S.P(s * S.rl, 0, 'f', V(), 0);
      chidu.push(new THREE.Matrix4().compose(V(e.x + s * 0.1, e.y + 0.25, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s < 0 ? Math.PI : 0, 0)), V(1, 1, 1)));   // 모델이 미터로 구워져 있어 배율 1
    }
  }
  for (const h of hips) {
    const end = S.P(h.sx * S.ex, h.sz * S.ez, 'h', V(), 0);
    const yaw = Math.atan2(h.sx, h.sz);
    yongdu.push(new THREE.Matrix4().compose(V(end.x + h.sx * 0.15, end.y + 0.06, end.z + h.sz * 0.15), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, yaw, 0, 'YXZ')), V(1, 1, 1)));
    // 잡상: 추녀마루 위쪽 가운데부터 끝 가까이까지 줄지어 앉는다 (개수는 근거가 약한 추정)
    if (jab > 0) {
      const nHip = S.hasGable ? Math.max(4, Math.ceil(S.zp / 0.3)) : 0;
      const m = h.pts.length - nHip;
      for (let k = 0; k < jab; k++) {
        // 처마 끝 쪽에 촘촘히 앉는다(실물 높이 0.31m 에 칸 간격 0.5m 쯤, 간격은 근거가 약한 추정)는 뜻
        const t = 0.88 - 0.06 * (jab - 1 - k);
        const i = nHip + Math.round(t * (m - 1));
        const p = h.pts[i];
        const pos = S.P(p[0], p[1], 'h', V(), 0);
        const jm = new THREE.Matrix4().compose(V(pos.x, pos.y + 0.52 * hipSc / 0.72 * 0.95, pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(h.sx, h.sz), 0, 'YXZ')), V(JAPSANG_SCALE, JAPSANG_SCALE, JAPSANG_SCALE));
        jabs[(k + (h.sx > 0 ? 1 : 0) + (h.sz > 0 ? 2 : 0)) % 3].push(jm);
        jabsNew[japsangKind(jab - 1 - k)].push(jm);   // k=0 이 용마루 쪽이라 처마 끝에서 세면 jab-1-k 번째
      }
    }
  }

  // 합각 벽 둘레: 풍판(박공 널)과 벽 밑 마감 기와 줄, 합각 틀 목재
  if (S.hasGable) {
    for (const sx of [-1, 1]) {
      const n = Math.max(8, Math.ceil((2 * S.zp) / 0.4));
      const edge = [], base = [];
      for (let i = 0; i <= n; i++) {
        const z = -S.zp + (2 * S.zp * i) / n;
        edge.push(S.P(sx * S.rl, z, 'f', V(), -0.02));
        base.push(S.P(sx * (S.rl + 0.1), z, 'h', V(), -0.06));
      }
      // 풍판: 마루 아래에 매달린 널. 바깥으로 살짝 나온다
      const board = edge.map((p) => p.clone().add(V(sx * 0.1, -0.05, 0)));
      sweep(wood, board, rrect(0, -0.62, 0.1, 0.6, 0.02, 2), [1, 1, 1], { caps: true });
      // 벽 밑 마감: 치마 윗끝을 덮는 낮은 둥근 기와 줄
      sweep(dark2, base, dome(0, -0.04, 0.2, 6, 0.8), DARK_C, { caps: true, uv: true });
      // 합각 틀: 가로 보 하나와 세로 기둥 셋으로 벽을 나눈다는 뜻 (회벽 위에 목재 틀이 도드라진다)
      const frame = (p0, p1) => sweep(wood, [p0, p1], rrect(0, -0.06, 0.1, 0.12, 0.02, 2), [1, 1, 1], { caps: true, up: V(1, 0, 0) });
      const lo = S.P(sx * S.rl, 0, 'h', V(), 0), hi = S.P(sx * S.rl, 0, 'f', V(), 0);
      const y1 = lo.y + (hi.y - lo.y) * 0.5;
      const zAt = (y) => { // 합각 높이 y 에서 벽의 반폭 (곡선이라 이분 탐색)
        let a = 0, b = S.zp;
        for (let k = 0; k < 14; k++) { const m = (a + b) / 2; if (S.P(sx * S.rl, m, 'f', V(), 0).y > y) a = m; else b = m; }
        return (a + b) / 2;
      };
      const zh = zAt(y1 + 0.05);
      frame(V(sx * (S.rl + 0.06), y1, -zh), V(sx * (S.rl + 0.06), y1, zh));
      for (const zz of [-0.5, 0, 0.5]) {
        const zc = zz * S.zp * 0.5;
        const yt = S.P(sx * S.rl, zc, 'f', V(), 0).y - 0.1;
        sweep(wood, [V(sx * (S.rl + 0.06), lo.y + 0.05, zc), V(sx * (S.rl + 0.06), yt, zc)], rrect(0, -0.06, 0.12, 0.12, 0.02, 2), [1, 1, 1], { caps: true, up: V(1, 0, 0) });
      }
    }
  }

  const add = (mesh, mat, cast = false) => {
    const g = mesh.toGeometry();
    if (!g) return;
    const me = new THREE.Mesh(g, mat);
    me.castShadow = cast; me.receiveShadow = true;
    group.add(me);
  };
  add(dark2, roofClay({ double: true, seams: true }));
  add(wood, M.woodBeam);
  // 블렌더 모델이 읽혔으면 그걸로(LOD 셋), 아니면 옛 코드 모델로 돌아간다는 뜻
  const orn = ridgeOrnamentSets(M?.textures?.models);
  const mk3 = (set, list) => {
    if (!list.length) return;
    const one = (g) => {
      const im = new THREE.InstancedMesh(g, orn.material, list.length);
      list.forEach((mtx, i) => im.setMatrixAt(i, mtx));
      im.instanceMatrix.needsUpdate = true; im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false;
      return im;
    };
    const l = new THREE.LOD();
    l.addLevel(one(set.detail), 0);
    l.addLevel(one(set.mid), ORNAMENT_LOD.mid, 0.08);
    l.addLevel(one(set.far), ORNAMENT_LOD.far, 0.08);
    group.add(l);
  };
  if (orn.chidu) mk3(orn.chidu, chidu); else mk(chiduGeo(), chidu, roofClay(), chiduGeo(true));
  if (orn.yongdu) mk3(orn.yongdu, yongdu); else mk(yongduGeo(), yongdu, roofClay(), yongduGeo(true));
  if (orn.japsang) orn.japsang.forEach((set, kind) => mk3(set, jabsNew[kind]));
  else jabs.forEach((list, kind) => mk(japsangGeo(kind), list, roofClay(), japsangGeo(kind, true)));
  group.userData.counts = { chidu: chidu.length, yongdu: yongdu.length, jab: jabs.reduce((a, l) => a + l.length, 0) };
  return group;
}
