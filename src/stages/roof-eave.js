// 처마 밑 부재. 서까래(둥근 단면)·선자서까래(모서리 부채꼴)·부연(네모 단면)·추녀·사래·평고대라는 뜻
// 서까래는 곡면 아래로 일정한 깊이를 두고 따라가고, 끝에 단청 마구리 원판이 붙는다
import * as THREE from 'three/webgpu';
import { Mesh3, rrect, sweep, rgb, hash2, setBasis, chunkedLod, tieredLod } from './roof-util.js';
import { maguriModelLods } from '../library/architecture/eave-maguri.js';
import { saraeHeadLods, chunyeoHeadLods } from '../library/architecture/sarae-head.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 기와 바탕 면(T) 기준 깊이. 맨 위 기와 밑동 T, 부연 중심 T-0.17, 개판 윗면 T-0.24, 서까래 중심 T-0.37 이라는 뜻
export const DEPTH = { buyeon: 0.17, rafter: 0.37, hip: 0.5, sarae: 0.2 };
const R_RAF = 0.095;   // 서까래 반지름
const B_W = 0.14;      // 부연 한 변
const TIP_IN = 0.62;   // 서까래 끝이 처마선에서 안쪽으로 물러선 거리(그만큼 부연이 더 나온다는 뜻)

/** 서까래 한 줄: 길이 1(z -0.5~0.5), 뿌리 쪽이 어둡고 끝이 밝다는 뜻. simple 이면 멀리서 보는 네모 막대 */
function rafterGeo(simple = false, red = false) {
  const m = new Mesh3();
  const n = simple ? 4 : 12;
  // 뇌록 녹색. 붉게 칠한 서까래는 몸통을 아예 붉게 따로 만든다는 뜻 (예전엔 인스턴스 색을 4배 곱해서 끝 원판이 형광으로 번쩍였다)
  const white = red ? [0.2, 0.025, 0.02] : [0.03, 0.115, 0.085];
  const rings = [];
  for (const [z, k] of [[-0.5, 0.35], [0.5, 1]]) {
    const ring = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (simple ? Math.PI / 4 : 0);
      ring.push(m.v(Math.cos(a) * R_RAF, Math.sin(a) * R_RAF, z, white, k * (0.75 + 0.25 * (0.5 + 0.5 * Math.sin(a)))));
    }
    rings.push(ring);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.tri(rings[0][i], rings[0][j], rings[1][i]);
    m.tri(rings[0][j], rings[1][j], rings[1][i]);
  }
  return m.toGeometry();
}

/**
 * 서까래 끝 마구리: 붉은 원판 위에 연꽃잎이 도드라진 모양이라는 뜻. +z 가 바깥.
 * 근경(simple 아님)은 바깥 테두리를 18각으로 둥글게 하고, 꽃잎 여덟 장은 뾰족한 잎 윤곽을 한 장씩 돌기로 세운다
 */
