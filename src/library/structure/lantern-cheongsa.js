// 청사초롱과 그걸 든 사람 실루엣. 둘 다 정점색으로 칠한 작은 지오메트리이고, 켜진 불빛은 night.js 가 얹는다는 뜻.
// 시드 난수나 시계는 안 쓴다(R26 결정론). 원점은 사람이면 발 밑, 초롱이면 손잡이를 쥔 자리라는 뜻
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const RED = new THREE.Color(0xd8321e), BLUE = new THREE.Color(0x1d3a8c), WOOD = new THREE.Color(0x2a1a10), CLOTH = new THREE.Color(0x15151c);

/** 지오메트리 전체를 한 색으로 칠한다는 뜻 */
function tint(geo, color, shade = 1) {
  const n = geo.getAttribute('position').count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = color.r * shade; a[i * 3 + 1] = color.g * shade; a[i * 3 + 2] = color.b * shade; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  geo.deleteAttribute('uv');
  return geo;
}

/**
 * 청사초롱 한 개(높이 약 0.5m). 손잡이 끝이 원점이고 초롱은 그 아래 매달린다는 뜻.
 * 붉은 몸통에 청색 위아래 띠, 살대 때문에 가운데가 살짝 부푼 모양이다(사진 대조는 못 했다)
 */
export function cheongsaLanternGeo() {
  const part = (profile, color, shade = 1) => tint(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 14), color, shade);
  const geo = mergeGeometries([
    tint(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 5).translate(0, -0.1, 0), WOOD),                           // 손잡이 막대
    part([[0, -0.2], [0.07, -0.2], [0.075, -0.235], [0.1, -0.245], [0.1, -0.27], [0, -0.27]], BLUE),              // 윗 청띠
    part([[0.1, -0.27], [0.125, -0.32], [0.135, -0.38], [0.125, -0.44], [0.1, -0.48]], RED),                      // 붉은 몸통
    part([[0.1, -0.48], [0.1, -0.505], [0.07, -0.52], [0.07, -0.535], [0, -0.535]], BLUE),                       // 아랫 청띠
  ], false);
  return geo;
}

/** 초롱을 든 사람 실루엣(키 1.6m, 오른손이 앞으로). 어두운 옷 한 벌이라 불빛 웅덩이에 윤곽만 걸린다는 뜻 */
export function lanternBearerGeo() {
  const body = tint(new THREE.LatheGeometry([[0.0, 0], [0.2, 0], [0.19, 0.55], [0.15, 1.1], [0.17, 1.3], [0.1, 1.42], [0.0, 1.44]].map(([r, y]) => new THREE.Vector2(r, y)), 10), CLOTH, 1);
  const head = tint(new THREE.SphereGeometry(0.105, 8, 6).translate(0, 1.54, 0), new THREE.Color(0x3a2e28));
  const arm = tint(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 5).rotateX(Math.PI / 2.4).translate(0.19, 1.1, 0.16), CLOTH);
  return mergeGeometries([body, head, arm], false);
}

/** 사람 한 명이 든 초롱의 위치(사람 발 밑 기준 m). 손 높이 1.0m 라는 뜻 */
export const BEARER_HAND = { x: 0.19, y: 1.0, z: 0.36, drop: 0.34 };
