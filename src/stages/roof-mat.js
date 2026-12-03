// 지붕 부재용 정점색 재질. 기와 한 장 · 적새 · 취두 같은 작은 부재가 월드 좌표 줄무늬 대신 자기 좌표로 요철을 갖게 한다는 뜻
// 노이즈는 3차원이라 어느 방향으로 눕은 면에서도 늘어지지 않는다 (추녀마루처럼 비스듬한 관에서 가로 줄이 생기던 것을 막는다)
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, mix, dot, step, smoothstep, fwidth, fract, floor, uv, vertexColor, positionGeometry, normalWorld, mx_noise_float,
  texture, normalMap, instanceIndex,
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
  m.userData.roofClay = key;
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

// ---------- 구운 텍스처(roof-tile-gray) 재질 ----------
// 기와 쌍 인스턴스 정점색 기준 평균 밝기(선형)의 역수라는 뜻. 인스턴스 색(tileColor)은 절대 색이라, 텍스처에는 "평균 1 인 배율"로 곱히려고 나눈다
const INST_MEAN = 0.105;
const texCache = new Map();
/** 측정용: 만들어 둔 텍스처 재질 목록이라는 뜻 */
export const roofTexMaterials = () => [...texCache.entries()];

/**
 * 기와 한 쌍 인스턴스용 텍스처 재질. 한 쌍 uv 0~1 에 albedo · 거칠기 · 노멀을 입힌다는 뜻.
 *  - 인스턴스 색(줄·장마다 톤)은 자동으로 곱해지고, 정점색은 접합 어둡기(AO)로만 곱한다
 *  - 노멀은 실제 굴곡이 지오메트리에 이미 있어서 normalScale 로 낮춘다 (거시 굴곡이 두 번 겹치지 않게)
 *  - 인스턴스마다 좌우를 뒤집어 같은 쌍이 반복돼 보이는 것을 줄인다 (단면이 마루 기준 좌우 대칭이라 뒤집어도 맞는다는 뜻)
 */
export function roofTileTextured(assets, { normalScale = 0.4, gain = 1.7 } = {}) {
  const key = `tile|${normalScale}|${gain}`;
  if (texCache.has(key)) return texCache.get(key);
  const A = assets.roofTile;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const flip = step(0.5, fract(instanceIndex.toFloat().mul(0.61803).add(0.137))).toVarying('tileFlip');   // 인스턴스 번호는 정점 단계 값이라 varying 으로 넘긴다는 뜻
  const u = mix(uv().x, uv().x.negate(), flip);
  const tuv = vec2(u, uv().y);
  const p = positionGeometry;
  const big = mx_noise_float(p.mul(5.0));
  // 반복이 눈에 띄지 않게 큰 얼룩을 살짝 곱한다는 뜻 (멀면 평균으로 꺼진다)
  const mpp = fwidth(p.x).add(fwidth(p.y)).add(fwidth(p.z));
  const blotchOn = float(1).sub(smoothstep(0.02, 0.07, mpp));
  const albedo = texture(A.albedo, tuv).rgb.mul(gain / INST_MEAN);
  m.colorNode = albedo.mul(vertexColor()).mul(float(1).add(big.mul(0.08).mul(blotchOn)));
  m.roughnessNode = mix(float(0.7), float(1), texture(A.roughness, tuv).g);
  m.normalNode = normalMap(texture(A.normal, tuv), vec2(normalScale, normalScale));
  m.userData.roofTex = 'tile';
  texCache.set(key, m);
  return m;
}

/** 지붕 바탕 면(윗면)용 텍스처 재질. uv 는 buildShell 이 호 길이로 줬고, 노멀은 거시 굴곡이라 그대로 쓴다는 뜻 */
export function roofShellTextured(assets, { normalScale = 1, gain = 1.7 } = {}) {
  const key = `shell|${normalScale}|${gain}`;
  if (texCache.has(key)) return texCache.get(key);
  const A = assets.roofTile;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  const tuv = uv();
  const big = mx_noise_float(positionGeometry.mul(0.35));
  m.colorNode = texture(A.albedo, tuv).rgb.mul(gain).mul(float(1).add(big.mul(0.08)));
  m.roughnessNode = mix(float(0.7), float(1), texture(A.roughness, tuv).g);
  m.normalNode = normalMap(texture(A.normal, tuv), vec2(normalScale, normalScale));
  texCache.set(key, m);
  return m;
}
