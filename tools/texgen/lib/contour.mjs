// 등고선 줄눈 유틸. 높이장 H(u, v) 에서 H 가 정수가 되는 선(등고선)을 줄눈으로 쓰고, 두 등고선 사이를 돌 한 장으로 본다는 뜻.
// 도메인 워핑(노이즈로 좌표를 비튼다)을 하면 곧은 격자가 구불구불 휘는 판석·층·두렁이 된다. 순수 함수만 있다(난수는 시드 해시뿐).
// 같은 수학을 런타임 셰이더로 옮긴 것이 src/library/material/contour.js (노이즈 함수만 달라서 결과가 바이트까지 같지는 않다).
//
// 좌표는 noise.mjs 와 같이 (u, v) ∈ [0, 1) 이고 그림 한 장이 sizeM 미터라는 뜻. 이어붙이려면(타일링)
//  - 경사(ramp)는 정수여야 하고(그림 한 장에 줄·칸이 정수 개),
//  - 워핑은 주기 노이즈(noise.mjs 의 fbm)와 정수 조화(harmonics)만 쓴다. 이 파일은 둘 다 지킨다.
//
// 쓰는 예
//  1) 박석 마당: warpedFlagstones({ rows: 6, colsMin: 4, colsMax: 7, sizeM: 8, seed })(u, v, out) → out.dist 로 줄눈 마스크, out.ix·out.iy 로 돌마다 색
//  2) 돌담 층쌓기: strata({ axis: 'v', count: 9, sizeM: 3, warp: { amp: 0.12 }, seed }) → 층마다 out.level 로 돌 높이·색을 바꾸고 out.dist 로 가로 줄눈
//  3) 논두렁·다랑이: strata({ axis: 'v', count: 5, sizeM: 40, warp: { amp: 0.8, cells: 3 }, stretch: { amp: 0.6 } }) 를 지형 높이처럼 써서 두렁 선만 뽑는다
import { fbm, hashf } from './noise.mjs';

const EPS = 1 / 2048;
const TAU = Math.PI * 2;

/**
 * 이음새 없는 높이장을 만든다. H = ramp[0]·U + ramp[1]·V + amp·fbm 이고, U·V 는 좌표를 정수 조화 사인으로 늘였다 줄인 값이라는 뜻.
 * ramp: 한 장에 등고선이 몇 줄 지나는지(정수). stretch.amp(0~0.9): 줄·칸 폭의 들쭉날쭉함(작은 돌과 큰 돌이 섞인다). 합이 1 미만이라 단조롭다(접히지 않는다)
 * warp: { amp, cells, octaves, gain } 노이즈로 등고선을 구불거리게 한다. amp 는 등고 간격 단위(0.35 면 줄눈이 간격의 ±1/3 쯤 휜다)
 */
export function heightField({ ramp = [0, 1], stretch = null, warp = null, seed = 1, phase = 0 } = {}) {
  const harm = stretch ? [1, 2, 3].map((k) => ({ k, a: (stretch.amp ?? 0) / (k * 1.8), ph: hashf(k, 71 + phase, seed) * TAU })) : [];
  const bend = (x, which) => harm.reduce((s, { k, a, ph }) => s + (a / (TAU * k)) * Math.sin(TAU * k * x + ph + which * 1.7), x - x);
  const w = warp && warp.amp ? { cells: 2, octaves: 2, gain: 0.4, ...warp } : null;
  return (u, v) => {
    let h = ramp[0] * (u + bend(u, 0)) + ramp[1] * (v + bend(v, 1));
    if (w) h += w.amp * fbm(u, v, w.cells, w.cells, seed + 41 + phase, w.octaves, w.gain);
    return h;
  };
}

/**
 * 높이장 H 한 점에서 등고선 정보를 뽑는다는 뜻. step 은 등고 간격.
 * level: 몇 번째 띠인지(정수), t: 띠 안 위치 0~1(돌 안 좌표), dist: 가장 가까운 줄눈까지 거리(미터, 기울기로 어림),
 * grad: 미터당 레벨 변화량(1/grad 가 그 방향 돌 크기). 기울기가 너무 완만하면 하한 0.25 로 막는다
 */
export function contourAt(H, u, v, { step = 1, sizeM = 1 } = {}, out = {}) {
  const h = H(u, v) / step, level = Math.floor(h), t = h - level;
  const gx = (H(u + EPS, v) - H(u - EPS, v)) / (2 * EPS) / step;
  const gy = (H(u, v + EPS) - H(u, v - EPS)) / (2 * EPS) / step;
  const g = Math.max(0.25, Math.hypot(gx, gy));
  out.level = level; out.t = t; out.grad = g / sizeM; out.dist = (Math.min(t, 1 - t) / g) * sizeM;
  return out;
}

