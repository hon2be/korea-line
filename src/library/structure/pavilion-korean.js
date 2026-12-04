// 한옥 팔각 정자 한 채. 돌계단 기단(팔각 여러 단) · 초석 · 기둥 여덟 · 창방 · 공포(블렌더) · 화반(블렌더) · 낙양각 · 장여 · 도리 · 벤치 · 팔각 지붕(roof-octagonal)을 쌓는다는 뜻.
// 하회마을·전주 한옥마을·죽녹원·월지 같은 곳이 같은 부품을 인자(크기·단 수·시드)만 바꿔 쓴다 (R26). 시드와 크기만 받는 순수 함수라 시계·Math.random 은 안 쓴다.
// 좌표: 정자 가운데가 원점, 기단 맨 아래(광장 바닥)가 y=0, 면 0 이 +z 를 본다는 뜻. 지붕은 기둥 둘레와 같은 방위(면 한가운데가 k*45도, 기둥은 모서리)다
// LOD 는 세 겹이다: ① 부품마다 상세·중간·단순(막새·기와·공포·장식 모두 자기 거리표), ② 정자 전체를 220m 밖에서 한 덩이 단순 모델로 바꾼다
import * as THREE from 'three/webgpu';
import { buildOctagonalRoof, octSurface, Mesh3, rrect, sweepPath, chunkedLod, setBasis, rgb, OCT_DEFAULTS } from '../architecture/roof-octagonal.js';
import { pavilionBeamPaint, pavilionNagyangPaint } from '../material/pavilion-dancheong.js';
import { ornamentClay } from '../material/ornament-clay.js';

const COS8 = Math.cos(Math.PI / 8), SIN8 = Math.sin(Math.PI / 8);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// 남산 팔각정에 맞춘 기본값. 근거와 약한 정도는 build-log/parts/25-nseoul-pavilion.md (로드뷰 비례로 어림한 값, 실측 아님)
export const PAVILION_DEFAULTS = {
  colR: 4.0,        // 기둥(=도리) 팔각의 외접 반지름
  colH: 3.85,       // 초석 위 기둥 길이
  colRad: 0.19,     // 기둥 아래쪽 반지름(배흘림이라 가운데가 조금 굵고 위가 가늘다)
  steps: 7,         // 돌계단 단 수 (로드뷰에서 7~8단)
  rise: 0.17,       // 한 단 높이
  tread: 0.30,      // 한 단 디딤 폭
  margin: 1.25,     // 기둥 둘레 바깥으로 남는 기단 윗면 폭(면 한가운데 수직)
  benchSkip: [0],   // 벤치를 안 두는 면 번호(출입 쪽)
  seed: 1,
  roof: {},         // roof-octagonal 인자 덮어쓰기(ovh · H · lift · swell · jab ...)
};

/** 정자 치수 표. 장면 쪽이 카메라·그림자·나무 비킴을 잡을 때도 쓴다는 뜻(순수 계산) */
export function pavilionDims(opts = {}) {
  const p = { ...PAVILION_DEFAULTS, ...opts };
  const roofOpts = { R: p.colR, ovh: 2.1, ...p.roof };
  const S = octSurface(roofOpts);
  const aCol = p.colR * COS8;
  const floorY = p.steps * p.rise;
  const aTop = aCol + p.margin;
  const aBottom = aTop + (p.steps - 1) * p.tread;
  const colBase = floorY + 0.2;
  const colTop = colBase + p.colH;
  const doriY = colTop + 0.96;
  const finialTop = doriY + S.apexY + 0.36 + 1.22;
  return { ...p, roofOpts, aCol, aTop, aBottom, rBottom: aBottom / COS8, floorY, colBase, colTop, doriY, apexY: doriY + S.apexY, finialTop, roofRadius: S.rc, side: 2 * p.colR * SIN8 };
}

