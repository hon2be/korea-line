// 방송탑(N서울타워형) 부품: 흰 콘크리트 탑신(회전체, 세로 6조각) + 전망대 드럼(블렌더 모델) + 격자 마스트(블렌더 모델, 적백 5마디 + 침).
// 탑신은 프로파일 곡선을 LatheGeometry 로 돌린 매끈한 원통이라 도형 덩이가 아니고, 드럼과 마스트는 tools/blender/nseoul_drum.py · nseoul_mast.py 가 만든 glb 라는 뜻.
// 236m 높이라서 모델 하나에 LOD 를 통째로 걸지 않고 조각마다 LOD 를 건다(밑동 10m 와 꼭대기 230m 는 카메라 거리가 전혀 다르다는 뜻, 플랜 S7).
// 좌표: 탑신 축 = 원점, 광장 바닥 y=0. 명소 번호·이름은 안 박고 치수만 받는다(R26). 모델이 안 읽히면 단순 회전체로 대신해서 구멍이 안 생긴다는 뜻
import * as THREE from 'three/webgpu';
import { towerConcrete, towerGlass, towerVertexPaint } from '../material/tower-paint.js';

/** 치수(m). 높이 236.7 · 탑신 135.7 · 마스트 101 은 확인·1차, 지름 10(위)·12(밑동)·30(드럼)은 2차·추정이라는 뜻 (근거: research/02-materials.md §0) */
export const DIMS = {
  shaftTop: 135.7,
  rBase: 6.0,            // 밑동 지름 약 12m (추정)
  rAtDrum: 5.0,          // 위쪽 지름 약 10m (확인·2차)
  drumBottom: 106.5,     // 드럼 밑면이 탑신에 닿는 높이 (추정)
  shaftFrom: 8,          // 탑신이 로비 지붕 위로 나오는 높이(그 아래는 로비 안이라 안 만든다)
  shaftPieces: 6,
};

// LOD 가 바뀌는 카메라 거리(m). 가까운 쪽부터 상세 · 중간 · 단순이라는 뜻
const SHAFT_LOD = [0, 140, 480];
const DRUM_LOD = [0, 130, 450];
const MAST_LOD = [0, 150, 480];

const BAY_COLORS = { red: 0xcf2f22, white: 0xf0f0ee };

/** 탑신 반지름: 밑동 rBase 에서 드럼 밑 rAtDrum 까지 곧게 가늘어진다는 뜻(테이퍼 약 1.2:1, 추정) */
export const shaftRadius = (y, d = DIMS) => d.rBase + (d.rAtDrum - d.rBase) * (y / d.drumBottom);

/** 탑신 한 조각(y0~y1)의 회전체 지오메트리. rows 는 세로 분할, seg 는 둘레 분할이라는 뜻. 정점마다 led=1 (야간 LED 가 켜질 면) */
function shaftGeometry(y0, y1, rows, seg, d) {
  const pts = [];
  for (let i = 0; i <= rows; i++) {
    const y = y0 + ((y1 - y0) * i) / rows;
    pts.push(new THREE.Vector2(shaftRadius(y, d), y));
  }
  const g = new THREE.LatheGeometry(pts, seg);
  g.setAttribute('led', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1));
  return g;
}

/** 이름별 지오메트리 묶음({glass, frame, ...}) 세 단계를 LOD 하나로 묶는다는 뜻. center 는 LOD 가 거리를 재는 점이고, 지오메트리는 타워 좌표 그대로 둔다 */
export function modelLod(sets, matFor, dists, { center, cast = true, receive = true, name = 'lod' } = {}) {
  const lod = new THREE.LOD();
  lod.name = name;
  lod.position.copy(center);
  const tris = {};
  ['detail', 'mid', 'far'].forEach((lv, i) => {
    const set = sets[lv];
    if (!set) return;
    const g = new THREE.Group();
    g.position.copy(center).negate();
    g.name = `${name}-${lv}`;
    let t = 0;
    for (const [k, geo] of Object.entries(set)) {
      const mesh = new THREE.Mesh(geo, matFor(k));
      mesh.name = `${name}-${lv}-${k}`;
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      g.add(mesh);
      t += (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
    }
    tris[lv] = Math.round(t);
    lod.addLevel(g, dists[Math.min(i, dists.length - 1)], i ? 0.08 : 0);
  });
  lod.userData.tris = tris;
  return lod;
}

/** 모델이 없을 때 쓰는 대체 드럼: 사발 + 원통 + 지붕을 한 번에 돌린 회전체(창틀 없음) */
function fallbackDrum(textures) {
  const pts = [[5.9, 106.5], [9, 110], [13, 112.5], [15.2, 113], [15.2, 125], [15.8, 125.8], [12.4, 126], [12.4, 132], [13, 132.6], [6, 135], [4.2, 135.7]].map(([r, y]) => new THREE.Vector2(r, y));
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), new THREE.MeshStandardNodeMaterial({ color: 0x2a3036, roughness: 0.3, metalness: 0.7 }));
  mesh.name = 'tower-drum-fallback';
  mesh.castShadow = true;
  return mesh;
}

