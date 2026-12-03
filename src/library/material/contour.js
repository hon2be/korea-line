// 등고선 줄눈의 런타임(TSL) 판. tools/texgen/lib/contour.mjs 와 같은 수학이라는 뜻:
// 높이장 H(u, v) 의 정수 등고선이 줄눈이고, 두 등고선 사이가 돌 한 장이다. 도메인 워핑(주기 노이즈 + 정수 조화 사인)으로 휘게 한다.
// 다른 점: 노이즈가 값 노이즈(해시)라서 texgen 의 그라디언트 노이즈와 모양이 같지 않다 (같은 시드여도 바이트·무늬가 다름).
// 줄눈까지 거리는 H 의 기울기(유한 차분, 한 번에 H 를 5번 읽는다)로 어림한다. 화면 하나에 넓게 깔면 비싸니 근경 재질에 쓰고,
// 먼 곳은 구운 텍스처(texgen)를 쓰는 걸 권한다. library 규칙(R26): stages import 금지, Math.random 금지 (시드 해시만)
//
// 쓰는 예
//  1) 박석: const f = warpedFlagstones({ rows: 6, colsMin: 4, colsMax: 7, sizeM: 8, seed: 3 })(positionWorld.xz.div(8)); 줄눈 마스크는 f.dist, 돌마다 색은 f.id
//  2) 돌담 층쌓기: strata({ axis: 'v', count: 9, sizeM: 3, warp: { amp: 0.12 } })(uv) → 층 번호 s.id 로 돌 높이·색을 바꾸고 s.dist 로 가로 줄눈
//  3) 논두렁: strata({ axis: 'v', count: 5, sizeM: 40, warp: { amp: 0.8, cells: 3 }, stretch: { amp: 0.6 } })(positionWorld.xz.div(40)) → s.dist 가 작은 곳이 두렁
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, mix, min, max, floor, fract, sin, dot, sqrt, mod, smoothstep, fwidth, positionWorld,
} from 'three/tsl';

const TAU = Math.PI * 2;
const hash11 = (x) => fract(sin(float(x).mul(12.9898).add(78.233)).mul(43758.5453));
const hash12 = (p) => fract(sin(dot(p, vec2(127.1, 311.7))).mul(43758.5453));

/** 주기가 period 인 값 노이즈 [-1, 1]. p 는 격자 단위 좌표, 이음새 없이 이어진다는 뜻 */
function valueNoise(p, period, seed) {
  const i = floor(p), f = fract(p);
  const w = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));       // 5차 보간
  const off = vec2(seed * 17.13, seed * 5.71);
  const corner = (dx, dy) => hash12(mod(i.add(vec2(dx, dy)), float(period)).add(off));
  return mix(mix(corner(0, 0), corner(1, 0), w.x), mix(corner(0, 1), corner(1, 1), w.x), w.y).mul(2).sub(1);
}

function fbm(uv, cells, octaves, gain, seed) {
  let sum = float(0), amp = 1, norm = 0, c = cells;
  for (let o = 0; o < octaves; o++) {
    sum = sum.add(valueNoise(uv.mul(c), c, seed + o * 131).mul(amp));
    norm += amp; amp *= gain; c *= 2;
  }
  return sum.div(norm);
}

/**
 * 높이장 함수를 만든다는 뜻 (texgen 의 heightField 와 같은 식). ramp 는 숫자나 노드(줄마다 달라지는 값), phase 는 조화 위상을 바꾸는 값.
 * 돌려주는 함수는 uv(vec2 노드) → 높이(float 노드)
 */
export function heightField({ ramp = [0, 1], stretch = null, warp = null, seed = 1, phase = 0 } = {}) {
  const amp = stretch?.amp ?? 0;
  const harm = amp ? [1, 2, 3].map((k) => ({ k, a: amp / (k * 1.8), ph: hash11(float(phase).add(k * 7.31 + seed * 0.37 + 71)).mul(TAU) })) : [];
  const bend = (x, which) => harm.reduce((s, { k, a, ph }) => s.add(sin(x.mul(TAU * k).add(ph).add(which * 1.7)).mul(a / (TAU * k))), float(0));
  const w = warp && warp.amp ? { cells: 2, octaves: 2, gain: 0.4, ...warp } : null;
  return (uv) => {
    const u = uv.x, v = uv.y;
    let h = float(ramp[0]).mul(u.add(bend(u, 0))).add(float(ramp[1]).mul(v.add(bend(v, 1))));
    if (w) h = h.add(fbm(uv, w.cells, w.octaves, w.gain, seed + 41).mul(w.amp));
    return h;
  };
}

