// 기와 줄. 암키와(납작하게 눕고 겹침)와 수키와(반원통 골)를 곡면 위에 실제 형태로 깐다는 뜻
// 한 쌍(암키와 한 장 + 오른쪽 이음 수키와)을 인스턴스 하나로 두고, 곡면 법선·경사에 맞춰 눕힌다
// 가까우면 상세 쌍, 멀면 단순 쌍, 더 멀면 인스턴스를 빼고 밑 바탕 면(노멀 요철)만 남긴다는 뜻
import * as THREE from 'three/webgpu';
import { Mesh3, rgb, hash2, vnoise2, setBasis, chunkedLod, tieredLod } from './roof-util.js';
import { roofClay, roofTileTextured } from './roof-mat.js';
import { maksePairLods } from '../library/architecture/roof-makse.js';

export const PW = 0.34;      // 암키와 한 장 폭 (수키와 줄 간격)
export const TL = 0.28;      // 한 줄이 비치는 길이
const R_SU = 0.092;          // 수키와 반지름

const V = () => new THREE.Vector3();

// 구운 기와 텍스처(한 쌍 uv 0~1) 좌표. u 는 수키와 마루(0)에서 옆구리(0.335)·암키와 골 가운데(0.5)·다음 마루(1)까지, v 는 용마루 쪽 0 에서 처마 끝 1 이라는 뜻
const U_SU = 0.335;
/** 마루에서 왼쪽으로 d(m) 떨어진 암키와·수키와 위 점의 텍스처 u. 수키와 반지름 r, 한 쌍 폭 w */
function uTex(d, w = PW, r = R_SU) {
  if (d <= 0) return 1 - Math.min(1, -d / r) * U_SU;                          // 마루 오른쪽 옆구리
  if (d <= r) return (d / r) * U_SU;                                          // 마루 왼쪽 옆구리
  const flat = w - 2 * r;                                                     // 두 수키와 사이 암키와 골
  if (d <= r + flat) return U_SU + ((d - r) / flat) * (1 - 2 * U_SU);
  return 1 - U_SU + ((d - r - flat) / r) * U_SU;                              // 이웃 수키와 밑으로 들어간 쪽
}
const vTex = (z, L = TL) => Math.min(1, Math.max(0, (z + L / 2) / L));