// ---------- 지오메트리 도구 ----------
const _n = V(), _a = V(), _b = V(), _c = V();
/** 사각 면 하나를 dir 쪽을 보게 감아 m 에 넣는다는 뜻(법선을 계산해서 감기를 정한다) */
function quadFacing(m, ia, ib, ic, id, dir) {
  const P = m.pos;
  _a.set(P[ia * 3], P[ia * 3 + 1], P[ia * 3 + 2]); _b.set(P[ib * 3], P[ib * 3 + 1], P[ib * 3 + 2]); _c.set(P[ic * 3], P[ic * 3 + 1], P[ic * 3 + 2]);
  _n.crossVectors(_b.clone().sub(_a), _c.clone().sub(_a));
  if (_n.dot(dir) >= 0) { m.tri(ia, ib, ic); m.tri(ib, id, ic); } else { m.tri(ia, ic, ib); m.tri(ib, ic, id); }
}

/** 팔각 기단 한 단 모양의 단면(바닥, 모서리를 깎은 윗가장자리)을 면마다 둘러 만든다는 뜻. uv 는 미터라 화강암 재질이 그대로 입는다 */
function stepsGeometry(d) {
  const m = new Mesh3();
  const white = [1, 1, 1];
  const ch = 0.02;
  const corner = (a, k) => { const r = a / COS8, th = ((k + 0.5) * Math.PI) / 4; return [r * Math.sin(th), r * Math.cos(th)]; };
  for (let i = 0; i < d.steps; i++) {
    const a = d.aTop + (d.steps - 1 - i) * d.tread, y0 = i * d.rise, y1 = (i + 1) * d.rise;
    const prof = [[a, y0], [a, y1 - ch], [a - ch, y1]];   // (면 수직 거리, 높이)
    const side = 2 * a * Math.tan(Math.PI / 8);
    for (let k = 0; k < 8; k++) {
      const [x0, z0] = corner(a, k), [x1, z1] = corner(a, k + 1);
      const mid = Math.atan2(x0 + x1, z0 + z1);
      const out = V(Math.sin(mid), 0, Math.cos(mid));
      const rows = [];
      for (let j = 0; j < prof.length; j++) {
        const f = prof[j][0] / a;   // 깎은 가장자리는 안쪽으로 조금 물러선다는 뜻
        const jitter = 0.95 + 0.1 * (((i * 8 + k) * 2654435761) % 997) / 997;   // 단마다 돌 톤이 조금씩 다르다는 뜻
        const tone = white.map((q) => q * jitter);
        rows.push([m.v(x0 * f, prof[j][1], z0 * f, tone, 1, [0, prof[j][1] + i * 0.37]), m.v(x1 * f, prof[j][1], z1 * f, tone, 1, [side, prof[j][1] + i * 0.37])]);
      }
      for (let j = 0; j < prof.length - 1; j++) quadFacing(m, rows[j][0], rows[j][1], rows[j + 1][0], rows[j + 1][1], j === prof.length - 2 ? V(out.x, 1, out.z) : out);
    }
    // 윗면(디딤): 이 단 바깥 가장자리에서 다음 단 앞까지 팔각 띠. 맨 윗단은 가운데까지 채운다는 뜻
    const aIn = i === d.steps - 1 ? 0 : a - d.tread;
    const ring = (rad) => Array.from({ length: 8 }, (_, k) => { const [x, z] = corner(rad, k); return [x, z]; });
    const outer = ring(a - ch), inner = i === d.steps - 1 ? null : ring(aIn + 0.0);
    const ids = outer.map(([x, z]) => m.v(x, y1, z, white, 1, [x, z]));
    if (inner) {
      const ids2 = inner.map(([x, z]) => m.v(x, y1, z, white, 1, [x, z]));
      for (let k = 0; k < 8; k++) { const k2 = (k + 1) % 8; quadFacing(m, ids[k], ids[k2], ids2[k], ids2[k2], V(0, 1, 0)); }
    } else {
      const c = m.v(0, y1, 0, white, 1, [0, 0]);
      for (let k = 0; k < 8; k++) { const k2 = (k + 1) % 8; m.tri(c, ids[k2], ids[k]); }
      // 위를 보게 맞춘다
      const last = m.idx.length - 24;
      m.orientY(last, 1);
    }
  }
  return m.toGeometry();
}