/** H 한 점의 등고선 정보(노드 묶음): level(정수 띠 번호), t(띠 안 0~1), dist(가까운 줄눈까지 m), grad(미터당 레벨 변화량) */
export function contourAt(H, uv, { step = 1, sizeM = 1 } = {}) {
  const e = 1 / 1024;
  const h = H(uv).div(step);
  const gx = H(uv.add(vec2(e, 0))).sub(H(uv.sub(vec2(e, 0)))).div(2 * e * step);
  const gy = H(uv.add(vec2(0, e))).sub(H(uv.sub(vec2(0, e)))).div(2 * e * step);
  const g = max(sqrt(gx.mul(gx).add(gy.mul(gy))), float(0.25));
  const level = floor(h), t = fract(h);
  return { level, t, grad: g.div(sizeM), dist: min(t, float(1).sub(t)).div(g).mul(sizeM) };
}

/** 한 방향 등고선 줄(strata). 돌담 층·기와 줄·논두렁용. (uv) → { id, level, t, dist(m), size(m) } */
export function strata({ axis = 'v', count = 6, sizeM = 8, warp = null, stretch = null, seed = 1 } = {}) {
  const H = heightField({ ramp: axis === 'v' ? [0, count] : [count, 0], warp, stretch, seed });
  return (uv) => {
    const c = contourAt(H, uv, { sizeM });
    return { level: c.level, id: mod(c.level, float(count)), t: c.t, dist: c.dist, size: float(1).div(c.grad) };
  };
}

/**
 * 휘는 격자 판석. 가로 높이장(줄) + 줄마다 따로 만든 세로 높이장(돌 길이)을 겹친다는 뜻 (texgen 의 warpedFlagstones 와 같은 구조).
 * (uv) → { dist(줄눈까지 m), ix, iy(돌 번호), id(돌마다 0~1 해시), tu, tv(돌 안 0~1), w, h(돌 크기 m) }
 */
export function warpedFlagstones({
  rows = 6, colsMin = 4, colsMax = 7, sizeM = 8, seed = 1, shear = 0.22,
  rowWarp = { amp: 0.34, cells: 3, octaves: 2, gain: 0.35 }, rowStretch = { amp: 0.6 },
  colWarp = { amp: 0.28, cells: 4, octaves: 2, gain: 0.35 }, colStretch = { amp: 0.65 },
} = {}) {
  const Hrow = heightField({ ramp: [0, rows], warp: rowWarp, stretch: rowStretch, seed });
  return (uv) => {
    const a = contourAt(Hrow, uv, { sizeM });
    const j = mod(a.level, float(rows));
    const nc = floor(hash11(j.add(95 + seed * 1.3)).mul(colsMax - colsMin + 1)).add(colsMin);
    const off = hash11(j.add(96 + seed * 1.3)), sh = hash11(j.add(97 + seed * 1.3)).sub(0.5).mul(2 * shear);
    const base = heightField({ ramp: [nc, 0], warp: colWarp && { ...colWarp, amp: nc.mul(colWarp.amp * 0.3) }, stretch: colStretch, seed: seed + 7, phase: j.add(1) });
    const Hc = (p) => base(p.add(vec2(off.div(nc), 0))).add(sh.mul(a.t));
    const b = contourAt(Hc, uv, { sizeM });
    const ix = mod(b.level, nc).add(j.mul(8)), iy = j;
    return {
      dist: min(a.dist, b.dist), ix, iy, id: hash12(vec2(ix, iy)), tu: b.t, tv: a.t,
      w: float(1).div(b.grad), h: float(1).div(a.grad),
    };
  };
}

/**
 * 판석 한 장씩 색이 다르고 줄눈이 어두운 작은 재질. 월드 xz 를 sizeM 으로 나눠 읽는 평면용이라는 뜻.
 * 법선·AO 는 없다(범프 계산은 stages 에 있어 library 에서 못 쓴다). 줄눈 폭은 jointWidth(m)
 */
export function flagstoneMaterial({ sizeM = 8, seed = 1, base = 0x9a9288, joint = 0x3f3a30, jointWidth = 0.025, tone = 0.12, ...opts } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const f = warpedFlagstones({ sizeM, seed, ...opts })(positionWorld.xz.div(sizeM));
  const aa = fwidth(f.dist).mul(0.7).add(0.003);
  const line = float(1).sub(smoothstep(float(jointWidth * 0.5).sub(aa), float(jointWidth * 0.5).add(aa), f.dist));
  const c = vec3(base >> 16 & 255, base >> 8 & 255, base & 255).div(255);
  const stone = c.mul(float(1).add(f.id.sub(0.5).mul(tone * 2)));
  m.colorNode = mix(stone, vec3(joint >> 16 & 255, joint >> 8 & 255, joint & 255).div(255), line.mul(0.85));
  return m;
}
