// 마루와 장식. 용마루·내림마루·추녀마루를 적새(기와를 쌓은 둥근 단면) 곡선 관으로 덮고, 취두·용두·잡상을 올린다는 뜻
import * as THREE from 'three/webgpu';
import { Mesh3, rrect, dome, sweep, rgb, hash2, clamp, smooth } from './roof-util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 적새 단면 한 벌. 폭 1 기준이고 sc 를 곱해 키운다는 뜻
// 맨 아래는 어두운 착고 기와, 그 위로 흰 양성바름 세 단이 좁아지며 쌓이고, 맨 위는 둥근 덮개 기와
const DARK_C = rgb(0x4a4d52), CAP_C = rgb(0x55585c);
const COURSES = {
  dark: [
    { pts: rrect(0, -0.12, 1.08, 0.24, 0.05, 3), c: DARK_C },
    { pts: dome(0, 0.52, 0.31, 10, 0.92), c: CAP_C },
  ],
  white: [
    { pts: rrect(0, 0.07, 0.99, 0.17, 0.065, 3), c: [1, 1, 1] },
    { pts: rrect(0, 0.22, 0.89, 0.17, 0.065, 3), c: [1, 1, 1] },
    { pts: rrect(0, 0.37, 0.79, 0.17, 0.065, 3), c: [1, 1, 1] },
  ],
};

/** 곡선 path 를 따라 적새를 쌓는다. 어두운 기와는 dark, 흰 회반죽은 white 메시에 담는다는 뜻 */
function ridgeTube(dark, white, path, sc, { taper = null } = {}) {
  const scale = (i, t) => sc * (taper ? taper(t) : 1);
  for (const c of COURSES.dark) sweep(dark, path, c.pts, (i, t, k) => [c.c[0] * (0.8 + 0.2 * Math.sin(k)), c.c[1], c.c[2]], { scale });
  for (const c of COURSES.white) sweep(white, path, c.pts, c.c, { scale });
}

/** (x,z) 점 목록을 곡면 위 점으로 바꿔 y 를 조금 낮춘다는 뜻 */
const lift = (S, list, mode, dy = -0.06) => list.map(([x, z, m]) => S.P(x, z, m ?? mode, V(), dy));

/** 용마루·내림마루·추녀마루 경로. 같은 경로를 마루 관과 풍판이 같이 쓴다는 뜻 */
export function ridgePaths(S) {
  const step = 0.3;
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
function extrudeProfile(shape, depth, bevel, colorFn) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.deleteAttribute('uv');
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const c = colorFn(p.getX(i), p.getY(i), p.getZ(i)); col.set(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.translate(0, 0, -depth / 2);
  return g;
}

/** 취두: 용마루 끝에 서는 큰 장식. 옆모습이 안쪽으로 말려 올라가는 새 꼬리 모양이라는 뜻. +x 가 바깥, 폭은 z 방향 */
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
  const dark = [0.12, 0.125, 0.135], mid = [0.2, 0.205, 0.215], lite = [0.34, 0.35, 0.36];
  const g = extrudeProfile(s, 0.62, 0.07, (x, y) => {
    const k = 0.75 + 0.35 * smooth(0, 2, y);
    const c = y > 1.6 ? lite : mid;
    return [c[0] * k, c[1] * k, c[2] * k];
  });
  // 등지느러미 세 개와 눈알 돌기
  const m = new Mesh3();
  m.addGeo(g, new THREE.Matrix4());
  for (let i = 0; i < 3; i++) {
    const f = new THREE.ConeGeometry(0.08, 0.34, 6);
    f.deleteAttribute('uv');
    const col = new Float32Array(f.attributes.position.count * 3).fill(0.3);
    f.setAttribute('color', new THREE.BufferAttribute(col, 3));
    m.addGeo(f, new THREE.Matrix4().compose(V(0.55 - i * 0.04, 0.5 + i * 0.4, 0.0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.55 - i * 0.1)), V(1, 1, 1)));
  }
  for (const sz of [-1, 1]) {
    const e = new THREE.SphereGeometry(0.07, 8, 6);
    e.deleteAttribute('uv');
    e.setAttribute('color', new THREE.BufferAttribute(new Float32Array(e.attributes.position.count * 3).fill(0.5), 3));
    m.addGeo(e, new THREE.Matrix4().makeTranslation(0.16, 1.82, sz * 0.34));
  }
  return m.toGeometry();
}

