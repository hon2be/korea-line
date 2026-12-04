// 방송탑·타워 재질 네 가지: 탑신 흰 콘크리트(줄눈·빗물 줄무늬·공기 원근), 어두운 반사 유리(밤엔 창이 켜짐), 정점색 도장 금속(창틀·마스트·건물), 코르텐 판.
// 모양 모델(블렌더 glb)은 재질을 비워 두고 정점색에 기본색 × 정점 AO 를 구워 놨다는 뜻이라, 여기서는 그 위에 얼룩·줄눈·반사만 얹는다.
// 높이 패턴은 positionGeometry(지오메트리 좌표, 광장 바닥 y=0)를 읽어서 타워를 어디에 놓아도 같다는 뜻. library 규칙(R26): stages import 금지
import * as THREE from 'three/webgpu';
import {
  float, vec3, mix, smoothstep, step, floor, fract, abs, max, min, atan, fwidth, dot, vertexColor, positionGeometry, normalLocal,
  positionWorld, mx_noise_float, hash as nodeHash,
} from 'three/tsl';
import { hazeLink } from '../../render/haze-link.js';

const lamps = () => hazeLink.uniforms.lamps;
const pixel = (p) => fwidth(p.x).add(fwidth(p.y)).add(fwidth(p.z));   // 화면 한 픽셀이 덮는 길이(m). 멀수록 잔 무늬를 꺼서 지글거림을 막는다는 뜻

/**
 * 탑신 흰 콘크리트. 흰 도장 위에 (1) 3m 마다 가는 가로 거푸집 줄눈 (2) 위에서 흘러내린 빗물 줄무늬 (3) 큰 얼룩을 얹는다.
 * 줄눈 간격은 추정이고 로드뷰엔 안 보이는 아주 옅은 선이라 5% 안쪽으로만 어둡다는 뜻.
 * aerialAt(world)->vec4(공기색, 투과율) 을 주면 높이·거리에 따라 공기 원근을 한 번 더 얹는다(scene 안개와 겹치니 aerial 로 세기를 조절).
 * 야간 LED 가 켜질 면이라 userData.led = true 로 표시해 둔다는 뜻 (색은 AG-S 가 emissiveNode 로 나중에 채운다)
 */
export function towerConcrete({ aerialAt = null, aerial = 0.55, tint = [0.86, 0.865, 0.87] } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.84, metalness: 0 });
  const p = positionGeometry;
  const mpp = pixel(p);
  const ang = atan(p.z, p.x);
  const streak = mx_noise_float(vec3(ang.mul(13.0), p.y.mul(0.05), float(3.1)));            // 둘레 따라 폭 0.5m, 세로로 20m 이어지는 줄
  const blotch = mx_noise_float(vec3(ang.mul(3.0), p.y.mul(0.012), float(7.7)));
  const fine = mx_noise_float(p.mul(9.0));
  const near = float(1).sub(smoothstep(0.015, 0.25, mpp));                                   // 가까울 때만 잔 무늬
  const f = fract(p.y.div(3.0));
  const jointD = min(f, float(1).sub(f)).mul(3.0);                                           // 가장 가까운 줄눈까지 거리(m)
  const joint = float(1).sub(smoothstep(0.008, max(fwidth(p.y), float(0.012)).add(0.008), jointD)).mul(near);
  const streakDark = smoothstep(0.05, 0.75, streak.mul(0.5).add(0.5)).mul(smoothstep(-0.4, 0.5, blotch)).mul(0.1);
  let col = vec3(...tint).mul(float(1).sub(streakDark)).mul(float(1).sub(joint.mul(0.05))).mul(float(1).add(fine.mul(0.012).mul(near)));
  col = col.mul(mix(vec3(1, 1, 1), vec3(0.97, 0.965, 0.95), smoothstep(0.2, 0.8, blotch.mul(0.5).add(0.5)).mul(0.5)));   // 큰 얼룩은 아주 옅은 따뜻한 회색
  if (aerialAt) {
    const a = aerialAt(positionWorld);
    col = mix(col, a.rgb, a.w.oneMinus().mul(aerial));
  }
  m.colorNode = col;
  m.userData.led = true;
  return m;
}

/**
 * 탑신 LED 켜기: 재질에 emissiveNode 를 얹는다는 뜻. 색·켜진 정도·정점 마스크(led 속성)는 호출한 쪽이 노드로 준다.
 * 아래쪽 투광기가 쏘아 올리는 모양이라 밑이 더 밝고 위로 갈수록 옅어지게 하고(추정), 3m 마디마다 아주 약한 결을 둔다는 뜻
 */