/** 기와 한 쌍. 원점은 암키와 가운데, +z 가 처마 쪽, +x 쪽 가장자리에 수키와가 얹힌다는 뜻 */
export function tilePairGeo(detail = 2) {
  const m = new Mesh3();
  const w = PW, L = TL, tilt = 0.03;
  const yAt = (z) => tilt * ((z + L / 2) / L);       // 처마 쪽 끝이 들려서 윗줄 아래에 깔린다는 뜻
  const white = [1, 1, 1];

  // 암키와: 가장자리가 살짝 올라온 얕은 홈통. 윗끝은 다음 줄에 덮여 어둡다
  const segX = detail >= 2 ? 4 : 1, cd = 0.034, t = 0.02;
  const zs = [-L / 2 - 0.05, L / 2];
  const idx = [];
  for (let zi = 0; zi < zs.length; zi++) {
    const row = [];
    for (let i = 0; i <= segX; i++) {
      const u = -1 + (2 * i) / segX;
      const x = (u * (w - 0.012)) / 2;
      const y = cd * u * u + yAt(zs[zi]) + 0.01;
      const ao = (zi === 0 ? 0.4 : 0.85) * (0.62 + 0.38 * (1 - Math.abs(u)));   // 수키와 옆 골은 어둡다는 뜻
      row.push(m.v(x, y, zs[zi], white, ao, [uTex(w / 2 - x), vTex(zs[zi])]));
    }
    idx.push(row);
  }
  for (let zi = 0; zi < zs.length - 1; zi++) for (let i = 0; i < segX; i++) m.tri(idx[zi][i], idx[zi + 1][i], idx[zi][i + 1]), m.tri(idx[zi][i + 1], idx[zi + 1][i], idx[zi + 1][i + 1]);
  if (detail >= 2) {
    // 처마 쪽 끝의 두께 면: 기와가 얇은 판이라는 걸 보이게 한다는 뜻
    const last = idx[idx.length - 1];
    const lip = last.map((id, i) => {
      const u = -1 + (2 * i) / segX;
      return m.v(m.pos[id * 3], m.pos[id * 3 + 1] - t, m.pos[id * 3 + 2], white, 0.55, [uTex(w / 2 - m.pos[id * 3]), 1]);
    });
    const top2 = last.map((id) => m.v(m.pos[id * 3], m.pos[id * 3 + 1], m.pos[id * 3 + 2], white, 0.95, [uTex(w / 2 - m.pos[id * 3]), 1]));
    for (let i = 0; i < segX; i++) m.tri(top2[i], lip[i], top2[i + 1]), m.tri(top2[i + 1], lip[i], lip[i + 1]);
  }

  // 수키와: 엎어 놓은 반원통. 처마 쪽이 굵고 윗끝이 가늘어 윗줄 수키와 속으로 들어간다는 뜻
  const nA = detail >= 2 ? 8 : 2;      // 수키와 끝 단면이 가까이서 각지지 않게 8조각이라는 뜻
  const zLo = L / 2 + 0.05, zHi = -L / 2 - 0.09;
  const cx = w / 2;
  const rings = [];
  for (const [z, r] of [[zHi, R_SU * 0.86], [zLo, R_SU]]) {
    const ring = [];
    for (let k = 0; k <= nA; k++) {
      const a = (k / nA) * Math.PI;                    // 오른쪽 바닥에서 왼쪽 바닥으로
      const y = Math.sin(a) * r * 1.3 + yAt(z) + 0.005;
      const sh = 0.5 + 0.5 * Math.sin(a);              // 꼭대기가 밝고 옆구리는 어둡다는 뜻
      ring.push(m.v(cx + Math.cos(a) * r, y, z, white, (z === zHi ? 0.4 : 0.55) + 0.6 * sh * (z === zHi ? 0.7 : 1), [uTex(-Math.cos(a) * r), z === zHi ? 0 : 1]));
    }
    rings.push(ring);
  }
  for (let k = 0; k < nA; k++) {
    m.tri(rings[0][k], rings[0][k + 1], rings[1][k]);
    m.tri(rings[0][k + 1], rings[1][k + 1], rings[1][k]);
  }
  if (detail >= 2) {
    // 처마 쪽 끝 마구리: 속이 빈 기와의 어두운 단면
    const ring = rings[1];
    const c = m.v(cx, yAt(zLo) + 0.005, zLo, white, 0.18);
    const ids = ring.map((id) => m.v(m.pos[id * 3], m.pos[id * 3 + 1], m.pos[id * 3 + 2], white, 0.22));
    for (let k = 0; k < nA; k++) m.tri(c, ids[k], ids[k + 1]);
  }
  return m.toGeometry();
}

