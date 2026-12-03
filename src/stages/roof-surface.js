// 팔작지붕 곡면. 앞뒤 면 · 옆 면(합각 아래 치마) · 합각 벽을 매개변수로 만들고, 기와·마루·처마 부재가 같은 곡면 함수를 쓴다는 뜻
// 좌표: 지붕 중심이 원점, 용마루는 x 방향, 앞(+z)이 정면. y 는 지붕 기준점(0)에서 잰다는 뜻
import * as THREE from 'three/webgpu';
import { clamp, sgn, Mesh3, rgb } from './roof-util.js';

const abs = Math.abs;
const TILE_W = 0.34, TILE_L = 0.28;   // 기와 한 쌍 폭과 한 줄 길이 (roof-tiles.js 의 PW · TL 과 같은 값이라는 뜻)

/**
 * 곡면 함수 묶음.
 *  - ex·ez: 처마 끝 반폭·반깊이, rise·run: 물매가 올라가는 높이와 거리 (run 넘으면 평탄)
 *  - gableX: 합각 벽의 x 위치. 없으면 우진각(추녀마루가 용마루 끝까지)이라는 뜻
 *  - lift·swell: 앙곡(모서리 들림)과 안허리곡(모서리가 바깥으로 나옴), ridgeLift: 용마루 양끝 들림
 * 추녀마루는 평면에서 45도로 눕는다. 기둥 둘레 처마 내밀기가 사방 같다는 가정이라는 뜻
 */
export function makeSurface({ ex, ez, rise, run = ez, lift = 0.8, swell = 0.7, gableX = null, ridgeLift = 0, board = 0.27, a = 0.32, p = 2.1 }) {
  const gOff = gableX == null ? Math.min(ex, ez) : clamp(ex - gableX, 0.5, Math.min(ex, ez));
  const rl = ex - gOff;                       // 용마루 반길이(합각 벽 x)
  const zp = Math.max(0, ez - gOff);          // 합각 벽 반폭. 내림마루가 추녀마루로 바뀌는 z
  const hasGable = gableX != null && zp > 0.2;

  // 처마 끝에서 지붕 안쪽으로 재는 정규화 거리 0~1 (hip 은 두 변 중 가까운 쪽)
  const qHip = (x, z) => clamp(Math.min(ez - abs(z), ex - abs(x)) / run, 0, 1);
  const qFront = (x, z) => clamp((ez - abs(z)) / run, 0, 1);
  const prof = (q) => rise * (a * q + (1 - a) * Math.pow(q, p));   // 처마는 완만하고 용마루는 가파른 오목 곡선이라는 뜻

  // mode 'f' 는 앞뒤 면(깊이 거리만 봄), 'h' 는 추녀마루로 접히는 면(옆 치마 포함)
  const height = (x, z, mode) => {
    const ax = abs(x), az = abs(z);
    const q = mode === 'f' ? qFront(x, z) : qHip(x, z), qq = qHip(x, z);
    const cw = Math.pow(clamp(ax / ex, 0, 1) * clamp(az / ez, 0, 1), 2.6);
    let y = prof(q) + lift * cw * Math.pow(1 - qq, 1.3);
    if (ridgeLift) y += ridgeLift * Math.pow(Math.min(1, ax / rl), 3) * q * q * q;
    return y;
  };
  const warp = (x, z, out) => {
    const ax = abs(x), az = abs(z), w = 1 - qHip(x, z);
    // 앞 처마선은 z 가 가운데에서 모서리로 갈수록 바깥으로 밀리고, 옆 처마선은 x 가 그렇게 밀린다는 뜻 (안허리곡)
    // 서로 곱하는 항은 자기 처마 가까이에서만 밀리게 해서 처마 한가운데가 갈라지지 않게 한다
    const fx = clamp(ax / ex, 0, 1), fz = clamp(az / ez, 0, 1);
    out[0] = x + sgn(x) * swell * Math.pow(fz, 2.4) * fx * fx * w;
    out[1] = z + sgn(z) * swell * Math.pow(fx, 2.4) * fz * fz * w;
    return out;
  };
  const _w = [0, 0];
  /** 곡면 위의 점. (x,z) 는 안허리곡을 넣기 전 평면 좌표라는 뜻 */
  const P = (x, z, mode = 'h', out = new THREE.Vector3(), dy = 0) => {
    warp(x, z, _w);
    return out.set(_w[0], height(x, z, mode) + dy, _w[1]);
  };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
  /** 위를 보는 법선 */
  const N = (x, z, mode = 'h', out = new THREE.Vector3()) => {
    const e = 0.12;
    P(x + e, z, mode, _a); P(x - e, z, mode, _b);
    P(x, z + e, mode, _c); P(x, z - e, mode, _d);
    _a.sub(_b); _c.sub(_d);
    out.crossVectors(_c, _a).normalize();
    if (out.y < 0) out.negate();
    return out;
  };

  const xbAt = (z) => (z <= zp ? rl : z + (ex - ez));     // 앞면이 z 에서 펼쳐지는 반폭 (추녀마루까지)
  const zhAt = (x) => zp + (x - rl);                       // 옆 치마가 x 에서 펼쳐지는 반폭

  return { ex, ez, rise, run, rl, zp, gOff, hasGable, board, P, N, height, warp, qHip, xbAt, zhAt, lift, swell };
}

