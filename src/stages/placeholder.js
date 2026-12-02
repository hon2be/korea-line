// 아직 안 만든 명소가 들어가는 임시 장면이라는 뜻. 지형·능선·돌비석만 있고, 완성본이 아니다
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.js';
import { stoneMaterial, paint, mesh, box, mountain } from './kit.js';
import { createWater } from '../water/index.js';
import { createWaterProps } from '../physics/props.js';

// meta.water 가 있으면 그 명소는 물 시뮬레이션이 있는 임시 장면이 된다는 뜻
export function buildPlaceholder({ textures, renderer, atmosphere, physics }, meta, index) {
  const root = new THREE.Group();
  root.name = `placeholder-${meta.id}`;
  const rng = new Rng(1000 + index * 17);

  // 바다 장면은 땅도 모래빛으로 칠해서 물그릇 바닥과 이음매가 안 보이게 한다는 뜻
  const earth = stoneMaterial(textures, { base: meta.water?.kind === 'sea' ? 0x9d8f72 : 0x6b6a58, tile: 140, seam: 0, rough: 1 });

  // 물이 있으면 물그릇이 둘레 땅까지 깔고, 없으면 평평한 땅 한 장이라는 뜻
  let water = null;
  if (meta.water && renderer && atmosphere) {
    water = createWater({ renderer, atmosphere, textures, physics, apron: { size: 4500, material: earth }, ...meta.water });
    root.add(water.group);
  } else {
    const ground = mesh(new THREE.PlaneGeometry(9000, 9000), earth, { cast: false });
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    root.add(ground);
    physics?.addStaticBox({ y: -1.05, hx: 4500, hy: 1, hz: 4500 });
  }

  // 명소마다 산의 모양이 달라지도록 번호를 씨앗으로 쓴다는 뜻
  root.add(mountain({ x: 0, z: -1300, w: 3400, d: 1500, h: 220 + (index % 5) * 40, seed: 30 + index, textures }));
  root.add(mountain({ x: -1500, z: -200, w: 1500, d: 2400, h: 150, seed: 60 + index, textures, rock: index % 2 === 0 }));

  // 가운데 돌비석과 둘레 돌: 이 자리에 나중에 명소가 선다는 표시
  const stone = stoneMaterial(textures, { base: 0x9a968c, tile: 20, cells: 1.2 });
  const accent = paint(0xb8432f, 0.7);
  // 보이는 상자마다 같은 크기의 충돌 상자를 하나씩 등록한다는 뜻
  const solid = (w, h, d, mat, x, y, z) => {
    root.add(box(w, h, d, mat, x, y, z));
    physics?.addStaticBox({ x, y: y + h / 2, z, hx: w / 2, hy: h / 2, hz: d / 2 });
  };
  solid(7, 1.2, 7, stone, 0, 0, 0);
  solid(3.2, 12, 3.2, stone, 0, 1.2, 0);
  solid(3.6, 0.5, 3.6, accent, 0, 13.2, 0);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, r = 16 + rng.range(-1, 1);
    const s = rng.range(0.8, 1.6);
    const h = s * rng.range(0.8, 1.8);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (water && water.depthAt(x, z) > 0.08) continue;     // 물 속에 서 있는 돌은 빼서 떠 보이지 않게 한다는 뜻
    solid(s, h, s, stone, x, 0, z);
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

  // 물과 소품: 낙엽·꽃잎은 물에 떠 흐르고, 돌은 감독 모드에서 몇 초마다 떨어진다는 뜻
  const props = water && physics ? createWaterProps({ physics, water, root, seed: 9 + index, focus }) : null;

  return {
    root, focus, water, props,
    update(dt, env = {}) {
      water?.update(dt);
      props?.update(dt, env);
    },
    dispose() {
      props?.dispose();
      water?.dispose();
    },
  };
}
