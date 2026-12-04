// 재사용 부품 목록과 메타. 순수 데이터라서 three 를 import 하지 않고, 본문은 load 로 늦게 불러온다는 뜻.
// usedBy 는 부품을 실제로 부르는 명소 번호(src/stages/index.js 순서)이고, 번호·이름은 부품 코드 안에는 박지 않는다 (R26)
// tris 는 LOD 단계별 지오메트리 하나의 삼각형 수(렌더러 정보로 잰 값). 못 잰 것은 null

export const PARTS = {
  'tree-pine': {
    category: 'nature', kind: 'geometry', name: '소나무',
    path: 'nature/tree-pine.js',
    exports: ['pineModel'],
    load: () => import('./nature/tree-pine.js'),
    usedBy: [1, 2],
    // 지금 입력은 (seed, lod) 뿐이다. 높이(10~13m)·굽음(±1.6)·가지 뭉치 수는 시드와 LOD 로 정해진다
    params: { seed: 'int', lod: [0, 1, 2] },
    lod: { near: { level: 2, maxDist: 112 }, mid: { level: 1, maxDist: 320 }, far: { level: 0 } },
    instancing: 'instanced',
    requires: ['material/foliage-bark'],
    tris: { near: 1686, mid: 360, far: 76 },
  },
  'tree-broadleaf': {
    category: 'nature', kind: 'geometry', name: '활엽수 (느티·회화)',
    path: 'nature/tree-broadleaf.js',
    exports: ['broadleafModel'],
    load: () => import('./nature/tree-broadleaf.js'),
    usedBy: [1, 2],
    // leafless 가 true 면 잎 진 겨울 나무(굵은 줄기 + 큰 가지 + 잔가지 부채). 안 주면 잎 달린 모양 그대로(해시 동일 확인)
    params: { seed: 'int', lod: [0, 1, 2], spread: [8, 16], trunkH: [3, 6], blobs: [10, 20], tone: 'color', leafless: 'bool', smooth: 'bool' },
    lod: { near: { level: 2, maxDist: 112 }, mid: { level: 1, maxDist: 320 }, far: { level: 0 } },
    instancing: 'instanced',
    requires: ['material/foliage-bark'],
    // 느티 설정(spread 14 · blobs 18) 기준. 회화(spread 10 · blobs 14)는 near 2352 · mid 452 · far 96
    tris: { near: 2940, mid: 556, far: 116 },
  },
  'city-skyline-blocks': {
    category: 'structure', kind: 'geometry', name: '도시 원경 (건물 블록 · 도시 바닥 · 강 띠, 야간 창불빛)',
    path: 'structure/city-skyline-blocks.js',
    exports: ['cityBlocksLayout', 'cityBlockGeometry', 'cityGroundGeometry', 'riverBandGeometry'],
    load: () => import('./structure/city-skyline-blocks.js'),
    usedBy: [2],
    // 번화가표(zones)·거리 띠(bands)·땅 높이 함수를 받아 건물 배치(행렬·색·폭높이깊이씨앗)를 돌려준다. 건물은 인스턴스, 창·야간 불빛은 재질이 그린다
    params: { seed: 'int', bands: '[{from,to,cell}]', zones: '[{x,z,r,dens,h,max,yaw,glass}]', base: '{dens,h,decay}', groundAt: 'fn', allow: 'fn', sectors: 'int' },
    lod: { near: { maxDist: 260 }, mid: {}, far: {} },
    instancing: 'instanced',
    requires: ['material/city-night'],
    // 건물 하나가 10삼각형(밑면 없는 상자). 장면 하나에 2만~3만 채
    tris: { block: 10, ground: 43000, river: 950 },
  },
  'statue-seosu': {
    category: 'structure', kind: 'model', name: '서수상 (블렌더 모델, 해치·말·이리 3종)',
    path: 'structure/statue-seosu.js',
    exports: ['seosuModelLods', 'seosuKind'],
    load: () => import('./structure/statue-seosu.js'),
    usedBy: [1],
    // 모양은 tools/blender/seosu.py 가 만든 glb 3종(해치 시드 7 · 말 12 · 이리 5). 모델이 안 읽히면 null 을 돌려 옛 코드 모델로 돌아간다. tris 는 종류마다 같다
    params: { seed: 'int (블렌더 스크립트 인자)' },
    lod: { near: { maxDist: 26 }, mid: { maxDist: 75 }, far: {} },
    instancing: 'instanced',
    requires: ['material/seosu-granite', 'model:seosu'],
    tris: { near: 8500, mid: 2200, far: 340 },
  },
  'roof-ornament': {
    category: 'structure', kind: 'model', name: '지붕 장식 (취두·용두·잡상, 블렌더 모델)',
    path: 'structure/roof-ornament.js',
    exports: ['ridgeOrnamentSets', 'japsangKind'],
    load: () => import('./structure/roof-ornament.js'),
    usedBy: [1, 2],
    // 모양은 tools/blender/dragon_ornaments.py(용두·취두) · japsang.py(잡상 일곱 종). 읽힌 종류만 쓰고 나머지는 옛 코드 모델로 돌아간다
    params: { seed: 'int (블렌더 스크립트 인자)', japsangKind: [0, 1, 2, 3, 4, 5, 6] },
    lod: { near: { maxDist: 45 }, mid: { maxDist: 120 }, far: {} },
    instancing: 'instanced',
    requires: ['material/ornament-clay', 'model:yongdu', 'model:chidu', 'model:japsang-*'],
    tris: { yongdu: { near: 5000, mid: 1500, far: 340 }, chidu: { near: 6000, mid: 1800, far: 400 }, japsang: { near: 2600, mid: 750, far: 180 } },
  },
  'roof-makse': {
    category: 'architecture', kind: 'model', name: '막새 한 쌍 (수막새 연화문 · 암막새 당초문, 블렌더 모델)',
    path: 'architecture/roof-makse.js',
    exports: ['maksePairLods'],
    load: () => import('./architecture/roof-makse.js'),
    usedBy: [1, 2],
    // 모양은 tools/blender/makse.py 가 시드 7 로 만든 glb. 모델이 안 읽히면 null 을 돌려 옛 코드 모델로 돌아간다
    params: { seed: 'int (블렌더 스크립트 인자)' },
    lod: { near: { maxDist: 6 }, mid: { maxDist: 18 }, far: { maxDist: 45 } },
    instancing: 'instanced',
    requires: ['material/roof-clay(stages 쪽 roofClay)', 'model:makse'],
    tris: { near: 3314, mid: 442, far: 145 },
  },
  'roof-ridgecap': {
    category: 'architecture', kind: 'model', name: '마루 적새 마디 (착고·양성바름·덮개 기와, 블렌더 모델을 곡선에 휘어 이음)',
    path: 'architecture/roof-ridgecap.js',
    exports: ['ridgeCapChunks', 'ridgeCapModel'],
    load: () => import('./architecture/roof-ridgecap.js'),
    usedBy: [1, 2],
    // 한 마디(0.32m)는 tools/blender/ridgecap.py 가 만든 glb. 마루 곡선을 따라 휘어 이어 붙이고, 모델이 안 읽히면 null 을 돌려 옛 단면 스윕으로 돌아간다
    params: { path: 'Vector3[]', sc: [0.7, 1.3], taper: 'fn', seed: 'int' },
    lod: { near: { maxDist: 10 }, mid: { maxDist: 40 }, far: {} },
    instancing: 'merged',
    requires: ['model:ridgecap'],
    tris: { module: 1176 },
  },
  'eave-maguri': {
    category: 'architecture', kind: 'model', name: '서까래·부연 끝 마구리 (연화문 원판 · 머리초 네모판, 블렌더 모델)',
    path: 'architecture/eave-maguri.js',
    exports: ['maguriModelLods'],
    load: () => import('./architecture/eave-maguri.js'),
    usedBy: [1, 2],
    // 모양은 tools/blender/maguri.py 가 시드 7 로 만든 glb(색은 정점색에 칠함). 모델이 안 읽히면 null 을 돌려 옛 코드 판으로 돌아간다
    params: { seed: 'int (블렌더 스크립트 인자)' },
    lod: { near: { maxDist: 8 }, mid: { maxDist: 40 }, far: {} },
    instancing: 'instanced',
    requires: ['model:maguri'],
    tris: { raf: { near: 468, mid: 152 }, buy: { near: 310, mid: 136 } },
  },
  'sarae-head': {
    category: 'architecture', kind: 'model', name: '사래 머리 · 추녀 끝 마구리 (테·띠·연화 원판, 블렌더 모델)',
    path: 'architecture/sarae-head.js',
    exports: ['saraeHeadLods', 'chunyeoHeadLods'],
    load: () => import('./architecture/sarae-head.js'),
    usedBy: [1, 2],
    // 모양은 tools/blender/saraehead.py 가 시드 7 로 만든 glb(색은 정점색에 칠함). 모델이 안 읽히면 null 을 돌려 옛 코드 판 쌓기로 돌아간다
    params: { seed: 'int (블렌더 스크립트 인자)' },
    lod: { near: { maxDist: 14 }, mid: {}, far: {} },
    instancing: 'instanced',
    requires: ['model:saraehead', 'model:chunyeohead'],
    tris: { near: 984, mid: 176 },
  },
  'night-kinds': {
    category: 'lighting', kind: 'data', name: '야경 광원 종류표 (등롱·횃불·석등·가로등·창불빛·네온·차량·배·원경 도시·타워 LED·항공장애등, 색온도·번짐·깜빡임)',
    path: 'lighting/night-kinds.js',
    exports: ['KINDS', 'kelvinToSrgb', 'familyOf', 'lightColor', 'flickerAt'],
    load: () => import('./lighting/night-kinds.js'),
    usedBy: [1, 2],
    // 순수 데이터. 명소는 nightLights 선언(src/stages/<id>-night.js)에서 종류 id 를 고르고 근거를 적는다 (R31). 렌더는 src/render/night.js 가 맡는다
    params: { kind: 'KINDS 의 id', kelvin: [1000, 12000], color: 'sRGB[3]', points: '[{x,y,z,s?,seed?,yaw?}] 또는 ({heightAt})=>points' },
    lod: {},
    instancing: 'instanced',
    requires: [],
    tris: null,
  },
  'lantern-cheongsa': {
    category: 'structure', kind: 'geometry', name: '청사초롱 · 초롱 든 사람 실루엣 (정점색, 발광은 night.js)',
    path: 'structure/lantern-cheongsa.js',
    exports: ['cheongsaLanternGeo', 'lanternBearerGeo', 'BEARER_HAND'],
    load: () => import('./structure/lantern-cheongsa.js'),
    usedBy: [1, 2],
    params: {},
    lod: {},
    instancing: 'instanced',
    requires: ['lighting/night-kinds'],
    tris: { lantern: 0, bearer: 0 },
  },
  'tower-broadcast': {
    category: 'structure', kind: 'model', name: '방송탑 (흰 콘크리트 탑신 회전체 6조각 + 전망대 드럼 + 적백 격자 마스트, 블렌더 모델)',
    path: 'structure/tower-broadcast.js',
    exports: ['towerBroadcast', 'modelLod', 'shaftRadius', 'DIMS'],
    load: () => import('./structure/tower-broadcast.js'),
    usedBy: [2],
    // 탑신은 프로파일을 LatheGeometry 로 돌린 회전체(조각마다 LOD 3), 드럼은 tools/blender/nseoul_drum.py, 마스트는 nseoul_mast.py(시드 7). 모델이 안 읽히면 단순 회전체로 대신한다. led 는 야간 LED 가 켜질 면(탑신 조각 · 드럼 밑 사발)을 모은 자리
    params: { dims: '{shaftTop,rBase,rAtDrum,drumBottom,shaftFrom,shaftPieces}', aerialAt: 'fn(world)->vec4' },
    lod: { near: { maxDist: 130 }, mid: { maxDist: 450 }, far: {} },
    instancing: 'single',
    requires: ['material/tower-paint', 'model:nseoul-drum', 'model:nseoul-mast'],
    // 탑신 6조각 합계(상세 64분할·3m 당 한 줄 / 중간 32·9m / 단순 16·60m), 드럼 8k·2.8k·0.3k, 마스트 2.3k·1k·0.1k
    tris: { shaft: { near: 4600, mid: 700, far: 190 }, drum: { near: 7880, mid: 2790, far: 280 }, mast: { near: 2308, mid: 1040, far: 112 } },
  },
  'roof-octagonal': {
    category: 'architecture', kind: 'geometry', name: '팔각 지붕 (곡면 · 기와 줄 · 막새 · 추녀마루 여덟 줄 · 용두 · 잡상 · 절병통 · 서까래 · 부연 · 선자서까래 · 추녀 · 사래)',
    path: 'architecture/roof-octagonal.js',
    exports: ['buildOctagonalRoof', 'octSurface', 'OCT_DEFAULTS'],
    load: () => import('./architecture/roof-octagonal.js'),
    usedBy: [2],
    // 처마도리 외접 반지름 R · 처마 내밀기 ovh · 꼭대기 높이 H · 앙곡 lift · 안허리곡 swell · 물매 오목 steep/flat · 잡상 jab · 시드. 재질은 호출한 쪽이 M 으로 넘긴다 (stages 의 roofClay 등)
    params: { R: [3, 6], ovh: [1.2, 2.4], H: [2, 3.5], lift: [0.3, 0.9], swell: [0.1, 0.45], steep: 'float', flat: 'float', jab: 'int', seed: 'int' },
    lod: { near: { maxDist: 26 }, mid: { maxDist: 120 }, far: {} },
    instancing: 'instanced',
    requires: ['architecture/roof-makse', 'architecture/roof-ridgecap', 'architecture/eave-maguri', 'architecture/sarae-head', 'structure/roof-ornament', 'model:pavilion-finial'],
    // 팔각정 치수(R 4.0 · ovh 2.1) 기준. 근거는 build-log/parts/25-nseoul-pavilion.md
    tris: null,
  },
  'pavilion-korean': {
    category: 'structure', kind: 'model', name: '한옥 팔각 정자 (돌계단 기단 · 초석 · 기둥 · 창방 · 공포 · 화반 · 낙양각 · 장여 · 도리 · 벤치 · 팔각 지붕)',
    path: 'structure/pavilion-korean.js',
    exports: ['buildKoreanPavilion', 'pavilionDims', 'PAVILION_DEFAULTS'],
    load: () => import('./structure/pavilion-korean.js'),
    usedBy: [2],
    // 기둥 외접 반지름 colR · 기둥 길이 colH · 계단 단 수/높이/폭 · 벤치 뺄 면 · roof{...}. 공포·화반은 블렌더 모델이고 안 읽히면 코드 공포로 돌아간다. 하회·전주·죽녹원·월지가 같은 부품을 쓸 수 있다
    params: { colR: [3, 5], colH: [3, 4.5], steps: [3, 9], rise: 'float', tread: 'float', margin: 'float', benchSkip: 'int[]', seed: 'int', roof: 'object' },
    lod: { near: { maxDist: 220 }, far: {} },
    instancing: 'merged',
    requires: ['architecture/roof-octagonal', 'material/pavilion-dancheong', 'material/ornament-clay', 'model:pavilion-gongpo', 'model:pavilion-hwaban'],
    tris: null,
  },
  'railing-pipe': {
    category: 'structure', kind: 'geometry', name: '금속 파이프 난간 + 접이식 차단기 (기둥 · 가로 파이프 · 노랑검정 사선띠 기둥)',
    path: 'structure/railing-pipe.js',
    exports: ['pipePostGeometry', 'pipeRailGeometry', 'foldBarrierGeometry', 'resamplePath', 'pipeRailingPlan', 'buildPipeRailing', 'buildFoldBarriers'],
    load: () => import('./structure/railing-pipe.js'),
    usedBy: [2],
    // 경로(x,z 점열)·기둥 간격·높이·가로 파이프 높이 목록·땅 높이 함수를 받아 기둥·파이프 자리를 계산하고 InstancedMesh 둘로 찍는다. 사선띠는 재질이 그린다. 순천만 데크·보성 전망대 난간과 공통 후보
    params: { path: '[[x,z]]', closed: 'bool', gap: [1.5, 3], height: [0.9, 1.2], railHeights: 'float[]', groundAt: 'fn', seed: 'int' },
    lod: {},
    instancing: 'instanced',
    requires: ['material/props-paint'],
    // 기둥 하나 약 70 · 가로 파이프 한 줄 12 · 차단기 한 틀 약 330
    tris: { post: 70, rail: 12, barrier: 330 },
  },
  'wall-stone-dry': {
    category: 'structure', kind: 'model', name: '낮은 석축·돌담 (성돌 줄 쌓기 · 속채움 · 꼭대기 여장, 블렌더 성돌)',
    path: 'structure/wall-stone-dry.js',
    exports: ['wallStonePlan', 'wallCoreGeometry', 'buildWallStone'],
    load: () => import('./structure/wall-stone-dry.js'),
    usedBy: [2],
    // 경로·높이·두께·돌 길이·정연한 정도(regular)·안쪽 기울임(batter)·여장·땅 높이를 받는 순수 계산(plan) + 구간별 LOD InstancedMesh. 돌 한 장은 tools/blender/wall_stone.py(시드 7, 3종). 모델이 안 읽히면 상자 돌로 대신. 수원 화성 wall-fortress 가 같은 쌓기를 쓸 수 있다
    params: { path: '[[x,z]]', height: [0.6, 3], thick: [0.5, 1.5], stoneLen: '[min,max]', regular: [0, 1], batter: 'float', merlon: '{pitch,w,h}|null', baseY: 'fn', seed: 'int' },
    lod: { near: { maxDist: 24 }, far: {} },
    instancing: 'instanced',
    requires: ['material/props-paint', 'model:wall-stone'],
    // 돌 한 장 상세 104 · 단순 44. 벽 1m 길이에 양면 4줄이면 돌 약 17장
    tris: { near: 104, far: 44 },
  },
  'park-furniture': {
    category: 'structure', kind: 'geometry', name: '공원 소품 (벤치 · 가로등 기둥 · 안내판)',
    path: 'structure/park-furniture.js',
    exports: ['benchGeometry', 'lampPostGeometry', 'lampHeadAt', 'signBoardGeometry', 'placeProps'],
    load: () => import('./structure/park-furniture.js'),
    usedBy: [2],
    // 정점색 한 벌로 합친 지오메트리를 InstancedMesh 로 놓는다. 가로등은 기둥만이고 불빛 자리는 lampHeadAt 이 알려 준다(광원은 야경 선언이 맡는다)
    params: { length: [1.2, 2], height: [3.5, 6], width: [1, 1.6] },
    lod: {},
    instancing: 'instanced',
    requires: ['material/props-paint'],
    tris: { bench: 1270, lamp: 450, board: 280 },
  },
  'pavement-edge': {
    category: 'structure', kind: 'geometry', name: '포장 가장자리 (연석 띠 · 배수구 격자)',
    path: 'structure/pavement-edge.js',
    exports: ['curbStripGeometry', 'drainGrateGeometry', 'drainSpots'],
    load: () => import('./structure/pavement-edge.js'),
    usedBy: [2],
    // 경로·단면(폭·높이)·돌 길이를 받아 모서리 깎인 사다리꼴 단면을 쓸어 만든 띠(돌 이음은 정점색). 배수구는 경로 따라 간격마다. 해운대·전주 골목 포장 후보
    params: { path: '[[x,z]]', width: [0.2, 0.6], height: [0.08, 0.2], stone: [1, 2], seed: 'int', groundAt: 'fn' },
    lod: {},
    instancing: 'instanced',
    requires: [],
    // 연석 1m 당 약 20(돌 하나에 링 넷 · 단면 5칸 · 2 삼각형 / 2m), 배수구 한 개 약 100
    tris: { curbPerMeter: 20, drain: 100 },
  },
};

