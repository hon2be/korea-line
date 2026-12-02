// 재질들이 같이 쓰는 TSL 헬퍼 모음. 텍스처 없이 해시만으로 '블록 단위 톤 섞기' 같은 걸 하는 자리라는 뜻
import {
  float, vec2, color, mix, step, smoothstep, min, max, fract, sin, dot, fwidth, length, dFdx, dFdy, cross,
  positionWorld, positionLocal, positionView, normalWorld, normalLocal, normalView, faceDirection,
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

// 장면에서 '땅'으로 보는 높이들: 마당, 근정문 기단, 행각, 하월대, 상월대(월대 한 단 1.2m)라는 뜻
const FLOORS = [0, 0.8, 0.9, 1.2, 2.4];

/** 가장 가까운 바닥에서 위로 몇 미터 떴는지. 바닥 가까이 어둡게·이끼 끼게 할 때 쓴다는 뜻 */
export function groundDist(y, floors = FLOORS) {
  let d = float(9);
  for (const f of floors) {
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

/**
 * 기둥 자리 목록(colX, colZ)으로 지금 면의 '칸' 정보를 뽑는다는 뜻. 창방·창호 같은 칸 단위 무늬를 맞출 때 쓴다.
 * lane 은 면을 따라가는 좌표, left·right 는 그 칸을 감싼 두 기둥 좌표 (건물 로컬 좌표 기준)
 */
export function bayLane(colX, colZ) {
  const faceZ = step(normalLocal.x.abs(), normalLocal.z.abs());          // 정면·뒷면이면 1
  const lane = mix(positionLocal.z, positionLocal.x, faceZ);
  const pick = (list) => ({
    left: list.reduce((a, c) => max(a, mix(float(-999), float(c), step(float(c), lane))), float(-999)),
    right: list.reduce((a, c) => min(a, mix(float(999), float(c), step(lane, float(c)))), float(999)),
  });
  const px = pick(colX), pz = pick(colZ);
  return { lane, faceZ, left: mix(pz.left, px.left, faceZ), right: mix(pz.right, px.right, faceZ) };
}

/** 마름모 빗살 막대. a, b 는 두 대각 방향 좌표(간격으로 나눈 값), w 는 막대 굵기 비율이라는 뜻 */
export function diamondBars(a, b, w, aa) {
  const ta = a.fract().sub(0.5).abs(), tb = b.fract().sub(0.5).abs();
  const lo = float(0.5).sub(w).sub(aa), hi = float(0.5).sub(w).add(aa);
  const A = smoothstep(lo, hi, ta), B = smoothstep(lo, hi, tb);
  return { bars: max(A, B), knot: A.mul(B) };
}

/** 안료칠 아래 비치는 나뭇결 계산. 연륜 줄 · 옹이 · 마른 갈라짐 · 잔 섬유를 한 번에 낸다는 뜻 */
export function woodPaintNode(across, along, off, hex) {
  const g1 = vnoise(vec2(across.mul(7).add(off), along.mul(0.22)));
  const ringLine = smoothstep(0.8, 0.97, tri(across.mul(5.5).add(g1.mul(3)).add(off)));
  const fiber = vnoise(vec2(across.mul(60).add(off), along.mul(1.2)));
  // 옹이: 세로로 길쭉한 칸 안에 가끔 하나 앉힌다는 뜻
  const cell = vec2(across.div(1.1).add(off.mul(0.013)), along.div(2.4));
  const cid = cell.floor(), cf = cell.fract();
  const kp = vec2(hash21(cid.add(vec2(3.1, 1.3))), hash21(cid.add(vec2(7.7, 2.9)))).mul(0.6).add(0.2);
  const kd = length(cf.sub(kp).mul(vec2(1.1, 2.4)).div(vec2(0.2, 0.5)));
  const knot = step(0.8, hash21(cid)).mul(float(1).sub(smoothstep(0.55, 1.0, kd)));
  const g2 = vnoise(vec2(across.mul(9).add(off), along.mul(0.12)));
  const crack = float(1).sub(smoothstep(0, 0.014, g2.sub(0.5).abs()))
    .mul(smoothstep(0.55, 0.7, vnoise(vec2(across.mul(1.3).add(off), along.mul(0.1)))));
  const patch = vnoise(vec2(across.mul(0.8).add(off), along.mul(0.15)));
  let tone = color(hex).mul(mix(float(0.92), float(1.08), patch));
  tone = tone.mul(float(1).sub(ringLine.mul(0.1))).mul(fiber.sub(0.5).mul(0.1).add(1));
  tone = tone.mul(float(1).sub(knot.mul(0.22))).mul(float(1).sub(crack.mul(0.35)));
  const height = ringLine.mul(-0.0012).sub(crack.mul(0.0025)).add(fiber.sub(0.5).mul(0.0006)).sub(knot.mul(0.002));
  return { tone, ringLine, height };
}

/**
 * 높이값(미터) 하나로 면 요철을 만든다는 뜻. 화면 미분으로 기울기를 구해 법선을 비튼다 (텍스처 없이도 되는 범프).
 * 높이는 밀리미터~센티미터 단위로 작게 줘야 한다
 */
export function bumpNormal(h, scale = 1) {
  // 멀리서는 요철을 끄고 평평한 법선으로 돌아간다. 가는 기둥이 반짝이며 하얗게 날아가는 걸 막는다는 뜻
  const fade = float(1).sub(smoothstep(25, 90, positionView.z.negate()));
  h = h.mul(fade);
  const sx = dFdx(positionView), sy = dFdy(positionView);
  const r1 = cross(sy, normalView), r2 = cross(normalView, sx);
  const det = dot(sx, r1).mul(faceDirection);
  const grad = det.sign().mul(dFdx(h).mul(scale).mul(r1).add(dFdy(h).mul(scale).mul(r2)));
  return det.abs().mul(normalView).sub(grad).normalize();
}
