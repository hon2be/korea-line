// 팔각 지붕 생성기. 평면 팔각에 추녀마루 여덟 줄이 꼭대기로 모이는 곡면 지붕을 한 채 짓는다는 뜻 (근정전 지붕 부품은 직사각 전제라 못 쓴다).
// 처마선 곡선(앙곡·안허리곡), 오목한 물매, 암·수키와 줄(InstancedMesh), 막새, 적새 추녀마루, 용두, 잡상, 절병통,
// 처마 밑 서까래·부연·선자서까래·추녀·사래, 평고대까지 한 번에 쌓는다. 시드와 크기만 받는 순수 함수라 시계·Math.random 은 안 쓴다 (R26)
// 근정전 지붕과 같은 블렌더 모델(막새·적새·마구리·용두·잡상)을 textures.models 에서 받아 그대로 쓴다. 안 읽혔으면 단순한 코드 모양으로 돌아간다
// 좌표는 지붕 로컬: 원점이 처마도리 중심 높이의 가운데이고, 정면(면 0)이 +z, y 가 위라는 뜻
import * as THREE from 'three/webgpu';
import { maksePairLods } from './roof-makse.js';
import { maguriModelLods } from './eave-maguri.js';
import { saraeHeadLods, chunyeoHeadLods } from './sarae-head.js';
import { ridgeCapModel, ridgeCapChunks, RIDGECAP_LOD } from './roof-ridgecap.js';
import { ridgeOrnamentSets, japsangKind, ORNAMENT_LOD } from '../structure/roof-ornament.js';

export const PW = 0.34;      // 암키와 한 장 폭(수키와 줄 간격)
export const TL = 0.28;      // 한 줄이 비치는 길이
const R_SU = 0.092;          // 수키와 반지름
const COS8 = Math.cos(Math.PI / 8), TAN8 = Math.tan(Math.PI / 8);
const abs = Math.abs;

// 팔각정에 맞춘 기본 치수(m). 근거는 build-log/parts/25-nseoul-pavilion.md: 로드뷰 비례로 어림한 값이고 실측이 아니다
export const OCT_DEFAULTS = {
  R: 4.62,          // 처마도리 팔각의 외접 반지름
  ovh: 1.55,        // 도리에서 처마 끝 한가운데까지 내민 길이(면에 수직으로)
  H: 2.7,           // 처마 한가운데 높이에서 꼭대기까지
  lift: 0.62,       // 앙곡: 모서리 처마가 한가운데보다 들린 높이
  swell: 0.30,      // 안허리곡: 처마 한가운데가 모서리 쪽보다 안으로 들어간 깊이
  steep: 1.8,       // 물매 오목 정도(클수록 꼭대기가 가파르다)
  flat: 0.5,        // 처마 쪽 완만한 비탈 비율
  seat: 0.5,        // 도리 중심 위로 기와 바탕 면이 얹힌 높이(서까래·개판 두께)
  tipIn: 0.55,      // 서까래 끝이 처마선에서 안쪽으로 물러선 거리(그만큼 부연이 더 나온다)
  rafterR: 0.07,    // 서까래 반지름
  buyeon: 0.12,     // 부연 한 변
  spacing: 0.3,     // 서까래 간격
  jab: 6,           // 추녀마루 위 잡상 개수(로드뷰에서 한 줄 대여섯 개로 읽힘, 근거 약함)
  seed: 1,
};

// ---------- 작은 도구 ----------
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// 같은 숫자를 넣으면 늘 같은 값이 나오는 해시(기와 색 변주가 새로고침마다 바뀌면 안 되니까)
export function hash2(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x85ebca6b) ^ Math.imul(b | 0, 0xc2b2ae35) ^ Math.imul(c | 0, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
function vnoise2(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}
const _c = new THREE.Color();
export const rgb = (hex) => { _c.set(hex); return [_c.r, _c.g, _c.b]; };

/** 정점색이 있는 삼각형 모음이라는 뜻. 합쳐서 지오메트리 하나로 뽑는다 */
export class Mesh3 {
  constructor() { this.pos = []; this.col = []; this.idx = []; this.uv = []; this.hasUV = false; }
  get count() { return this.pos.length / 3; }
  v(x, y, z, c = [1, 1, 1], k = 1, uv = null) {
    this.pos.push(x, y, z);
    this.col.push(c[0] * k, c[1] * k, c[2] * k);
    if (uv) { this.uv.push(uv[0], uv[1]); this.hasUV = true; } else this.uv.push(0, 0);
    return this.count - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, b, d, c); }
  toGeometry() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.hasUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
  /** 메시가 위(wantY>0)나 아래를 보도록 startIdx 부터의 삼각형 감김을 한꺼번에 맞춘다는 뜻 */
  orientY(startIdx, wantY) {
    const ix = this.idx, p = this.pos;
    let sum = 0;
    for (let t = startIdx; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
      const e1x = p[b] - p[a], e1z = p[b + 2] - p[a + 2], e2x = p[c] - p[a], e2z = p[c + 2] - p[a + 2];
      sum += e1z * e2x - e1x * e2z;
    }
    if (sum * wantY < 0) for (let t = startIdx; t < ix.length; t += 3) { const q = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = q; }
  }
}

/** 모서리를 둥글린 직사각형 단면(반시계)이라는 뜻. cx 가운데, y0 아래, w·h 크기, r 둥글림 */
export function rrect(cx, y0, w, h, r, n = 3) {
  const pts = [], hw = w / 2;
  r = Math.min(r, hw, h / 2);
  const corner = (ox, oy, a0) => { for (let i = 0; i <= n; i++) { const a = a0 + (i / n) * (Math.PI / 2); pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]); } };
  corner(cx + hw - r, y0 + r, -Math.PI / 2); corner(cx + hw - r, y0 + h - r, 0); corner(cx - hw + r, y0 + h - r, Math.PI / 2); corner(cx - hw + r, y0 + r, Math.PI);
  return pts;
}
/** 위가 둥근 반원 단면(엎어 놓은 수키와). 바닥 y0, 반지름 r */
function dome(cx, y0, r, n = 8, flat = 1) {
  const pts = [[cx + r, y0]];
  for (let i = 1; i < n; i++) { const a = (i / n) * Math.PI; pts.push([cx + Math.cos(a) * r, y0 + Math.sin(a) * r * flat]); }
  pts.push([cx - r, y0]);
  return pts;
}