/** 초석: 위가 좁은 둥근 돌. uv 는 미터라는 뜻 */
function chosokGeometry(rad = 0.29, h = 0.22) {
  const prof = [[0, 0], [rad, 0], [rad * 1.02, h * 0.22], [rad * 0.86, h * 0.55], [rad * 0.78, h * 0.86], [rad * 0.7, h], [0, h]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 14);
  const P = g.attributes.position, T = g.attributes.uv;
  for (let i = 0; i < P.count; i++) T.setXY(i, Math.atan2(P.getZ(i), P.getX(i)) * 0.3 + P.getY(i) * 0.3, P.getY(i));
  return g;
}

/** 배흘림 기둥: 가운데가 조금 굵고 위가 가는 회전체. uv 는 u 둘레 0~1 · v 높이 0~1(기둥 텍스처가 그대로 입는다) */
function columnGeometry(h, r, seg, uOff = 0) {
  const k = [[1.0, 0], [1.0, 0.06], [1.05, 0.3], [1.04, 0.55], [0.95, 0.85], [0.89, 1.0]];
  const prof = [new THREE.Vector2(0, 0)];
  for (const [f, t] of k) prof.push(new THREE.Vector2(r * f, h * t));
  prof.push(new THREE.Vector2(0, h));
  const g = new THREE.LatheGeometry(prof, seg);
  const P = g.attributes.position, T = g.attributes.uv;
  for (let i = 0; i < P.count; i++) T.setXY(i, T.getX(i) + uOff, P.getY(i) / h);
  return g;
}

/** 가로 부재(창방·장여): 길이 len(x), 두께 w(z), 높이 h(y), 모서리를 깎은 직사각 막대. uv 는 (길이 방향 m, 높이 m) 라서 단청 재질이 읽는다는 뜻 */
function beamGeometry(len, w, h, r) {
  const m = new Mesh3();
  const prof = rrect(0, 0, w, h, r, 2);   // (두께 방향, 높이)
  const rings = [];
  for (const x of [0, len]) rings.push(prof.map(([pz, py]) => m.v(x - len / 2, py - h / 2, pz, [1, 1, 1], 1, [x, py])));
  const K = prof.length;
  for (let k = 0; k < K; k++) { const k2 = (k + 1) % K; m.tri(rings[0][k], rings[0][k2], rings[1][k]); m.tri(rings[0][k2], rings[1][k2], rings[1][k]); }
  for (const [ri, flip] of [[0, true], [1, false]]) {
    const ring = rings[ri];
    const ids = prof.map(([pz, py], k) => m.v(m.pos[ring[k] * 3], m.pos[ring[k] * 3 + 1], m.pos[ring[k] * 3 + 2], [1, 1, 1], 1, [ri * len, py]));
    const c = m.v(ri * len - len / 2, 0, w / 2 - w / 2, [1, 1, 1], 1, [ri * len, h / 2]);
    for (let k = 0; k < K; k++) { const k2 = (k + 1) % K; if (flip) m.tri(c, ids[k2], ids[k]); else m.tri(c, ids[k], ids[k2]); }
  }
  // 바깥을 보게(부피 부호로 한꺼번에) 맞춘다는 뜻
  fixVolume(m);
  return m.toGeometry();
}