/** 용두: 추녀마루 끝에 바깥으로 내민 용 머리. +z 가 바깥, 앞이 들린 옆모습을 압출해서 만든다는 뜻 */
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
  const g = extrudeProfile(s, 0.34, 0.05, (x, y) => {
    const k = 0.8 + 0.3 * smooth(-0.1, 0.9, y);
    return [0.2 * k, 0.21 * k, 0.225 * k];
  });
  g.rotateY(-Math.PI / 2);          // 바깥(s 축)을 +z 로 돌린다는 뜻
  const m = new Mesh3();
  m.addGeo(g, new THREE.Matrix4());
  const add = (geo, mat, c) => {
    geo.deleteAttribute('uv');
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0).map((_, i) => c[i % 3]), 3));
    m.addGeo(geo, mat);
  };
  const lite = [0.38, 0.39, 0.4], stone = [0.5, 0.5, 0.48];
  for (const sx of [-1, 1]) {
    // 뿔 두 개 (뒤로 젖힌 원뿔)
    add(new THREE.ConeGeometry(0.06, 0.42, 6), new THREE.Matrix4().compose(V(sx * 0.12, 1.02, 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, 0, sx * -0.18)), V(1, 1, 1)), lite);
    // 눈 돌기
    add(new THREE.SphereGeometry(0.055, 8, 6), new THREE.Matrix4().makeTranslation(sx * 0.19, 0.6, 0.55), stone);
    // 콧구멍 돌기
    add(new THREE.SphereGeometry(0.035, 6, 5), new THREE.Matrix4().makeTranslation(sx * 0.09, 0.28, 0.98), stone);
    // 수염 한 가닥
    add(new THREE.CylinderGeometry(0.014, 0.01, 0.55, 5), new THREE.Matrix4().compose(V(sx * 0.2, 0.0, 0.7), new THREE.Quaternion().setFromEuler(new THREE.Euler(-1.25, 0, sx * 0.4)), V(1, 1, 1)), lite);
  }
  // 목덜미 갈기: 뒤로 갈수록 작아지는 뿔 세 개
  for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(0.07 - i * 0.012, 0.22, 5), new THREE.Matrix4().compose(V(0, 0.75 - i * 0.06, -0.15 - i * 0.2), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, 0, 0)), V(1, 1, 1)), lite);
  return m.toGeometry();
}

/** 잡상: 추녀마루에 줄지어 앉는 작은 신상. 받침 · 몸통 · 머리 · 관 · 팔로 이뤄진다는 뜻. +z 가 앞 */
export function japsangGeo() {
  const m = new Mesh3();
  const T = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const add = (geo, x, y, z, c, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    geo.deleteAttribute('uv');
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => c[i % 3]), 3));
    m.addGeo(geo, T.compose(V(x, y, z), Q.setFromEuler(E.set(rx, 0, rz)), V(sx, sy, sz)));
  };
  const base = [0.26, 0.27, 0.285], body = [0.36, 0.34, 0.31], face = [0.45, 0.42, 0.37], cap = [0.18, 0.18, 0.2];
  add(new THREE.BoxGeometry(0.34, 0.1, 0.34), 0, 0.05, 0, base);
  add(new THREE.CylinderGeometry(0.1, 0.14, 0.3, 8), 0, 0.25, 0, body);                       // 앉은 몸통
  add(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 8), 0, 0.14, 0.04, body, 0, 0, 1, 1, 1.3);   // 무릎
  add(new THREE.SphereGeometry(0.095, 8, 6), 0, 0.5, 0.01, face);                              // 머리
  add(new THREE.ConeGeometry(0.11, 0.17, 8), 0, 0.64, 0.0, cap);                                // 관
  add(new THREE.BoxGeometry(0.05, 0.05, 0.18), 0.11, 0.3, 0.1, body, -0.5, 0.3);              // 오른팔
  add(new THREE.BoxGeometry(0.05, 0.05, 0.18), -0.11, 0.3, 0.1, body, -0.5, -0.3);            // 왼팔
  add(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 5), 0.17, 0.35, 0.16, cap);               // 들고 있는 막대
  return m.toGeometry();
}

