// 처마 밑 부재. 서까래(둥근 단면)·선자서까래(모서리 부채꼴)·부연(네모 단면)·추녀·사래·평고대라는 뜻
// 서까래는 곡면 아래로 일정한 깊이를 두고 따라가고, 끝에 단청 마구리 원판이 붙는다
import * as THREE from 'three/webgpu';
import { Mesh3, rrect, sweep, rgb, hash2, setBasis, clamp } from './roof-util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 기와 바탕 면(T) 기준 깊이. 맨 위 기와 밑동 T, 부연 중심 T-0.17, 개판 윗면 T-0.24, 서까래 중심 T-0.37 이라는 뜻
export const DEPTH = { buyeon: 0.17, rafter: 0.37, hip: 0.5, sarae: 0.2 };
const R_RAF = 0.095;   // 서까래 반지름
const B_W = 0.14;      // 부연 한 변
const TIP_IN = 0.62;   // 서까래 끝이 처마선에서 안쪽으로 물러선 거리(그만큼 부연이 더 나온다는 뜻)

/** 서까래 한 줄: 길이 1(z -0.5~0.5), 뿌리 쪽이 어둡고 끝이 밝다는 뜻 */
function rafterGeo() {
  const m = new Mesh3();
  const n = 8;
  const white = [1, 1, 1];
  const rings = [];
  for (const [z, k] of [[-0.5, 0.35], [-0.2, 0.7], [0.5, 1]]) {
    const ring = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      ring.push(m.v(Math.cos(a) * R_RAF, Math.sin(a) * R_RAF, z, white, k * (0.75 + 0.25 * (0.5 + 0.5 * Math.sin(a)))));
    }
    rings.push(ring);
  }
  for (let r = 0; r < 2; r++) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.tri(rings[r][i], rings[r + 1][i], rings[r][j]);
    m.tri(rings[r][j], rings[r + 1][i], rings[r + 1][j]);
  }
  return m.toGeometry();
}

/** 서까래 끝 마구리: 붉은 원판 안에 연꽃 꽃잎이 도드라진 모양이라는 뜻. +z 가 바깥 */
function maguriGeo() {
  const m = new Mesh3();
  const disc = (r, z, c, n = 12) => {
    const ctr = m.v(0, 0, z, c);
    const ids = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ids.push(m.v(Math.cos(a) * r, Math.sin(a) * r, z, c)); }
    for (let i = 0; i < n; i++) m.tri(ctr, ids[i], ids[(i + 1) % n]);
  };
  const wall = (r, z0, z1, c, n = 12) => {
    const A = [], B = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; A.push(m.v(Math.cos(a) * r, Math.sin(a) * r, z0, c, 0.6)); B.push(m.v(Math.cos(a) * r, Math.sin(a) * r, z1, c)); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.tri(A[i], A[j], B[i]); m.tri(A[j], B[j], B[i]); }
  };
  const red = rgb(0x9a3a26), pale = rgb(0xdcc3a0), mid = rgb(0xb8532f), dk = rgb(0x6c261a);
  wall(R_RAF + 0.004, 0, 0.012, dk);
  disc(R_RAF + 0.004, 0.012, red);
  wall(0.066, 0.012, 0.02, pale);
  disc(0.066, 0.02, pale);
  // 꽃잎 여섯 장: 붉은 꽃잎이 흰 바탕 위로 솟는다
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, cx = Math.cos(a) * 0.036, cy = Math.sin(a) * 0.036;
    const c = m.v(cx, cy, 0.03, mid);
    const ids = [];
    for (let j = 0; j < 6; j++) { const b = (j / 6) * Math.PI * 2; ids.push(m.v(cx + Math.cos(b) * 0.019, cy + Math.sin(b) * 0.019, 0.02, mid)); }
    for (let j = 0; j < 6; j++) m.tri(c, ids[j], ids[(j + 1) % 6]);
  }
  disc(0.018, 0.026, dk, 8);
  return m.toGeometry();
}

