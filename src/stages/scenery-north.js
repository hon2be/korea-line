// 근정전 북쪽: 북측 행랑과 사정문, 그 뒤 사정전. 중경 뒤로 지붕선을 한 겹 더 보태는 자리라는 뜻.
// 확인된 것: 근정전은 사방이 행랑이고 북·남 행랑에 문이 있다, 사정문을 지나면 사정전(정면 5칸 측면 3칸 겹처마 팔작 단층, 장대석 3벌대 기단).
// 추정인 것: 행랑 선(z=-30)과 사정전 자리(z=-70)와 칸 치수. 지붕 전담이 roof.js 를 내놓으면 buildHall 호출만 바꾸면 된다
import * as THREE from 'three/webgpu';
import { buildHall } from './parts.js';
import { roofGeometry } from './kit.js';

/** 모서리를 살짝 깎은 돌판. 평평한 상자 대신 베벨이 있는 단이라는 뜻 */
function slab(w, d, h, material, x, y, z) {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -d / 2); shape.lineTo(w / 2, -d / 2); shape.lineTo(w / 2, d / 2); shape.lineTo(-w / 2, d / 2); shape.closePath();
  const bevel = Math.min(0.12, h * 0.4);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: h - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1 });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, bevel, 0);
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/**
 * 멀리 있는 행랑·문용 간략 건물: 기단 + 붉은 기둥 줄 + 어두운 벽 + 곡면 지붕이라는 뜻.
 * 가까이서 안 보이는 자리라 공포·단청은 생략한다. 지붕 전담이 roof.js 를 내놓으면 이 함수 하나만 바꾼다
 */
function simpleHall({ M, len, depth, colH, rise, ovh, bays }) {
  const g = new THREE.Group();
  g.add(slab(len - 0.4, 0.5, colH, M.plaster, 0, 0, -depth / 2 + 0.3));
  const cols = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.23, colH, 8), M.woodColumn, bays + 1);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i <= bays; i++) { m4.makeTranslation(-len / 2 + (i * len) / bays, colH / 2, depth / 2 - 0.4); cols.setMatrixAt(i, m4); }
  cols.castShadow = true;
  g.add(cols);
  g.add(slab(len + 0.6, 0.7, 0.7, M.woodBeam, 0, colH, depth / 2 - 0.4));
  const roof = roofGeometry({ hx: len / 2 + ovh, hz: depth / 2 + ovh, rise, gx: 1, curve: 1.2, lift: 0.6, nx: 48, nz: 20 });
  const r = new THREE.Group();
  for (const [geo, mat, cast] of [[roof.top, M.roofTile, true], [roof.under, M.dark, false], [roof.rim, M.roofTile, true]]) {
    const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; r.add(m);
  }
  r.position.y = colH + 0.9;
  g.add(r);
  return g;
}

export function northBuildings({ M }) {
  const g = new THREE.Group();
  g.name = 'north-buildings';
  const NZ = -30;   // 북측 행랑 선 (추정)

  // 행각 한 동. yaw 0 이면 동서로 긴 행랑, 90도면 남북으로 긴 행랑이라는 뜻
  const corridor = (cx, cz, len, yaw) => {
    const hall = simpleHall({ M, len, depth: 6.8, colH: 3.7, rise: 2.4, ovh: 2.8, bays: Math.max(2, Math.round(len / 4.2)) });
    hall.rotation.y = yaw;
    hall.position.set(cx, 0.9, cz);
    g.add(hall);
    const horizontal = Math.abs(Math.sin(yaw)) < 0.5;
    g.add(horizontal ? slab(len + 2.4, 9.4, 0.9, M.stone, cx, 0, cz) : slab(9.4, len + 2.4, 0.9, M.stone, cx, 0, cz));
  };
  // 북측 행랑은 사정문 자리를 비우고 양쪽으로 나눠 놓는다. 동서 행각의 북쪽 끝(z=-12)까지 옆 행랑으로 이어 막는다는 뜻
  corridor(-36, NZ, 56, 0);
  corridor(36, NZ, 56, 0);
  corridor(-60, -22.7, 21.4, Math.PI / 2);
  corridor(60, -22.7, 21.4, -Math.PI / 2);

  // 사정문: 문루 없이 지붕만 얹은 3칸 문이라는 뜻
  const gate = simpleHall({ M, len: 13.6, depth: 6.4, colH: 3.8, rise: 2.6, ovh: 3.4, bays: 3 });
  gate.position.set(0, 0.8, NZ);
  g.add(gate);
  g.add(slab(18, 11, 0.8, M.stoneLight, 0, 0, NZ));

  // 행랑 안쪽 박석 마당과 사정문에서 사정전으로 가는 길
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(128, 16), M.stone);
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(0, 0.002, -28.5);
  apron.receiveShadow = true;
  g.add(apron);
  const court = new THREE.Mesh(new THREE.PlaneGeometry(84, 58), M.stone);
  court.rotation.x = -Math.PI / 2;
  court.position.set(0, 0.002, -64);
  court.receiveShadow = true;
  g.add(court);
  g.add(slab(4.4, 30, 0.2, M.stoneLight, 0, 0, -50));

  // 사정전: 장대석 3벌대 기단 위의 단층 건물 (칸 치수는 추정)
  const hall = buildHall({
    M, seed: 12,
    lower: { bays: [4.0, 4.6, 5.0, 4.6, 4.0], baysZ: [3.6, 3.8, 3.6], colH: 4.4, ovh: 4.4, rise: 3.4, run: 4.4, tiers: 3, doors: 'paper', open: [0, 2, 4], lift: 0.7, swell: 0.6, kx: 1.2 },
  });
  const HZ = -76;
  g.add(slab(31, 20, 0.45, M.stoneLight, 0, 0, HZ), slab(29.4, 18.4, 0.45, M.stoneLight, 0, 0.45, HZ), slab(27.8, 16.8, 0.45, M.stoneLight, 0, 0.9, HZ));
  hall.group.position.set(0, 1.35, HZ);
  g.add(hall.group);
  return g;
}
