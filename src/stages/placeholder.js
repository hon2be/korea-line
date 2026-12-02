// 아직 안 만든 명소가 들어가는 임시 장면이라는 뜻. 지형·능선·돌비석만 있고, 완성본이 아니다
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.js';
import { stoneMaterial, paint, mesh, box, mountain } from './kit.js';

export function buildPlaceholder({ textures }, meta, index) {
  const root = new THREE.Group();
  root.name = `placeholder-${meta.id}`;
  const rng = new Rng(1000 + index * 17);

  const earth = stoneMaterial(textures, { base: 0x6b6a58, tile: 140, seam: 0, rough: 1 });
  const ground = mesh(new THREE.PlaneGeometry(9000, 9000), earth, { cast: false });
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.05;
  root.add(ground);

  // 명소마다 산의 모양이 달라지도록 번호를 씨앗으로 쓴다는 뜻
  root.add(mountain({ x: 0, z: -1300, w: 3400, d: 1500, h: 220 + (index % 5) * 40, seed: 30 + index, textures }));
  root.add(mountain({ x: -1500, z: -200, w: 1500, d: 2400, h: 150, seed: 60 + index, textures, rock: index % 2 === 0 }));

  // 가운데 돌비석과 둘레 돌: 이 자리에 나중에 명소가 선다는 표시
  const stone = stoneMaterial(textures, { base: 0x9a968c, tile: 20, cells: 1.2 });
  const accent = paint(0xb8432f, 0.7);
  root.add(box(7, 1.2, 7, stone, 0, 0, 0));
  root.add(box(3.2, 12, 3.2, stone, 0, 1.2, 0));
  root.add(box(3.6, 0.5, 3.6, accent, 0, 13.2, 0));
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 16 + rng.range(-1, 1);
    const s = rng.range(0.8, 1.6);
    root.add(box(s, s * rng.range(0.8, 1.8), s, stone, Math.cos(a) * r, 0, Math.sin(a) * r));
  }

  const focus = {
    center: new THREE.Vector3(0, 6.5, 0),
    size: 34,
    height: 16,
    front: new THREE.Vector3(0, 0, 1),
    eye: 1.65,
    clearance: 0.9,
    groundAt: () => 0,
    walk: { from: new THREE.Vector3(0, 1.65, 48), to: new THREE.Vector3(0, 1.65, 22), look: new THREE.Vector3(0, 7, 0) },
    details: [
      { pos: new THREE.Vector3(7, 3, 12), look: new THREE.Vector3(0, 5, 0) },
      { pos: new THREE.Vector3(-9, 2.2, 10), look: new THREE.Vector3(-1, 4, 0) },
      { pos: new THREE.Vector3(5, 9, 11), look: new THREE.Vector3(0, 12.5, 0) },
    ],
  };
  return { root, focus };
}