/** 수막새: 수키와 끝에 붙는 둥근 문양 판. +z 가 바깥이고 연꽃무늬 고리가 솟는다는 뜻. simple 이면 멀리서 보는 원판 하나 */
export function sumaksaeGeo(simple = false) {
  const m = new Mesh3();
  const white = [1, 1, 1];
  const cy = 0.058;
  const disc = (r, z, k, n = 10) => {
    const c = m.v(0, cy, z, white, k);
    const ids = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ids.push(m.v(Math.cos(a) * r, cy + Math.sin(a) * r, z, white, k * 0.9)); }
    for (let i = 0; i < n; i++) m.tri(c, ids[i], ids[(i + 1) % n]);
  };
  const cyl = (r, z0, z1, k, n = 10) => {
    const A = [], B = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; A.push(m.v(Math.cos(a) * r, cy + Math.sin(a) * r, z0, white, k * 0.6)); B.push(m.v(Math.cos(a) * r, cy + Math.sin(a) * r, z1, white, k)); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.tri(A[i], A[j], B[i]); m.tri(A[j], B[j], B[i]); }
  };
  // 뒤쪽 수키와 몸통
  const nA = simple ? 2 : 8, len = 0.2;
  const ring = (z, r) => { const out = []; for (let k = 0; k <= nA; k++) { const a = (k / nA) * Math.PI; out.push(m.v(Math.cos(a) * r, Math.sin(a) * r * 0.92, z, white, 0.55 + 0.45 * Math.sin(a))); } return out; };
  const a0 = ring(-len, R_SU * 0.9), a1 = ring(0, R_SU);
  for (let k = 0; k < nA; k++) { m.tri(a0[k], a0[k + 1], a1[k]); m.tri(a0[k + 1], a1[k + 1], a1[k]); }
  if (simple) { disc(0.088, 0.02, 0.9, 8); return m.toGeometry(); }
  // 문양 판: 바깥 테두리(18각) → 연주문 구슬 → 솟은 고리 → 안쪽 판 → 연꽃잎 여덟 장 → 꽃술
  const N = 18;
  cyl(0.088, 0, 0.026, 0.85, N);
  disc(0.088, 0.026, 0.7, N);
  // 가장자리 구슬 띠(연주문): 작은 네모뿔 열두 개
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), r = 0.077, w = 0.0085;
    const tx = -sa * w, ty = ca * w, rx = ca * w, ry = sa * w;
    const P = (dx, dy, z, k) => m.v(ca * r + dx, cy + sa * r + dy, z, white, k);
    const b0 = P(-tx - rx, -ty - ry, 0.026, 0.8), b1 = P(tx - rx, ty - ry, 0.026, 0.8), b2 = P(tx + rx, ty + ry, 0.026, 0.8), b3 = P(-tx + rx, -ty + ry, 0.026, 0.8);
    const top = P(0, 0, 0.037, 1.15);
    m.tri(b1, b0, top); m.tri(b2, b1, top); m.tri(b3, b2, top); m.tri(b0, b3, top);
  }
  cyl(0.064, 0.026, 0.04, 1.0, N);
  disc(0.064, 0.04, 1.0, N);
  // 연꽃잎: 가운데에서 바깥으로 뻗는 뾰족한 잎 윤곽에 능선이 솟는다
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
    const at = (rr, w, z, k) => m.v(ca * rr - sa * w, cy + sa * rr + ca * w, z, white, k);
    const base = at(0.018, 0, 0.043, 0.7);
    const l0 = at(0.03, -0.014, 0.047, 0.95), r0 = at(0.03, 0.014, 0.047, 0.95);
    const l1 = at(0.047, -0.011, 0.049, 1.05), r1 = at(0.047, 0.011, 0.049, 1.05);
    const tip = at(0.06, 0, 0.05, 1.1), ridge = at(0.042, 0, 0.054, 1.2);
    m.tri(base, l0, r0);
    m.tri(l0, l1, ridge); m.tri(l0, ridge, base); m.tri(r0, ridge, r1); m.tri(r0, base, ridge);
    m.tri(l1, tip, ridge); m.tri(r1, ridge, tip);
  }
  disc(0.016, 0.056, 0.62, 8);
  cyl(0.012, 0.056, 0.066, 1.0, 8);
  disc(0.012, 0.066, 1.05, 8);
  return m.toGeometry();
}

/** 암막새: 암키와 끝에 늘어진 삼각 모양 판. 아래 가장자리가 가운데로 모여 뾰족하다는 뜻. +z 가 바깥 */
export function amaksaeGeo(simple = false) {
  const m = new Mesh3();
  const white = [1, 1, 1];
  const w = PW - 0.016, seg = simple ? 2 : 6, L = 0.22;
  const top = [[], []];
  for (let zi = 0; zi < 2; zi++) for (let i = 0; i <= seg; i++) {
    const u = -1 + (2 * i) / seg;
    top[zi].push(m.v((u * w) / 2, 0.026 * u * u + 0.012, -L + zi * L, white, zi ? 1 : 0.6));
  }
  for (let i = 0; i < seg; i++) { m.tri(top[0][i], top[1][i], top[0][i + 1]); m.tri(top[0][i + 1], top[1][i], top[1][i + 1]); }
  // 앞면: 위는 윗판 끝에 붙고 아래는 가운데가 가장 길게 늘어진 삼각 끝이다
  const face = [[], []];
  for (let i = 0; i <= seg; i++) {
    const u = -1 + (2 * i) / seg, x = (u * w) / 2;
    const y0 = 0.026 * u * u + 0.012;
    const drop = 0.075 * (1 - Math.pow(Math.abs(u), 1.5)) + 0.02;
    face[0].push(m.v(x, y0, 0, white, 0.95));
    face[1].push(m.v(x, y0 - drop, 0.006, white, 0.75 + 0.2 * (1 - Math.abs(u))));
  }
  for (let i = 0; i < seg; i++) { m.tri(face[0][i], face[1][i], face[0][i + 1]); m.tri(face[0][i + 1], face[1][i], face[1][i + 1]); }
  if (!simple) {
    // 가운데 솟은 무늬 판
    const fc = m.v(0, -0.03, 0.012, white, 1.1);
    const ring = [];
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; ring.push(m.v(Math.cos(a) * 0.045, -0.03 + Math.sin(a) * 0.018, 0.006, white, 0.8)); }
    for (let i = 0; i < 6; i++) m.tri(fc, ring[(i + 1) % 6], ring[i]);
  }
  return m.toGeometry();
}