/** 둥근 도리: 길이 len(x), 반지름 r. uv 는 (길이 m, 둘레 m) */
function doriGeometry(len, r) {
  const m = new Mesh3();
  const n = 14;
  const circ = 2 * Math.PI * r;
  const rings = [];
  for (const x of [0, len]) {
    const ring = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; ring.push(m.v(x - len / 2, Math.sin(a) * r, Math.cos(a) * r, [1, 1, 1], 1, [x, (i / n) * circ])); }
    rings.push(ring);
  }
  for (let i = 0; i < n; i++) { m.tri(rings[0][i], rings[0][i + 1], rings[1][i]); m.tri(rings[0][i + 1], rings[1][i + 1], rings[1][i]); }
  for (const [x, flip] of [[0, true], [len, false]]) {
    const c = m.v(x - len / 2, 0, 0, [1, 1, 1], 1, [x, circ / 2]);
    const ids = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; ids.push(m.v(x - len / 2, Math.sin(a) * r, Math.cos(a) * r, [1, 1, 1], 1, [x, (i / n) * circ])); }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (flip) m.tri(c, ids[j], ids[i]); else m.tri(c, ids[i], ids[j]); }
  }
  fixVolume(m);
  return m.toGeometry();
}

/** 닫힌 덩이의 부피 부호가 음수면 감기를 뒤집어 법선이 바깥을 보게 한다는 뜻 */
function fixVolume(m) {
  let vol = 0;
  const P = m.pos;
  for (let t = 0; t < m.idx.length; t += 3) {
    const a = m.idx[t] * 3, b = m.idx[t + 1] * 3, c = m.idx[t + 2] * 3;
    vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  if (vol < 0) for (let t = 0; t < m.idx.length; t += 3) { const q = m.idx[t + 1]; m.idx[t + 1] = m.idx[t + 2]; m.idx[t + 2] = q; }
}

/** 낙양각: 기둥 사이 창방 밑에 걸리는 역 U자 판. 둘레에 당초가 도드라진다(재질). uv 는 앞면 미터 좌표라는 뜻 */
function nagyangGeometry(width, hang, band) {
  const w2 = width / 2;
  const s = new THREE.Shape();
  s.moveTo(-w2, -hang); s.lineTo(-w2, 0); s.lineTo(w2, 0); s.lineTo(w2, -hang);
  s.lineTo(w2 - band, -hang);
  // 안쪽은 아래가 열린 넓은 아치로 파인다(모서리를 둥글게)
  s.lineTo(w2 - band, -band * 1.6);
  s.quadraticCurveTo(w2 - band, -band, w2 - band * 2.3, -band);
  s.lineTo(-w2 + band * 2.3, -band);
  s.quadraticCurveTo(-w2 + band, -band, -w2 + band, -band * 1.6);
  s.lineTo(-w2 + band, -hang);
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.012, bevelSegments: 2, curveSegments: 6 });
}

/** 벤치 한 벌: 앉는 널 하나와 다리 둘. 어두운 나무색 정점색이라는 뜻 */
function benchGeometry(len, depth = 0.38, seatH = 0.46) {
  const m = new Mesh3();
  const wood = rgb(0x2a1a12);
  const slab = (x0, x1, y0, y1, z0, z1, k = 1) => {
    const p = [[x0, y0, z0], [x1, y0, z0], [x0, y1, z0], [x1, y1, z0], [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], [x1, y1, z1]].map((q) => m.v(q[0], q[1], q[2], wood, k));
    const f = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 6, 2], [1, 5, 3, 7], [2, 3, 6, 7], [4, 5, 0, 1]];
    for (const [a, b, c, d] of f) m.quad(p[a], p[b], p[c], p[d]);
  };
  slab(-len / 2, len / 2, seatH - 0.05, seatH, -depth / 2, depth / 2, 1.1);
  for (const sx of [-1, 1]) slab(sx * (len / 2 - 0.2) - 0.03, sx * (len / 2 - 0.2) + 0.03, 0, seatH - 0.05, -depth / 2 + 0.05, depth / 2 - 0.05, 0.8);
  slab(-len / 2 + 0.2, len / 2 - 0.2, seatH - 0.14, seatH - 0.1, -0.02, 0.02, 0.8);
  fixVolume(m);
  return m.toGeometry();
}

