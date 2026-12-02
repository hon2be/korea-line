// 근정전 둘레의 원근 묘사: 원경(산·구릉) · 중경(나무·담) · 근경(땅 디테일·소품)을 한 곳에서 조립한다는 뜻
import * as THREE from 'three/webgpu';
import { farScenery } from './scenery-far.js';
import { buildTrees } from './scenery-trees.js';
import { nearDetail } from './scenery-near.js';
import { northBuildings } from './scenery-north.js';

// 나무를 심지 않는 자리: 조정과 행각, 근정문 앞마당, 남쪽으로 뻗는 큰길이라는 뜻
const keepOut = (x, z) => (
  (Math.abs(x) < 74 && z > -112 && z < 142)
  || (Math.abs(x) < 16 && z > 120)
  || (Math.abs(z - 158) < 9 && Math.abs(x) > 70)
);

export function buildScenery({ textures, M = null }) {
  const g = new THREE.Group();
  g.name = 'scenery';
  g.add(farScenery({ textures }));
  g.add(buildTrees({ textures, keepOut }));
  g.add(nearDetail({ textures }));
  if (M) g.add(northBuildings({ M }));   // 재질 모음을 받았을 때만 북쪽 건물을 짓는다는 뜻
  return g;
}