const _t = V(), _s = V(), _w = V();
/** 곡선(path)을 따라 단면(profile, (옆,위) 좌표 반시계)을 쓸어 관을 만든다는 뜻. scale(i, 길이비율) 이 있으면 단면을 키우고 줄인다 */
export function sweepPath(m, path, profile, color = [1, 1, 1], { caps = true, scale = null, up = V(0, 1, 0), uv = false } = {}) {
  const n = path.length, K = profile.length;
  const rings = [], lens = [0];
  let acc = 0;
  for (let i = 1; i < n; i++) { acc += path[i].distanceTo(path[i - 1]); lens.push(acc); }
  for (let i = 0; i < n; i++) {
    _t.copy(path[Math.min(n - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
    _s.crossVectors(up, _t);
    if (_s.lengthSq() < 1e-6) _s.set(1, 0, 0);
    _s.normalize();
    _w.crossVectors(_t, _s).normalize();
    const f = scale ? scale(i, lens[i] / (acc || 1)) : 1;
    const ring = [];
    for (let k = 0; k < K; k++) {
      const [px, py] = profile[k];
      const c = typeof color === 'function' ? color(i, lens[i] / (acc || 1), k) : color;
      ring.push(m.v(path[i].x + (_s.x * px + _w.x * py) * f, path[i].y + (_s.y * px + _w.y * py) * f, path[i].z + (_s.z * px + _w.z * py) * f, c, 1, uv ? [k / K, lens[i]] : null));
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < K; k++) {
      const k2 = (k + 1) % K;
      m.tri(rings[i][k], rings[i][k2], rings[i + 1][k]);
      m.tri(rings[i][k2], rings[i + 1][k2], rings[i + 1][k]);
    }
  }
  if (caps) {
    for (const [ri, flip] of [[0, true], [n - 1, false]]) {
      const ring = rings[ri];
      const ids = ring.map((id) => m.v(m.pos[id * 3], m.pos[id * 3 + 1], m.pos[id * 3 + 2], [m.col[id * 3], m.col[id * 3 + 1], m.col[id * 3 + 2]]));
      let cx = 0, cy = 0, cz = 0;
      ring.forEach((id) => { cx += m.pos[id * 3]; cy += m.pos[id * 3 + 1]; cz += m.pos[id * 3 + 2]; });
      const c = m.v(cx / K, cy / K, cz / K, [m.col[ring[0] * 3], m.col[ring[0] * 3 + 1], m.col[ring[0] * 3 + 2]]);
      for (let k = 0; k < K; k++) { const k2 = (k + 1) % K; if (flip) m.tri(c, ids[k2], ids[k]); else m.tri(c, ids[k], ids[k2]); }
    }
  }
}

/** 기저 벡터 세 개와 위치로 Float32Array 의 i 번째 행렬 자리를 채운다는 뜻 */
export function setBasis(arr, i, X, Y, Z, p, sx = 1, sy = 1, sz = 1) {
  const o = i * 16;
  arr[o] = X.x * sx; arr[o + 1] = X.y * sx; arr[o + 2] = X.z * sx; arr[o + 3] = 0;
  arr[o + 4] = Y.x * sy; arr[o + 5] = Y.y * sy; arr[o + 6] = Y.z * sy; arr[o + 7] = 0;
  arr[o + 8] = Z.x * sz; arr[o + 9] = Z.y * sz; arr[o + 10] = Z.z * sz; arr[o + 11] = 0;
  arr[o + 12] = p.x; arr[o + 13] = p.y; arr[o + 14] = p.z; arr[o + 15] = 1;
}

/**
 * 인스턴스 목록({ mat(Float32Array 16), col, x, y, z })을 격자 칸(chunk m)으로 묶어 칸마다 LOD 를 만든다는 뜻.
 * levels: [{ geo, dist, mat? }] 가까운 것부터. hideAt 이 있으면 그 거리부터 숨긴다
 */
export function chunkedLod(items, levels, material, { chunk = 12, hideAt = null, cast = false } = {}) {
  const group = new THREE.Group();
  const cells = new Map();
  for (const it of items) {
    const key = `${Math.floor(it.x / chunk)}|${Math.floor(it.z / chunk)}`;
    let c = cells.get(key);
    if (!c) { c = { list: [], sum: V() }; cells.set(key, c); }
    c.list.push(it); c.sum.x += it.x; c.sum.y += it.y; c.sum.z += it.z;
  }
  for (const c of cells.values()) {
    const n = c.list.length;
    const cx = c.sum.x / n, cy = c.sum.y / n, cz = c.sum.z / n;
    const mats = new Float32Array(n * 16), cols = new Float32Array(n * 3);
    c.list.forEach((it, i) => {
      mats.set(it.mat, i * 16);
      mats[i * 16 + 12] -= cx; mats[i * 16 + 13] -= cy; mats[i * 16 + 14] -= cz;
      cols[i * 3] = it.col[0]; cols[i * 3 + 1] = it.col[1]; cols[i * 3 + 2] = it.col[2];
    });
    const mk = (geo, mat = material) => {
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
      im.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
      im.count = n; im.castShadow = cast; im.receiveShadow = true;
      return im;
    };
    const lod = new THREE.LOD();
    lod.position.set(cx, cy, cz);
    levels.forEach((l, i) => lod.addLevel(mk(l.geo, l.mat), l.dist, i ? 0.08 : 0));
    if (hideAt != null) lod.addLevel(new THREE.Object3D(), hideAt, 0.08);
    group.add(lod);
  }
  group.userData.cells = cells.size;
  group.userData.count = items.length;
  return group;
}

// ---------- 곡면 ----------
/**
 * 팔각 지붕 곡면 함수 묶음. 면은 여덟 개이고 면마다 로컬 틀(x 가 처마와 나란한 쪽, z 가 바깥)에서 높이장 y(x,z)로 정한다는 뜻.
 * 추녀마루는 이웃 면이 만나는 선(방위 ±22.5도)이라 곡면이 접히는 자리에 저절로 생긴다.
 * 처마선은 모서리가 한가운데보다 swell 만큼 바깥으로 나오고(안허리곡) lift 만큼 들린다(앙곡). 물매는 처마 쪽이 완만하고 꼭대기가 가파른 오목 곡선이다
 */
export function octSurface(opts = {}) {
  const o = { ...OCT_DEFAULTS, ...opts };
  const { R, ovh, H, lift, swell, steep, flat, seat } = o;
  const aD = R * COS8;                  // 도리 변까지 거리(면 한가운데 수직)
  const aMid = aD + ovh;                // 처마 한가운데까지
  const zc = aMid + swell;              // 모서리 처마가 선 줄(면 로컬 z)
  const xc = zc * TAN8;                 // 모서리 처마의 반폭
  const rc = zc / COS8;                 // 모서리 처마의 중심에서 거리
  const eaveZ = (x) => zc - swell * (1 - clamp((x / xc) ** 2, 0, 1));
  // 방위 psi 로 뻗은 선이 처마선과 만나는 거리 t(psi) (이차식의 작은 근)
  const tOf = (psi) => {
    const sn = Math.sin(psi), cs = Math.cos(psi);
    const A = (swell * sn * sn) / (xc * xc), Cc = zc - swell;
    if (A < 1e-9) return Cc / cs;
    return (cs - Math.sqrt(Math.max(0, cs * cs - 4 * A * Cc))) / (2 * A);
  };
  const profile = (rho) => (rho <= 1 ? H * (flat * (1 - rho) + (1 - flat) * (1 - rho) ** steep) : -H * flat * (rho - 1));
  const raw = (x, z) => {
    const ax = abs(x);
    const psi = Math.atan2(ax, Math.max(z, 1e-6));
    const t = tOf(Math.min(psi, Math.PI / 8));
    const rho = Math.hypot(x, z) / t;
    const xe = t * Math.sin(Math.min(psi, Math.PI / 8));
    const yE = lift * Math.min(1, (xe / xc)) ** 2.6;
    return profile(rho) + yE * Math.max(rho, 0) ** 3;
  };
  const y00 = raw(0, aD) - seat;         // 도리 중심이 로컬 y=0 이 되게 내리는 양
  const height = (x, z) => raw(x, z) - y00;
  const P = (x, z, out = V(), dy = 0) => out.set(x, height(x, z) + dy, z);
  const N = (x, z, out = V()) => {
    const e = 0.06;
    const gx = (height(x + e, z) - height(x - e, z)) / (2 * e), gz = (height(x, z + e) - height(x, z - e)) / (2 * e);
    return out.set(-gx, 1, -gz).normalize();
  };
  /** 열 x 위에서 +z(처마 쪽) 접선. 기와가 줄 방향으로 눕는 방향이라는 뜻 */
  const Tz = (x, z, out = V()) => {
    const e = 0.06;
    return out.set(0, (height(x, z + e) - height(x, z - e)) / (2 * e), 1).normalize();
  };
  return { o, R, aD, aMid, zc, xc, rc, eaveZ, tOf, height, P, N, Tz, apexY: height(0, 0), seat };
}

// ---------- 기와 한 쌍(암키와 한 장 + 오른쪽 이음 수키와) ----------
const U_SU = 0.335;
function uTex(d, w = PW, r = R_SU) {
  if (d <= 0) return 1 - Math.min(1, -d / r) * U_SU;
  if (d <= r) return (d / r) * U_SU;
  const flatW = w - 2 * r;
  if (d <= r + flatW) return U_SU + ((d - r) / flatW) * (1 - 2 * U_SU);
  return 1 - U_SU + ((d - r - flatW) / r) * U_SU;
}
const vTex = (z, L = TL) => Math.min(1, Math.max(0, (z + L / 2) / L));

/** 기와 한 쌍. 원점은 암키와 가운데, +z 가 처마 쪽, +x 쪽 가장자리에 수키와가 얹힌다는 뜻. detail 2 는 상세, 1 은 멀리 보는 단순형 */
export function tilePairGeo(detail = 2) {
  const m = new Mesh3();
  const w = PW, L = TL, tilt = 0.03;
  const yAt = (z) => tilt * ((z + L / 2) / L);
  const white = [1, 1, 1];
  const segX = detail >= 2 ? 4 : 1, cd = 0.034;
  const zs = [-L / 2 - 0.05, L / 2];
  const id = [];
  for (let zi = 0; zi < 2; zi++) {
    const row = [];
    for (let i = 0; i <= segX; i++) {
      const u = -1 + (2 * i) / segX;
      const x = (u * (w - 0.012)) / 2;
      const y = cd * u * u * 0.5 + yAt(zs[zi]) + 0.004;
      row.push(m.v(x, y, zs[zi], white, zi ? 0.95 : 0.55, [uTex(w / 2 - x), vTex(zs[zi])]));
    }
    id.push(row);
  }
  for (let i = 0; i < segX; i++) { m.tri(id[0][i], id[1][i], id[0][i + 1]); m.tri(id[0][i + 1], id[1][i], id[1][i + 1]); }
  const nA = detail >= 2 ? 8 : 2, zLo = L / 2 + 0.05, zHi = -L / 2 - 0.09, cx = w / 2;
  const rings = [];
  for (const [z, r] of [[zHi, R_SU * 0.86], [zLo, R_SU]]) {
    const ring = [];
    for (let k = 0; k <= nA; k++) {
      const a = (k / nA) * Math.PI;
      const y = Math.sin(a) * r * 1.3 + yAt(z) + 0.005;
      const sh = 0.5 + 0.5 * Math.sin(a);
      ring.push(m.v(cx + Math.cos(a) * r, y, z, white, (z === zHi ? 0.4 : 0.55) + 0.6 * sh * (z === zHi ? 0.7 : 1), [uTex(-Math.cos(a) * r), z === zHi ? 0 : 1]));
    }
    rings.push(ring);
  }
  for (let k = 0; k < nA; k++) { m.tri(rings[0][k], rings[0][k + 1], rings[1][k]); m.tri(rings[0][k + 1], rings[1][k + 1], rings[1][k]); }
  if (detail >= 2) {
    const ring = rings[1];
    const c = m.v(cx, yAt(zLo) + 0.005, zLo, white, 0.18);
    const ids = ring.map((i2) => m.v(m.pos[i2 * 3], m.pos[i2 * 3 + 1], m.pos[i2 * 3 + 2], white, 0.22));
    for (let k = 0; k < nA; k++) m.tri(c, ids[k], ids[k + 1]);
  }
  return m.toGeometry();
}

/** 블렌더 막새 모델이 안 읽혔을 때 쓰는 아주 단순한 둥근 판 한 쌍이라는 뜻 */
function maksePlainGeo() {
  const m = new Mesh3();
  const disc = (cx, cy, r, z, k, n = 8) => {
    const c = m.v(cx, cy, z, [1, 1, 1], k);
    const ids = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ids.push(m.v(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z, [1, 1, 1], k * 0.9)); }
    for (let i = 0; i < n; i++) m.tri(c, ids[i], ids[(i + 1) % n]);
  };
  disc(0, 0.058, 0.088, 0.02, 0.9);
  disc(PW / 2, 0.02, 0.07, 0.02, 0.8, 6);
  return m.toGeometry();
}

const TILE_BASE = [0x56616d, 0x4f5a66, 0x5b6672, 0x47525e];
const _col = new THREE.Color();
function tileColor(i, j, seed, out) {
  const h = hash2(i, j, seed), h2 = hash2(i + 91, j + 17, seed);
  const lineTone = hash2(i, 5, seed + 21) - 0.5, rowTone = hash2(7, j, seed + 33) - 0.5;
  const soft = vnoise2(i * 0.42, j * 0.42, seed + 5);
  _col.set(TILE_BASE[Math.floor(h2 * 4) % 4]);
  let k = 0.84 + 0.3 * h + 0.16 * lineTone + 0.1 * rowTone + 0.2 * (soft - 0.5);
  if (hash2(i, j, seed + 3) > 0.985) k *= 1.5;
  out[0] = _col.r * k; out[1] = _col.g * k; out[2] = _col.b * k;
  const moss = vnoise2(i * 0.3 + 40, j * 0.3 + 13, seed + 8);
  if (moss > 0.74) { const w = Math.min(1, (moss - 0.74) * 8); out[0] *= 1 - 0.08 * w; out[1] *= 1 + 0.05 * w; out[2] *= 1 - 0.1 * w; }
  return out;
}

// 적새 단면 한 벌(폭 1 기준, sc 로 키운다)
const DARK_C = rgb(0x383c42), CAP_C = rgb(0x40444a);
const courses = (hi) => ({
  dark: [{ pts: rrect(0, -0.12, 1.08, 0.24, 0.05, hi ? 2 : 1), c: DARK_C }, { pts: dome(0, 0.52, 0.31, hi ? 8 : 4, 0.92), c: CAP_C }],
  white: [
    { pts: rrect(0, 0.07, 0.99, 0.17, 0.065, hi ? 2 : 1), c: [1, 1, 1] },
    { pts: rrect(0, 0.22, 0.89, 0.17, 0.065, hi ? 2 : 1), c: [1, 1, 1] },
    { pts: rrect(0, 0.37, 0.79, 0.17, 0.065, hi ? 2 : 1), c: [1, 1, 1] },
  ],
});
function ridgeTube(dark, white, path, sc, hi, { taper = null, whiteTint = null } = {}) {
  const scale = (i, t) => sc * (taper ? taper(t) : 1);
  const C = courses(hi);
  for (const c of C.dark) sweepPath(dark, path, c.pts, (i, t, k) => [c.c[0] * (0.8 + 0.2 * Math.sin(k)), c.c[1], c.c[2]], { scale, uv: true });
  for (const c of C.white) sweepPath(white, path, c.pts, whiteTint ? c.c.map((q, i) => q * whiteTint[i]) : c.c, { scale, uv: !!whiteTint });
}

// ---------- 서까래·부연 ----------
function roundBeamGeo(r, simple, red) {
  const m = new Mesh3();
  const n = simple ? 4 : 10;
  const white = red ? [0.2, 0.025, 0.02] : [0.03, 0.115, 0.085];
  const rings = [];
  for (const [z, k] of [[-0.5, 0.35], [0.5, 1]]) {
    const ring = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (simple ? Math.PI / 4 : 0);
      ring.push(m.v(Math.cos(a) * r, Math.sin(a) * r, z, white, k * (0.75 + 0.25 * (0.5 + 0.5 * Math.sin(a)))));
    }
    rings.push(ring);
  }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; m.tri(rings[0][i], rings[0][j], rings[1][i]); m.tri(rings[0][j], rings[1][j], rings[1][i]); }
  return m.toGeometry();
}
function squareBeamGeo(w, simple) {
  const m = new Mesh3();
  const prof = simple ? rrect(0, -w / 2, w, w, 0, 1) : rrect(0, -w / 2, w, w, 0.016, 1);
  sweepPath(m, [V(0, 0, -0.5), V(0, 0, 0.5)], prof, (i) => { const k = [0.4, 1][i]; return [0.035 * k + 0.01, 0.13 * k + 0.02, 0.1 * k + 0.015]; }, { caps: false });
  return m.toGeometry();
}
/** 마구리 모델이 안 읽혔을 때 서까래·부연 끝에 붙일 단순 판이라는 뜻 */
function endPlateGeo(r, square) {
  const m = new Mesh3();
  const red = rgb(square ? 0x3e8a74 : 0x9a3a26);
  const n = square ? 4 : 8, c = m.v(0, 0, 0.01, red, 1), ids = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + (square ? Math.PI / 4 : 0); ids.push(m.v(Math.cos(a) * r * (square ? 1.41 : 1.05), Math.sin(a) * r * (square ? 1.41 : 1.05), 0.01, red, 0.95)); }
  for (let i = 0; i < n; i++) m.tri(c, ids[i], ids[(i + 1) % n]);
  return m.toGeometry();
}