/** 블렌더 공포 모델이 안 읽혔을 때 쓰는 단순 공포(주두 + 익공 둘). +z 가 바깥이고 원점은 기둥 윗면이라는 뜻 */
function gongpoFallback() {
  const m = new Mesh3();
  const blue = rgb(0x24527a), teal = rgb(0x2f7d68), red = rgb(0xa8402a);
  const prof = (w, h) => rrect(0, 0, w, h, 0.02, 1);
  sweepPath(m, [V(0, 0, 0), V(0, 0.178, 0)].map((p) => p), rrect(0, 0, 0.4, 0.4, 0.03, 1), blue, { caps: true, up: V(1, 0, 0) });
  const arm = (y0, reach, h, rise) => {
    const path = [V(0, y0 + h / 2, -0.35), V(0, y0 + h / 2, reach * 0.8), V(0, y0 + h / 2 + rise * 0.9, reach)];
    sweepPath(m, path, prof(0.12, h), (i, t) => (t > 0.85 ? red : teal), { caps: true });
  };
  arm(0.178, 0.72, 0.2, 0.12);
  arm(0.378, 1.02, 0.24, 0.16);
  return m.toGeometry();
}

/** 정자를 220m 밖에서 대신 그리는 단순 모델: 지붕 곡면 coarse 한 겹 · 기둥 여덟 · 기단 두 단 */
function farModel(d, S) {
  const m = new Mesh3();
  const roof = rgb(0x4a4f56), col = rgb(0x7a2c20), stone = rgb(0x8f8a82);
  const NP = 4, NR = 6;
  const base = d.doriY;
  for (let k = 0; k < 8; k++) {
    const ph = (k * Math.PI) / 4, cs = Math.cos(ph), sn = Math.sin(ph);
    const g = [];
    for (let i = 0; i <= NR; i++) {
      const rho = 1 - i / NR, row = [];
      for (let j = 0; j <= NP; j++) {
        const psi = -Math.PI / 8 + (j / NP) * (Math.PI / 4);
        const t = S.tOf(Math.abs(psi)) * rho, x = t * Math.sin(psi), z = t * Math.cos(psi);
        row.push(m.v(x * cs + z * sn, base + S.height(x, z) - 0.03, -x * sn + z * cs, roof, 0.8 + 0.4 * (i / NR)));
      }
      g.push(row);
    }
    for (let i = 0; i < NR; i++) for (let j = 0; j < NP; j++) m.quad(g[i][j], g[i][j + 1], g[i + 1][j], g[i + 1][j + 1]);
  }
  m.orientY(0, 1);
  for (let k = 0; k < 8; k++) {
    const th = ((k + 0.5) * Math.PI) / 4, x = d.colR * Math.sin(th), z = d.colR * Math.cos(th);
    const box = (hw, y0, y1, c) => {
      const p = [[-hw, y0, -hw], [hw, y0, -hw], [-hw, y1, -hw], [hw, y1, -hw], [-hw, y0, hw], [hw, y0, hw], [-hw, y1, hw], [hw, y1, hw]].map(([a, b, c2]) => m.v(x + a, b, z + c2, c, 1));
      for (const [a, b, c2, e] of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 6, 2], [1, 5, 3, 7], [2, 3, 6, 7]]) m.quad(p[a], p[b], p[c2], p[e]);
    };
    box(0.19, d.colBase, d.colTop, col);
  }
  // 기단은 팔각 기둥 둘 합친 단순 띠
  for (const [a, y1] of [[d.aBottom, d.floorY * 0.5], [d.aTop, d.floorY]]) {
    const ring = Array.from({ length: 8 }, (_, k) => { const th = ((k + 0.5) * Math.PI) / 4, r = a / COS8; return [r * Math.sin(th), r * Math.cos(th)]; });
    const top = ring.map(([x, z]) => m.v(x, y1, z, stone, 1)), bot = ring.map(([x, z]) => m.v(x, 0, z, stone, 0.8));
    for (let k = 0; k < 8; k++) { const k2 = (k + 1) % 8; m.quad(bot[k], bot[k2], top[k], top[k2]); }
    const c = m.v(0, y1, 0, stone, 1);
    for (let k = 0; k < 8; k++) m.tri(c, top[(k + 1) % 8], top[k]);
  }
  const g = m.toGeometry();
  return g;
}

