// 서수상 돌 재질: 줄눈 없는 화강암 알갱이 + 블렌더가 구운 정점 AO 로 파인 곳을 어둡게 한다는 뜻.
// 판석 줄눈을 월드에 깔지 않아서 몸통을 가로지르는 줄이 안 생긴다. uv 는 블렌더 상자 투영(미터)이라는 뜻
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, mix, smoothstep, dot, texture, normalMap, positionWorld, positionGeometry, vertexColor, uv as meshUV,
} from 'three/tsl';

/** 채도를 k 만큼 뺀다는 뜻 */
const gray = (c, k) => mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), k);

/**
 * textures.assets.bakseokSlab 의 알갱이만 쓰고(저주파 얼룩은 빼서 반복 티가 안 나게), 월드 노이즈로 얼룩을 다시 얹는다.
 * 정점 AO(COLOR_0 의 r)가 낮은 홈·접합부는 갈색 때가 끼고, 받침 가까이는 이끼가 낀다
 */
export function seosuGranite(textures, { tint = [1, 1, 1], normalScale = 0.55 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const T = textures.assets.bakseokSlab;
  const q = meshUV();
  const mir = (x) => float(1).sub(x.mul(0.5).fract().mul(2).sub(1).abs());   // 2m 주기로 오가는 거울 반복이라는 뜻
  const uvc = vec2(mir(q.x).mul(0.8).add(0.1), mir(q.y).mul(0.8).add(0.1));
  const noise = texture(textures.noise);
  const A = noise.sample(positionWorld.xz.add(positionWorld.y.mul(0.7)).div(32));
  const stain = smoothstep(0.58, 0.8, noise.sample(positionWorld.xz.add(positionWorld.y.mul(1.3)).div(3)).g);
  const ao = vertexColor().r;
  const grain = texture(T.albedo, uvc).rgb.sub(texture(T.albedo, uvc).level(float(6)).rgb).mul(1.1).add(vec3(0.562, 0.527, 0.478));
  let tone = gray(grain, 0.5).mul(vec3(0.93, 1.0, 1.04)).mul(vec3(...tint)).mul(float(1).sub(stain.mul(0.2))).mul(mix(float(0.88), float(1.06), A.g));
  // 홈 속은 어둡고 갈색 때, 위로 솟은 모서리는 닳아 살짝 밝다는 뜻
  tone = tone.mul(mix(float(0.3), float(1.0), ao.pow(1.5)));
  tone = mix(tone, tone.mul(vec3(0.74, 0.68, 0.6)), float(1).sub(ao).mul(0.55));
  // 받침 가까이(지오메트리 로컬 높이 0.14m 아래)는 이끼가 낀다는 뜻
  const lowK = float(1).sub(smoothstep(0.02, 0.16, positionGeometry.y)).mul(smoothstep(0.58, 0.82, A.g.add(stain.mul(0.3))));
  tone = mix(tone, tone.mul(0.6).add(vec3(0.07, 0.085, 0.035)), lowK.mul(0.6));
  m.colorNode = tone;
  m.roughnessNode = texture(T.roughness, uvc).g.mul(0.2).add(0.8).sub(stain.mul(0.1));
  // 큰 알갱이 결과 3.7배 작은 결을 섞어 2m 에서 점토처럼 매끈해 보이지 않게 한다는 뜻
  const nm = mix(texture(T.normal, uvc), texture(T.normal, uvc.mul(3.7).add(0.13)), 0.45);
  m.normalNode = normalMap(nm, vec2(normalScale));
  return m;
}
