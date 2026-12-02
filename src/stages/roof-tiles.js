// 기와 줄. 암키와(납작하게 눕고 겹침)와 수키와(반원통 골)를 곡면 위에 실제 형태로 깐다는 뜻
// 한 쌍(암키와 한 장 + 오른쪽 이음 수키와)을 인스턴스 하나로 두고, 곡면 법선·경사에 맞춰 눕힌다
// 가까우면 상세 쌍, 멀면 단순 쌍, 더 멀면 인스턴스를 빼고 밑 바탕 면(노멀 요철)만 남긴다는 뜻
import * as THREE from 'three/webgpu';
import { Mesh3, rgb, hash2, setBasis, clamp, sweep, dome } from './roof-util.js';

export const PW = 0.30;      // 암키와 한 장 폭 (수키와 줄 간격)
export const TL = 0.26;      // 한 줄이 비치는 길이
const R_SU = 0.07;           // 수키와 반지름

const V = () => new THREE.Vector3();

/** 기와 한 쌍. 원점은 암키와 가운데, +z 가 처마 쪽, +x 쪽 가장자리에 수키와가 얹힌다는 뜻 */
export function tilePairGeo(detail = 2) {
  const m = new Mesh3();
  const w = PW, L = TL, tilt = 0.03;
  const yAt = (z) => tilt * ((z + L / 2) / L);       // 처마 쪽 끝이 들려서 윗줄 아래에 깔린다는 뜻
  const white = [1, 1, 1];

  // 암키와: 가장자리가 살짝 올라온 얕은 홈통. 윗끝은 다음 줄에 덮여 어둡다
  const segX = detail >= 2 ? 6 : 2, cd = 0.026, t = 0.02;
  const zs = detail >= 2 ? [-L / 2 - 0.05, 0, L / 2] : [-L / 2 - 0.05, L / 2];
  const idx = [];
  for (let zi = 0; zi < zs.length; zi++) {
    const row = [];
    for (let i = 0; i <= segX; i++) {
      const u = -1 + (2 * i) / segX;
      const x = (u * (w - 0.012)) / 2;
      const y = cd * u * u + yAt(zs[zi]) + 0.01;
      const ao = (zi === 0 ? 0.5 : zi === zs.length - 1 ? 1 : 0.8) * (0.8 + 0.2 * (1 - Math.abs(u)));
      row.push(m.v(x, y, zs[zi], white, ao));
    }
    idx.push(row);
  }
  for (let zi = 0; zi < zs.length - 1; zi++) for (let i = 0; i < segX; i++) m.tri(idx[zi][i], idx[zi + 1][i], idx[zi][i + 1]), m.tri(idx[zi][i + 1], idx[zi + 1][i], idx[zi + 1][i + 1]);
  if (detail >= 2) {
    // 처마 쪽 끝의 두께 면: 기와가 얇은 판이라는 걸 보이게 한다는 뜻
    const last = idx[idx.length - 1];
    const lip = last.map((id, i) => {
      const u = -1 + (2 * i) / segX;
      return m.v(m.pos[id * 3], m.pos[id * 3 + 1] - t, m.pos[id * 3 + 2], white, 0.55);
    });
    const top2 = last.map((id) => m.v(m.pos[id * 3], m.pos[id * 3 + 1], m.pos[id * 3 + 2], white, 0.95));
    for (let i = 0; i < segX; i++) m.tri(top2[i], lip[i], top2[i + 1]), m.tri(top2[i + 1], lip[i], lip[i + 1]);
  }

  // 수키와: 엎어 놓은 반원통. 처마 쪽이 굵고 윗끝이 가늘어 윗줄 수키와 속으로 들어간다는 뜻
  const nA = detail >= 2 ? 7 : 3;
  const zLo = L / 2 + 0.05, zHi = -L / 2 - 0.09;
  const cx = w / 2;
  const rings = [];
  for (const [z, r] of [[zHi, R_SU * 0.86], [zLo, R_SU]]) {
    const ring = [];
    for (let k = 0; k <= nA; k++) {
      const a = (k / nA) * Math.PI;                    // 오른쪽 바닥에서 왼쪽 바닥으로
      const y = Math.sin(a) * r * 0.92 + yAt(z) + 0.005;
      const sh = 0.5 + 0.5 * Math.sin(a);              // 꼭대기가 밝고 옆구리는 어둡다는 뜻
      ring.push(m.v(cx + Math.cos(a) * r, y, z, white, (z === zHi ? 0.45 : 0.62) + 0.45 * sh * (z === zHi ? 0.7 : 1)));
    }
    rings.push(ring);
  }
  for (let k = 0; k < nA; k++) {
    m.tri(rings[0][k], rings[1][k], rings[0][k + 1]);
    m.tri(rings[0][k + 1], rings[1][k], rings[1][k + 1]);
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

/** 수막새: 수키와 끝에 붙는 둥근 문양 판. +z 가 바깥이고 연꽃무늬 고리가 솟는다는 뜻 */
export function sumaksaeGeo() {
  const m = new Mesh3();
  const white = [1, 1, 1];
  // 뒤쪽 수키와 몸통
  const nA = 8, len = 0.2;
  const ring = (z, r) => { const out = []; for (let k = 0; k <= nA; k++) { const a = (k / nA) * Math.PI; out.push(m.v(Math.cos(a) * r, Math.sin(a) * r * 0.92, z, white, 0.55 + 0.45 * Math.sin(a))); } return out; };
  const a0 = ring(-len, R_SU * 0.9), a1 = ring(0, R_SU);
  for (let k = 0; k < nA; k++) { m.tri(a0[k], a1[k], a0[k + 1]); m.tri(a0[k + 1], a1[k], a1[k + 1]); }
  // 문양 판: 바깥 테두리 → 솟은 고리 → 안쪽 판 → 가운데 꽃술. 각각 조금씩 앞으로 나온다
  const cy = 0.058, cz = 0.0;
  const disc = (r, z, k, n = 14, ring0 = 0) => {
    const c = m.v(0, cy, z, white, k);
    const ids = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ids.push(m.v(Math.cos(a) * r, cy + Math.sin(a) * r, z, white, k * 0.9)); }
    for (let i = 0; i < n; i++) m.tri(c, ids[(i + 1) % n], ids[i]);
    return ids;
  };
  const cyl = (r, z0, z1, k, n = 14) => {
    const A = [], B = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; A.push(m.v(Math.cos(a) * r, cy + Math.sin(a) * r, z0, white, k * 0.6)); B.push(m.v(Math.cos(a) * r, cy + Math.sin(a) * r, z1, white, k)); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.tri(A[i], B[i], A[j]); m.tri(A[j], B[i], B[j]); }
  };
  cyl(0.088, -0.0, 0.026, 0.85);
  disc(0.088, 0.026, 0.7);
  cyl(0.066, 0.026, 0.04, 1.0);
  disc(0.066, 0.04, 1.0);
  cyl(0.052, 0.04, 0.036, 0.6);
  disc(0.05, 0.036, 0.62);
  cyl(0.026, 0.036, 0.052, 1.0, 10);
  disc(0.026, 0.052, 1.05, 10);
  // 연꽃잎 여섯 장: 안쪽 판 위에 작은 돌기
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const px = Math.cos(a) * 0.04, py = cy + Math.sin(a) * 0.04;
    const c = m.v(px, py, 0.048, white, 1.1);
    const ids = [];
    for (let j = 0; j < 5; j++) { const b = (j / 5) * Math.PI * 2; ids.push(m.v(px + Math.cos(b) * 0.011, py + Math.sin(b) * 0.011, 0.04, white, 0.9)); }
    for (let j = 0; j < 5; j++) m.tri(c, ids[(j + 1) % 5], ids[j]);
  }
  return m.toGeometry();
}