/** 부연: 네모 단면의 짧은 막대. 길이 1, 뿌리 쪽이 어둡다는 뜻 */
function buyeonGeo() {
  const m = new Mesh3();
  const prof = rrect(0, -B_W / 2, B_W, B_W, 0.018, 2);
  const path = [V(0, 0, -0.5), V(0, 0, -0.1), V(0, 0, 0.5)];
  sweep(m, path, prof, (i) => { const k = [0.4, 0.75, 1][i]; return [0.2 * k + 0.05, 0.42 * k + 0.05, 0.36 * k + 0.05]; }, { caps: false });
  return m.toGeometry();
}

/** 부연 끝 마구리: 청록 바탕 네모에 연한 머리초와 붉은 사선이 있다는 뜻. +z 가 바깥 */
function buyeonTipGeo() {
  const m = new Mesh3();
  const h = B_W / 2;
  const quad = (x0, y0, x1, y1, z, c, k = 1) => {
    const a = m.v(x0, y0, z, c, k), b = m.v(x1, y0, z, c, k), cc = m.v(x0, y1, z, c, k), d = m.v(x1, y1, z, c, k);
    m.tri(a, b, cc); m.tri(b, d, cc);
  };
  const teal = rgb(0x3e8a74), mint = rgb(0xa9d6bf), red = rgb(0xa8402a), dk = rgb(0x1d4a3e);
  quad(-h, -h, h, h, 0.0, dk);
  quad(-h + 0.01, -h + 0.01, h - 0.01, h - 0.01, 0.008, teal);
  quad(-h + 0.028, -h + 0.028, h - 0.028, h - 0.028, 0.014, mint);
  quad(-h + 0.05, -h + 0.05, h - 0.05, h - 0.05, 0.02, teal);
  // 붉은 사선 한 줄
  const a = m.v(-h + 0.02, -h + 0.07, 0.024, red), b = m.v(-h + 0.07, -h + 0.02, 0.024, red), c = m.v(h - 0.02, h - 0.07, 0.024, red), d = m.v(h - 0.07, h - 0.02, 0.024, red);
  m.tri(a, b, c); m.tri(b, d, c);
  return m.toGeometry();
}

const _t = V(), _x = V(), _y = V(), _z = V(), _m = V();
const UPW = V(0, 1, 0);

/** 두 점 사이를 잇는 막대의 행렬을 arr 의 i 번째 자리에 쓴다는 뜻 (길이는 z 크기로 늘린다) */
function beamMat(arr, i, a, b, ext = 0, sx = 1, sy = 1, up = UPW) {
  _z.copy(b).sub(a);
  const len = _z.length();
  _z.normalize();
  _x.crossVectors(up, _z);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _y.crossVectors(_z, _x);
  _m.copy(a).add(b).multiplyScalar(0.5).addScaledVector(_z, ext / 2);
  setBasis(arr, i, _x, _y, _z, _m, sx, sy, len + ext);
  return { len, dir: _z.clone(), x: _x.clone(), y: _y.clone() };
}

/**
 * 처마 밑 부재를 모두 만든다는 뜻.
 *  - hw·hd 기둥 열 반폭·반깊이, reach 공포 바깥 끝, seatZ 앞 처마도리의 z (이 위에 서까래가 앉는다)
 *  - sp 서까래 간격. 서까래 줄은 면마다 평행으로, 모서리는 도리 모서리에서 부채꼴로 펼친다
 */
