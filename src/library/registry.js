// 재사용 부품 목록과 메타. 순수 데이터라서 three 를 import 하지 않고, 본문은 load 로 늦게 불러온다는 뜻.
// usedBy 는 부품을 실제로 부르는 명소 번호(src/stages/index.js 순서)이고, 번호·이름은 부품 코드 안에는 박지 않는다 (R26)
// tris 는 LOD 단계별 지오메트리 하나의 삼각형 수(렌더러 정보로 잰 값). 못 잰 것은 null

export const PARTS = {
  'tree-pine': {
    category: 'nature', kind: 'geometry', name: '소나무',
    path: 'nature/tree-pine.js',
    exports: ['pineModel'],
    load: () => import('./nature/tree-pine.js'),
    usedBy: [1],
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
    usedBy: [1],
    params: { seed: 'int', lod: [0, 1, 2], spread: [8, 16], trunkH: [3, 6], blobs: [10, 20], tone: 'color', smooth: 'bool' },
    lod: { near: { level: 2, maxDist: 112 }, mid: { level: 1, maxDist: 320 }, far: { level: 0 } },
    instancing: 'instanced',
    requires: ['material/foliage-bark'],
    // 느티 설정(spread 14 · blobs 18) 기준. 회화(spread 10 · blobs 14)는 near 2352 · mid 452 · far 96
    tris: { near: 2940, mid: 556, far: 116 },
  },
  'statue-seosu': {
    category: 'structure', kind: 'model', name: '서수상 (블렌더 모델)',
    path: 'structure/statue-seosu.js',
    exports: ['seosuModelLods'],
    load: () => import('./structure/statue-seosu.js'),
    usedBy: [1],
    // 모양은 tools/blender/seosu.py 가 시드 7 로 만든 glb. 모델이 안 읽히면 null 을 돌려 옛 코드 모델로 돌아간다
    params: { seed: 'int (블렌더 스크립트 인자)' },
    lod: { near: { maxDist: 26 }, mid: { maxDist: 75 }, far: {} },
    instancing: 'instanced',
    requires: ['material/seosu-granite', 'model:seosu'],
    tris: { near: 8500, mid: 2200, far: 340 },
  },
};

// 재질은 부품이 직접 만들지 않고 requires 로 가리킨다. 파일은 material/ 에 있다
export const MATERIALS = {
  'foliage-bark': {
    category: 'material', kind: 'material', name: '나무 줄기·잎 카드 재질',
    path: 'material/foliage-bark.js',
    exports: ['treeMaterial'],
    load: () => import('./material/foliage-bark.js'),
    usedBy: [1],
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
};