/** 암막새: 암키와 끝에 늘어진 삼각 모양 판. 아래 가장자리가 가운데로 모여 뾰족하다는 뜻. +z 가 바깥 */
export function amaksaeGeo() {
  const m = new Mesh3();
  const white = [1, 1, 1];
  const w = PW - 0.016, seg = 8, L = 0.22;
  // 윗판: 암키와처럼 얕은 홈
  const top = [[], []];
  for (let zi = 0; zi < 2; zi++) for (let i = 0; i <= seg; i++) {
    const u = -1 + (2 * i) / seg;
    top[zi].push(m.v((u * w) / 2, 0.026 * u * u + 0.012 - zi * 0.0, -L + zi * L, white, zi ? 1 : 0.6));
  }
  for (let i = 0; i < seg; i++) { m.tri(top[0][i], top[1][i], top[0][i + 1]); m.tri(top[0][i + 1], top[1][i], top[1][i + 1]); }
  // 앞면: 위는 윗판 끝에 붙고 아래는 물결치는 삼각 끝이다 (가운데가 가장 길게 늘어진다는 뜻)
  const face = [[], [], []];
  for (let i = 0; i <= seg; i++) {
    const u = -1 + (2 * i) / seg, x = (u * w) / 2;
    const y0 = 0.026 * u * u + 0.012;
    const drop = 0.12 * (1 - Math.pow(Math.abs(u), 1.5)) + 0.025;
    face[0].push(m.v(x, y0, 0, white, 0.95));
    face[1].push(m.v(x, y0 - drop * 0.5, 0.004, white, 0.85 + 0.15 * (1 - Math.abs(u))));
    face[2].push(m.v(x, y0 - drop, 0.006, white, 0.7));
  }
  for (let r = 0; r < 2; r++) for (let i = 0; i < seg; i++) { m.tri(face[r][i], face[r + 1][i], face[r][i + 1]); m.tri(face[r][i + 1], face[r + 1][i], face[r + 1][i + 1]); }
  // 가운데 솟은 당초무늬 판
  const fc = m.v(0, 0.012 - 0.05, 0.012, white, 1.1);
  const ring = [];
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; ring.push(m.v(Math.cos(a) * 0.05, 0.012 - 0.05 + Math.sin(a) * 0.026, 0.006, white, 0.8)); }
  for (let i = 0; i < 8; i++) m.tri(fc, ring[(i + 1) % 8], ring[i]);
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

