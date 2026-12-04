// 정자 단청 재질 둘: 가로 부재(창방·장여·도리)용 띠, 기둥 사이 낙양각(역 U자 틀)용 당초 무늬.
// 부재마다 uv 를 미터로 받는다는 뜻: u 는 부재 길이를 따라(시작 끝이 0), v 는 면을 가로질러(아래가 0). 칠한 선은 칠 두께만큼 도드라진다(범프).
// 문양 구성(끝에 머리초 · 가운데 뇌록 바탕 · 위아래 긋기)은 남산 팔각정 로드뷰(2014)의 눈대중 해석이고 실제 문양 도감과 대조한 것이 아니다
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, mix, step, smoothstep, fwidth, sin, cos, abs, min, max, fract, dot, length, uv,
  positionWorld, positionView, normalView, faceDirection, dFdx, dFdy, cross, mx_noise_float,
} from 'three/tsl';

const cache = new Map();

/** 높이값(m) 하나로 면 요철을 만든다는 뜻. 화면 미분으로 기울기를 구해 법선을 비틀고, 멀면 꺼진다 */
function bump(h) {
  const fade = float(1).sub(smoothstep(18, 60, positionView.z.negate()));
  h = h.mul(fade);
  const sx = dFdx(positionView), sy = dFdy(positionView);
  const r1 = cross(sy, normalView), r2 = cross(normalView, sx);
  const det = dot(sx, r1).mul(faceDirection);
  const grad = det.sign().mul(dFdx(h).mul(r1).add(dFdy(h).mul(r2)));
  return det.abs().mul(normalView).sub(grad).normalize();
}
const tri = (x) => fract(x).sub(0.5).abs().mul(2);
const lin = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
// 안료 색(선형으로 바뀐다). 뇌록(청록)·석간주(붉은)·백토·청 은 단청 일반 색이름이고 값은 눈대중이라는 뜻
const GREEN = lin(0x2c6e58), GREEN_HI = lin(0x4f9a82), RED = lin(0xa23a2a), BLUE = lin(0x244c82), WHITE = lin(0xd9d4c2), DARK = lin(0x14282a);

/**
 * 가로 부재 단청. 길이 span(m), 면 높이 height(m)인 부재 한 개의 uv 를 읽는다는 뜻.
 * 양 끝 0.7m 는 머리초(톱니 경계로 겹겹이 쌓인 적·백·청 띠와 가운데 마름모), 그 사이는 뇌록 바탕에 당초 잎줄,
 * 위아래 가장자리는 긋기(어두운 테 · 흰 선 · 붉은 줄). 둥근 도리는 height 에 둘레 길이를 넣어 쓴다
 */