// ---------- 곡면 위 배치 ----------
const _p = V(), _n = V(), _a = V(), _b = V(), _Z = V(), _X = V();
const _Zr = V(), _Yr = V(), _Xr = V();   // 결과용 (좌표계 계산용과 겹치면 값이 깨진다는 뜻)

/** 곡면 한 점의 기와 좌표계(위·바깥 방향)라는 뜻. outDir 은 안허리곡 이전 평면에서 바깥을 가리키는 [ox, oz] */
export function surfaceFrame(S, x, z, mode, ox, oz, e = 0.1) {
  S.P(x, z, mode, _p);
  S.N(x, z, mode, _n);
  S.P(x + ox * e, z + oz * e, mode, _a);
  S.P(x - ox * e, z - oz * e, mode, _b);
  _Z.copy(_a).sub(_b);
  _Z.addScaledVector(_n, -_Z.dot(_n)).normalize();
  _X.crossVectors(_n, _Z).normalize();
  return { p: _p, X: _X, Y: _n, Z: _Z };
}

const TILE_BASE = [0x56616d, 0x4f5a66, 0x5b6672, 0x47525e];
const _col = new THREE.Color();

/**
 * 기와 한 장의 색. 장마다 톤이 다르고, 수키와 줄(열) 하나가 같이 약간 밝거나 어둡고, 줄(행)마다도 조금 다르다는 뜻.
 * 구역 단위 해시 대신 부드러운 노이즈를 써서 멀리서 색이 네모 블록으로 갈리지 않게 한다 (변주 주기는 한두 줄 단위)
 */
function tileColor(i, j, seed, out) {
  const h = hash2(i, j, seed), h2 = hash2(i + 91, j + 17, seed);
  const lineTone = hash2(i, 5, seed + 21) - 0.5;          // 수키와 줄 하나의 톤
  const rowTone = hash2(7, j, seed + 33) - 0.5;           // 가로 한 단의 톤
  const soft = vnoise2(i * 0.42, j * 0.42, seed + 5);     // 서서히 변하는 얼룩 (블록 경계가 없다)
  _col.set(TILE_BASE[Math.floor(h2 * 4) % 4]);
  let k = 0.84 + 0.3 * h + 0.16 * lineTone + 0.1 * rowTone + 0.2 * (soft - 0.5);
  if (hash2(i, j, seed + 3) > 0.985) k *= 1.5;            // 새로 얹은 밝은 기와
  out[0] = _col.r * k; out[1] = _col.g * k; out[2] = _col.b * k;
  const moss = vnoise2(i * 0.3 + 40, j * 0.3 + 13, seed + 8);
  if (moss > 0.74) { const w = Math.min(1, (moss - 0.74) * 8); out[0] *= 1 - 0.08 * w; out[1] *= 1 + 0.05 * w; out[2] *= 1 - 0.1 * w; }   // 이끼 기운
  return out;
}

/**
 * 곡면(S) 위에 기와를 깔아 LOD 묶음(Group)으로 돌려준다는 뜻.
 * reach 는 처마에서 안쪽으로 깔 거리(평탄한 안쪽은 건물에 가려서 깔지 않는다), chunk 는 LOD 묶음 크기
 */
