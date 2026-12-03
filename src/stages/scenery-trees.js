// 중경 나무: 소나무·느티나무·회화나무를 InstancedMesh 로 심는다는 뜻.
// 모양(지오메트리)·재질·산포는 src/library 부품을 쓰고, 여기엔 개수·구역·LOD 거리 같은 배치만 남긴다.
// 거리에 따라 모델을 세 단계로 갈아 끼운다: 가까움(몸통 홈·휜 가지·솔잎 돌기), 중간(몸통+잎덩이 몇 개), 먼 것(덩어리 두세 개)
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.js';
import { createNoise } from '../core/noise.js';
import { color } from '../library/core/mesh-parts.js';
import { scatter } from '../library/core/scatter.js';
import { pineModel } from '../library/nature/tree-pine.js';
import { broadleafModel } from '../library/nature/tree-broadleaf.js';
import { treeMaterial } from '../library/material/foliage-bark.js';

// 예전 import 경로가 깨지지 않게 옛 이름을 그대로 다시 내보낸다는 뜻 (이주 호환)
export { clump, leafCards, tube, merge, KIND, tagKind } from '../library/core/mesh-parts.js';
export { scatter, pineModel, broadleafModel, treeMaterial };

/**
 * 조정 바깥 숲과 행각 뒤 나무. keepOut 은 건물·마당 자리라는 뜻.
 * 원점에서 112m 안은 상세 모델(그림자 O), 320m 까지는 중간 모델(그림자 X), 그 밖은 단순 모델이다
 */