// 재질은 부품이 직접 만들지 않고 requires 로 가리킨다. 파일은 material/ 에 있다
export const MATERIALS = {
  'foliage-bark': {
    category: 'material', kind: 'material', name: '나무 줄기·잎 카드 재질',
    path: 'material/foliage-bark.js',
    exports: ['treeMaterial'],
    load: () => import('./material/foliage-bark.js'),
    usedBy: [1, 2],
    requires: ['texture:noise'],
  },
  'seosu-granite': {
    category: 'material', kind: 'material', name: '서수상 화강암 (줄눈 없음 · 정점 AO)',
    path: 'material/seosu-granite.js',
    exports: ['seosuGranite'],
    load: () => import('./material/seosu-granite.js'),
    usedBy: [1],
    requires: ['texture:noise', 'texture:bakseokSlab'],
  },
  'ornament-clay': {
    category: 'material', kind: 'material', name: '지붕 장식 흙 재질 (정점색 기본색 × AO)',
    path: 'material/ornament-clay.js',
    exports: ['ornamentClay'],
    load: () => import('./material/ornament-clay.js'),
    usedBy: [1, 2],
    requires: [],
  },
  'city-night': {
    category: 'material', kind: 'material', name: '도시 원경 재질 (건물 창 · 도시 바닥 가로등 줄 · 한강 하늘 반사)',
    path: 'material/city-night.js',
    exports: ['cityBlockMaterial', 'cityGroundMaterial', 'riverBandMaterial'],
    params: { 'cityBlockMaterial.hues': '[{color:[r,g,b] 선형, w:비율}] 밤 창 색 분포(기본은 따뜻한 72% · 차가운 28%)', 'cityBlockMaterial.gain': '밤 창 세기(기본 0.95)' },
    load: () => import('./material/city-night.js'),
    usedBy: [2],
    // 밤 불빛은 대기의 lamps 값(시계가 정한다)에 묶여 있다. 강 재질은 atmosphere.skyReflect 를 받는다
    requires: ['texture:noise', 'render/haze-link'],
  },
  'tower-paint': {
    category: 'material', kind: 'material', name: '타워 재질 (탑신 흰 콘크리트 · 어두운 반사 유리 · 정점색 도장 금속 · 코르텐 판)',
    path: 'material/tower-paint.js',
    exports: ['towerConcrete', 'towerGlass', 'towerVertexPaint', 'cortenPlate', 'attachTowerLed'],
    load: () => import('./material/tower-paint.js'),
    usedBy: [2],
    // 밤 창 불빛은 대기의 lamps 값에 묶인다. 탑신 재질은 userData.led=true (LED 면), 공기 원근은 aerialAt 를 받아 얹는다. attachTowerLed 는 LED 색·켜진 정도·정점 마스크를 노드로 받아 emissiveNode 를 얹는다(src/render/tower-led.js 가 부른다)
    requires: ['render/haze-link'],
  },
  'pavement-brick': {
    category: 'material', kind: 'material', name: '포장벽돌 바닥 (20x10cm 바구니짜기 + 남북 줄무늬 띠 + 곡선 금속 띠, 거울 반복·거리 페이드)',
    path: 'material/pavement-brick.js',
    exports: ['pavementBrick'],
    load: () => import('./material/pavement-brick.js'),
    usedBy: [2],
    // 구운 텍스처 paver-brick(3.2m 정방, 사방 이음)·paver-brick-band(폭 1.6m, 길이로만 이음)는 tools/texgen/recipes/paver.mjs 가 만든다. 해운대·전주 골목 같은 벽돌 바닥 후보. 글자는 안 넣었다
    params: { tile: 3.2, bands: '{period,width,offset}|null', curve: '{cx,cz,ax,az,q,halfWidth}|null', normalScale: 0.9, tint: '[r,g,b]' },
    requires: ['texture:noise', 'texture:paver', 'texture:paverBand'],
  },
  'pavilion-dancheong': {
    category: 'material', kind: 'material', name: '정자 단청 (가로 부재 머리초 · 긋기, 낙양각 당초)',
    path: 'material/pavilion-dancheong.js',
    exports: ['pavilionBeamPaint', 'pavilionNagyangPaint'],
    load: () => import('./material/pavilion-dancheong.js'),
    usedBy: [2],
    requires: [],
  },
  'props-paint': {
    category: 'material', kind: 'material', name: '광장 소품 재질 (정점색 도장 금속·나무 · 노랑검정 사선띠 기둥 · 화강암 석축)',
    path: 'material/props-paint.js',
    exports: ['propPaint', 'hazardStripePost', 'wallStoneMaterial'],
    load: () => import('./material/props-paint.js'),
    usedBy: [2],
    // 색은 지오메트리 정점색이 갖고 재질은 얼룩·때·사선띠만 얹는다. 멀면 픽셀 크기(fwidth)로 잔 무늬를 끈다
    requires: [],
  },
};