/**
 * 정자 한 채를 짓는다는 뜻.
 *  - opts: PAVILION_DEFAULTS 항목 (colR · colH · steps · rise · tread · margin · benchSkip · seed · roof{...})
 *  - M: 재질 묶음. { textures, stone(화강암 · metric uv), column(기둥 텍스처판), vcol, woodBeam, clay, clayDouble, claySeams, plaster, vcolDouble, shellMat, tileNear } 는 호출한 쪽(stages)이 만든다
 * 반환: { group, dims, roof, stats }
 */
export function buildKoreanPavilion(opts = {}, M = {}) {
  const d = pavilionDims(opts);
  const group = new THREE.Group();
  group.name = 'pavilion-korean';
  const full = new THREE.Group();
  full.name = 'pavilion-full';
  const models = M.textures?.models;
  const add = (geo, mat, { cast = true, parent = full } = {}) => { if (!geo) return null; const me = new THREE.Mesh(geo, mat); me.castShadow = cast; me.receiveShadow = true; parent.add(me); return me; };
  const faceQuat = (k) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (k * Math.PI) / 4, 0));
  const cornerQuat = (k) => new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ((k + 0.5) * Math.PI) / 4, 0));
  const faceDir = (k) => V(Math.sin((k * Math.PI) / 4), 0, Math.cos((k * Math.PI) / 4));
  const cornerPos = (k, r, y) => V(r * Math.sin(((k + 0.5) * Math.PI) / 4), y, r * Math.cos(((k + 0.5) * Math.PI) / 4));

  // ----- 기단과 초석 -----
  add(stepsGeometry(d), M.stone);
  const chosok = chosokGeometry();
  for (let k = 0; k < 8; k++) {
    const me = add(chosok, M.stone);
    me.position.copy(cornerPos(k, d.colR, d.floorY));
  }

  // ----- 기둥: 기둥마다 결 시작점이 다르게 uv 를 민다는 뜻 -----
  for (let k = 0; k < 8; k++) {
    const me = add(columnGeometry(d.colH, d.colRad, 14, (k * 0.37 + d.seed * 0.13) % 1), M.column);
    me.position.copy(cornerPos(k, d.colR, d.colBase));
  }

  // ----- 가로 부재: 창방(기둥 머리 사이) · 장여(공포 위) · 도리(둥근 마루도리) -----
  const side = d.side;
  const inst = (geo, mat, matrices, cast = true) => {
    const im = new THREE.InstancedMesh(geo, mat, matrices.length);
    matrices.forEach((mt, i) => im.setMatrixAt(i, mt));
    im.instanceMatrix.needsUpdate = true; im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false;
    full.add(im);
    return im;
  };
  const faceMat = (k, apo, y, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(faceDir(k).multiplyScalar(apo).setY(y), faceQuat(k), V(sx, sy, sz));
  const changY = d.colTop - 0.2, jangY = d.colTop + 0.72;
  inst(beamGeometry(side, 0.2, 0.3, 0.02), pavilionBeamPaint({ span: side, height: 0.3 }), Array.from({ length: 8 }, (_, k) => faceMat(k, d.aCol, changY)));
  inst(beamGeometry(side, 0.2, 0.2, 0.02), pavilionBeamPaint({ span: side, height: 0.2 }), Array.from({ length: 8 }, (_, k) => faceMat(k, d.aCol, jangY)));
  const doriR = 0.15, doriLen = side + 2 * doriR * Math.tan(Math.PI / 8) * 2.2;
  inst(doriGeometry(doriLen, doriR), pavilionBeamPaint({ span: doriLen, height: 2 * Math.PI * doriR }), Array.from({ length: 8 }, (_, k) => faceMat(k, d.aCol, d.doriY)));

  // 낙양각: 창방 밑에 걸린 역 U자 판. 면마다 하나라는 뜻
  const nag = nagyangGeometry(side - 0.34, 0.78, 0.15);
  inst(nag, pavilionNagyangPaint(), Array.from({ length: 8 }, (_, k) => faceMat(k, d.aCol + 0.1, d.colTop - 0.36)));

  // ----- 공포: 기둥 머리마다 하나, 바깥으로 뻗는다. 블렌더 모델(상세 · 중간 · 단순), 안 읽혔으면 단순 코드 공포 -----
  {
    const g = models?.pavilionGongpo;
    const items = [];
    for (let k = 0; k < 8; k++) {
      const p = cornerPos(k, d.colR, d.colTop), arr = new Float32Array(16);
      const q = cornerQuat(k), mt = new THREE.Matrix4().compose(p, q, V(1, 1, 1));
      arr.set(mt.elements);
      items.push({ mat: arr, col: [1, 1, 1], x: p.x, y: p.y, z: p.z });
    }
    const levels = g ? [{ geo: g.detail, dist: 0 }, { geo: g.mid, dist: 14 }, { geo: g.far, dist: 40 }] : [{ geo: gongpoFallback(), dist: 0 }];
    full.add(chunkedLod(items, levels, g ? ornamentClay() : M.vcolDouble, { chunk: 12, cast: true }));
  }
  // 화반: 두 기둥 사이 창방 위에서 장여를 받친다. 판이 낮아서 위아래로 늘여 쓴다는 뜻
  {
    const g = models?.pavilionHwaban;
    if (g) {
      const gap = (jangY - 0.1) - (changY + 0.15);
      const items = [];
      for (let k = 0; k < 8; k++) {
        const p = faceDir(k).multiplyScalar(d.aCol + 0.02).setY(changY + 0.15), arr = new Float32Array(16);
        arr.set(new THREE.Matrix4().compose(p, faceQuat(k), V(1.3, gap / 0.4, 1)).elements);
        items.push({ mat: arr, col: [1, 1, 1], x: p.x, y: p.y, z: p.z });
      }
      full.add(chunkedLod(items, [{ geo: g.detail, dist: 0 }, { geo: g.mid, dist: 14 }], ornamentClay(), { chunk: 12, cast: true }));
    }
  }

  // ----- 벤치: 로드뷰에서 난간은 안 보이고 기둥 사이 안쪽에 나무 벤치가 놓여 있다 -----
  {
    const mats = [];
    for (let k = 0; k < 8; k++) {
      if (d.benchSkip.includes(k)) continue;
      mats.push(faceMat(k, d.aCol - 0.34, d.floorY));
    }
    if (mats.length) inst(benchGeometry(side - 0.7), M.vcol, mats);
  }

  // ----- 지붕 -----
  const roof = buildOctagonalRoof({ ...d.roofOpts, seed: d.seed }, M);
  roof.group.position.y = d.doriY;
  full.add(roof.group);

  // ----- LOD: 가까이는 전체, 220m 밖은 단순 모델 한 덩이 -----
  const lod = new THREE.LOD();
  lod.addLevel(full, 0);
  const far = new THREE.Group();
  add(farModel(d, roof.S), M.vcolDouble, { cast: false, parent: far });
  lod.addLevel(far, 220, 0.05);
  group.add(lod);
  group.userData.dims = d;
  return { group, dims: d, roof, stats: { tiles: roof.stats.tiles, rafters: roof.stats.rafters } };
}