/**
 * 마루 전체를 만들어 Group 으로 돌려준다는 뜻.
 *  - top: 용마루를 올릴지 (맨 위 지붕만), jab: 잡상 개수, gable 이면 풍판과 합각 틀도 붙인다
 */
export function buildRidges(S, M, { top = true, jab = 7, seed = 1 } = {}) {
  const group = new THREE.Group();
  group.name = 'ridges';
  const dark = new Mesh3(), white = new Mesh3(), wood = new Mesh3();
  const { ridge, hips } = ridgePaths(S);

  const chidu = [], yongdu = [], jabs = [];
  const mk = (geo, list, mat, cast = true) => {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((mtx, i) => im.setMatrixAt(i, mtx));
    im.instanceMatrix.needsUpdate = true; im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false;
    group.add(im);
  };

  // 용마루: 양끝이 들린 가운데 선, 끝에는 취두
  if (top) {
    const path = lift(S, ridge, 'f', -0.1);
    ridgeTube(dark, white, path, 1.25, {});
    for (const s of [-1, 1]) {
      const e = S.P(s * S.rl, 0, 'f', V(), 0);
      chidu.push(new THREE.Matrix4().compose(V(e.x + s * 0.1, e.y + 0.25, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s < 0 ? Math.PI : 0, 0)), V(1.15, 1.15, 1.15)));
    }
  }

  // 내림마루·추녀마루: 합각 가장자리에서 처마 모서리까지 이어진 한 줄
  const hipSc = top ? 0.72 : 0.78;
  for (const h of hips) {
    const path = lift(S, h.pts, 'h', -0.07);
    ridgeTube(dark, white, path, hipSc, { taper: (t) => 1 - 0.1 * smooth(0.6, 1, t) });
    // 용두: 추녀마루 끝에서 바깥 대각선으로 내민다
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
        const a = h.pts[Math.min(h.pts.length - 1, i + 1)], b = h.pts[Math.max(0, i - 1)];
        const pa = S.P(a[0], a[1], 'h', V(), 0), pb = S.P(b[0], b[1], 'h', V(), 0);
        const dir = pa.sub(pb);
        const pos = S.P(p[0], p[1], 'h', V(), 0);
        const yw = Math.atan2(h.sx, h.sz);
        const pitch = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * h.sx * h.sx;
        jabs.push(new THREE.Matrix4().compose(V(pos.x, pos.y + 0.52 * hipSc / 0.72 * 0.95, pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yw, 0, 'YXZ')), V(1.0, 1.0, 1.0)));
        void pitch;
      }
    }
  }

  // 합각 벽 둘레: 풍판(박공 널)과 벽 밑 마감 기와 줄, 합각 틀 목재
  if (S.hasGable) {
    for (const sx of [-1, 1]) {
      const n = Math.max(8, Math.ceil((2 * S.zp) / 0.3));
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
      sweep(dark, base, dome(0, -0.04, 0.2, 8, 0.8), (i, t, k) => [DARK_C[0], DARK_C[1], DARK_C[2]], { caps: true });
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

  const add = (mesh, mat, cast = true) => {
    const g = mesh.toGeometry();
    if (!g) return;
    const me = new THREE.Mesh(g, mat);
    me.castShadow = cast; me.receiveShadow = true;
    group.add(me);
  };
  add(dark, M.vcolDouble ?? M.vcol);
  add(white, M.yangseong);
  add(wood, M.woodBeam);
  mk(chiduGeo(), chidu, M.vcol);
  mk(yongduGeo(), yongdu, M.vcol);
  mk(japsangGeo(), jabs, M.vcol);
  group.userData.counts = { chidu: chidu.length, yongdu: yongdu.length, jab: jabs.length };
  return group;
}