const _x = V(), _y = V(), _z = V(), _m = V();
const UPW = V(0, 1, 0);
/** 두 점을 잇는 막대의 행렬을 arr 의 i 번째 자리에 쓴다는 뜻(길이는 z 크기로 늘린다) */
function beamMat(arr, i, a, b, sx = 1, sy = 1) {
  _z.copy(b).sub(a);
  const len = _z.length();
  _z.normalize();
  _x.crossVectors(UPW, _z);
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _y.crossVectors(_z, _x);
  _m.copy(a).add(b).multiplyScalar(0.5);
  setBasis(arr, i, _x, _y, _z, _m, sx, sy, len);
  return { dir: _z.clone(), x: _x.clone(), y: _y.clone() };
}

/**
 * 팔각 지붕 한 채를 짓는다는 뜻.
 *  - params: OCT_DEFAULTS 의 항목(R·ovh·H·lift·swell·jab·seed ...)을 덮어쓴다
 *  - M: 재질 묶음. { textures, clay, clayDouble, claySeams, plaster, vcol, vcolDouble, woodBeam, shellMat, tileNear } 는 호출한 쪽(stages)이 만들어 넘긴다 (library 는 stages 를 못 부른다)
 * 반환: { group, S(곡면), apexY, rc(모서리 처마 반경), stats }
 */