export function buildEave(S, M, { hw, hd, ovh, reach, seed = 1, sp = 0.3 }) {
  const group = new THREE.Group();
  group.name = 'eave';
  const raf = [], rafC = [], mag = [], magC = [], buy = [], buyC = [], buyTip = [], buyTipC = [];
  const addRafter = (a, b, hRaf, key) => {
    const arr = new Float32Array(16);
    const { dir, x, y } = beamMat(arr, 0, a, b, 0.0, 1, 1);
    raf.push(arr);
    const h = hash2(key, 3, seed);
    // 서까래 색: 녹색 두 톤이 번갈고 가끔 붉은 것 (단청 뇌록)
    const pick = h > 0.86 ? [0.55, 0.22, 0.17] : h > 0.43 ? [0.2, 0.46, 0.38] : [0.15, 0.36, 0.3];
    rafC.push(pick[0] * (0.85 + 0.3 * hRaf), pick[1] * (0.85 + 0.3 * hRaf), pick[2] * (0.85 + 0.3 * hRaf));
    // 끝 마구리
    const ar = new Float32Array(16);
    setBasis(ar, 0, x, y, dir, _m.copy(b).addScaledVector(dir, 0.0));
    mag.push(ar);
    const kk = 0.85 + 0.3 * hash2(key, 9, seed);
    magC.push(kk, kk * 0.97, kk * 0.95);
    return { dir };
  };
  const addBuyeon = (a, b, key) => {
    // a→b 는 서까래 중심선. 그 위로 한 단 올려 서까래 끝에서 더 나오게 한다는 뜻
    const dir = b.clone().sub(a).normalize();
    const up = V(0, 1, 0);
    const lift = DEPTH.rafter - DEPTH.buyeon;
    const p0 = a.clone().addScaledVector(dir, -0.0).add(V(0, lift, 0));
    const p1 = b.clone().addScaledVector(dir, TIP_IN - 0.02).add(V(0, lift, 0));
    // 부연은 서까래의 바깥 1.1m 만큼에서 시작한다는 뜻
    const start = p1.clone().addScaledVector(dir, -(1.2 + TIP_IN));
    const arr = new Float32Array(16);
    const { dir: d, x, y } = beamMat(arr, 0, start, p1, 0, 1, 1);
    buy.push(arr);
    const h = hash2(key, 5, seed);
    const k = 0.85 + 0.3 * h;
    buyC.push(k, k, k);
    const at = new Float32Array(16);
    setBasis(at, 0, x, y, d, _m.copy(p1));
    buyTip.push(at);
    const kc = 0.85 + 0.3 * hash2(key, 6, seed);
    buyTipC.push(kc, kc, kc);
  };

  // 평행 서까래: 앞뒤 면(x 방향 줄)과 옆 면(z 방향 줄)
  const zD = hd + reach - 0.5, xD = hw + reach - 0.5;
  const tmpA = V(), tmpB = V();
  const rafterAt = (x, z, mode, ox, oz, key, tipDist = TIP_IN) => {
    // 뿌리는 도리 위, 끝은 처마선에서 TIP_IN 만큼 안쪽에 둔다
    const rootT = ox ? xD - 0.35 : zD - 0.35;
    const tipT = (ox ? S.ex : S.ez) - tipDist;
    const g = (t) => (ox ? [t * ox, z] : [x, t * oz]);
    const [ax, az] = g(rootT), [bx, bz] = g(tipT);
    const a = S.P(ax, az, mode, V(), -DEPTH.rafter), b = S.P(bx, bz, mode, V(), -DEPTH.rafter);
    addRafter(a, b, hash2(key, 1, seed), key);
    addBuyeon(a, b, key);
  };
  let key = 0;
  const nF = Math.floor(hw / sp);
  for (const sz of [1, -1]) for (let k = -nF; k <= nF; k++) rafterAt(k * sp, sz, 'f', 0, sz, key++);
  const nS = Math.floor(hd / sp);
  for (const sx of [1, -1]) for (let k = -nS; k <= nS; k++) rafterAt(sx, k * sp, 'h', sx, 0, key++);

  // 선자서까래: 모서리 기둥 위에서 부채꼴로 펼쳐 처마 모서리까지 이어진다는 뜻
  const nFan = Math.max(0, Math.floor((S.ex - 0.97 - hw) / sp));
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      for (let j = 1; j <= nFan; j++) {
        const f = j / nFan;
        // 앞면 부채: 끝은 처마선(z=ez-TIP_IN) 위 x = hw + j*sp, 뿌리는 도리 위 모서리 근처에서 조금씩 벌어진다
        const xe = hw + j * sp;
        const a = S.P(sx * (hw + 0.55 * f), sz * (zD - 0.35), 'f', V(), -DEPTH.rafter);
        const b = S.P(sx * xe, sz * (S.ez - TIP_IN), 'f', V(), -DEPTH.rafter);
        addRafter(a, b, hash2(key, 1, seed), key); addBuyeon(a, b, key); key++;
        // 옆면 부채: 앞면 부채를 x↔z 로 바꾼 모양
        const ze = hd + j * sp;
        const a2 = S.P(sx * (xD - 0.35), sz * (hd + 0.55 * f), 'h', V(), -DEPTH.rafter);
        const b2 = S.P(sx * (S.ex - TIP_IN), sz * ze, 'h', V(), -DEPTH.rafter);
        addRafter(a2, b2, hash2(key, 1, seed), key); addBuyeon(a2, b2, key); key++;
      }
    }
  }

  const mkI = (geo, list, colors, mat, cast = true) => {
    if (!list.length) return;
    const n = list.length, mats = new Float32Array(n * 16);
    list.forEach((a, i) => mats.set(a, i * 16));
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(colors), 3);
    im.count = n; im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false;
    group.add(im);
  };
  mkI(rafterGeo(), raf, rafC, M.vcol);
  mkI(maguriGeo(), mag, magC, M.vcol, false);
  mkI(buyeonGeo(), buy, buyC, M.vcol);
  mkI(buyeonTipGeo(), buyTip, buyTipC, M.vcol, false);

  // 추녀(모서리 대각 큰 보)와 그 위 사래, 처마선을 따라 도는 평고대
  const wood = new Mesh3(), dark = new Mesh3();
  const crease = (t, dy) => { // 처마 모서리에서 t 만큼 안쪽 대각선 위 점. t 가 음수면 모서리 밖으로 나간 꼬리
    return (sx, sz) => {
      const p = S.P(sx * (S.ex - t), sz * (S.ez - t), 'h', V(), dy);
      if (t < 0) p.y += 0.5 * (t / 0.6) * (t / 0.6) * (-Math.min(0, t)) / 0.6 + 0.0;
      if (t < 0) { p.x += sx * -t * 0.5; p.z += sz * -t * 0.5; }
      return p;
    };
  };
  const t0 = Math.max(1.4, ovh - reach + 0.5 + 0.4);
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      const pts = [], pts2 = [];
      const n = 16;
      for (let i = 0; i <= n; i++) pts.push(crease(t0 + (-0.6 - t0) * (i / n), -DEPTH.hip)(sx, sz));
      // 추녀: 위가 약간 좁은 큰 네모 보
      sweep(wood, pts, rrect(0, -0.17, 0.34, 0.34, 0.04, 2), [1, 1, 1], { caps: true });
      const t1 = 2.0;
      for (let i = 0; i <= 10; i++) pts2.push(crease(t1 + (-0.7 - t1) * (i / 10), -DEPTH.sarae)(sx, sz));
      sweep(wood, pts2, rrect(0, -0.09, 0.22, 0.18, 0.03, 2), [1, 1, 1], { caps: true });
    }
  }
  // 평고대: 처마 끝 기와 밑을 받치는 긴 널
  const rimPts = (front, s) => {
    const n = Math.ceil((front ? S.ex : S.ez) * 2 / 0.3), out = [];
    const half = (front ? S.ex : S.ez) - 0.2;
    for (let i = 0; i <= n; i++) {
      const c = -half + (2 * half * i) / n;
      out.push(front ? S.P(c, s * S.ez, 'f', V(), -0.1) : S.P(s * S.ex, c, 'h', V(), -0.1));
    }
    return out;
  };
  for (const s of [1, -1]) {
    sweep(dark, rimPts(true, s), rrect(0, -0.07, 0.1, 0.14, 0.02, 2), [0.5, 0.2, 0.12], { caps: true });
    sweep(dark, rimPts(false, s), rrect(0, -0.07, 0.1, 0.14, 0.02, 2), [0.5, 0.2, 0.12], { caps: true });
  }
  const add = (mesh, mat) => {
    const g = mesh.toGeometry();
    if (!g) return;
    const me = new THREE.Mesh(g, mat);
    me.castShadow = true; me.receiveShadow = true;
    group.add(me);
  };
  add(wood, M.woodBeam);
  add(dark, M.vcol);
  group.userData.counts = { rafters: raf.length, buyeon: buy.length };
  return group;
}
