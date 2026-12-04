// 02 N서울타워의 남산 팔각정. 재사용 부품(pavilion-korean · roof-octagonal)을 이 명소 자리에 앉히고, 재질을 만들어 넘기는 연결부라는 뜻.
// 팔각정은 탑신 기준 진북 312° 74m 에 선다 (research/02-materials.md §10). 장면 좌표는 북 +z · 동 -x 라서 x = -sin(방위)·거리 · z = cos(방위)·거리
// 정면(면 0)이 타워 쪽을 보게 돌려 앉힌다. 로드뷰에서 정자 계단이 광장 쪽으로 열려 있어서다
import * as THREE from 'three/webgpu';
import { buildKoreanPavilion } from '../library/structure/pavilion-korean.js';
import { graniteTextured, woodColumnTextured, woodBeam, vcolWeathered } from './kit.js';
import { roofClay, roofPlaster, roofShellTextured, roofTileTextured } from './roof-mat.js';

/** 팔각정이 선 자리: 탑신 기준 방위(진북, 도)와 거리(m) */
export const PAVILION_AT = { bearing: 312, dist: 74 };

/** 장면 좌표 (x, z). 북 +z · 동 -x 라는 뜻 */
export function pavilionXZ() {
  const th = (PAVILION_AT.bearing * Math.PI) / 180;
  return { x: -Math.sin(th) * PAVILION_AT.dist, z: Math.cos(th) * PAVILION_AT.dist };
}

/** 팔각정에 쓰는 재질 묶음. 재사용 부품은 stages 를 못 불러서 여기서 만들어 넘긴다는 뜻 */
function pavilionMaterials(textures) {
  const hasTile = !!textures.assets?.roofTile && !/[?&]rooftex=0/.test(location.search);
  return {
    textures,
    stone: graniteTextured(textures, { tint: [0.60, 0.58, 0.56] }),
    column: woodColumnTextured(textures),
    vcol: vcolWeathered(textures),
    vcolDouble: vcolWeathered(textures, { double: true }),
    woodBeam: woodBeam(textures),
    clay: roofClay(),
    clayDouble: roofClay({ double: true }),
    claySeams: roofClay({ double: true, seams: true }),
    plaster: roofPlaster(),
    shellMat: hasTile ? roofShellTextured(textures.assets) : roofClay({ double: true }),
    tileNear: hasTile ? roofTileTextured(textures.assets, { gain: 2.3 }) : null,
  };
}

/** 팔각정을 parts.pavilion 에 얹는다는 뜻. 반환: { group, dims, x, z } (카메라·검수가 치수를 읽는다) */
export function addPavilion(parts, { textures, focus }) {
  const { x, z } = pavilionXZ();
  const y = Math.max(0, parts.groundAt(x, z));
  const built = buildKoreanPavilion({ seed: 11 }, pavilionMaterials(textures));
  const g = built.group;
  g.name = 'pavilion-namsan';
  g.position.set(x, y, z);
  g.rotation.y = Math.atan2(-x, -z);   // 정면(+z)이 타워(원점) 쪽을 본다는 뜻
  parts.pavilion.add(g);
  parts.pavilionInfo = { x, z, y, dims: built.dims, yaw: g.rotation.y };

  // 지오메트리만 치운다(재질은 캐시라 다른 곳도 쓴다는 뜻)
  parts.hooks.dispose.push(() => g.traverse((o) => { if (o.isMesh || o.isInstancedMesh) o.geometry?.dispose(); }));

  // 디테일 샷 자리를 팔각정 앞 12m 로 바꾼다 (타워 쪽에서 정자를 올려다보는 처마·단청·돌계단 구도라는 뜻)
  if (focus?.details) {
    const d = built.dims;
    const toward = new THREE.Vector3(-x, 0, -z).normalize();
    focus.details[2] = {
      pos: new THREE.Vector3(x, 0, z).addScaledVector(toward, 12 + d.rBottom * 0.2).setY(y + 1.7),
      look: new THREE.Vector3(x, y + d.colTop - 1.2, z),
      fov: 40, fovTo: 34, slide: 3.6,
    };
  }
  // 정자와 타워가 한 화면에 드는 구도(플랜 샷 1)를 새 id 'pavilion' 으로 덧붙인다 (기존 id 값은 건드리지 않는다는 뜻).
  // 서쪽 광장에서 정자 너머 타워를 올려다보며 천천히 밀고 들어간다
  if (focus) {
    const d = built.dims;
    const away = new THREE.Vector3(x, 0, z).normalize();   // 타워 반대쪽(서쪽 광장 쪽)이라는 뜻
    const at = (dist) => new THREE.Vector3(x, 0, z).addScaledVector(away, dist).setY(y + 1.7);
    const aim = new THREE.Vector3(x, y + d.colTop + 1.2, z);
    focus.shots ??= {};
    focus.shots.pavilion = {
      label: '팔각정',
      from: { position: at(23), target: aim.clone().add(new THREE.Vector3(-4, 6, -4)), fov: 54 },
      to: { position: at(15), target: aim.clone().add(new THREE.Vector3(-3, 4, -3)), fov: 50 },
      min: 8, max: 10, look: { yaw: 0.2, pitch: 0.12 },
    };
  }
  return { group: g, dims: built.dims, x, z };
}