export function buildOctagonalRoof(params = {}, M = {}) {
  const S = octSurface(params);
  const o = S.o;
  const seed = o.seed;
  const group = new THREE.Group();
  group.name = 'roof-octagonal';
  const models = M.textures?.models;

  const wp = (k, x, z, dy = 0, out = V()) => {   // 면 k 로컬 (x,z) → 지붕 로컬 월드 점
    const ph = (k * Math.PI) / 4, cs = Math.cos(ph), sn = Math.sin(ph);
    const y = S.height(x, z) + dy;
    return out.set(x * cs + z * sn, y, -x * sn + z * cs);
  };
  const rotV = (k, v, out = V()) => {              // 면 k 로컬 벡터 → 지붕 로컬 벡터
    const ph = (k * Math.PI) / 4, cs = Math.cos(ph), sn = Math.sin(ph);
    return out.set(v.x * cs + v.z * sn, v.y, -v.x * sn + v.z * cs);
  };
  const xyAt = (k, x, z, out = V()) => {           // 높이 안 쓰는 평면 점
    const ph = (k * Math.PI) / 4, cs = Math.cos(ph), sn = Math.sin(ph);
    return out.set(x * cs + z * sn, 0, -x * sn + z * cs);
  };

  // ----- 바탕 면(윗면 · 밑면 · 처마 단면) -----
  {
    const top = new Mesh3(), under = new Mesh3(), rim = new Mesh3();
    const dark = rgb(0x17120f), rimC = rgb(0x2a1e16);
    const NP = 14, NR = 22;
    const drop = 0.035, board = 0.24;
    const rhoAt = (i) => { const u = i / NR; return 1 - Math.pow(u, 1.15) * 0.985; };   // 처마 쪽이 촘촘하다는 뜻
    const t0 = top.idx.length;
    for (let k = 0; k < 8; k++) {
      const gridT = [], gridU = [];
      for (let i = 0; i <= NR; i++) {
        const rho = rhoAt(i);
        const rowT = [], rowU = [];
        for (let j = 0; j <= NP; j++) {
          const psi = -Math.PI / 8 + (j / NP) * (Math.PI / 4);
          const t = S.tOf(abs(psi)) * rho;
          const x = t * Math.sin(psi), z = t * Math.cos(psi);
          rowT.push([x, z]);
        }
        gridT.push(rowT);
      }
      // 윗면: uv 는 기와 한 쌍 폭·줄 길이로 나눈 값(인스턴스 기와와 바탕 면 수키와 줄이 같은 자리에 선다는 뜻)
      const arcs = [];
      for (let j = 0; j <= NP; j++) {
        arcs[j] = [0];
        for (let i = 1; i <= NR; i++) {
          const [xa, za] = gridT[i - 1][j], [xb, zb] = gridT[i][j];
          const pa = wp(0, xa, za), pb = wp(0, xb, zb);
          arcs[j][i] = arcs[j][i - 1] + pa.distanceTo(pb);
        }
      }
      const idT = [], idU = [];
      for (let i = 0; i <= NR; i++) {
        const rt = [], ru = [];
        for (let j = 0; j <= NP; j++) {
          const [x, z] = gridT[i][j];
          const p = wp(k, x, z, -drop), q = wp(k, x, z, -board);
          const arcFromEave = arcs[j][NR] - arcs[j][i];
          rt.push(top.v(p.x, p.y, p.z, dark, 1, [-x / PW, 1 - arcFromEave / TL]));
          ru.push(under.v(q.x, q.y, q.z, dark, 1.4 - 0.5 * (1 - rhoAt(i))));
        }
        idT.push(rt); idU.push(ru);
      }
      for (let i = 0; i < NR; i++) for (let j = 0; j < NP; j++) {
        top.quad(idT[i][j], idT[i][j + 1], idT[i + 1][j], idT[i + 1][j + 1]);
        under.quad(idU[i][j], idU[i][j + 1], idU[i + 1][j], idU[i + 1][j + 1]);
      }
      // 처마 끝 단면: 윗면과 밑면 처마 줄 사이를 바깥으로 막는다
      const ids = [];
      for (let j = 0; j <= NP; j++) {
        const [x, z] = gridT[0][j];
        const p = wp(k, x, z, -drop), q = wp(k, x, z, -board);
        ids.push([rim.v(p.x, p.y, p.z, rimC, 1), rim.v(q.x, q.y, q.z, rimC, 0.7)]);
      }
      const r0 = rim.idx.length;
      for (let j = 0; j < NP; j++) rim.quad(ids[j][0], ids[j][1], ids[j + 1][0], ids[j + 1][1]);
      const ix = rim.idx, pp = rim.pos;
      for (let t = r0; t < ix.length; t += 3) {   // 바깥(중심에서 먼 쪽)을 보게 감는다는 뜻
        const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3;
        const ux = pp[b] - pp[a], uy = pp[b + 1] - pp[a + 1], uz = pp[b + 2] - pp[a + 2], wx = pp[c] - pp[a], wy = pp[c + 1] - pp[a + 1], wz = pp[c + 2] - pp[a + 2];
        const nx = uy * wz - uz * wy, nz = ux * wy - uy * wx;
        const cx = (pp[a] + pp[b] + pp[c]) / 3, cz = (pp[a + 2] + pp[b + 2] + pp[c + 2]) / 3;
        if (nx * cx + nz * cz < 0) { const q = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = q; }
      }
    }
    top.orientY(t0, 1);
    under.orientY(0, -1);
    const mk = (geo, mat, cast = true) => { if (!geo) return; const me = new THREE.Mesh(geo, mat); me.castShadow = cast; me.receiveShadow = true; group.add(me); };
    mk(top.toGeometry(), M.shellMat ?? M.clayDouble);
    mk(under.toGeometry(), M.vcolDouble, false);
    mk(rim.toGeometry(), M.vcolDouble, false);
  }

  // ----- 기와 줄 -----
  const tileItems = [];
  {
    const col = [0, 0, 0], tmp = V();
    const a = V(), b = V(), p0 = V();
    for (let k = 0; k < 8; k++) {
      const nc = Math.ceil(S.xc / PW) + 1;
      for (let ci = -nc; ci < nc; ci++) {
        const xc = (ci + 0.5) * PW;
        const z0 = S.eaveZ(xc);
        let z = z0, row = 0;
        S.P(xc, z, p0);
        let last = p0.clone();
        const stepTo = (arc) => {
          let dz = arc;
          for (let it = 0; it < 4; it++) {
            const q = S.P(xc, z - dz, b);
            const d = q.distanceTo(last);
            if (d < 1e-6) break;
            dz *= arc / d;
          }
          z -= dz; last = S.P(xc, z, V());
        };
        stepTo(0.2 + TL / 2 - 0.02);
        for (let guard = 0; guard < 200; guard++, row++) {
          if (z < 0.5) break;
          if (abs(xc) - PW / 2 > z * TAN8 + 0.02) { stepTo(TL); continue; }   // 추녀마루 밖으로 나가면 빼고, 걸치기만 하면 깐다는 뜻
          const hh = hash2(ci, row, seed), h2 = hash2(ci + 7, row + 3, seed + 1), h3 = hash2(ci + 19, row + 11, seed + 2);
          const broken = h2 > 0.992;
          const pitch = (hh - 0.5) * 0.05 + (broken ? 0.06 * (h3 - 0.5) * 6 : 0);
          const yaw = (h2 - 0.5) * 0.05 + (broken ? 0.05 : 0);
          const lift = (h3 - 0.5) * 0.012 - (broken ? 0.012 : 0);
          const nL = S.N(xc, z, V()), tL = S.Tz(xc, z, V());
          const Yw = rotV(k, nL), Zw = rotV(k, tL);
          const Zr = Zw.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(Yw, Math.sin(pitch));
          const Yr = Yw.clone().multiplyScalar(Math.cos(pitch)).addScaledVector(Zw, -Math.sin(pitch));
          const Xw = V().crossVectors(Yw, Zw).normalize();
          const Xr = Xw.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(Zr, -Math.sin(yaw));
          const pos = wp(k, xc, z, 0).addScaledVector(Yw, lift);
          const arr = new Float32Array(16);
          setBasis(arr, 0, Xr, Yr, Zr, pos, 1 + (hh - 0.5) * 0.04, broken ? 0.85 : 1, 1 + (h2 - 0.5) * 0.06);
          tileColor(ci + k * 31, row, seed, col);
          if (broken) { col[0] *= 0.7; col[1] *= 0.7; col[2] *= 0.7; }
          tileItems.push({ mat: arr, col: [col[0], col[1], col[2]], x: pos.x, y: pos.y, z: pos.z });
          stepTo(TL);
        }
      }
    }
    const near = M.tileNear ? { geo: tilePairGeo(2), dist: 0, mat: M.tileNear } : { geo: tilePairGeo(2), dist: 0 };
    const g = chunkedLod(tileItems, [near, { geo: tilePairGeo(1), dist: 26 }], M.clay, { chunk: 7, hideAt: 120 });
    g.name = 'tiles';
    group.add(g);
  }

  // ----- 막새 -----
  {
    const list = [], base = new THREE.Color(0x7e8086);
    const Zr = V(), Yr = V(), tmpP = V();
    for (let k = 0; k < 8; k++) {
      for (let i = -Math.floor((S.xc - 0.32) / PW); i <= Math.floor((S.xc - 0.32) / PW); i++) {
        const x = i * PW, z = S.eaveZ(x);
        const hh = hash2(i, k + 5, seed);
        const nL = S.N(x, z, V()), tL = S.Tz(x, z, V());
        const Yw = rotV(k, nL), Zw = rotV(k, tL);
        const Xw = V().crossVectors(Yw, Zw).normalize();
        const beta = 0.2 + 0.05 * hh;
        Zr.copy(Zw).multiplyScalar(Math.cos(beta)).addScaledVector(Yw, Math.sin(beta));
        Yr.copy(Yw).multiplyScalar(Math.cos(beta)).addScaledVector(Zw, -Math.sin(beta));
        wp(k, x, z, 0, tmpP).addScaledVector(Zw, 0.02);
        const arr = new Float32Array(16);
        setBasis(arr, 0, Xw, Yr, Zr, tmpP);
        const kk = 0.8 + 0.3 * hh;
        list.push({ mat: arr, col: [base.r * kk, base.g * kk, base.b * kk * 0.97], x: tmpP.x, y: tmpP.y, z: tmpP.z });
      }
    }
    const bl = maksePairLods(M.textures);
    const levels = bl ? bl.levels.concat([{ geo: maksePlainGeo(), dist: bl.simpleDist }]) : [{ geo: maksePlainGeo(), dist: 0 }];
    const g = chunkedLod(list, levels, M.clayDouble, { chunk: bl?.chunk ?? 8, hideAt: 140 });
    g.name = 'makse';
    group.add(g);
    group.userData.makse = list.length * 2;
  }

  // ----- 추녀마루(여덟 줄) · 용두 · 잡상 · 꼭대기 -----
  const hipDir = (k) => { const th = ((k + 0.5) * Math.PI) / 4; return [Math.sin(th), Math.cos(th)]; };   // 면 0 이 +z 이고 면 k 는 k*45도 돌아간 면이라는 뜻
  const hipPath = (k, step) => {
    // 모서리(면 k 의 +x 쪽 끝, 방위 22.5도)에서 꼭대기 쪽으로. 면 k 로컬 좌표에서 psi=22.5도 선이라는 뜻
    const pts = [], r0 = S.rc, r1 = 0.42;
    const n = Math.max(6, Math.ceil((r0 - r1) / step));
    const sn = Math.sin(Math.PI / 8), cs = Math.cos(Math.PI / 8);
    for (let i = 0; i <= n; i++) {
      const r = r0 + (r1 - r0) * (i / n);
      pts.push(wp(k, r * sn, r * cs, -0.07));
    }
    return pts;
  };
  {
    const taper = (t) => 1 - 0.12 * smooth(0.6, 1, t);
    const capModel = ridgeCapModel(M.textures);
    const hipSc = 0.72;
    const meshesOf = (list) => {
      const g = new THREE.Group();
      for (const [geo, mat] of list) { if (!geo) continue; const me = new THREE.Mesh(geo, mat); me.castShadow = false; me.receiveShadow = true; g.add(me); }
      return g;
    };
    for (let k = 0; k < 8; k++) {
      const pts = hipPath(k, 0.45);
      if (capModel) {
        // 블렌더 적새 마디를 마루 곡선에 휘어 이어 붙인다. 가까이는 그것, 멀면 같은 구간의 코드 스윕이 그린다는 뜻
        const rc = ridgeCapChunks(capModel, pts, { sc: hipSc, taper, seed: seed + k });
        const holder = new THREE.Group();
        for (const ch of rc.chunks) {
          const lod = new THREE.LOD();
          lod.position.copy(ch.center);
          lod.addLevel(meshesOf([[ch.dark, M.clayDouble], [ch.white, M.plaster]]), 0);
          const d = new Mesh3(), w = new Mesh3();
          const tp = (t) => taper((ch.s0 + t * (ch.s1 - ch.s0)) / rc.len);
          ridgeTube(d, w, rc.sample(ch.s0, ch.s1, 0.5), hipSc, false, { taper: tp, whiteTint: [0.87, 0.85, 0.79] });
          const gd = d.toGeometry(), gw = w.toGeometry();
          gd?.translate(-ch.center.x, -ch.center.y, -ch.center.z); gw?.translate(-ch.center.x, -ch.center.y, -ch.center.z);
          lod.addLevel(meshesOf([[gd, M.claySeams], [gw, M.plaster]]), RIDGECAP_LOD.mid * 1.4, 0.1);
          holder.add(lod);
        }
        group.add(holder);
      } else {
        const d = new Mesh3(), w = new Mesh3();
        ridgeTube(d, w, pts, hipSc, true, { taper });
        group.add(meshesOf([[d.toGeometry(), M.claySeams], [w.toGeometry(), M.plaster]]));
      }
    }
    // 꼭대기: 팔각 적새 단 세 겹(기와 단 → 흰 단 → 덮개)이 추녀마루 여덟 줄을 한데 묶는다는 뜻
    const apex = S.height(0, 0);
    const cap = new Mesh3(), capW = new Mesh3();
    const octRing = (r, y0, h, tone, mesh, k = 1) => {
      const bot = [], topR = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + Math.PI / 8;
        const rr = r * (0.94 + 0.06 * (i % 2));
        bot.push(mesh.v(Math.cos(a) * rr, y0, Math.sin(a) * rr, tone, k * 0.8)); topR.push(mesh.v(Math.cos(a) * rr * 0.93, y0 + h, Math.sin(a) * rr * 0.93, tone, k));
      }
      for (let i = 0; i < 16; i++) { const j = (i + 1) % 16; mesh.tri(bot[i], topR[i], bot[j]); mesh.tri(bot[j], topR[i], topR[j]); }
      const c = mesh.v(0, y0 + h, 0, tone, k);
      for (let i = 0; i < 16; i++) mesh.tri(c, topR[(i + 1) % 16], topR[i]);
    };
    octRing(0.62, apex - 0.22, 0.2, DARK_C, cap);
    octRing(0.52, apex - 0.04, 0.16, [1, 1, 1], capW);
    octRing(0.42, apex + 0.1, 0.16, [1, 1, 1], capW);
    octRing(0.34, apex + 0.24, 0.12, CAP_C, cap);
    const gc = cap.toGeometry(), gw2 = capW.toGeometry();
    if (gc) { const me = new THREE.Mesh(gc, M.clayDouble); me.receiveShadow = true; group.add(me); }
    if (gw2) { const me = new THREE.Mesh(gw2, M.plaster); me.receiveShadow = true; group.add(me); }
    group.userData.apexTop = apex + 0.36;

    // 절병통: 블렌더 모델(상세·중간·단순). 안 읽혔으면 회전체 하나라는 뜻
    const fin = models?.pavilionFinial;
    const finMat = ridgeOrnamentSets(models).material;
    const finGroup = new THREE.LOD();
    finGroup.position.set(0, apex + 0.36, 0);
    if (fin?.detail) {
      finGroup.addLevel(new THREE.Mesh(fin.detail, finMat), 0);
      finGroup.addLevel(new THREE.Mesh(fin.mid, finMat), 25, 0.08);
      finGroup.addLevel(new THREE.Mesh(fin.far, finMat), 70, 0.08);
    } else {
      const prof = [[0.0, 0], [0.3, 0], [0.25, 0.1], [0.14, 0.215], [0.23, 0.45], [0.14, 0.64], [0.13, 0.72], [0.15, 0.85], [0.05, 1.0], [0.0, 1.2]].map(([r, y]) => new THREE.Vector2(r, y));
      const geo = new THREE.LatheGeometry(prof, 14);
      const colA = new Float32Array(geo.attributes.position.count * 3).fill(0.06);
      geo.setAttribute('color', new THREE.BufferAttribute(colA, 3));
      finGroup.addLevel(new THREE.Mesh(geo, M.clayDouble), 0);
    }
    for (const lv of finGroup.levels) lv.object.receiveShadow = true;
    group.add(finGroup);
    group.userData.finialTop = apex + 0.36 + 1.22;

    // 추녀마루 끝 용두와 마루 위 잡상 줄
    const orn = ridgeOrnamentSets(models);
    const yongdu = [], jabs = [[], [], [], [], [], [], []];
    const JAB_SCALE = 0.5;
    for (let k = 0; k < 8; k++) {
      const [dx, dz] = hipDir(k);
      const end = wp(k, S.rc * Math.sin(Math.PI / 8), S.rc * Math.cos(Math.PI / 8), 0);
      const yaw = Math.atan2(dx, dz);
      yongdu.push(new THREE.Matrix4().compose(V(end.x + dx * 0.12, end.y + 0.06, end.z + dz * 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.18, yaw, 0, 'YXZ')), V(0.8, 0.8, 0.8)));
      const full = hipPath(k, 0.12);
      for (let j = 0; j < o.jab; j++) {
        const dist = 0.9 + 0.5 * j;
        let acc = 0, idx = 0;
        for (let i = 1; i < full.length; i++) { acc += full[i].distanceTo(full[i - 1]); if (acc >= dist) { idx = i; break; } }
        const p = full[idx];
        const jm = new THREE.Matrix4().compose(V(p.x, p.y + 0.5, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0, 'YXZ')), V(JAB_SCALE, JAB_SCALE, JAB_SCALE));
        jabs[japsangKind(j)].push(jm);
      }
    }
    const mk3 = (set, list) => {
      if (!set || !list.length) return;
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
    mk3(orn.yongdu, yongdu);
    if (orn.japsang) orn.japsang.forEach((set, kind) => mk3(set, jabs[kind]));
  }

  // ----- 처마 밑: 서까래 · 부연 · 선자서까래 -----
  {
    const raf = [], rafRed = [], buy = [], rafEnd = [], buyEnd = [];
    const DEP = { rafter: 0.37, buyeon: 0.17, hip: 0.5, sarae: 0.2 };
    const TIP_IN = o.tipIn;
    let key = 0;
    const addRafter = (k, a, b, hRaf) => {
      const arr = new Float32Array(16);
      const { dir, x: bx, y: by } = beamMat(arr, 0, a, b);
      const h = hash2(key, 3, seed);
      const f = 0.85 + 0.3 * hRaf;
      const red = h > 0.86;
      const rcol = red ? [f, f, f] : [f, f * (h > 0.43 ? 1.12 : 0.95), f];
      (red ? rafRed : raf).push({ mat: arr, col: rcol, x: _m.x, y: _m.y, z: _m.z });
      const end = new Float32Array(16);
      setBasis(end, 0, bx, by, dir, b, 0.75, 0.75, 0.75);   // 마구리 모델은 서까래 반지름 0.095 기준이라 이 지붕 서까래(0.07)에 맞춰 줄인다는 뜻
      rafEnd.push({ mat: end, col: rcol, x: b.x, y: b.y, z: b.z });
      // 부연: 서까래 중심선 위로 한 단 올려 서까래 끝에서 더 나오게 한다
      const dd = b.clone().sub(a).normalize();
      const p1 = b.clone().addScaledVector(dd, TIP_IN - 0.02).add(V(0, DEP.rafter - DEP.buyeon, 0));
      const start = p1.clone().addScaledVector(dd, -(1.0 + TIP_IN));
      const arr2 = new Float32Array(16);
      const bd = beamMat(arr2, 0, start, p1);
      const kk = 0.85 + 0.3 * hash2(key, 5, seed);
      buy.push({ mat: arr2, col: [kk, kk, kk], x: p1.x, y: p1.y, z: p1.z });
      const end2 = new Float32Array(16);
      setBasis(end2, 0, bd.x, bd.y, bd.dir, p1, 0.9, 0.9, 0.9);
      buyEnd.push({ mat: end2, col: [kk, kk, kk], x: p1.x, y: p1.y, z: p1.z });
      key++;
    };
    const hwD = S.o.R * Math.sin(Math.PI / 8);     // 도리 한 변의 반길이: 이 안은 평행 서까래, 밖은 부채꼴이라는 뜻
    const zRoot = S.aD - 0.35;
    const sp = o.spacing;
    for (let k = 0; k < 8; k++) {
      const nF = Math.floor(hwD / sp);
      for (let i = -nF; i <= nF; i++) {
        const x = i * sp;
        const a = wp(k, x, zRoot, -DEP.rafter), b = wp(k, x, S.eaveZ(x) - TIP_IN, -DEP.rafter);
        addRafter(k, a, b, hash2(key, 1, seed));
      }
      // 선자서까래: 모서리 도리 위에서 부채꼴로 펼쳐 처마 모서리까지 이어진다는 뜻(좌우 두 쪽)
      const nFan = Math.max(1, Math.ceil((S.xc - 0.3 - hwD) / 0.28));
      const spF = (S.xc - 0.3 - hwD) / nFan;
      for (const sx of [1, -1]) for (let j = 1; j <= nFan; j++) {
        const f = j / nFan;
        const xe = hwD + j * spF;
        const a = wp(k, sx * (hwD + 0.55 * f), zRoot, -DEP.rafter), b = wp(k, sx * xe, S.eaveZ(xe) - TIP_IN, -DEP.rafter);
        addRafter(k, a, b, hash2(key, 1, seed));
      }
    }
    const lv = (near, far) => [{ geo: near, dist: 0 }, { geo: far, dist: 34 }];
    const vc = M.vcol;
    group.add(chunkedLod(raf, lv(roundBeamGeo(o.rafterR, false, false), roundBeamGeo(o.rafterR, true, false)), vc, { chunk: 20 }));
    if (rafRed.length) group.add(chunkedLod(rafRed, lv(roundBeamGeo(o.rafterR, false, true), roundBeamGeo(o.rafterR, true, true)), vc, { chunk: 20 }));
    group.add(chunkedLod(buy, lv(squareBeamGeo(o.buyeon, false), squareBeamGeo(o.buyeon, true)), vc, { chunk: 20 }));
    const bm = maguriModelLods(M.textures);
    if (bm) {
      group.add(chunkedLod(rafEnd, bm.raf.concat([{ geo: endPlateGeo(o.rafterR, false), dist: bm.simpleDist }]), vc, { chunk: bm.chunk }));
      group.add(chunkedLod(buyEnd, bm.buy.concat([{ geo: endPlateGeo(o.buyeon / 2, true), dist: bm.simpleDist }]), vc, { chunk: bm.chunk }));
    } else {
      group.add(chunkedLod(rafEnd, [{ geo: endPlateGeo(o.rafterR, false), dist: 0 }], vc, { chunk: 20 }));
      group.add(chunkedLod(buyEnd, [{ geo: endPlateGeo(o.buyeon / 2, true), dist: 0 }], vc, { chunk: 20 }));
    }
    group.userData.rafters = raf.length + rafRed.length;
  }

  // ----- 처마 밑: 추녀 · 사래 · 평고대 -----
  {
    const wood = new Mesh3(), dark = new Mesh3();
    const sarae = saraeHeadLods(M.textures), saraeHeads = [];
    const chunyeo = chunyeoHeadLods(M.textures), chunyeoHeads = [];
    const DEP = { hip: 0.5, sarae: 0.2 };
    const sn = Math.sin(Math.PI / 8), cs = Math.cos(Math.PI / 8);
    // 모서리 대각선 위 점: 처마 모서리에서 s 만큼 안쪽(s<0 이면 모서리 밖 꼬리)이라는 뜻
    const crease = (k, s, dy) => {
      const r = S.rc - s;
      const p = wp(k, r * sn, r * cs, dy);
      if (s < 0) p.y += 0.55 * (s / 0.6) ** 2 * (-s) / 0.6;   // 꼬리는 살짝 더 들린다는 뜻
      return p;
    };
    const t0 = S.rc - 0.9;   // 추녀는 꼭대기 가까이까지 지붕 밑을 가로지른다는 뜻
    for (let k = 0; k < 8; k++) {
      const pts = [], pts2 = [];
      for (let i = 0; i <= 24; i++) pts.push(crease(k, t0 + (-0.3 - t0) * (i / 24), -DEP.hip));
      sweepPath(wood, pts, rrect(0, -0.14, 0.28, 0.28, 0.035, 2), [1, 1, 1], { caps: true });
      if (chunyeo) {
        const tip = pts[pts.length - 1], dir = tip.clone().sub(pts[pts.length - 2]).normalize();
        const X = V().crossVectors(V(0, 1, 0), dir).normalize(), Y = V().crossVectors(dir, X).normalize();
        const arr = new Float32Array(16);
        setBasis(arr, 0, X, Y, dir, tip, 0.85, 0.85, 0.85);
        chunyeoHeads.push({ mat: arr, col: [1, 1, 1], x: tip.x, y: tip.y, z: tip.z });
      }
      for (let i = 0; i <= 10; i++) pts2.push(crease(k, 1.8 + (-0.2 - 1.8) * (i / 10), -DEP.sarae));
      sweepPath(wood, pts2, rrect(0, -0.08, 0.2, 0.16, 0.026, 2), [1, 1, 1], { caps: false });
      const tip = pts2[pts2.length - 1], pre = pts2[pts2.length - 2];
      const dir = tip.clone().sub(pre).normalize();
      const X = V().crossVectors(V(0, 1, 0), dir).normalize(), Y = V().crossVectors(dir, X).normalize();
      if (sarae) {
        const arr = new Float32Array(16);
        setBasis(arr, 0, X, Y, dir, tip, 0.9, 0.9, 0.9);
        saraeHeads.push({ mat: arr, col: [1, 1, 1], x: tip.x, y: tip.y, z: tip.z });
      } else {
        const plate = (w, h, z, c) => {
          const a = [[-w, -h], [w, -h], [-w, h], [w, h]].map(([px, py]) => dark.v(tip.x + X.x * px + Y.x * py + dir.x * z, tip.y + X.y * px + Y.y * py + dir.y * z, tip.z + X.z * px + Y.z * py + dir.z * z, c));
          dark.tri(a[0], a[1], a[2]); dark.tri(a[1], a[3], a[2]);
        };
        plate(0.1, 0.085, 0.0, rgb(0x4d1a12)); plate(0.07, 0.06, 0.006, rgb(0x2f7d68)); plate(0.04, 0.03, 0.012, rgb(0xa8402a));
      }
    }
    // 평고대: 처마 끝 기와 밑을 받치는 긴 널. 면마다 곡선을 따라 한 줄씩이라는 뜻
    for (let k = 0; k < 8; k++) {
      const pts = [], half = S.xc - 0.1, n = 18;
      for (let i = 0; i <= n; i++) { const x = -half + (2 * half * i) / n; pts.push(wp(k, x, S.eaveZ(x), -0.1)); }
      sweepPath(dark, pts, rrect(0, -0.07, 0.1, 0.14, 0.02, 2), [0.11, 0.028, 0.018], { caps: true });
    }
    if (sarae && saraeHeads.length) group.add(chunkedLod(saraeHeads, sarae, M.vcol, { chunk: 12 }));
    if (chunyeo && chunyeoHeads.length) group.add(chunkedLod(chunyeoHeads, chunyeo, M.vcol, { chunk: 12 }));
    const add = (mesh, mat) => { const g = mesh.toGeometry(); if (!g) return; const me = new THREE.Mesh(g, mat); me.castShadow = false; me.receiveShadow = true; group.add(me); };
    add(wood, M.woodBeam);
    add(dark, M.vcol);
  }

  group.userData.stats = { tiles: tileItems.length };
  return { group, S, apexY: S.apexY, rc: S.rc, stats: { tiles: tileItems.length, rafters: group.userData.rafters } };
}