const TILE_BASE = [0x4a4d52, 0x44474c, 0x4f5156, 0x3f4247];
const _col = new THREE.Color();

/** 기와 한 줄의 색: 줄·장마다 톤이 다르고 가끔 새로 얹은 밝은 장과 이끼 낀 장이 섞인다는 뜻 */
function tileColor(i, j, seed, out) {
  const h = hash2(i, j, seed), h2 = hash2(i + 91, j + 17, seed), patch = hash2(i >> 2, j >> 2, seed + 5);
  _col.set(TILE_BASE[Math.floor(h2 * 4) % 4]);
  let k = 0.74 + 0.4 * h + 0.22 * (patch - 0.5);
  if (hash2(i, j, seed + 3) > 0.985) k *= 1.55;      // 새로 얹은 밝은 기와
  out[0] = _col.r * k; out[1] = _col.g * k; out[2] = _col.b * k;
  if (patch > 0.78) { out[0] *= 0.85; out[1] *= 1.08; out[2] *= 0.82; }   // 이끼 기운
  return out;
}

/**
 * 곡면(S) 위에 기와를 깔아 LOD 묶음(Group)으로 돌려준다는 뜻.
 * reach 는 처마에서 안쪽으로 깔 거리(평탄한 안쪽은 건물에 가려서 깔지 않는다), chunk 는 LOD 묶음 크기
 */
export function buildTiles(S, M, { seed = 1, reach = 1e9, chunk = 12, nearDist = 34, farDist = 85, ridgeGap = 0.3 } = {}) {
  const geoNear = tilePairGeo(2), geoFar = tilePairGeo(1);
  const chunks = new Map();
  const col = [0, 0, 0];
  const tmpV = V();
  const stats = { units: 0 };

  const push = (key, mat16fn, c, pos) => {
    let ch = chunks.get(key);
    if (!ch) { ch = { mats: [], cols: [], sum: V(), n: 0 }; chunks.set(key, ch); }
    ch.mats.push(mat16fn); ch.cols.push(c[0], c[1], c[2]);
    ch.sum.add(pos); ch.n++;
  };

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
        if (abs(xc) + PW / 2 > limit + 0.02) { stepTo(TL); walked += TL; if (front ? t < ridgeGap : t < S.rl + 0.1) break; if (arc + walked > reach) break; continue; }
        if (front ? t < ridgeGap : t < S.rl + 0.14) break;
        if (arc + walked > reach) break;
        const gx = front ? xc : s * t, gz = front ? s * t : xc;
        const fr = surfaceFrame(S, gx, gz, mode, front ? 0 : s, front ? s : 0);
        const h = hash2(ci, row, seed), h2 = hash2(ci + 7, row + 3, seed + 1), h3 = hash2(ci + 19, row + 11, seed + 2);
        if (h3 > 0.996) { stepTo(TL); walked += TL; continue; }       // 빠진 기와 (밑 바탕이 보인다는 뜻)
        // 줄마다 높이·기울기 변주, 깨진 기와는 한쪽이 처진다
        const broken = h2 > 0.992;
        const pitch = (h - 0.5) * 0.05 + (broken ? 0.18 * (h3 - 0.5) * 6 : 0);
        const yaw = (h2 - 0.5) * 0.05 + (broken ? 0.12 : 0);
        const lift = (h3 - 0.5) * 0.012 - (broken ? 0.012 : 0);
        const Zr = _Zr.copy(fr.Z).multiplyScalar(Math.cos(pitch)).addScaledVector(fr.Y, Math.sin(pitch));
        const Yr = _Yr.copy(fr.Y).multiplyScalar(Math.cos(pitch)).addScaledVector(fr.Z, -Math.sin(pitch));
        const Xr = _Xr.copy(fr.X).multiplyScalar(Math.cos(yaw)).addScaledVector(Zr, -Math.sin(yaw));
        const arr = new Float32Array(16);
        tmpV.copy(fr.p).addScaledVector(fr.Y, lift);
        setBasis(arr, 0, Xr, Yr, Zr, tmpV, 1 + (h - 0.5) * 0.04, broken ? 0.85 : 1, 1 + (h2 - 0.5) * 0.06);
        tileColor(ci, row, seed, col);
        if (broken) { col[0] *= 0.7; col[1] *= 0.7; col[2] *= 0.7; }
        const key = `${faceId}:${Math.floor(xc / chunk)}`;
        push(key, arr, col, tmpV);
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
  const group = new THREE.Group();
  group.name = 'tiles';
  for (const ch of chunks.values()) {
    const n = ch.n;
    const c = ch.sum.clone().multiplyScalar(1 / n);
    const mats = new Float32Array(n * 16), cols = new Float32Array(ch.cols);
    for (let i = 0; i < n; i++) { mats.set(ch.mats[i], i * 16); mats[i * 16 + 12] -= c.x; mats[i * 16 + 13] -= c.y; mats[i * 16 + 14] -= c.z; }
    const mk = (geo) => {
      const im = new THREE.InstancedMesh(geo, M.vcol, n);
      im.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
      im.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
      im.count = n;
      im.castShadow = false; im.receiveShadow = true;
      return im;
    };
    const lod = new THREE.LOD();
    lod.position.copy(c);
    lod.addLevel(mk(geoNear), 0, 4);
    lod.addLevel(mk(geoFar), nearDist, 6);
    lod.addLevel(new THREE.Object3D(), farDist, 8);
    group.add(lod);
  }
  group.userData.units = stats.units;
  group.userData.chunks = chunks.size;
  return group;
}

