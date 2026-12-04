// 광장 소품 재질 셋: 정점색 도장 금속·나무(난간·벤치·가로등), 노랑검정 사선띠 차단기 기둥, 화강암 석축.
// 모양을 만드는 부품이 정점색에 기본색을 넣어 두니까 여기서는 얼룩·사선띠·때만 얹는다는 뜻. library 규칙(R26): stages import 금지
import * as THREE from 'three/webgpu';
import {
  float, vec3, mix, smoothstep, step, fract, atan, fwidth, vertexColor, positionGeometry, positionWorld, normalWorld, mx_noise_float,
} from 'three/tsl';

// 화면 한 픽셀이 덮는 길이(m). 멀수록 잔 무늬를 꺼서 지글거림을 막는다는 뜻
const pixel = (p) => fwidth(p.x).add(fwidth(p.y)).add(fwidth(p.z));

/** 정점색 도장 재질. 알루미늄 파이프·검은 철·나무 벤치처럼 색은 지오메트리가 갖고, 잔 얼룩만 더한다는 뜻 */
export function propPaint({ roughness = 0.5, metalness = 0.2, grain = 0.06 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness, metalness });
  const p = positionGeometry;
  const near = float(1).sub(smoothstep(0.004, 0.06, pixel(p)));
  const fine = mx_noise_float(p.mul(38.0));
  const big = mx_noise_float(p.mul(1.6));
  m.colorNode = vertexColor().rgb.mul(float(1).add(big.mul(grain)).add(fine.mul(grain * 0.7).mul(near)));
  return m;
}

/**
 * 접이식 차단기 기둥. 아래 38cm 는 노랑·검정 사선띠(기둥을 따라 나선으로 감긴 45도 띠)이고 그 위는 알루미늄이라는 뜻.
 * 로드뷰에서 기둥 아랫도리만 줄무늬였다. 띠 폭 4.5cm 는 눈대중이라 추정. 멀리서 한 픽셀보다 가늘어지면 평균 색(주황빛 갈색)으로 녹인다
 */
export function hazardStripePost() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.25 });
  const p = positionGeometry;
  const ang = atan(p.z, p.x);
  const stripe = step(0.5, fract(p.y.add(ang.mul(0.06)).div(0.09)));
  const seen = float(1).sub(smoothstep(0.012, 0.05, pixel(p)));
  const band = mix(vec3(0.34, 0.27, 0.04), mix(vec3(0.62, 0.45, 0.02), vec3(0.025, 0.025, 0.025), stripe), seen);
  const low = step(p.y, 0.38);
  m.colorNode = mix(vertexColor().rgb, band, low);
  return m;
}

/**
 * 화강암 석축 재질. 정점색(블렌더가 구운 돌 톤 × 정점 AO)에 (1) 바닥 가까이 빗물·흙 때 (2) 돌마다 다른 큰 얼룩 (3) 가까이서만 보이는 잔 알갱이를 얹는다는 뜻.
 * 인스턴스 색(돌마다 밝기 흔들림)은 렌더러가 알아서 곱한다
 */
export function wallStoneMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.93, metalness: 0 });
  const p = positionGeometry;
  const w = positionWorld;
  const near = float(1).sub(smoothstep(0.004, 0.05, pixel(p)));
  const fine = mx_noise_float(p.mul(60.0));
  const blotch = mx_noise_float(w.mul(0.9));
  const grime = float(1).sub(float(1).sub(smoothstep(0.0, 0.55, w.y)).mul(0.22));       // 땅 가까운 50cm 는 때가 타서 어둡다는 뜻
  const top = normalWorld.y.mul(0.1).add(1.0);                                          // 위를 보는 면은 먼지로 살짝 밝다는 뜻
  let tone = vertexColor().rgb.mul(0.66).mul(float(1).add(blotch.mul(0.1)).add(fine.mul(0.08).mul(near))).mul(grime).mul(top);   // 로드뷰 석축이 짙은 회갈색이라 0.66 으로 눌렀다는 뜻
  tone = mix(tone, tone.mul(vec3(0.99, 1.0, 1.0)), smoothstep(0.2, 0.5, blotch.mul(0.5).add(0.5)).mul(0.5));   // 군데군데 누런 때
  m.colorNode = tone;
  return m;
}