export function attachTowerLed(m, { color, amount, mask, dim = null }) {
  const y = positionGeometry.y;
  const rise = float(1.0).sub(smoothstep(8.0, 118.0, y).mul(0.45));
  const grain = float(1).add(mx_noise_float(vec3(y.mul(0.35), positionGeometry.x.mul(0.6), positionGeometry.z.mul(0.6))).mul(0.06));
  m.emissiveNode = color.mul(rise).mul(grain).mul(amount).mul(mask);
  // 밤엔 흰 도장이 약한 환경광만 받아도 밝아서 색이 옅어진다. 켜지면 바탕을 어둡게 눌러 색이 깊게 나오게 한다는 뜻
  if (dim) m.colorNode = m.colorNode.mul(float(1).sub(dim.mul(mask).mul(0.55)));
  m.userData.ledOn = true;
  m.needsUpdate = true;
  return m;
}

/**
 * 어두운 반사 유리. 색은 정점색(청회색)이고 주변 하늘을 거울처럼 비춘다는 뜻.
 * 밤(lamps)에는 둘레를 cols 칸 × rowH 높이로 나눈 창 칸 중 일부가 따뜻하게 켜진다. 칸 켜짐은 해시라서 같은 시각이면 같은 화면이다
 */
export function towerGlass({ cols = 72, rowH = 3.2, glow = 0.5, tintMul = 1.0, roughness = 0.11 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness, metalness: 0.85 });
  const p = positionGeometry;
  const mpp = pixel(p);
  const vc = vertexColor().rgb;
  const n = mx_noise_float(p.mul(0.6));
  m.colorNode = vc.mul(tintMul).mul(float(1).add(n.mul(0.15)));
  const ang = atan(p.z, p.x).div(Math.PI * 2).add(0.5);
  const cell = vec3(floor(ang.mul(cols).sub(0.5)), floor(p.y.div(rowH)), float(0));
  const h = nodeHash(cell.x.add(cell.y.mul(37.7)));
  const lit = step(0.58, h).mul(float(0.45).add(h.mul(0.4)));
  const farFade = float(1).sub(smoothstep(0.4, 2.5, mpp));                                   // 멀면 칸이 한 픽셀 아래라 평균으로 녹인다는 뜻
  m.emissiveNode = vec3(1.0, 0.76, 0.46).mul(mix(lit, float(0.5), float(1).sub(farFade))).mul(lamps()).mul(glow);
  return m;
}

/**
 * 정점색 도장 금속·콘크리트: 블렌더가 구운 기본색 × 정점 AO 위에 잔 얼룩만 얹는다는 뜻 (창틀·적백 마스트·송신탑·건물 흰 벽).
 * grain 은 얼룩 세기, 가까울 때만 나타난다
 */
export function towerVertexPaint({ roughness = 0.55, metalness = 0.1, grain = 0.07 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness, metalness });
  const p = positionGeometry;
  const near = float(1).sub(smoothstep(0.01, 0.3, pixel(p)));
  const big = mx_noise_float(p.mul(0.45));
  const fine = mx_noise_float(p.mul(6.5));
  const k = float(1).add(big.mul(grain).mul(1.2)).add(fine.mul(grain * 0.5).mul(near));
  m.colorNode = vertexColor().rgb.mul(k);
  return m;
}

/**
 * 코르텐 판(매표동): 정점색 적갈색 위에 1.2m 판 이음선과 녹물 줄무늬를 얹는다는 뜻. 판 크기는 로드뷰 어림이라 추정
 */
export function cortenPlate() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.78, metalness: 0.35 });
  const p = positionGeometry;
  const n = normalLocal;
  const near = float(1).sub(smoothstep(0.02, 0.35, pixel(p)));
  const along = mix(p.x, p.z, step(0.5, abs(n.x)));                                          // x 를 보는 벽은 z 방향으로 판이 늘어선다는 뜻
  const fu = fract(along.div(1.2)), fv = fract(p.y.div(1.2));
  const seam = max(float(1).sub(smoothstep(0.0, 0.012, min(fu, float(1).sub(fu)))), float(1).sub(smoothstep(0.0, 0.012, min(fv, float(1).sub(fv))))).mul(near);
  const rust = mx_noise_float(vec3(along.mul(1.7), p.y.mul(0.22), float(2.3)));
  const tone = float(1).add(rust.mul(0.22)).mul(float(1).sub(seam.mul(0.35)));
  m.colorNode = vertexColor().rgb.mul(tone);
  return m;
}
