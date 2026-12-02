// 재질들이 같이 쓰는 TSL 헬퍼 모음. 텍스처 없이 해시만으로 '블록 단위 톤 섞기' 같은 걸 하는 자리라는 뜻
import {
  float, vec2, mix, step, smoothstep, min, max, fract, sin, dot, fwidth, positionWorld, normalWorld,
} from 'three/tsl';

/** 정수 칸 번호 하나로 0~1 난수를 뽑는다는 뜻 (칸마다 톤이 다르게 보이게) */
export const hash11 = (x) => fract(sin(x.mul(12.9898).add(78.233)).mul(43758.5453));

/** 2차원 칸 번호로 0~1 난수를 뽑는다는 뜻 */
export const hash21 = (p) => fract(sin(dot(p, vec2(12.9898, 78.233))).mul(43758.5453));

/** 텍스처 없이 쓰는 부드러운 값 노이즈. 이미지 파일 없이 얼룩을 낸다는 뜻 */
export const vnoise = (p) => {
  const i = p.floor();
  const f = p.fract();
  const u = f.mul(f).mul(f.mul(-2).add(3));
  const a = hash21(i), b = hash21(i.add(vec2(1, 0)));
  const c = hash21(i.add(vec2(0, 1))), d = hash21(i.add(vec2(1, 1)));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
};

/** 삼각파. 0~1 사이를 오가며 지그재그 무늬를 낸다는 뜻 */
export const tri = (x) => x.fract().sub(0.5).abs().mul(2);

/**
 * 면이 바라보는 방향에 따라 위/옆 투영을 골라 돌이 늘어나지 않게 하는 월드 미터 좌표.
 * up 은 위를 보는 면이면 1 이라는 뜻
 */
export function planarUV() {
  const up = step(0.6, normalWorld.y.abs());
  const sideX = step(normalWorld.z.abs(), normalWorld.x.abs());
  const side = mix(vec2(positionWorld.x, positionWorld.y), vec2(positionWorld.z, positionWorld.y), sideX);
  return { uv: mix(side, vec2(positionWorld.x, positionWorld.z), up), up };
}

// 장면에서 '땅'으로 보는 높이들: 마당, 근정문 기단, 행각, 하월대, 상월대라는 뜻
const FLOORS = [0, 0.8, 0.9, 1.3, 2.6];

/** 가장 가까운 바닥에서 위로 몇 미터 떴는지. 바닥 가까이 어둡게·이끼 끼게 할 때 쓴다는 뜻 */
export function groundDist(y) {
  let d = float(9);
  for (const f of FLOORS) {
    const dd = y.sub(f);
    d = min(d, mix(float(9), max(dd, float(0)), step(-0.03, dd)));
  }
  return d;
}

/** 멀어져서 무늬가 픽셀보다 촘촘해지면 1 에 가까워진다는 뜻. 무늬를 평균색으로 풀어 줄 때 쓴다 */
export const farness = (coord, lo = 0.3, hi = 0.75) => smoothstep(lo, hi, fwidth(coord));

/** d 가 a~b 사이면 1 인 안티앨리어싱 띠라는 뜻 */
export const stripe = (d, a, b, aa) => smoothstep(float(a).sub(aa), float(a).add(aa), d)
  .mul(float(1).sub(smoothstep(float(b).sub(aa), float(b).add(aa), d)));