export function buildTiles(S, M, { seed = 1, reach = 1e9, chunk = 12, nearDist = 30, farDist = 130, ridgeGap = 0.3 } = {}) {
  const geoNear = tilePairGeo(2), geoFar = tilePairGeo(1);
  const items = [];
  const col = [0, 0, 0];
  const tmpV = V();
  const stats = { units: 0 };

  const push = (mat, c, pos) => { items.push({ mat, col: [c[0], c[1], c[2]], x: pos.x, y: pos.y, z: pos.z }); };

  // 한 면(kind)의 한 부호(s)에 줄을 깐다. 줄은 처마에서 안쪽으로, 칸(열)은 처마와 나란히 놓는다는 뜻
  const laySide = (kind, s, faceId) => {
    const front = kind === 'F';
    const half = front ? S.ex : S.ez;
    const mode = front ? 'f' : 'h';
    const nc = Math.ceil(half / PW) + 1;
    for (let ci = -nc; ci < nc; ci++) {
      const xc = (ci + 0.5) * PW;                       // 열 가운데(처마와 나란한 좌표)
      let arc = 0.2 + TL / 2 - 0.02, row = 0;
      // 처마 끝점에서 시작해서 줄마다 호 길이만큼 안쪽으로 걷는다는 뜻
      let t = front ? S.ez : S.ex;                       // 걷는 좌표(앞면은 z, 옆면은 x)
      let walked = 0;
      const pos = (tt) => (front ? S.P(xc, s * tt, mode, _a) : S.P(s * tt, xc, mode, _a));
      let last = pos(t).clone();
      const stepTo = (target) => {
        // 지금 점에서 호 길이 target 만큼 더 간다
        let dt = target;
        for (let it = 0; it < 4; it++) {
          const q = pos(t - dt);
          const d = q.distanceTo(last);
          if (d < 1e-6) break;
          dt *= target / d;
        }
        t -= dt; last = pos(t).clone();
      };
      stepTo(arc);
      for (let guard = 0; guard < 400; guard++, row++) {
        // 경계 검사: 앞면은 합각 벽·추녀마루 안쪽, 옆면은 추녀마루 안쪽
        const limit = front ? S.xbAt(t) : S.zhAt(t);
        if (abs(xc) - PW / 2 > limit + 0.02) {   // 안쪽 모서리가 마루 밖으로 나가면 빼고, 걸치기만 하면 깐다(마루 덮개 밑으로 들어가 삼각 틈이 안 남는다는 뜻)
          stepTo(TL); walked += TL; if (front ? t < ridgeGap : t < S.rl + 0.1) break; if (arc + walked > reach) break; continue; }
        if (front ? t < ridgeGap : t < S.rl + 0.14) break;
        if (arc + walked > reach) break;
        const gx = front ? xc : s * t, gz = front ? s * t : xc;
        const fr = surfaceFrame(S, gx, gz, mode, front ? 0 : s, front ? s : 0);
        const h = hash2(ci, row, seed), h2 = hash2(ci + 7, row + 3, seed + 1), h3 = hash2(ci + 19, row + 11, seed + 2);
        // 줄마다 높이·기울기 변주, 깨진 기와는 한쪽이 처진다
        const broken = h2 > 0.992;
        const pitch = (h - 0.5) * 0.05 + (broken ? 0.06 * (h3 - 0.5) * 6 : 0);
        const yaw = (h2 - 0.5) * 0.05 + (broken ? 0.05 : 0);
        const lift = (h3 - 0.5) * 0.012 - (broken ? 0.012 : 0);
        const Zr = _Zr.copy(fr.Z).multiplyScalar(Math.cos(pitch)).addScaledVector(fr.Y, Math.sin(pitch));
        const Yr = _Yr.copy(fr.Y).multiplyScalar(Math.cos(pitch)).addScaledVector(fr.Z, -Math.sin(pitch));
        const Xr = _Xr.copy(fr.X).multiplyScalar(Math.cos(yaw)).addScaledVector(Zr, -Math.sin(yaw));
        const arr = new Float32Array(16);
        tmpV.copy(fr.p).addScaledVector(fr.Y, lift);
        setBasis(arr, 0, Xr, Yr, Zr, tmpV, 1 + (h - 0.5) * 0.04, broken ? 0.85 : 1, 1 + (h2 - 0.5) * 0.06);
        tileColor(ci, row, seed, col);
        if (broken) { col[0] *= 0.7; col[1] *= 0.7; col[2] *= 0.7; }
        push(arr, col, tmpV);
        stats.units++;
        stepTo(TL); walked += TL;
      }
    }
  };
  const abs = Math.abs;
  let fid = 0;
  for (const s of [1, -1]) laySide('F', s, fid++);
  for (const s of [1, -1]) laySide('S', s, fid++);

  // 묶음마다 LOD: 가까이는 상세 쌍, 중간은 단순 쌍, 멀리는 비운다는 뜻 (밑 바탕 면이 기와 줄 무늬를 대신한다)
  // 구운 텍스처가 있으면 가까운 단계만 텍스처 재질을 쓰고, 중간 단계(30m~)는 정점색 흙 재질로 둔다는 뜻 (먼 기와는 어차피 밉맵 평균색이라 비용만 든다)
  const tex = M.textures?.assets?.roofTile;
  const nearMat = tex && !(typeof location !== 'undefined' && /[?&]rooftex=0/.test(location.search)) ? roofTileTextured(M.textures.assets, { gain: 2.3 }) : null;
  const group = chunkedLod(items, [{ geo: geoNear, dist: 0, mat: nearMat ?? undefined }, { geo: geoFar, dist: nearDist }], roofClay(), { chunk, hideAt: farDist });
  group.name = 'tiles';
  group.userData.units = stats.units;
  return group;
}