const SIDE_STEP = 0.6;

/** 한 면(앞 또는 옆)의 격자 점 목록 (1사분면 기준). rows[j] = 줄마다 [x,z] 배열이라는 뜻 */
function faceRows(S, kind, cols) {
  const { ex, ez, rl, zp, gOff } = S;
  const nC = Math.max(2, Math.ceil(gOff / SIDE_STEP));
  const rows = [];
  if (kind === 'F') {
    const zs = [];
    if (zp > 0) { const nA = Math.max(1, Math.ceil(zp / SIDE_STEP)); for (let j = 0; j < nA; j++) zs.push((zp * j) / nA); }
    for (let k = 0; k <= nC; k++) zs.push(zp + (gOff * k) / nC);
    for (const z of zs) {
      const xb = S.xbAt(z), row = [];
      for (let i = 0; i <= cols; i++) row.push([-xb + (2 * xb * i) / cols, z]);
      rows.push(row);
    }
  } else {
    const M = Math.max(4, Math.ceil((2 * (zp + gOff)) / SIDE_STEP));
    for (let k = 0; k <= nC; k++) {
      const x = rl + (gOff * k) / nC, zh = S.zhAt(x), row = [];
      for (let m = 0; m <= M; m++) row.push([x, -zh + (2 * zh * m) / M]);
      rows.push(row);
    }
  }
  return rows;
}

/**
 * 기와 밑 바탕 면(윗면 · 밑면 · 처마 끝 단면 · 합각 벽)을 만든다는 뜻.
 * 윗면은 기와 밑동보다 조금 낮게 깔아 기와가 뚫고 나오지 않게 한다. 반환: { top, under, wall } 지오메트리
 */
