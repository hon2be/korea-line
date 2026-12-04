// N서울타워에서 내려다본 도시 원경: 건물 블록 · 한강 띠 · 도시 바닥 · 둘러선 산(북악·인왕·안산·북한산·관악·우면·용마).
// 모양은 library 부품(city-skyline-blocks)이 만들고, 여기엔 이 명소 둘레의 지리(방위·거리·번화가)만 있다는 뜻.
// 방위·거리는 지도 눈대중이라 전부 '추정'이다 (build-log/research/02-materials.md §10)
import * as THREE from 'three/webgpu';
import { massif } from './scenery-far.js';
import { atBearing, basinH, moundH, riverCenterAt, riverDist, RIVER_HALF, WINTER_FAR } from './nseoul-terrain.js';
import { cityBlockGeometry, cityBlocksLayout, cityGroundGeometry, riverBandGeometry } from '../library/structure/city-skyline-blocks.js';
import { cityBlockMaterial, cityGroundMaterial, riverBandMaterial } from '../library/material/city-night.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 분지 바닥 높이 중 산기슭 올림만 뽑은 값. 산의 뿌리를 어디에 둘지 정할 때 쓴다는 뜻 */
const footAt = (dist) => -205 + 75 * sm(5500, 14000, dist);

// 둘러선 산. peak 는 광장 바닥 기준 봉우리 높이(해발 - 243m)라는 뜻. bearing·dist 는 정상에서 본 방위(진북 기준)와 거리
const RANGES = [
  // 북악산 342m
  { name: 'bugaksan', bearing: 344.6, dist: 4800, width: 3000, depth: 1400, peak: 99, seed: 31, rock: 0.65, haze: 0.1, tooth: 5,
    peaks: [[0.02, 0.1, 1.0], [-0.26, 0.14, 0.7], [0.3, 0.17, 0.74], [-0.1, 0.09, 0.86], [0.12, 0.09, 0.9]] },
  // 인왕산 338m. 화강암 암릉
  { name: 'inwangsan', bearing: 324.5, dist: 4600, width: 2200, depth: 1200, peak: 95, seed: 47, rock: 0.85, haze: 0.16, tooth: 5,
    peaks: [[-0.06, 0.1, 1.0], [0.24, 0.12, 0.72], [-0.3, 0.1, 0.62], [0.04, 0.08, 0.9]] },
  // 안산 296m
  { name: 'ansan', bearing: 308, dist: 5600, width: 1800, depth: 1000, peak: 53, seed: 53, rock: 0.2, haze: 0.28, tooth: 5,
    peaks: [[0.0, 0.2, 1.0], [0.3, 0.16, 0.6]] },
  // 북한산 837m. 백운대·인수봉·만경대·보현봉
  { name: 'bukhansan', bearing: 355.7, dist: 12000, width: 7000, depth: 2400, cell: 16, peak: 593, seed: 59, rock: 1.0, haze: 0.36, tooth: 8,
    peaks: [[0.0, 0.06, 1.0], [-0.09, 0.04, 0.93], [0.07, 0.045, 0.92], [0.3, 0.06, 0.74], [-0.3, 0.12, 0.6], [0.5, 0.18, 0.5], [-0.55, 0.2, 0.55]] },
  // 관악산 632m
  { name: 'gwanaksan', bearing: 190.2, dist: 12000, width: 4800, depth: 2000, cell: 14, peak: 389, seed: 67, rock: 0.9, haze: 0.4, tooth: 7,
    peaks: [[0.0, 0.1, 1.0], [-0.25, 0.1, 0.85], [0.3, 0.12, 0.7], [0.5, 0.14, 0.45]] },
  // 우면산 293m. 강남 뒤의 낮은 산
  { name: 'umyeonsan', bearing: 166, dist: 9600, width: 2800, depth: 1400, peak: 50, seed: 71, rock: 0.15, haze: 0.34, tooth: 5,
    peaks: [[0.0, 0.18, 1.0], [-0.3, 0.14, 0.7]] },
  // 용마산·아차산 348m
  { name: 'yongmasan', bearing: 80, dist: 10200, width: 4800, depth: 1800, cell: 14, peak: 105, seed: 73, rock: 0.3, haze: 0.4, tooth: 6,
    peaks: [[0.0, 0.1, 1.0], [-0.3, 0.12, 0.6], [0.35, 0.1, 0.5]] },
];

// 번화가. 정상에서 본 방위·거리·반경과 평균·최고 높이 (눈대중이라 느낌만 맞춘 값)
const DISTRICTS = [
  ['시청·종로', 340, 2200, 1900, 0.95, 38, 160, 5, 0.3],
  ['서울역·남대문', 289, 1400, 900, 0.85, 30, 100, 0, 0.3],
  ['용산', 221, 3200, 1500, 0.85, 34, 160, 8, 0.35],
  ['이태원·한남', 160, 2000, 900, 0.8, 14, 60, 20, 0.1],
  ['동대문·성동', 55, 3000, 2200, 0.9, 30, 110, 0, 0.2],
  ['마포·여의도', 232, 5600, 1800, 0.9, 50, 200, 10, 0.4],
  ['서초·반포', 165, 5800, 1700, 0.85, 62, 110, 0, 0.1],
  ['강남', 149, 6600, 1500, 0.95, 60, 210, 25, 0.6],
  ['잠실·송파', 113, 10000, 2200, 0.85, 62, 190, 0, 0.3],
  ['동작·사당', 195, 7200, 2200, 0.8, 38, 90, 0, 0.1],
  ['성북·돈암', 10, 4500, 1500, 0.7, 20, 60, 0, 0.1],
].map(([name, az, dist, r, dens, h, max, yaw, glass]) => {
  const [x, z] = atBearing(az, dist);
  return { name, x, z, r, dens, h, max, yaw, glass };
});

