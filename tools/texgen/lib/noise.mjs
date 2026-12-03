// 시드 고정 난수와 '이음새 없이 이어지는(periodic)' 노이즈 모음. Math.random 은 절대 안 쓴다는 뜻
// src/core/noise.js 는 이어붙이기(타일링)를 못 해서, 같은 갈래(그라디언트 노이즈·mulberry32)로 따로 만든 것이다.
// 좌표는 항상 (u, v) ∈ [0, 1) 이고, nx·ny 는 한 바퀴 안에 들어가는 격자 칸 수(정수)라는 뜻

export function mulberry32(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 정수 좌표 셋으로 32비트 해시를 뽑는다는 뜻 */
export function hash3(a, b, c) {
  let h = 0x9e3779b9 ^ Math.imul(a | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h ^= Math.imul(b | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  h ^= Math.imul(c | 0, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 16), 0x165667b1);
  return (h ^ (h >>> 15)) >>> 0;
}

/** 정수 좌표 → [0, 1) 난수 */
export const hashf = (a, b, c) => hash3(a, b, c) / 4294967296;

const ANGLES = 1024;
const GX = new Float32Array(ANGLES), GY = new Float32Array(ANGLES);
for (let i = 0; i < ANGLES; i++) { GX[i] = Math.cos((i / ANGLES) * Math.PI * 2); GY[i] = Math.sin((i / ANGLES) * Math.PI * 2); }

const wrap = (i, p) => (p > 0 ? ((i % p) + p) % p : i);
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/**
 * 주기가 있는 2차원 그라디언트 노이즈, 대략 [-1, 1]. x·y 는 격자 단위 좌표, px·py 는 한 바퀴 칸 수(0 이면 안 이어짐)라는 뜻
 */
export function gnoise(x, y, px, py, seed) {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const xa = wrap(x0, px), xb = wrap(x0 + 1, px), ya = wrap(y0, py), yb = wrap(y0 + 1, py);
  const g = (ix, iy, dx, dy) => { const a = hash3(ix, iy, seed) >>> 22; return GX[a] * dx + GY[a] * dy; };
  const n00 = g(xa, ya, fx, fy), n10 = g(xb, ya, fx - 1, fy);
  const n01 = g(xa, yb, fx, fy - 1), n11 = g(xb, yb, fx - 1, fy - 1);
  const u = fade(fx), v = fade(fy);
  const a = n00 + (n10 - n00) * u, b = n01 + (n11 - n01) * u;
  return (a + (b - a) * v) * 1.41421356;
}

/**
 * 이음새 없는 프랙탈 합. (u, v) 는 0~1, nx·ny 는 첫 옥타브의 칸 수.
 * 옥타브마다 칸 수가 두 배가 되니 가장자리에서 정확히 이어진다는 뜻. 결과는 대략 [-1, 1]
 */
export function fbm(u, v, nx, ny, seed, octaves = 4, gain = 0.5) {
  let sum = 0, amp = 1, norm = 0, fx = nx, fy = ny;
  for (let o = 0; o < octaves; o++) {
    sum += amp * gnoise(u * fx, v * fy, fx, fy, seed + o * 131);
    norm += amp; amp *= gain; fx *= 2; fy *= 2;
  }
  return sum / norm;
}

/** [-1, 1] 값을 [0, 1] 로 옮긴다는 뜻 */
export const n01 = (n) => n * 0.5 + 0.5;

/**
 * 이음새 없는 보로노이. 격자 nx×ny 칸마다 점 하나를 흔들어 놓고, 가장 가까운 점까지 거리(f1)와
 * 두 셀 경계까지의 실제 거리(edge, 칸 단위)를 구한다. 결과는 out 에 써서 재사용한다는 뜻.
 * 칸이 정사각형이 되게 nx·ny 비율을 그림 비율에 맞춰야 거리가 둥글다
 */
export function voronoi(u, v, nx, ny, seed, jitter, out) {
  const x = u * nx, y = v * ny;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  let best = 1e9, bx = 0, by = 0, bix = 0, biy = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(ix + i, nx), cy = wrap(iy + j, ny);
      const rx = i + 0.5 + (hashf(cx, cy, seed) - 0.5) * jitter - fx;
      const ry = j + 0.5 + (hashf(cx, cy, seed + 77) - 0.5) * jitter - fy;
      const d = rx * rx + ry * ry;
      if (d < best) { best = d; bx = rx; by = ry; bix = cx; biy = cy; }
    }
  }
  // 두 번째 패스: 가장 가까운 점과의 수직이등분선까지 거리의 최솟값이 경계 거리라는 뜻
  let edge = 1e9;
  for (let j = -2; j <= 2; j++) {
    for (let i = -2; i <= 2; i++) {
      const cx = wrap(ix + i, nx), cy = wrap(iy + j, ny);
      const rx = i + 0.5 + (hashf(cx, cy, seed) - 0.5) * jitter - fx;
      const ry = j + 0.5 + (hashf(cx, cy, seed + 77) - 0.5) * jitter - fy;
      const dx = rx - bx, dy = ry - by;
      const l2 = dx * dx + dy * dy;
      if (l2 < 1e-9) continue;
      const d = (0.5 * (rx + bx) * dx + 0.5 * (ry + by) * dy) / Math.sqrt(l2);
      if (d < edge) edge = d;
    }
  }
  out.f1 = Math.sqrt(best);
  out.edge = edge;
  out.rx = bx; out.ry = by;         // 쿼리점에서 가장 가까운 점으로 가는 벡터 (칸 단위)
  out.ix = bix; out.iy = biy;       // 그 셀의 번호 (이어붙여 감싼 값)
  return out;
}