export function buildShell(S, { drop = 0.035 } = {}) {
  const top = new Mesh3(), under = new Mesh3(), wall = new Mesh3();
  const cols = Math.max(24, Math.ceil((2 * S.ex) / 0.6));
  const dark = rgb(0x17120f), rimC = rgb(0x2a1e16);
  const v = new THREE.Vector3();
  const faces = [];
  for (const kind of ['F', 'S']) {
    const rows = faceRows(S, kind, cols);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (kind === 'F' && sx === -1) continue;      // 앞면 격자는 좌우 대칭 포함이라 z 부호만 뒤집는다는 뜻
      if (kind === 'S' && sz === -1) continue;      // 옆면 격자는 z 대칭 포함이라 x 부호만 뒤집는다는 뜻
      faces.push({ kind, rows, sx, sz });
    }
  }
  const mode = (kind) => (kind === 'F' ? 'f' : 'h');
  for (const f of faces) {
    const { rows, kind } = f;
    const R = rows.length, C = rows[0].length;
    const make = (mesh, dy, flipUnder) => {
      const id = [];
      // 윗면은 텍스처 uv 를 같이 준다는 뜻: u = 가로(안허리곡 전 평면 좌표)를 기와 한 쌍 폭으로 나눈 값, v = 처마 끝에서 안쪽으로 잰 호 길이를 줄 길이로 나눈 값
      // (기와 쌍을 까는 열 · 줄 간격과 같아서 바탕 면의 수키와 줄이 인스턴스 기와와 같은 자리에 선다)
      const withUV = !flipUnder;
      const pos = [], arc = [];
      for (let j = 0; j < R; j++) {
        const rowP = [];
        for (let i = 0; i < C; i++) {
          const [x, z] = rows[j][i];
          const X = x * (kind === 'S' ? f.sx : 1), Z = z * (kind === 'F' ? f.sz : 1);
          S.P(X, Z, mode(kind), v, dy);
          rowP.push({ p: v.clone(), lat: kind === 'F' ? X : Z, depth: clamp((S.ez - abs(Z)) / S.run, 0, 1) });
        }
        pos.push(rowP);
      }
      if (withUV) for (let i = 0; i < C; i++) {            // 맨 끝 줄(처마)에서 안쪽으로 호 길이를 쌓는다
        arc[R - 1] = arc[R - 1] ?? [];
        arc[R - 1][i] = 0;
        for (let j = R - 2; j >= 0; j--) { arc[j] = arc[j] ?? []; arc[j][i] = arc[j + 1][i] + pos[j][i].p.distanceTo(pos[j + 1][i].p); }
      }
      for (let j = 0; j < R; j++) {
        const rowIds = [];
        for (let i = 0; i < C; i++) {
          const { p, lat, depth } = pos[j][i];
          // 밑면은 처마 쪽이 조금 밝고 안쪽으로 갈수록 어둡다는 뜻 (빛이 덜 든다)
          rowIds.push(mesh.v(p.x, p.y, p.z, dark, flipUnder ? 1.4 - 0.5 * depth : 1, withUV ? [-lat / TILE_W, 1 - arc[j][i] / TILE_L] : null));
        }
        id.push(rowIds);
      }
      // 앞면은 줄이 z 방향, 옆면은 x 방향이라 감기는 방향이 다르다는 뜻 (아래서 법선을 보고 한 번에 맞춘다)
      for (let j = 0; j < R - 1; j++) {
        for (let i = 0; i < C - 1; i++) {
          const a = id[j][i], b = id[j][i + 1], c = id[j + 1][i], d = id[j + 1][i + 1];
          mesh.quad(a, b, c, d);
        }
      }
      return id;
    };
    // 감기는 방향을 계산으로 정한다: 윗면은 y+ 를, 밑면은 y- 를 보게
    const orient = (mesh, startIdx, wantY) => {
      const ix = mesh.idx;
      const a = ix[startIdx], b = ix[startIdx + 1], c = ix[startIdx + 2];
      const p = mesh.pos;
      const e1x = p[b * 3] - p[a * 3], e1z = p[b * 3 + 2] - p[a * 3 + 2];
      const e2x = p[c * 3] - p[a * 3], e2z = p[c * 3 + 2] - p[a * 3 + 2];
      const ny = e1z * e2x - e1x * e2z;                 // (e1 × e2).y
      if (ny * wantY < 0) for (let t = startIdx; t < ix.length; t += 3) { const tmp = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = tmp; }
    };
    const s0 = top.idx.length;
    f.topId = make(top, -drop, false);
    orient(top, s0, 1);
    const s1 = under.idx.length;
    f.underId = make(under, -S.board, true);
    orient(under, s1, -1);
  }

  // 처마 끝 단면: 윗면과 밑면 사이를 둘레를 따라 막는다는 뜻
  for (const f of faces) {
    const { rows, kind } = f;
    const row = kind === 'F' ? rows[rows.length - 1] : rows[rows.length - 1];
    const ids = [];
    for (let i = 0; i < row.length; i++) {
      const [x, z] = row[i];
      const X = x * (kind === 'S' ? f.sx : 1), Z = z * (kind === 'F' ? f.sz : 1);
      S.P(X, Z, mode(kind), v, -drop);
      const t = under.v(v.x, v.y, v.z, rimC, 1);
      S.P(X, Z, mode(kind), v, -S.board);
      const u = under.v(v.x, v.y, v.z, rimC, 0.7);
      ids.push([t, u, X, Z]);
    }
    const s = under.idx.length;
    for (let i = 0; i < ids.length - 1; i++) under.quad(ids[i][0], ids[i][1], ids[i + 1][0], ids[i + 1][1]);
    // 바깥(중심에서 먼 쪽)을 보게 감는다는 뜻
    const ix = under.idx, p = under.pos;
    for (let t = s; t < ix.length; t += 3) {
      const a = ix[t], b = ix[t + 1], c = ix[t + 2];
      const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
      const wx = p[c * 3] - p[a * 3], wy = p[c * 3 + 1] - p[a * 3 + 1], wz = p[c * 3 + 2] - p[a * 3 + 2];
      const nx = uy * wz - uz * wy, nz = ux * wy - uy * wx;
      const cx = (p[a * 3] + p[b * 3] + p[c * 3]) / 3, cz = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
      if (nx * cx + nz * cz < 0) { ix[t + 1] = c; ix[t + 2] = b; }
    }
  }

  // 합각 벽: 옆 치마 위끝에서 앞뒤 면 곡선까지 세로로 올린 판이라는 뜻
  const plaster = rgb(0xffffff);
  if (S.hasGable) {
    const n = Math.max(6, Math.ceil((2 * S.zp) / 0.3));
    for (const sx of [-1, 1]) {
      const ids = [];
      for (let i = 0; i <= n; i++) {
        const z = -S.zp + (2 * S.zp * i) / n, X = sx * S.rl;
        S.P(X, z, 'h', v, -0.0);
        const lo = wall.v(v.x, v.y, v.z, plaster, 1, [z, v.y]);
        S.P(X, z, 'f', v, 0.0);
        const hi = wall.v(v.x, v.y, v.z, plaster, 1, [z, v.y]);
        ids.push([lo, hi]);
      }
      const s = wall.idx.length;
      for (let i = 0; i < n; i++) wall.quad(ids[i][0], ids[i][1], ids[i + 1][0], ids[i + 1][1]);
      // 바깥(±x)을 보게 맞춘다는 뜻
      const ix = wall.idx, p = wall.pos;
      for (let t = s; t < ix.length; t += 3) {
        const a = ix[t], b = ix[t + 1], c = ix[t + 2];
        const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
        const wx = p[c * 3] - p[a * 3], wy = p[c * 3 + 1] - p[a * 3 + 1], wz = p[c * 3 + 2] - p[a * 3 + 2];
        const nx = uy * wz - uz * wy;
        if (nx * sx < 0) { ix[t + 1] = c; ix[t + 2] = b; }
      }
    }
  }
  return { top: top.toGeometry(), under: under.toGeometry(), wall: wall.toGeometry() };
}
