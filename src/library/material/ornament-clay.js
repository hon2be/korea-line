// 지붕 장식(용두·취두·잡상) 흙 재질: 블렌더가 구워 넣은 정점색(기본색 × 정점 AO)에 흙빛 얼룩과 잔 알갱이를 얹는다는 뜻.
// 멀리 가면 요철이 스스로 꺼지도록 화면 한 픽셀이 덮는 길이(fwidth)를 본다. library 규칙(R26): stages import 금지
import * as THREE from 'three/webgpu';
import { float, vec3, mix, dot, smoothstep, fwidth, vertexColor, positionGeometry, normalWorld, mx_noise_float } from 'three/tsl';

let cached = null;

/** 정점색이 곧 기본색이라 색은 블렌더에서 정하고, 여기서는 얼룩·먼지·햇빛면만 더한다는 뜻 */
export function ornamentClay() {
  if (cached) return cached;
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.82, metalness: 0 });
  const p = positionGeometry;
  const mpp = fwidth(p.x).add(fwidth(p.y)).add(fwidth(p.z));
  const grainOn = float(1).sub(smoothstep(0.003, 0.01, mpp));
  const blotchOn = float(1).sub(smoothstep(0.02, 0.07, mpp));
  const big = mx_noise_float(p.mul(5.0));
  const fine = mx_noise_float(p.mul(48.0));
  let tone = vertexColor().rgb.mul(float(1).add(big.mul(0.12).mul(blotchOn)).add(fine.mul(0.06).mul(grainOn)));
  tone = tone.mul(float(1).add(normalWorld.y.mul(0.12)));   // 위를 보는 면은 먼지로 살짝 밝다는 뜻
  tone = mix(tone, vec3(dot(tone, vec3(0.3, 0.55, 0.15))), 0.12);
  m.colorNode = tone;
  cached = m;
  return m;
}