function maguriGeo(simple = false) {
  const m = new Mesh3();
  const fan = (r, z, c, n, k = 1) => {
    const ctr = m.v(0, 0, z, c, k);
    const ids = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ids.push(m.v(Math.cos(a) * r, Math.sin(a) * r, z, c, k)); }
    for (let i = 0; i < n; i++) m.tri(ctr, ids[i], ids[(i + 1) % n]);
  };
  const red = rgb(0x9a3a26), pale = rgb(0xdcc3a0), mid = rgb(0xb8532f), dk = rgb(0x6c261a);
  if (simple) { fan(R_RAF + 0.004, 0.012, red, 6); return m.toGeometry(); }
  const NR = 18;
  fan(R_RAF + 0.004, 0.012, red, NR);
  // 테두리 안쪽에 낮게 솟은 고리를 한 겹 더 둔다 (원판 가장자리가 두툼해 보인다는 뜻)
  const rim = (r0, r1, z0, z1, c, k) => {
    const A = [], B = [];
    for (let i = 0; i < NR; i++) { const a = (i / NR) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a); A.push(m.v(ca * r0, sa * r0, z0, c, k)); B.push(m.v(ca * r1, sa * r1, z1, c, k)); }
    for (let i = 0; i < NR; i++) { const j = (i + 1) % NR; m.quad(A[i], A[j], B[i], B[j]); }
  };
  rim(R_RAF + 0.004, R_RAF - 0.006, 0.012, 0.02, mid, 0.9);
  fan(0.066, 0.02, pale, NR);
  // 연꽃잎: 가운데에서 바깥으로 뻗는 뾰족한 잎. 꼭짓점 다섯 개 윤곽에 능선이 솟는다
  const PET = 8;
  for (let i = 0; i < PET; i++) {
    const a = ((i + 0.5) / PET) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const at = (r, w, z, c, k = 1) => m.v(ca * r - sa * w, sa * r + ca * w, z, c, k);
    const base = at(0.022, 0, 0.022, mid, 0.8);
    const l0 = at(0.036, -0.016, 0.026, mid), r0 = at(0.036, 0.016, 0.026, mid);
    const l1 = at(0.054, -0.012, 0.028, mid, 1.1), r1 = at(0.054, 0.012, 0.028, mid, 1.1);
    const tip = at(0.074, 0, 0.03, mid, 1.2);
    const ridge = at(0.05, 0, 0.034, mid, 1.25);       // 잎맥 능선
    m.tri(base, l0, r0);
    m.tri(l0, l1, ridge); m.tri(l0, ridge, base); m.tri(r0, ridge, r1); m.tri(r0, base, ridge);
    m.tri(l1, tip, ridge); m.tri(r1, ridge, tip);
  }
  fan(0.02, 0.028, dk, 8);
  return m.toGeometry();
}

/** 두 지오메트리를 행렬로 옮겨 하나로 합친다는 뜻 (그리기 호출을 줄이려고 서까래+마구리, 부연+끝판을 묶는다) */
function merged(list) {
  const m = new Mesh3();
  for (const [geo, z] of list) m.addGeo(geo, new THREE.Matrix4().makeTranslation(0, 0, z));
  return m.toGeometry();
}

