// 공원 광장 소품: 벤치, 가로등 기둥(발광은 만들지 않고 기둥만), 안내판. 전부 정점색 하나로 합친 지오메트리라서 InstancedMesh 로 찍는다는 뜻.
// 근거는 N서울타워 로드뷰(벤치·회색 가로등·초록 안내판). 치수는 눈대중이라 추정. 시드·크기만 받는 순수 함수(R26).
// 원점은 소품 밑 가운데, 정면(앞)이 +z 라는 뜻. 가로등의 불빛이 나올 자리는 lampHeadAt() 이 알려 준다(야간 광원 선언 담당이 쓴다)
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const WOOD = new THREE.Color(0x7a5a3c);
const IRON = new THREE.Color(0x2c2f33);
const POLE = new THREE.Color(0x6d7378);        // 로드뷰의 회색 가로등 기둥
const LENS = new THREE.Color(0xc9ccc4);
const BOARD = new THREE.Color(0x24473a);       // 안내판 바탕 짙은 초록
const PAPER = new THREE.Color(0xcfc8b0);

function paint(geo, color) {
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = color.r; a[i * 3 + 1] = color.g; a[i * 3 + 2] = color.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
const flat = (g) => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) n.deleteAttribute(k); return n; };
const merged = (list) => mergeGeometries(list.map(flat), false);
const rbox = (w, h, d, r = 0.01) => new RoundedBoxGeometry(w, h, d, 1, r);

/** 벤치: 나무 널 좌판 다섯 장 + 기울어진 등받이 셋 + 검은 철 옆틀(다리 · 팔걸이). 길이 1.6m, 앉는 높이 0.45m 라는 뜻 */
export function benchGeometry({ length = 1.6 } = {}) {
  const parts = [];
  for (let i = 0; i < 5; i++) parts.push(paint(rbox(length, 0.032, 0.075, 0.012).translate(0, 0.43, -0.17 + i * 0.085), WOOD));
  for (let i = 0; i < 3; i++) parts.push(paint(rbox(length, 0.085, 0.028, 0.01).rotateX(-0.2).translate(0, 0.62 + i * 0.115, -0.27 - i * 0.025), WOOD));
  for (const sx of [-length / 2 + 0.1, length / 2 - 0.1]) {
    parts.push(paint(new THREE.CylinderGeometry(0.018, 0.018, 0.43, 8).translate(sx, 0.215, 0.14), IRON));    // 앞다리
    parts.push(paint(new THREE.CylinderGeometry(0.018, 0.018, 0.88, 8).rotateX(-0.2).translate(sx, 0.44, -0.27), IRON));   // 뒷다리 겸 등받이 지지
    parts.push(paint(new THREE.CylinderGeometry(0.016, 0.016, 0.46, 8).rotateX(Math.PI / 2).translate(sx, 0.62, -0.02), IRON));   // 팔걸이
    parts.push(paint(rbox(0.04, 0.025, 0.5, 0.008).translate(sx, 0.40, -0.02), IRON));                          // 좌판 받침대
  }
  return merged(parts);
}

/** 가로등 기둥 한 대. 가는 원뿔 기둥 + 밑 플랜지 + 위에서 살짝 꺾인 팔 + 아래를 보는 원판 등갓. 높이 4.6m(추정)라는 뜻 */
export function lampPostGeometry({ height = 4.6 } = {}) {
  const parts = [];
  parts.push(paint(new THREE.CylinderGeometry(0.2, 0.22, 0.12, 12).translate(0, 0.06, 0), IRON));
  parts.push(paint(new THREE.CylinderGeometry(0.052, 0.085, height, 12).translate(0, height / 2, 0), POLE));
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, height - 0.15, 0), new THREE.Vector3(0, height + 0.18, 0), new THREE.Vector3(0.55, height + 0.12, 0));
  parts.push(paint(new THREE.TubeGeometry(curve, 8, 0.035, 8), POLE));
  // 등갓: 얕은 접시를 엎은 모양, 아래쪽은 밝은 렌즈
  const head = new THREE.LatheGeometry([new THREE.Vector2(0.0, 0.1), new THREE.Vector2(0.14, 0.09), new THREE.Vector2(0.27, 0.0), new THREE.Vector2(0.25, -0.03), new THREE.Vector2(0.0, -0.03)], 14);
  parts.push(paint(head.translate(0.62, height + 0.02, 0), POLE));
  parts.push(paint(new THREE.CircleGeometry(0.22, 14).rotateX(Math.PI / 2).translate(0.62, height - 0.015, 0), LENS));
  return merged(parts);
}

/** 가로등 불빛이 나오는 자리(기둥 밑 기준 로컬 좌표). 야간 광원 선언이 이 점을 쓴다는 뜻 */
export const lampHeadAt = (height = 4.6) => ({ x: 0.62, y: height - 0.02, z: 0 });

/** 안내판: 기둥 둘 + 짙은 초록 판 + 가운데 연한 안내 그림 자리. 폭 1.3m 높이 0.85m, 판 아래 1.0m 라는 뜻 */
export function signBoardGeometry({ width = 1.3, height = 0.85 } = {}) {
  const parts = [];
  for (const sx of [-width / 2 + 0.08, width / 2 - 0.08]) parts.push(paint(new THREE.CylinderGeometry(0.035, 0.035, 1.95, 8).translate(sx, 0.975, 0), IRON));
  parts.push(paint(rbox(width, height, 0.045, 0.012).translate(0, 1.0 + height / 2, 0), BOARD));
  parts.push(paint(rbox(width * 0.78, height * 0.62, 0.012, 0.004).translate(0, 1.0 + height / 2, 0.026), PAPER));
  return merged(parts);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _y = new THREE.Vector3(0, 1, 0);

/** 같은 소품 여러 개를 InstancedMesh 하나로 놓는다는 뜻. spots: [{x, y, z, yaw}] (yaw 0 이면 정면 +z) */
export function placeProps(geometry, spots, material, name) {
  const inst = new THREE.InstancedMesh(geometry, material, spots.length);
  spots.forEach((s, i) => {
    _q.setFromAxisAngle(_y, s.yaw);
    _m.compose(_p.set(s.x, s.y, s.z), _q, _s);
    inst.setMatrixAt(i, _m);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.computeBoundingSphere();
  inst.castShadow = true;
  inst.receiveShadow = true;
  inst.name = name;
  return inst;
}