/** 수막새(수키와 줄 위)와 암막새(그 옆 반 칸)를 한 쌍으로 묶은 지오메트리라는 뜻 (그리기 호출을 줄이려고) */
function maksePairGeo(simple) {
  const m = new Mesh3();
  m.addGeo(sumaksaeGeo(simple), new THREE.Matrix4());
  m.addGeo(amaksaeGeo(simple), new THREE.Matrix4().makeTranslation(PW / 2, 0, 0));
  return m.toGeometry();
}

/** 처마 끝 줄: 수막새(수키와 끝 원판)와 암막새(암키와 끝 삼각 판)를 처마선을 따라 놓는다는 뜻 */
export function buildMakse(S, M, { seed = 1, tint = 0x7e8086, chunk = 40 } = {}) {
  const list = [];
  const base = new THREE.Color(tint);
  const abs = Math.abs;
  const tmpEmit = V();
  const emit = (fr, hh) => {
    const beta = 0.2 + 0.05 * hh;      // 끝이 살짝 치켜올라간다는 뜻
    const Zr = _Zr.copy(fr.Z).multiplyScalar(Math.cos(beta)).addScaledVector(fr.Y, Math.sin(beta));
    const Yr = _Yr.copy(fr.Y).multiplyScalar(Math.cos(beta)).addScaledVector(fr.Z, -Math.sin(beta));
    const arr = new Float32Array(16);
    tmpEmit.copy(fr.p).addScaledVector(fr.Z, 0.02);
    setBasis(arr, 0, fr.X, Yr, Zr, tmpEmit);
    const k = 0.8 + 0.3 * hh;
    list.push({ mat: arr, col: [base.r * k, base.g * k, base.b * k * 0.97], x: tmpEmit.x, y: tmpEmit.y, z: tmpEmit.z });
  };
  const lay = (front, s) => {
    const half = front ? S.ex : S.ez;
    const nc = Math.ceil(half / PW) + 1;
    for (let ci = -nc; ci <= nc; ci++) {
      const c = ci * PW;       // 수막새는 수키와 줄 위에 놓고 암막새는 그 옆 반 칸에 놓는다
      if (abs(c) > half - 0.32) continue;
      const gx = front ? c : s * S.ex, gz = front ? s * S.ez : c;
      emit(surfaceFrame(S, gx, gz, front ? 'f' : 'h', front ? 0 : s, front ? s : 0), hash2(ci, front ? s : s + 5, seed));
    }
  };
  for (const s of [1, -1]) { lay(true, s); lay(false, s); }
  // 블렌더 모델(연화문·당초문 양각)이 읽혔으면 가까운 곳은 그것을 쓰고, 안 읽혔으면(?makse=old 포함) 옛 코드 모델이라는 뜻
  const bl = maksePairLods(M.textures);
  const g = bl
    ? tieredLod(list, bl.levels, maksePairGeo(true), roofClay({ double: true }), { coarse: 40, fine: bl.chunk, farDist: bl.simpleDist + 5, cast: false })
    : chunkedLod(list, [{ geo: maksePairGeo(false), dist: 0 }, { geo: maksePairGeo(true), dist: 40 }], roofClay({ double: true }), { chunk, cast: false });
  g.name = 'makse';
  g.userData.count = list.length * 2;
  return g;
}