/** 처마 끝 줄: 수막새(수키와 끝 원판)와 암막새(암키와 끝 삼각 판)를 처마선을 따라 놓는다는 뜻 */
export function buildMakse(S, M, { seed = 1, tint = 0xb8b9b2 } = {}) {
  const su = [], am = [];
  const base = new THREE.Color(tint);
  const colSu = [], colAm = [];
  const emit = (list, colors, fr, off, hh, kind) => {
    const beta = 0.2 + 0.05 * hh;      // 끝이 살짝 치켜올라간다는 뜻
    const Zr = _Zr.copy(fr.Z).multiplyScalar(Math.cos(beta)).addScaledVector(fr.Y, Math.sin(beta));
    const Yr = _Yr.copy(fr.Y).multiplyScalar(Math.cos(beta)).addScaledVector(fr.Z, -Math.sin(beta));
    const arr = new Float32Array(16);
    tmpEmit.copy(fr.p).addScaledVector(fr.X, off).addScaledVector(fr.Z, 0.02).addScaledVector(fr.Y, kind === 'su' ? 0.005 : 0.0);
    setBasis(arr, 0, fr.X, Yr, Zr, tmpEmit);
    const k = 0.8 + 0.3 * hh;
    colors.push(base.r * k, base.g * k, base.b * (k * 0.97));
    list.push(arr);
  };
  const tmpEmit = V();
  const lay = (front, s) => {
    const half = front ? S.ex : S.ez;
    const nc = Math.ceil(half / PW) + 1;
    for (let ci = -nc; ci <= nc; ci++) {
      // 수막새는 수키와 줄(정수 칸) 위에, 암막새는 그 사이(반 칸)에 놓는다
      for (const [kind, c] of [['su', ci * PW + PW / 2 * 0], ['am', (ci + 0.5) * PW]]) {
        if (abs(c) > half - 0.32) continue;
        const gx = front ? c : s * S.ex, gz = front ? s * S.ez : c;
        const fr = surfaceFrame(S, gx, gz, front ? 'f' : 'h', front ? 0 : s, front ? s : 0);
        const hh = hash2(ci, front ? s : s + 5, seed);
        if (kind === 'su') emit(su, colSu, fr, PW / 2 * 0, hh, 'su'); else emit(am, colAm, fr, 0, hh, 'am');
      }
    }
  };
  const abs = Math.abs;
  for (const s of [1, -1]) { lay(true, s); lay(false, s); }
  const mk = (geo, list, colors) => {
    const n = list.length, mats = new Float32Array(n * 16);
    list.forEach((a, i) => mats.set(a, i * 16));
    const im = new THREE.InstancedMesh(geo, M.vcol, Math.max(1, n));
    im.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(colors), 3);
    im.count = n; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    return im;
  };
  const g = new THREE.Group();
  g.name = 'makse';
  g.add(mk(sumaksaeGeo(), su, colSu), mk(amaksaeGeo(), am, colAm));
  g.userData.count = su.length + am.length;
  return g;
}