// 건물을 안 짓는 곳: 궁궐·미군기지 터 같은 큰 빈터라는 뜻
const VOIDS = [['경복궁', 344.7, 4100, 650], ['창덕궁·종묘', 8, 3500, 600], ['용산 기지터', 190, 1900, 750], ['여의도공원', 233, 5700, 350]]
  .map(([name, az, dist, r]) => { const [x, z] = atBearing(az, dist); return { name, x, z, r }; });

const rangeDir = (rg) => { const [x, z] = atBearing(rg.bearing, 1); return [x, z]; };

/** 산이 서는 자리인지: 산 앞 기슭(깊이 절반 앞)부터 뒤까지, 폭 안쪽이라는 뜻 */
const inRange = (x, z) => RANGES.some((rg) => {
  const [dx, dz] = rangeDir(rg);
  const along = x * dx + z * dz, lat = -x * dz + z * dx;
  return along > rg.dist - rg.depth / 2 - 250 && Math.abs(lat) < rg.width * 0.46;
});

export function buildSkyline({ textures, atmosphere }) {
  const g = new THREE.Group();
  g.name = 'skyline';

  // ---- 도시 바닥(밤엔 가로등 줄)과 한강 띠 ----
  // 밤에 불을 켜는 땅: 시가지는 1, 빈터(궁궐·기지터)·강둑·남산 기슭은 어둡게 낮춘다는 뜻
  const litAt = (x, z) => {
    let v = 1;
    for (const vd of VOIDS) v = Math.min(v, 0.08 + 0.92 * Math.min(1, Math.max(0, (Math.hypot(x - vd.x, z - vd.z) - vd.r * 0.7) / (vd.r * 0.5))));
    v = Math.min(v, Math.min(1, riverDist(x, z) / (RIVER_HALF + 200)) ** 2);
    return Math.min(v, 1 - Math.min(1, moundH(x, z) / 40) * 0.9);
  };
  const ground = new THREE.Mesh(cityGroundGeometry({ heightAt: basinH, litAt, rMax: 13800 }), cityGroundMaterial(textures));
  ground.name = 'city-ground';
  ground.receiveShadow = false;
  ground.frustumCulled = false;
  g.add(ground);

  // 강이 비스듬한 곳은 가로로 잰 폭을 넓혀서 수직 강폭이 같게 한다는 뜻
  const halfAt = (x) => { const s = (riverCenterAt(x + 2) - riverCenterAt(x - 2)) / 4; return RIVER_HALF * (0.9 + 0.1 * Math.sin(x / 1500 + 1)) * Math.sqrt(1 + s * s); };
  const river = new THREE.Mesh(
    riverBandGeometry({ centerAt: riverCenterAt, halfWidthAt: halfAt, yAt: (x) => basinH(x, riverCenterAt(x)) + 1.6, x0: -9500, x1: 9500, step: 30 }),
    riverBandMaterial(textures, atmosphere),
  );
  river.name = 'hangang';
  river.frustumCulled = false;
  g.add(river);

  // ---- 건물 블록 ----
  const allow = (x, z) => riverDist(x, z) > RIVER_HALF + 140
    && moundH(x, z) < 55 && !inRange(x, z)
    && !VOIDS.some((v) => Math.hypot(x - v.x, z - v.z) < v.r);
  const layout = cityBlocksLayout({
    seed: 2,
    bands: [{ from: 420, to: 1400, cell: 26 }, { from: 1400, to: 3800, cell: 40 }, { from: 3800, to: 9500, cell: 76 }],
    zones: DISTRICTS,
    base: { dens: 0.45, h: 16, decay: 7000 },
    groundAt: (x, z) => basinH(x, z) + moundH(x, z),
    allow,
    sectors: 12,
  });
  const unit = cityBlockGeometry();
  const material = cityBlockMaterial();
  let count = 0;
  layout.forEach((s, i) => {
    if (!s.count) return;
    const geo = unit.clone();
    geo.setAttribute('blk', new THREE.InstancedBufferAttribute(s.blk, 4));
    const inst = new THREE.InstancedMesh(geo, material, s.count);
    inst.instanceMatrix = new THREE.InstancedBufferAttribute(s.matrix, 16);
    inst.instanceColor = new THREE.InstancedBufferAttribute(s.color, 3);
    inst.computeBoundingSphere();
    inst.castShadow = false;
    inst.receiveShadow = false;
    inst.name = `city-blocks-s${i}`;
    g.add(inst);
    count += s.count;
  });

  // ---- 둘러선 산 ----
  const mountains = new THREE.Group();
  mountains.name = 'ranges';
  for (const rg of RANGES) {
    const foot = footAt(rg.dist);
    // massif() 는 북을 -z 로 읽으니 방위에 180도를 더해 우리 좌표(북 +z)로 맞춘다는 뜻
    const m = massif(textures, {
      az: rg.bearing + 180, dist: rg.dist, width: rg.width, depth: rg.depth, relief: rg.peak - foot + 4,
      seed: rg.seed, cell: rg.cell ?? 10, rock: rg.rock, haze: rg.haze, tooth: rg.tooth, peaks: rg.peaks, palette: WINTER_FAR,
    });
    m.position.y = foot - 2;
    m.name = rg.name;
    mountains.add(m);
  }
  g.add(mountains);

  g.userData.blockCount = count;
  return { group: g, blockCount: count, districts: DISTRICTS, ranges: RANGES };
}