/** 모델이 없을 때 쓰는 대체 마스트: 적백 마디를 가는 원뿔대로(격자 없음) */
function fallbackMast() {
  const g = new THREE.Group();
  g.name = 'tower-mast-fallback';
  const bays = [[135.7, 161.7, 2.6, 2.1, 'red'], [161.7, 181.7, 2, 1.6, 'white'], [181.7, 196.7, 1.5, 1.2, 'red'], [196.7, 208.7, 1.1, 0.9, 'white'], [208.7, 218.7, 0.9, 0.7, 'red'], [218.7, 236.7, 0.3, 0.05, 'red']];
  for (const [y0, y1, r0, r1, c] of bays) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, y1 - y0, 12, 1, true), new THREE.MeshStandardNodeMaterial({ color: BAY_COLORS[c], roughness: 0.6 }));
    m.position.y = (y0 + y1) / 2;
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/**
 * 타워 본체 전체를 만들어 돌려준다는 뜻. textures.models.nseoul 의 drum·mast 세트를 읽는다.
 * 반환: { group, led, tris, usedModels }.
 * led 는 야간 LED 가 켜질 면을 모아 둔 자리(AG-S 가 나중에 emissiveNode 를 채운다): shaft = 탑신 조각 메시들, underside = 드럼 밑 사발 메시들(LOD 단계마다)
 */
export function towerBroadcast(textures, { aerialAt = null, dims = DIMS } = {}) {
  const d = dims;
  const group = new THREE.Group();
  group.name = 'tower-broadcast';
  const models = textures?.models?.nseoul ?? {};
  const led = { shaft: [], underside: [] };
  const tris = { shaft: { detail: 0, mid: 0, far: 0 }, drum: null, mast: {} };

  // 탑신: 6조각 × (상세 64분할 · 중간 32 · 단순 16). 조각 길이가 달라도 세로 분할은 약 3m 당 하나(상세)
  const concrete = towerConcrete({ aerialAt });
  const cuts = [d.shaftFrom, 22, 38, 56, 74, 92, d.drumBottom + 6];
  const lodSpec = { detail: [64, 3.0], mid: [32, 9.0], far: [16, 60.0] };
  for (let k = 0; k < d.shaftPieces; k++) {
    const y0 = cuts[k], y1 = cuts[k + 1];
    const lod = new THREE.LOD();
    lod.name = `tower-shaft-${k}`;
    const c = new THREE.Vector3(0, (y0 + y1) / 2, 0);
    lod.position.copy(c);
    ['detail', 'mid', 'far'].forEach((lv, i) => {
      const [seg, step] = lodSpec[lv];
      const geo = shaftGeometry(y0, y1, Math.max(1, Math.round((y1 - y0) / step)), seg, d);
      const mesh = new THREE.Mesh(geo, concrete);
      mesh.name = `tower-shaft-${k}-${lv}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.copy(c).negate();
      mesh.userData.ledSurface = true;
      led.shaft.push(mesh);
      tris.shaft[lv] += geo.index.count / 3;
      lod.addLevel(mesh, SHAFT_LOD[i], i ? 0.08 : 0);
    });
    group.add(lod);
  }

  // 드럼
  const drumMats = {
    glass: towerGlass({ cols: 72, rowH: 2.8, glow: 0.2 }),
    frame: towerVertexPaint({ roughness: 0.42, metalness: 0.35, grain: 0.05 }),
    under: towerVertexPaint({ roughness: 0.5, metalness: 0.5, grain: 0.04 }),
    roof: towerVertexPaint({ roughness: 0.55, metalness: 0.3, grain: 0.05 }),
  };
  drumMats.under.userData.ledCandidate = true;   // 밑면 사발도 야간 조명 후보라는 뜻 (확인되진 않음)
  if (models.drum) {
    const lod = modelLod(models.drum, (k) => drumMats[k], DRUM_LOD, { center: new THREE.Vector3(0, 121, 0), name: 'tower-drum' });
    lod.traverse((o) => { if (o.isMesh && o.name.endsWith('-under')) led.underside.push(o); });
    tris.drum = lod.userData.tris;
    group.add(lod);
  } else {
    group.add(fallbackDrum());
  }

  // 마스트: 마디마다 LOD. 짝수 마디(0·2·4)와 침은 적색, 홀수 마디(1·3)는 백색이라는 뜻
  if (models.mast) {
    const paint = towerVertexPaint({ roughness: 0.52, metalness: 0.2, grain: 0.04 });
    const names = ['bay0', 'bay1', 'bay2', 'bay3', 'bay4', 'needle'];
    const mid = [148.7, 171.7, 189.2, 202.7, 213.7, 227.7];
    names.forEach((nm, i) => {
      const sets = {};
      for (const lv of ['detail', 'mid', 'far']) {
        const s = models.mast[lv];
        if (s?.[nm]) sets[lv] = { [nm]: s[nm] };
      }
      const lod = modelLod(sets, () => paint, MAST_LOD, { center: new THREE.Vector3(0, mid[i], 0), name: `tower-mast-${nm}`, receive: false });
      tris.mast[nm] = lod.userData.tris;
      group.add(lod);
    });
  } else {
    group.add(fallbackMast());
  }
  return { group, led, tris, usedModels: { drum: !!models.drum, mast: !!models.mast } };
}