const wrapInt = (i, n) => ((i % n) + n) % n;
const wrap01 = (x) => ((x % 1) + 1) % 1;

/**
 * 한 방향만 쓰는 등고선 줄(strata) 함수를 만든다는 뜻. 돌담 층·기와 줄·논두렁처럼 줄이 한 방향으로 쌓이는 곳에 쓴다.
 * 옵션: axis('v' 면 가로줄, 'u' 면 세로줄), count(한 장에 줄 수, 정수), sizeM, warp, stretch, seed
 * 돌려주는 함수 (u, v, out) → out.id(줄 번호 0~count-1), out.level, out.t(줄 안 0~1), out.dist(m), out.size(그 줄 폭 m)
 */
export function strata({ axis = 'v', count = 6, sizeM = 8, warp = null, stretch = null, seed = 1 } = {}) {
  const H = heightField({ ramp: axis === 'v' ? [0, count] : [count, 0], warp, stretch, seed });
  const tmp = {};
  return (u0, v0, out = {}) => {
    const u = wrap01(u0), v = wrap01(v0);
    contourAt(H, u, v, { step: 1, sizeM }, tmp);
    out.level = tmp.level; out.id = wrapInt(tmp.level, count); out.t = tmp.t; out.dist = tmp.dist; out.size = 1 / tmp.grad;
    return out;
  };
}

/**
 * 휘는 격자 판석을 만드는 상위 함수라는 뜻. 가로 높이장(줄)과, 줄마다 따로 만든 세로 높이장(돌 길이)을 겹친다.
 * 줄마다 칸 수(colsMin~colsMax)·어긋남·기울기(shear)가 달라서 줄눈이 줄 사이에서 어긋나고, 약간 찌그러진 사각·오각이 섞인다.
 * 옵션: rows, colsMin, colsMax, sizeM, rowWarp/colWarp({amp,cells,octaves,gain}), rowStretch/colStretch({amp}), shear(기울기 최대, 칸 단위), seed
 * 돌려주는 함수 (u, v, out) → out.dist(줄눈까지 m), out.ix·out.iy(돌 번호, 색·높이 해시용), out.tu·out.tv(돌 안 0~1),
 * out.rx·out.ry(돌 가운데에서 떨어진 정도, 1.6m 단위. 기울어진 면 계산용), out.w·out.h(돌 크기 어림 m)
 */
export function warpedFlagstones({
  rows = 6, colsMin = 4, colsMax = 7, sizeM = 8, seed = 1, shear = 0.22,
  rowWarp = { amp: 0.34, cells: 3, octaves: 2, gain: 0.35 }, rowStretch = { amp: 0.6 },
  colWarp = { amp: 0.28, cells: 4, octaves: 2, gain: 0.35 }, colStretch = { amp: 0.65 },
} = {}) {
  const Hrow = heightField({ ramp: [0, rows], warp: rowWarp, stretch: rowStretch, seed });
  const perRow = Array.from({ length: rows }, (_, j) => {
    const nc = colsMin + Math.floor(hashf(j, 95, seed) * (colsMax - colsMin + 1));
    const off = hashf(j, 96, seed), sh = (hashf(j, 97, seed) - 0.5) * 2 * shear;
    const base = heightField({ ramp: [nc, 0], warp: colWarp && { ...colWarp, amp: colWarp.amp * nc * 0.3 }, stretch: colStretch, seed: seed + 7, phase: j + 1 });
    return { nc, off, sh, base };
  });
  const a = {}, b = {};
  return (u0, v0, out = {}) => {
    const u = wrap01(u0), v = wrap01(v0);
    contourAt(Hrow, u, v, { step: 1, sizeM }, a);
    const j = wrapInt(a.level, rows), R = perRow[j];
    const fr = a.t;
    const Hc = (uu, vv) => R.base(uu + R.off / R.nc, vv) + R.sh * fr;   // 줄 안 높이(fr)만큼 세로 줄눈이 기운다는 뜻 (fr 은 고정)
    contourAt(Hc, u, v, { step: 1, sizeM }, b);
    out.dist = Math.min(a.dist, b.dist);
    out.ix = wrapInt(b.level, R.nc) + j * 8; out.iy = j;
    out.tu = b.t; out.tv = a.t;
    out.rx = (b.t - 0.5) / b.grad / 1.6; out.ry = (a.t - 0.5) / a.grad / 1.6;
    out.w = 1 / b.grad; out.h = 1 / a.grad;
    return out;
  };
}
