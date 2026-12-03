// 지붕 부재용 정점색 재질. 기와 한 장 · 적새 · 취두 같은 작은 부재가 월드 좌표 줄무늬 대신 자기 좌표로 요철을 갖게 한다는 뜻
// 노이즈는 3차원이라 어느 방향으로 눕은 면에서도 늘어지지 않는다 (추녀마루처럼 비스듬한 관에서 가로 줄이 생기던 것을 막는다)
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, mix, dot, smoothstep, fwidth, fract, floor, uv, vertexColor, positionGeometry, normalWorld, mx_noise_float,
} from 'three/tsl';
import { bumpNormal, hash11 } from './shaders.js';

const cache = new Map();

/**
 * 기와 흙 재질. 정점색(+인스턴스 색) 위에 흙빛 얼룩과 잔 알갱이 요철을 얹는다는 뜻.
 *  - double 이면 양면, seams 이면 uv.y(길이 방향 미터)를 따라 덮개 기와 장 이음 홈을 판다는 뜻
 * 잔 요철은 화면 한 픽셀이 미터로 얼마인지(fwidth)를 보고 멀면 스스로 꺼진다. 먼 거리 지글거림(앨리어싱)을 막으려는 것
 */
export function roofClay({ double = false, seams = false } = {}) {
  const key = `${double}|${seams}`;
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: double ? THREE.DoubleSide : THREE.FrontSide });
  const p = positionGeometry;
  const mpp = fwidth(p.x).add(fwidth(p.y)).add(fwidth(p.z));            // 픽셀 하나가 덮는 길이(m)
  const grainOn = float(1).sub(smoothstep(0.0035, 0.011, mpp));          // 잔 알갱이는 가까울 때만
  const blotchOn = float(1).sub(smoothstep(0.02, 0.07, mpp));            // 큰 얼룩도 멀면 평균으로
  const midOn = float(1).sub(smoothstep(0.009, 0.03, mpp));              // 굽다 생긴 중간 크기 울퉁불퉁은 조금 더 멀리까지
  const big = mx_noise_float(p.mul(6.0));                                // 흙 얼룩 (약 17cm 덩어리)
  const mid = mx_noise_float(p.mul(19.0).add(vec3(3.1, 1.7, 5.3)));      // 약 5cm 울퉁불퉁
  const fine = mx_noise_float(p.mul(58.0));                              // 알갱이 (약 1.7cm)

  let tone = vertexColor().mul(float(1).add(big.mul(0.09).mul(blotchOn)).add(mid.mul(0.07).mul(midOn)).add(fine.mul(0.05).mul(grainOn)));
  tone = tone.mul(float(1).add(normalWorld.y.mul(0.1)));                 // 위를 보는 면은 먼지로 살짝 밝다는 뜻
  tone = mix(tone, vec3(dot(tone, vec3(0.3, 0.55, 0.15))), 0.14);

  let relief = fine.mul(0.0007).mul(grainOn).add(mid.mul(0.0022).mul(midOn)).add(big.mul(0.0012).mul(blotchOn));
  if (seams) {
    // 덮개 기와는 장마다 길이 0.32m. 장 사이 이음 홈은 어둡고 파이고, 장마다 톤이 다르다는 뜻
    const L = 0.32;
    const s = uv().y.div(L);
    const f = fract(s);
    const aa = fwidth(s).mul(1.5).add(0.004);
    const groove = float(1).sub(smoothstep(0.045, float(0.045).add(aa), f.min(float(1).sub(f))));
    const piece = hash11(floor(s).add(3.7));
    tone = tone.mul(mix(float(0.88), float(1.1), piece)).mul(float(1).sub(groove.mul(0.55)));
    relief = relief.sub(groove.mul(0.0035));
  }
  m.colorNode = tone;
  m.normalNode = bumpNormal(relief);
  cache.set(key, m);
  return m;
}

let plaster = null;
/**
 * 적새 흰 양성바름(회반죽) 재질. 월드 평면 노이즈 대신 부재 자기 좌표의 3차원 노이즈를 쓰고,
 * 잔 알갱이 요철은 픽셀당 길이로 거리 페이드한다는 뜻 (예전 재질은 2m 에서 바늘 알갱이 노이즈로 보였다)
 */
export function roofPlaster() {
  if (plaster) return plaster;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const p = positionGeometry;
  const mpp = fwidth(p.x).add(fwidth(p.y)).add(fwidth(p.z));
  const grainOn = float(1).sub(smoothstep(0.004, 0.012, mpp));
  const softOn = float(1).sub(smoothstep(0.03, 0.09, mpp));
  const big = mx_noise_float(p.mul(1.7));
  const mid = mx_noise_float(p.mul(14.0).add(vec3(2.3, 7.1, 4.4)));
  const fine = mx_noise_float(p.mul(48.0));
  let tone = vec3(0.87, 0.85, 0.79).mul(float(1).add(big.mul(0.1).mul(softOn)).add(mid.mul(0.05).mul(softOn)).add(fine.mul(0.03).mul(grainOn)));
  tone = tone.mul(float(1).sub(smoothstep(0.55, 0.9, big).mul(0.22)));   // 군데군데 그을린 얼룩
  m.colorNode = tone.mul(vertexColor());
  m.normalNode = bumpNormal(fine.mul(0.0006).mul(grainOn).add(mid.mul(0.0016).mul(softOn)));
  plaster = m;
  return m;
}
