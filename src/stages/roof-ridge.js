// 마루와 장식. 용마루·내림마루·추녀마루를 적새(기와를 쌓은 둥근 단면) 곡선 관으로 덮고, 취두·용두·잡상을 올린다는 뜻
import * as THREE from 'three/webgpu';
import { Mesh3, rrect, dome, sweep, rgb, hash2, clamp, smooth } from './roof-util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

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
function ridgeTube(dark, white, path, sc, hi, { taper = null } = {}) {
  const scale = (i, t) => sc * (taper ? taper(t) : 1);
  const C = courses(hi);
  for (const c of C.dark) sweep(dark, path, c.pts, (i, t, k) => [c.c[0] * (0.8 + 0.2 * Math.sin(k)), c.c[1], c.c[2]], { scale });
  for (const c of C.white) sweep(white, path, c.pts, c.c, { scale });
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

function extrudeProfile(shape, depth, bevel, colorFn) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.deleteAttribute('uv');
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const c = colorFn(p.getX(i), p.getY(i), p.getZ(i)); col.set(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.translate(0, 0, -depth / 2);
  return g;
}

/** 취두: 용마루 끝에 서는 큰 장식. 새 꼬리처럼 안쪽으로 말려 올라가고 가로 비늘 홈 · 부리 · 등지느러미가 돋는다는 뜻. +x 가 바깥, 폭은 z */
export function chiduGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.5, 0);
  s.lineTo(0.62, 0);
  s.bezierCurveTo(0.78, 0.35, 0.74, 0.8, 0.6, 1.15);       // 바깥 배를 불룩하게
  s.bezierCurveTo(0.5, 1.45, 0.42, 1.75, 0.2, 1.98);        // 위로 좁아지며 올라간다
  s.bezierCurveTo(0.05, 2.14, -0.2, 2.1, -0.28, 1.9);       // 머리끝이 안쪽으로 말린다
  s.bezierCurveTo(-0.32, 1.72, -0.14, 1.62, -0.1, 1.5);
  s.bezierCurveTo(-0.3, 1.5, -0.42, 1.2, -0.46, 0.8);
  s.bezierCurveTo(-0.5, 0.5, -0.52, 0.25, -0.5, 0);
  const mid = [0.026, 0.029, 0.034], lite = [0.045, 0.05, 0.058];
  const depth = 0.62;
  const g = extrudeProfile(s, depth, 0.07, (x, y) => {
    const k = 0.75 + 0.35 * smooth(0, 2, y);
    const c = y > 1.6 ? lite : mid;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  const m = new Mesh3();
  m.addGeo(g, new THREE.Matrix4());
  // 윤곽선에서 높이마다 안팎 가장자리를 구해 비늘 띠를 둘러 얹는다 (몸통보다 조금 더 두껍게 튀어나온다는 뜻)
  const pts = s.getPoints(40);
  const edge = (y) => {
    let lo = 9, hi = -9;
    for (const q of pts) if (Math.abs(q.y - y) < 0.08) { lo = Math.min(lo, q.x); hi = Math.max(hi, q.x); }
    return [lo, hi];
  };
  for (const y of [0.22, 0.46, 0.7, 0.94, 1.18, 1.42]) {
    const [lo, hi] = edge(y);
    if (hi < lo) continue;
    part(m, new THREE.BoxGeometry(hi - lo + 0.08, 0.085, depth + 0.26), place((lo + hi) / 2, y, 0, 0, 0, -0.06), [0.07, 0.077, 0.088]);
    // 바깥 등줄기에 돋는 비늘 가시
    part(m, new THREE.ConeGeometry(0.07, 0.24, 6), place(hi + 0.06, y + 0.04, 0, 0, 0, -1.25), [0.075, 0.082, 0.094]);
  }
  // 부리: 머리끝에서 바깥으로 내민 원뿔, 눈알 돌기 둘
  part(m, new THREE.ConeGeometry(0.11, 0.42, 7), place(0.38, 1.96, 0, 0, 0, -Math.PI / 2 + 0.25), [0.07, 0.07, 0.075]);
  for (const sz of [-1, 1]) {
    part(m, new THREE.SphereGeometry(0.095, 8, 6), place(0.1, 1.78, sz * 0.34), [0.18, 0.17, 0.15]);
    part(m, new THREE.SphereGeometry(0.04, 6, 5), place(0.15, 1.79, sz * 0.4), [0.01, 0.01, 0.012]);
  }
  // 등지느러미 세 개: 바깥 배에서 위로 솟은 뿔
  for (let i = 0; i < 3; i++) part(m, new THREE.ConeGeometry(0.1 - i * 0.012, 0.4, 6), place(0.6 - i * 0.05, 0.55 + i * 0.42, 0, 0, 0, -0.5 - i * 0.12), [0.06, 0.066, 0.076]);
  return m.toGeometry();
}

/** 용두: 추녀마루 끝에 바깥으로 내민 용 머리. +z 가 바깥. 눈 · 콧구멍 · 이빨 · 뿔 · 갈기가 윤곽에서 도드라진다는 뜻 */
export function yongduGeo() {
  const s = new THREE.Shape();       // (s: 바깥 방향, y: 위)
  s.moveTo(-0.55, -0.1);
  s.lineTo(0.35, -0.12);
  s.bezierCurveTo(0.6, -0.1, 0.9, -0.05, 1.0, 0.08);        // 아래턱에서 코끝으로
  s.bezierCurveTo(1.08, 0.2, 1.02, 0.34, 0.86, 0.36);       // 코끝에서 윗입술로
  s.bezierCurveTo(0.74, 0.37, 0.66, 0.46, 0.64, 0.58);      // 이마
  s.bezierCurveTo(0.6, 0.78, 0.4, 0.92, 0.1, 0.88);         // 정수리
  s.bezierCurveTo(-0.2, 0.84, -0.4, 0.7, -0.55, 0.6);
  s.lineTo(-0.55, -0.1);
  const g = extrudeProfile(s, 0.36, 0.05, (x, y) => {
    const k = 0.8 + 0.3 * smooth(-0.1, 0.9, y);
    return [0.03 * k, 0.033 * k, 0.038 * k];
  });
  g.rotateY(-Math.PI / 2);          // 바깥(s 축)을 +z 로 돌린다는 뜻
  const m = new Mesh3();
  m.addGeo(g, new THREE.Matrix4());
  const lite = [0.06, 0.066, 0.076], bone = [0.2, 0.19, 0.17], red = [0.2, 0.03, 0.02];
  for (const sx of [-1, 1]) {
    part(m, new THREE.ConeGeometry(0.07, 0.5, 6), place(sx * 0.13, 1.0, 0.1, -0.95, 0, sx * -0.2), lite);                  // 뿔
    part(m, new THREE.SphereGeometry(0.09, 8, 6), place(sx * 0.2, 0.62, 0.52), bone);                                         // 눈알
    part(m, new THREE.SphereGeometry(0.04, 6, 5), place(sx * 0.24, 0.63, 0.58), [0.01, 0.01, 0.01]);                         // 눈동자
    part(m, new THREE.ConeGeometry(0.1, 0.14, 5), place(sx * 0.2, 0.73, 0.5, -0.5, 0, 0), lite);                               // 눈썹 뼈
    part(m, new THREE.SphereGeometry(0.05, 6, 5), place(sx * 0.1, 0.28, 0.98), bone);                                          // 콧구멍
    part(m, new THREE.CylinderGeometry(0.016, 0.01, 0.65, 5), place(sx * 0.22, 0.0, 0.7, -1.25, 0, sx * 0.4), lite);          // 수염
    for (let i = 0; i < 3; i++) part(m, new THREE.ConeGeometry(0.03, 0.12, 5), place(sx * 0.14, 0.04, 0.55 + i * 0.16, Math.PI, 0, 0), bone);   // 이빨
  }
  part(m, new THREE.BoxGeometry(0.16, 0.03, 0.4), place(0, -0.08, 0.7), red);   // 혀
  // 목덜미 갈기: 뒤로 갈수록 작아지는 뿔 네 개
  for (let i = 0; i < 4; i++) part(m, new THREE.ConeGeometry(0.09 - i * 0.012, 0.3, 5), place(0, 0.8 - i * 0.05, -0.12 - i * 0.2, 0.45, 0, 0), lite);
  return m.toGeometry();
}

/** 잡상: 추녀마루에 줄지어 앉는 작은 신상. 앉은 몸통 · 어깨 · 팔 · 무릎 · 관을 정면 윤곽 하나로 뽑고 이목구비를 얹는다는 뜻. +z 가 앞 */
export function japsangGeo() {
  const s = new THREE.Shape();
  const P = [
    [-0.17, 0], [0.17, 0], [0.17, 0.06], [0.12, 0.06], [0.15, 0.12], [0.13, 0.2], [0.21, 0.24], [0.23, 0.34], [0.17, 0.37],
    [0.13, 0.41], [0.055, 0.44], [0.075, 0.5], [0.065, 0.57], [0.105, 0.6], [0.085, 0.68], [0, 0.76], [-0.085, 0.68], [-0.105, 0.6],
    [-0.065, 0.57], [-0.075, 0.5], [-0.055, 0.44], [-0.13, 0.41], [-0.17, 0.37], [-0.23, 0.34], [-0.21, 0.24], [-0.13, 0.2],
    [-0.15, 0.12], [-0.12, 0.06], [-0.17, 0.06],
  ];
  s.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) s.lineTo(P[i][0], P[i][1]);
  const depth = 0.13;
  const body = [0.05, 0.047, 0.043], cap = [0.022, 0.022, 0.026], base = [0.035, 0.037, 0.042];
  const g = extrudeProfile(s, depth, 0.014, (x, y) => (y < 0.07 ? base : y > 0.58 ? cap : body));
  const m = new Mesh3();
  m.addGeo(g, new THREE.Matrix4());
  const face = [0.09, 0.08, 0.07];
  part(m, new THREE.SphereGeometry(0.07, 7, 5), place(0, 0.29, 0.06, 0, 0, 0, 1, 1.1, 0.8), body);                // 배
  for (const sx of [-1, 1]) {
    part(m, new THREE.SphereGeometry(0.06, 6, 5), place(sx * 0.12, 0.14, 0.07), body);                              // 무릎
    part(m, new THREE.SphereGeometry(0.015, 5, 4), place(sx * 0.027, 0.535, 0.075), [0.005, 0.005, 0.005]);        // 눈
    part(m, new THREE.SphereGeometry(0.045, 6, 5), place(sx * 0.2, 0.3, 0.06), body);                               // 손
  }
  part(m, new THREE.ConeGeometry(0.02, 0.05, 5), place(0, 0.5, 0.085, Math.PI / 2, 0, 0), face);                    // 코
  part(m, new THREE.BoxGeometry(0.2, 0.02, 0.16), place(0, 0.605, 0), cap);                                           // 관 챙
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

  const chidu = [], yongdu = [], jabs = [];
  const mk = (geo, list, mat, cast = false) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((mtx, i) => im.setMatrixAt(i, mtx));
    im.instanceMatrix.needsUpdate = true; im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false;
    group.add(im);
  };

  // 적새 관: 가까이는 단면을 촘촘히, 멀리는 듬성하게 두 벌 만들어 LOD 로 바꾼다는 뜻
  const tubes = (hi) => {
    const d = new Mesh3(), w = new Mesh3();
    const { ridge, hips: hp } = ridgePaths(S, hi ? 0.45 : 0.9);
    if (top) ridgeTube(d, w, lift(S, ridge, 'f', -0.1), 1.25, hi);
    for (const h of hp) ridgeTube(d, w, lift(S, h.pts, 'h', -0.07), hipSc, hi, { taper: (t) => 1 - 0.1 * smooth(0.6, 1, t) });
    return { d, w };
  };
  const lodRidge = new THREE.LOD();
  for (const [hi, dist] of [[true, 0], [false, 45]]) {
    const { d, w } = tubes(hi);
    const g = new THREE.Group();
    for (const [mesh, mat] of [[d, M.vcolDouble ?? M.vcol], [w, M.yangseong]]) {
      const geo = mesh.toGeometry();
      if (!geo) continue;
      const me = new THREE.Mesh(geo, mat);
      me.castShadow = false; me.receiveShadow = true;
      g.add(me);
    }
    lodRidge.addLevel(g, dist, hi ? 0 : 0.1);
  }
  group.add(lodRidge);

  // 용마루 양끝 취두, 추녀마루 끝 용두, 추녀마루 위 잡상 줄
  if (top) {
    for (const s of [-1, 1]) {
      const e = S.P(s * S.rl, 0, 'f', V(), 0);
      chidu.push(new THREE.Matrix4().compose(V(e.x + s * 0.1, e.y + 0.25, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s < 0 ? Math.PI : 0, 0)), V(1.15, 1.15, 1.15)));
    }
  }
  for (const h of hips) {
    const end = S.P(h.sx * S.ex, h.sz * S.ez, 'h', V(), 0);
    const yaw = Math.atan2(h.sx, h.sz);
    yongdu.push(new THREE.Matrix4().compose(V(end.x + h.sx * 0.15, end.y + 0.06, end.z + h.sz * 0.15), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, yaw, 0, 'YXZ')), V(1.1, 1.1, 1.1)));
    // 잡상: 추녀마루 위쪽 가운데부터 끝 가까이까지 줄지어 앉는다 (개수는 근거가 약한 추정)
    if (jab > 0) {
      const nHip = S.hasGable ? Math.max(4, Math.ceil(S.zp / 0.3)) : 0;
      const m = h.pts.length - nHip;
      for (let k = 0; k < jab; k++) {
        const t = 0.2 + 0.68 * (k / Math.max(1, jab - 1));
        const i = nHip + Math.round(t * (m - 1));
        const p = h.pts[i];
        const pos = S.P(p[0], p[1], 'h', V(), 0);
        jabs.push(new THREE.Matrix4().compose(V(pos.x, pos.y + 0.52 * hipSc / 0.72 * 0.95, pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(h.sx, h.sz), 0, 'YXZ')), V(1.0, 1.0, 1.0)));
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
      sweep(dark2, base, dome(0, -0.04, 0.2, 6, 0.8), DARK_C, { caps: true });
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
  add(dark2, M.vcolDouble ?? M.vcol);
  add(wood, M.woodBeam);
  mk(chiduGeo(), chidu, M.vcol);
  mk(yongduGeo(), yongdu, M.vcol);
  mk(japsangGeo(), jabs, M.vcol);
  group.userData.counts = { chidu: chidu.length, yongdu: yongdu.length, jab: jabs.length };
  return group;
}