export function pavilionBeamPaint({ span = 3.0, height = 0.3 } = {}) {
  const key = `beam|${span}|${height}`;
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.72, metalness: 0 });
  const U = uv();
  const u = U.x, v = U.y;
  const e = min(u, float(span).sub(u));                       // 가까운 끝까지 거리
  const aa = fwidth(e).mul(1.1).add(0.0015);
  const vh = v.div(height);                                    // 0~1 면을 가로지르는 비율
  const edgeD = min(v, float(height).sub(v));                  // 위아래 가장자리까지 거리
  const aav = fwidth(v).mul(1.1).add(0.0015);

  const zig = tri(vh.mul(2.0)).mul(0.06);                      // 머리초 경계의 톱니
  const eh = e.add(zig);
  const lay = (b) => float(1).sub(smoothstep(float(b).sub(aa), float(b).add(aa), eh));   // 끝에서 b 안쪽이면 1
  let c = GREEN;
  // 당초 잎줄: 길이를 따라 출렁이는 선 두 가닥이 바탕 위에 엇갈려 그려진다는 뜻
  const wave = sin(u.mul(7.0).add(sin(vh.mul(6.2832)).mul(1.2)));
  const vine = smoothstep(0.55, 0.85, wave.mul(0.5).add(0.5)).mul(smoothstep(0.1, 0.3, vh).mul(float(1).sub(smoothstep(0.7, 0.9, vh))));
  c = mix(c, GREEN_HI, vine.mul(0.75));
  // 머리초: 안쪽에서 끝으로 붉은 선 · 흰 선 · 청 띠 · 뇌록 밭(가운데 마름모) · 흰 선 · 붉은 띠 · 청 끝이라는 뜻
  c = mix(c, RED, lay(0.70));
  c = mix(c, WHITE, lay(0.64));
  c = mix(c, BLUE, lay(0.58));
  c = mix(c, GREEN, lay(0.52));
  const dm = abs(e.sub(0.37)).div(0.15).add(abs(vh.sub(0.5)).div(0.34));
  c = mix(c, WHITE, float(1).sub(smoothstep(0.92, 1.0, dm)).mul(lay(0.52)));
  c = mix(c, RED, float(1).sub(smoothstep(0.5, 0.58, dm)).mul(lay(0.52)));
  c = mix(c, WHITE, lay(0.22));
  c = mix(c, RED, lay(0.18));
  c = mix(c, BLUE, lay(0.09));
  // 긋기: 위아래 가장자리 어두운 테 → 흰 선 → 붉은 줄
  const band = (a, b) => smoothstep(float(a).sub(aav), float(a).add(aav), edgeD).mul(float(1).sub(smoothstep(float(b).sub(aav), float(b).add(aav), edgeD)));
  c = mix(c, DARK, float(1).sub(smoothstep(0.012, 0.012 + 0.003, edgeD)).clamp(0, 1));
  c = mix(c, WHITE, band(0.012, 0.026));
  c = mix(c, RED, band(0.026, 0.046));
  // 바랜 정도: 월드 노이즈로 밝기를 흔들고 위쪽이 더 바랜다는 뜻
  const wear = mx_noise_float(positionWorld.mul(vec3(1.7, 5.0, 1.7)));
  c = c.mul(mix(float(0.78), float(1.08), wear.mul(0.5).add(0.5)));
  c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.12);
  m.colorNode = c;
  // 칠한 선과 머리초 띠가 칠 두께만큼 도드라진다는 뜻
  const relief = band(0.012, 0.046).mul(0.0014).add(lay(0.70).mul(0.0009)).add(vine.mul(0.0006));
  m.normalNode = bump(relief);
  m.userData.dancheong = key;
  cache.set(key, m);
  return m;
}

/**
 * 낙양각(기둥 사이 창방 밑에 걸리는 역 U자 틀) 재질. 틀 둘레를 따라 연한 당초 줄기가 말려 이어지고 바탕은 청록이다.
 * uv 는 판의 앞면 미터 좌표(압출 지오메트리 기본값)라는 뜻. 선이 바탕 위로 도드라진다
 */
export function pavilionNagyangPaint() {
  const key = 'nagyang';
  if (cache.has(key)) return cache.get(key);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.68, metalness: 0 });
  const U = uv();
  const x = U.x, y = U.y;
  const aa = fwidth(x).add(fwidth(y)).mul(0.8).add(0.0015);
  // 말려 나가는 줄기: 사인 줄기가 길이 방향으로 이어지고 마디마다 소용돌이 점이 앉는다는 뜻
  const s1 = abs(sin(x.mul(11.0).add(sin(y.mul(23.0)).mul(1.4))).mul(0.5).add(sin(y.mul(15.0).sub(x.mul(4.0))).mul(0.35)));
  const line = float(1).sub(smoothstep(float(0.18).sub(aa), float(0.18).add(aa), s1));
  const cell = vec2(fract(x.mul(4.5)), fract(y.mul(4.5))).sub(0.5);
  const dot1 = float(1).sub(smoothstep(float(0.1).sub(aa.mul(4)), float(0.1).add(aa.mul(4)), length(cell)));
  const swirl = max(line, dot1.mul(0.85));
  const base = mix(lin(0x1f6a58), lin(0x2f8a74), mx_noise_float(vec3(x.mul(3.0), y.mul(3.0), 0.5)).mul(0.5).add(0.5));
  let c = mix(base, lin(0xb9d8c6), swirl.mul(0.85));
  const wear = mx_noise_float(positionWorld.mul(2.3));
  c = c.mul(mix(float(0.8), float(1.06), wear.mul(0.5).add(0.5)));
  m.colorNode = c;
  m.normalNode = bump(swirl.mul(0.0016));
  cache.set(key, m);
  return m;
}