export function buildTrees({ textures, keepOut }) {
  const group = new THREE.Group();
  group.name = 'trees';
  const material = treeMaterial(textures);
  const { fbm } = createNoise(404);
  const kindNoise = createNoise(909).fbm;

  // 숲은 덩어리로 자란다는 뜻: 큰 노이즈로 빽빽한 곳과 빈 풀밭을 가른다
  const grove = (x, z) => 0.5 + 0.5 * fbm(x * 0.006 + 20, z * 0.006 - 5, 3);
  const soft = (lo, hi, x) => { const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
  const nearDensity = (x, z) => {
    const d = Math.hypot(x, z);
    const stand = soft(0.5, 0.64, grove(x, z)) * 0.95 + 0.05;
    return stand * Math.min(1, 0.25 + d / 200) * (z < -20 ? 1.2 : 1);
  };
  const farDensity = (x, z) => soft(0.4, 0.58, grove(x, z)) * 0.95 + 0.05;

  const nearPts = scatter({ seed: 11, count: 380, inner: 75, outer: 320, density: nearDensity, keepOut, spacing: 6.2, centerBias: 0.1 });
  const farPts = scatter({ seed: 17, count: 1500, inner: 320, outer: 1100, density: farDensity, keepOut, spacing: 12 });

  // 화면 가장자리를 잡아 주는 큰 소나무: 행각 바깥에서 마당 쪽으로 가지를 뻗는 자리라는 뜻
  const anchors = [[-84, 58], [88, 44], [-96, -8], [96, 96]];
  for (const [ax, az] of anchors) {
    for (let i = nearPts.length - 1; i >= 0; i--) if (Math.hypot(nearPts[i][0] - ax, nearPts[i][1] - az) < 9) nearPts.splice(i, 1);
    nearPts.push([ax, az, -1]);
  }

  const kinds = [
    { name: 'pine', make: (s, l) => pineModel(s, l), tint: [0x2d4a3a, 0x365540, 0x2a4437] },
    { name: 'zelkova', make: (s, l, sm) => broadleafModel(s, l, { spread: 14, trunkH: 4.5, blobs: 18, tone: color(0x4b6a38) }, sm), tint: [0x4b6a38, 0x53703a, 0x446434, 0x58693a, 0x4b6a38] },
    { name: 'sophora', make: (s, l, sm) => broadleafModel(s, l, { spread: 10, trunkH: 3.8, blobs: 14, tone: color(0x3b5a34) }, sm), tint: [0x3b5a34, 0x436236, 0x486738] },
  ];
  // 종류는 난수와 숲 구역 노이즈를 섞어 정한다는 뜻. 소나무 숲·활엽수 숲이 덩어리로 갈린다
  const kindOf = (p) => {
    if (p[2] < 0) return 0;
    const t = 0.55 * p[2] + 0.45 * (0.5 + kindNoise(p[0] * 0.012 + 3, p[1] * 0.012 - 8, 2));
    return t < 0.46 ? 0 : t < 0.74 ? 1 : 2;
  };

  // 원점 둘레를 부채꼴로 나눠 메시를 따로 만든다는 뜻. 그래야 화면·그림자 단 밖의 나무를 통째로 건너뛰어 삼각형이 준다
  const SECTORS = 8;
  const sectorOf = (x, z) => Math.min(SECTORS - 1, Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * SECTORS));
  const build = (pts, lod, shadow, smooth = true, label = null) => {
    const variants = lod === 0 ? 1 : 2;
    kinds.forEach((k, ki) => {
      const mine = pts.filter((p) => kindOf(p) === ki);
      for (let v = 0; v < variants; v++) {
        const list = mine.filter((_, i) => i % variants === v);
        if (!list.length) continue;
        const geo = k.make(31 + v * 17 + ki * 5, lod, smooth);     // 지오메트리는 부채꼴끼리 나눠 쓴다는 뜻
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
        const rng = new Rng(900 + v + lod * 7 + ki);
        const c = new THREE.Color();
        const slots = list.map((p) => {
          const sc = rng.range(0.6, 1.5) * (lod ? 1 : rng.range(0.9, 1.5));
          q.setFromEuler(new THREE.Euler(rng.range(-0.07, 0.07), rng.range(0, Math.PI * 2), rng.range(-0.07, 0.07), 'YXZ'));
          pos.set(p[0], 0, p[1]);
          s.set(sc * rng.range(0.85, 1.2), sc * rng.range(0.85, 1.25), sc * rng.range(0.85, 1.2));
          m4.compose(pos, q, s);
          // 정점색에 곱해지는 값이라 1 근처로 두고, 나무마다 톤만 달라지게 한다는 뜻
          const t = new THREE.Color(rng.pick(k.tint)), base = new THREE.Color(k.tint[0]);
          c.set(t.r / base.r, t.g / base.g, t.b / base.b).multiplyScalar(rng.range(0.88, 1.12));
          return { m: m4.clone(), c: c.clone(), sec: sectorOf(p[0], p[1]) };
        });
        for (let sec = 0; sec < SECTORS; sec++) {
          const mineSec = slots.filter((o) => o.sec === sec);
          if (!mineSec.length) continue;
          const inst = new THREE.InstancedMesh(geo, material, mineSec.length);
          mineSec.forEach((o, i) => { inst.setMatrixAt(i, o.m); inst.setColorAt(i, o.c); });
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          inst.castShadow = shadow;
          inst.receiveShadow = false;
          inst.name = `${label ?? ['far', 'mid', 'near'][lod]}-${k.name}-${v}-s${sec}`;
          group.add(inst);
        }
      }
    });
  };
  const close = nearPts.filter((p) => Math.hypot(p[0], p[1]) < 112);
  const middle = nearPts.filter((p) => Math.hypot(p[0], p[1]) >= 112);
  build(close, 2, true);
  build(middle, 1, false);
  // 320~600m 는 둥글게 다듬은 덩어리, 그 밖은 가장 단순한 덩어리라는 뜻
  build(farPts.filter((p) => Math.hypot(p[0], p[1]) < 600), 0, false, true);
  build(farPts.filter((p) => Math.hypot(p[0], p[1]) >= 600), 0, false, false, 'far2');
  group.userData.count = nearPts.length + farPts.length;
  return group;
}