/** 부연: 네모 단면의 짧은 막대. 길이 1, 뿌리 쪽이 어둡다는 뜻 */
function buyeonGeo(simple = false) {
  const m = new Mesh3();
  const prof = simple ? rrect(0, -B_W / 2, B_W, B_W, 0.0, 1) : rrect(0, -B_W / 2, B_W, B_W, 0.018, 1);
  const path = [V(0, 0, -0.5), V(0, 0, 0.5)];
  sweep(m, path, prof, (i) => { const k = [0.4, 1][i]; return [0.035 * k + 0.01, 0.13 * k + 0.02, 0.1 * k + 0.015]; }, { caps: false });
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
  const raf = [], rafRed = [], buy = [];
  const rafEnd = [], buyEnd = [];   // 블렌더 마구리 판은 서까래 몸통과 따로(길이 배율 1) 끝에 세운다는 뜻
  const addRafter = (a, b, hRaf, key) => {
    const arr = new Float32Array(16);
    const { dir, x: bx, y: by } = beamMat(arr, 0, a, b, 0.0, 1, 1);
    const h = hash2(key, 3, seed);
    // 서까래 색: 녹색 바탕에 밝기만 조금씩 달라지고 가끔 붉게 칠한 것이 섞인다는 뜻 (인스턴스 색 곱)
    const f = 0.85 + 0.3 * hRaf;
    const red = h > 0.86;
    const rcol = red ? [f, f, f] : [f, f * (h > 0.43 ? 1.12 : 0.95), f];
    (red ? rafRed : raf).push({ mat: arr, col: rcol, x: _m.x, y: _m.y, z: _m.z });
    const end = new Float32Array(16);
    setBasis(end, 0, bx, by, dir, b, 1, 1, 1);
    rafEnd.push({ mat: end, col: rcol, x: b.x, y: b.y, z: b.z });
    return { dir };
  };
  const addBuyeon = (a, b, key) => {
    // a→b 는 서까래 중심선. 그 위로 한 단 올려 서까래 끝에서 더 나오게 한다는 뜻
    const dir = b.clone().sub(a).normalize();
    const lift = DEPTH.rafter - DEPTH.buyeon;
    const p1 = b.clone().addScaledVector(dir, TIP_IN - 0.02).add(V(0, lift, 0));
    // 부연은 서까래의 바깥 1.2m 만큼에서 시작한다는 뜻
    const start = p1.clone().addScaledVector(dir, -(1.2 + TIP_IN));
    const arr = new Float32Array(16);
    const { dir: bd, x: bxx, y: byy } = beamMat(arr, 0, start, p1, 0, 1, 1);
    const k = 0.85 + 0.3 * hash2(key, 5, seed);
    buy.push({ mat: arr, col: [k, k, k], x: p1.x, y: p1.y, z: p1.z });
    const end = new Float32Array(16);
    setBasis(end, 0, bxx, byy, bd, p1, 1, 1, 1);
    buyEnd.push({ mat: end, col: [k, k, k], x: p1.x, y: p1.y, z: p1.z });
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

  // 서까래 줄은 가까이서만 둥근 단면, 멀면 네모 막대로 줄인다는 뜻 (끝 원판·끝판은 같은 지오메트리에 붙여 그리기 호출을 줄인다)
  const lv = (near, far) => [{ geo: near, dist: 0 }, { geo: far, dist: 40 }];
  const rafFull = (simple, red = false) => merged([[rafterGeo(simple, red), 0], [maguriGeo(simple), 0.5]]);
  const buyFull = (simple) => merged([[buyeonGeo(simple), 0], [buyeonTipGeo(), 0.5]]);
  // 블렌더 마구리 모델이 읽혔으면 몸통은 끝판 없이 그리고, 끝판(연화문 · 머리초)은 따로 8m 안 상세 · 40m 안 중간 · 그 밖 단순 판으로 그린다는 뜻. 안 읽혔으면(?maguri=old 포함) 옛 방식 그대로
  const bm = maguriModelLods(M.textures);
  if (bm) {
    const bodyOnly = (simple, red = false) => rafterGeo(simple, red);
    group.add(chunkedLod(raf, lv(bodyOnly(false), bodyOnly(true)), M.vcol, { chunk: 40 }));
    if (rafRed.length) group.add(chunkedLod(rafRed, lv(bodyOnly(false, true), bodyOnly(true, true)), M.vcol, { chunk: 40 }));
    group.add(chunkedLod(buy, lv(buyeonGeo(false), buyeonGeo(true)), M.vcol, { chunk: 40 }));
    // 끝판은 잘게 나눈 칸(10m)마다 상세·중간, 멀면 큰 칸(40m) 하나가 단순 판을 한꺼번에 그린다는 뜻 (그리기 호출을 옛 수준으로 묶는다)
    group.add(tieredLod(rafEnd, bm.raf, maguriGeo(true), M.vcol, { coarse: 40, fine: bm.chunk, farDist: bm.simpleDist + 5 }));
    group.add(tieredLod(buyEnd, bm.buy, buyeonTipGeo(), M.vcol, { coarse: 40, fine: bm.chunk, farDist: bm.simpleDist + 5 }));
  } else {
    group.add(chunkedLod(raf, lv(rafFull(false), rafFull(true)), M.vcol, { chunk: 40 }));
    if (rafRed.length) group.add(chunkedLod(rafRed, lv(rafFull(false, true), rafFull(true, true)), M.vcol, { chunk: 40 }));
    group.add(chunkedLod(buy, lv(buyFull(false), buyFull(true)), M.vcol, { chunk: 40 }));
  }

  // 추녀(모서리 대각 큰 보)와 그 위 사래, 처마선을 따라 도는 평고대
  const wood = new Mesh3(), dark = new Mesh3();
  const sarae = saraeHeadLods(M.textures), saraeHeads = [];
  const chunyeo = chunyeoHeadLods(M.textures), chunyeoHeads = [];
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
      for (let i = 0; i <= n; i++) pts.push(crease(t0 + (-0.3 - t0) * (i / n), -DEPTH.hip)(sx, sz));   // 추녀 끝도 용두 밑까지만 내민다는 뜻
      // 추녀: 위가 약간 좁은 큰 네모 보
      sweep(wood, pts, rrect(0, -0.17, 0.34, 0.34, 0.04, 2), [1, 1, 1], { caps: true });
      if (chunyeo) {   // 추녀 끝도 민판 대신 블렌더 마구리(테 · 띠 · 연화 원판)를 씌운다는 뜻
        const cTip = pts[pts.length - 1], cDir = cTip.clone().sub(pts[pts.length - 2]).normalize();
        const cX = V().crossVectors(V(0, 1, 0), cDir).normalize(), cY = V().crossVectors(cDir, cX).normalize();
        const arr = new Float32Array(16);
        setBasis(arr, 0, cX, cY, cDir, cTip, 1, 1, 1);
        chunyeoHeads.push({ mat: arr, col: [1, 1, 1], x: cTip.x, y: cTip.y, z: cTip.z });
      }
      const t1 = 2.0;
      for (let i = 0; i <= 10; i++) pts2.push(crease(t1 + (-0.2 - t1) * (i / 10), -DEPTH.sarae)(sx, sz));   // 사래는 용두 밑에서 끝난다는 뜻 (앞으로 삐져나와 빨간 네모 입처럼 보이던 것을 줄였다)
      sweep(wood, pts2, rrect(0, -0.09, 0.22, 0.18, 0.03, 2), [1, 1, 1], { caps: false });
      // 사래 머리: 끝을 막는 붉은 마구리 판에 청록 띠가 겹겹이 두른다는 뜻
      const tip = pts2[pts2.length - 1], pre = pts2[pts2.length - 2];
      const dir = tip.clone().sub(pre).normalize();
      const up = V(0, 1, 0);
      const X = V().crossVectors(up, dir).normalize(), Y = V().crossVectors(dir, X).normalize();
      const plate = (w, h, z, c) => {
        const a = [[-w, -h], [w, -h], [-w, h], [w, h]].map(([px, py]) => dark.v(tip.x + X.x * px + Y.x * py + dir.x * z, tip.y + X.y * px + Y.y * py + dir.y * z, tip.z + X.z * px + Y.z * py + dir.z * z, c));
        dark.tri(a[0], a[1], a[2]); dark.tri(a[1], a[3], a[2]);
      };
      const cube = (w, h, z0, z1, c) => {   // 막대 몸통 한 칸 (네 옆면)
        const ring = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([px, py]) => [0, 1].map((k) => { const z = k ? z1 : z0; return dark.v(tip.x + X.x * px + Y.x * py + dir.x * z, tip.y + X.y * px + Y.y * py + dir.y * z, tip.z + X.z * px + Y.z * py + dir.z * z, c); }));
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; dark.tri(ring[i][0], ring[j][0], ring[i][1]); dark.tri(ring[j][0], ring[j][1], ring[i][1]); }
      };
      if (sarae) {   // 블렌더 사래 머리가 읽혔으면 판 쌓기 대신 그것을 세운다는 뜻
        const arr = new Float32Array(16);
        setBasis(arr, 0, X, Y, dir, tip, 1, 1, 1);
        saraeHeads.push({ mat: arr, col: [1, 1, 1], x: tip.x, y: tip.y, z: tip.z });
      } else {
        cube(0.115, 0.095, -0.2, 0.0, rgb(0x7a2a1e));
        plate(0.115, 0.095, 0.0, rgb(0x4d1a12));
        plate(0.1, 0.08, 0.006, rgb(0x2f7d68));
        plate(0.07, 0.055, 0.012, rgb(0xb9d8c6));
        plate(0.038, 0.03, 0.018, rgb(0xa8402a));
      }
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
    sweep(dark, rimPts(true, s), rrect(0, -0.07, 0.1, 0.14, 0.02, 2), [0.11, 0.028, 0.018], { caps: true });
    sweep(dark, rimPts(false, s), rrect(0, -0.07, 0.1, 0.14, 0.02, 2), [0.11, 0.028, 0.018], { caps: true });
  }
  if (sarae && saraeHeads.length) group.add(chunkedLod(saraeHeads, sarae, M.vcol, { chunk: 12 }));
  if (chunyeo && chunyeoHeads.length) group.add(chunkedLod(chunyeoHeads, chunyeo, M.vcol, { chunk: 12 }));
  const add = (mesh, mat) => {
    const g = mesh.toGeometry();
    if (!g) return;
    const me = new THREE.Mesh(g, mat);
    me.castShadow = false; me.receiveShadow = true;
    group.add(me);
  };
  add(wood, M.woodBeam);
  add(dark, M.vcol);
  group.userData.counts = { rafters: raf.length + rafRed.length, buyeon: buy.length };
  return group;
}
