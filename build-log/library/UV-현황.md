# UV 현황 (2026-12-03, 읽기 전용 조사)

`src/` 를 읽기만 해서 정리했습니다(감사 02 가 코드 고정 상태로 측정 중이라 수정 안 함). 표기: **있음** = uv 속성이 살아서 재질에 쓸 수 있음 · **지워짐** = 코드가 `deleteAttribute('uv')` 로 일부러 지움(원래 도형은 uv 가 있었음) · **없음** = 직접 만든 정점 배열이라 처음부터 uv 없음. 호출 줄 번호는 이 조사 시점 기준입니다.

원칙부터: 지금 코드가 uv 를 지우는 이유는 `mergeGeometries` 가 **같은 재질로 합칠 조각들의 속성이 모두 같아야** 해서입니다(`Batch.flush` 의 에러 메시지). 합치는 단위가 재질이므로, **재질 하나씩** "uv 를 남기는 재질"로 바꾸면 한꺼번에 뜯어고치지 않아도 됩니다. 이것이 아래 연결 계획의 핵심입니다.

## 1. 부재별 현황

| 부재 | 만드는 곳 | 도형 | uv 현재 | 쓸 만한가 | UV 를 만드는 법 |
|---|---|---|---|---|---|
| 기둥 | `parts.js:117 columnGeo` (Lathe 14각) → `Batch.add` | `LatheGeometry` | **지워짐** (`parts.js:120`, 그리고 `Batch.add` 가 한 번 더 지움) | Lathe 기본 uv 는 u=둘레(`i/segments`)로 좋지만 **v 가 점 번호 기준**이라 높이가 고르지 않은 단면(0, 0, 0.08, 0.16, h×0.28 …)에서는 쓸 수 없음 | u 는 유지, v 만 `y / h` 로 다시 씀(`fixLatheUV`). 기둥마다 u 오프셋은 합치기 전 `uv.x` 에 상수를 더해 줌(`RepeatWrapping`) |
| 초석 | `parts.js:328 chosokGeo` (Lathe 16각) | `LatheGeometry` | 지워짐 (`:332`) | v 기준 같은 문제. 질감은 화강암 | 원통 미터 UV: u=각도×반지름, v=y(미터) |
| 창방·평방·하방·문틀·도리·행각 벽체 | `Batch.box()` → `UNIT_BOX`(1×1×1)에 행렬 스케일 | `BoxGeometry` | **지워짐** (`Batch.add` `parts.js:68`) | 상자를 행렬로 키우면 면 uv 가 0~1 그대로라 **큰 부재에서 늘어남**. 그대로 못 씀 | 행렬 적용 뒤 면 법선의 큰 축을 골라 나머지 두 좌표(미터)를 uv 로(`boxMetricUV`). 텍셀 밀도 자동 통일 |
| 월대 석재(지대석·몸체·갑석), 계단, 답도 | `Batch.slab()` → `bevelGeo`(`RoundedBoxGeometry`) | 둥근 상자 | 지워짐 (`parts-detail.js:39`) | `RoundedBoxGeometry` 의 uv 는 면별 0~1 이라 같은 문제 | 위와 같은 미터 uv(`boxMetricUV`) |
| 월대 면석(장대석 줄) | `geunjeongjeon.js` `faceStones` → `lodChunks` (인스턴싱) | `bevelGeo(1.5,0.46,0.46)` | 지워짐 | 인스턴스마다 같은 uv(0~1)가 반복됨 | 돌 한 장 = UV 0~1(유니크 UV). 인스턴스 변주는 셰이더에서 `instanceIndex` 로 u/v 오프셋 |
| 박석 근경(돌 한 장씩) | `geunjeongjeon.js` `pave` → `lodChunks`(`bevelGeo(1,0.12,1)`) | 둥근 상자 인스턴스 | 지워짐 | 한 장 uv 0~1 로 `granite-bakseok-tile` 에 바로 맞음 | 윗면만 uv 를 쓰고(옆면은 단색) 인스턴스별로 u/v 뒤집기·90도 회전 |
| 조정 바닥(마당) | `geunjeongjeon.js:58` `PlaneGeometry(120,150)` | 평면 | **있음**(0~1) | 평면 전체에 0~1 이라 그대로는 8m 타일에 안 맞음(150/8=18.75 회 반복 계산 필요) | 월드 좌표 평면 투영 `positionWorld.xz/8` (기존 `planarUV()` 와 같은 방식). 타일 크기 8m 는 1024m 의 약수(떠다니는 원점 규칙) |
| 바깥 땅 · 근경 마모 | `scenery-ground.js:50` `PlaneGeometry(9000,9000)`, `scenery-near.js:139` | 평면 | 있음(0~1) | 거대 평면이라 uv 로는 못 씀 | 월드 평면 투영만 가능 |
| 지붕 곡면 바탕(윗면·밑면·처마 두께·합각 벽) | `roof-surface.js:99 buildShell` → `Mesh3` | 격자 곡면 | **없음** (`Mesh3.toGeometry` 가 position·color 만) | — | 격자 `rows[j][i]` 마다 u=가로 호 길이(미터), v=처마 끝에서 위로 잰 호 길이(미터). `make()` 루프에서 누적. 합각 벽은 (z, 높이) 미터 |
| 기와 한 쌍(암키와+수키와) | `roof-tiles.js:14 tilePairGeo` → `Mesh3` | 정점 직접 | **없음** | — | 암키와 격자: u=x 호 길이, v=z. 수키와 링: u=반원 호 길이. 한 쌍 단면 둘레 약 0.50m 로 정규화 → `roof-tile-gray` 와 일치 |
| 수막새·암막새 | `roof-tiles.js:77,110` | `Mesh3` 원판 | 없음 | 문양(연화문)은 별도 텍스처 필요 | 원판 xy 투영 uv (후속, 지금은 정점색) |
| 서까래·부연·막새 마구리 | `roof-eave.js:15,37,69,78` (`sweep`·원판) | `Mesh3` | 없음 | 단청이 정점색이라 uv 필요도 낮음 | 서까래: u=둘레, v=길이. 마구리 원판: 원판 투영 |
| 용마루·내림마루·추녀마루(적새) | `roof-ridge.js:23 ridgeTube` → `sweep()` | 단면 스윕 | 없음 | 흰 양성바름 재질을 `plaster` 류로 입힐 수 있음 | `sweep()` 가 이미 `lens[i]`(누적 길이)를 구함 → v=길이, u=단면 호 길이 |
| 취두·용두·잡상 | `roof-ridge.js:61 part()` (상자·구 합성) | 합성 | 지워짐 (`:61`) | 정점색 전용 | 없음(정점색 유지) |
| 공포(단순형·상세형) | `parts.js:130 gongpoGeo`(상자 조각), `parts-detail.js:59 gongpoDetailGeo` | 상자·압출 | 지워짐 (`prep`) | 단청은 절차적(`dancheongGongpo`) | 지금은 불필요. 단청 텍스처를 구울 때 후속 |
| 창호(문살·청판) | `parts-detail.js:237 windowDetailGeo` | 상자 합성 | 지워짐 (`prep`) | 정점색 | 불필요 |
| 난간·하엽동자·서수·드므·향로 | `parts.js:337` 등 Lathe·구·상자 | 혼합 | 지워짐 | 화강암·청동 | 원통 미터 uv 또는 월드 평면 투영(구는 uv 극점 왜곡) |
| 품계석 | `parts-detail.js:151 pumgyeShapeGeo` | 압출 | 지워짐(`prep`) | 압출 uv(`ExtrudeGeometry`)는 미터 단위라 원래는 쓸 만했음 | `prep` 에서 지우지 않기만 하면 됨 |
| 현판 | `parts.js:628 plaqueMeshes` | `PlaneGeometry` | **있음** | 이미 CanvasTexture(`map`) 로 쓰고 있음(런타임 그림) | 그대로. UV 텍스처가 이미 한 곳에서 돌아가는 선례 |
| 행각·문루 간략 건물 | `scenery-north.js:8 slab`(압출), `:29` 기둥 `CylinderGeometry` 인스턴스, `:72,77` `PlaneGeometry` | 혼합 | **있음** (지우지 않음) | 압출은 미터 uv, 원통은 u=둘레·v=높이로 깨끗, 평면은 0~1 | 원통 기둥은 `wood-column` 바로 사용 가능(이 경우 uv 변경 불필요) |
| 원경 지붕(legacy) | `kit.js:704 roofGeometry` | 격자 | 없음 | 먼 곳이라 uv 불필요 | 불필요 |
| 산·능선·나무·잔디 | `kit.js:796 mountain`, `scenery-far.js:22 terrain`, `scenery-trees.js tube/clump`, `scenery-near.js tuftGeometry` | 정점 배열 | 없음 | 정점색 + 월드 투영으로 충분 | 불필요(원경은 트라이플래너, 03번 문서) |
| 물 | `src/water/*` | 별도 파이프라인 | — | — | 범위 밖 |

요약: 기본 도형(Box·Lathe·Round·Extrude·Plane·Cylinder)은 원래 uv 가 있었는데 **`Batch` 병합 때문에 의도적으로 지워졌고**, 지붕 계열(`Mesh3`·`sweep`·`buildShell`)은 **처음부터 uv 가 없습니다.** uv 가 아직 살아 있는 곳은 현판, 마당·땅 평면, 행각 간략 건물(원통 기둥·압출)입니다.

## 2. UV 가 없어서 막히는 곳과 우선순위

1. **기둥 질감**(가장 값이 큼): `columnGeo` 한 곳과 `Batch.add` 의 uv 삭제 분기만 풀면 됨. 막힘 정도 약.
2. **돌(월대·계단·난간)**: `bevelGeo`·`Batch.slab` 에서 미터 uv 생성. 막힘 정도 중.
3. **회벽**: `Batch.box` 의 미터 uv. 막힘 정도 중.
4. **지붕 바탕·기와**: `Mesh3`·`sweep()`·`buildShell` 에 uv 지원을 새로 넣어야 함(지붕 전담 AG-F 소유 파일). 막힘 정도 큼. 기와는 인스턴스가 수만 개라 비용 점검도 필요.
5. 단청·공포·창호·막새: 지금은 유니크 uv 를 쓸 레시피가 없음. 후속.

## 3. 텍셀 밀도 체크

| 부재 | 텍스처 | 부재 크기 | 목표 밀도 | 맞는가 |
|---|---|---|---|---|
| 기둥 | 1024×2048 | 둘레 2.32m(r 0.37) × 높이 4.84m | 441·423 px/m | 맞음(4% 이내). 초석 위 몸통 높이가 4.79m(`colH-0.05`)라 v 를 4.79/4.84 로 보정 |
| 마당 박석 | 1024² / 8m | 마당 120×150m | 128 px/m | 근경 6m 안에서 부족할 수 있음 → 박석 한 장(853 px/m)을 근경에 쓰고 거리 페이드(R21) |
| 회벽 | 1024² / 2m | 행각 벽 40m × 3.6m 등 | 512 px/m | 높이 3.6m 는 v 약 1.8 회 반복 |
| 기와 | 1024×576 / 한 쌍 | 한 쌍 약 0.50 × 0.28m | 약 2050 px/m | 지나치게 촘촘해 멀리서는 밉맵으로 평균색이 됨(의도). 근경 2m 샷에서 한 쌍이 화면에서 수십~수백 픽셀이라 과하지 않음(계산, 렌더 확인은 못 함) |

## 4. 연결 계획 (2단계용, 메인이 감사 02 종료 뒤 지시)

원칙: ① 함수 이름·인자를 바꾸지 말고 **새 export** 로 추가(AG-S 규칙) ② 재질 하나씩 전환하고 R22 스모크 스크린샷으로 확인 ③ `C12/C14/C15` 래칫이 줄지 않게(단색 `paint()`·단순 `box(` 늘리지 않기) ④ 텍스처 로드는 비동기라 로딩 화면 규칙과 맞춘다.

### 4.1 부재 → 텍스처 → UV 대응

| 부재 | 재질(새 export 안) | 텍스처 | UV | 비고 |
|---|---|---|---|---|
| 기둥 | `woodColumnTextured` | `wood-column` (4장) | u=둘레, v=높이 | 밑동 흙때는 텍스처에 이미 구웠으니 절차적 `groundDist` 때는 약하게. 위쪽 빛바램도 구움 |
| 월대 바닥·마당 | `stoneMaterial` 의 텍스처 변형 | `granite-bakseok` | 월드 `xz/8` | 기존 절차적 줄눈 로직(`slab` 인자)은 끄고, 절차적 색조 변주는 곱하기로 유지 |
| 박석 근경 한 장 | `bakseokSlabMaterial` | `granite-bakseok-tile` | 돌 한 장 uv 0~1 | 36m 밖에서는 비우고(기존 LOD `dist:36`) 마당 평면만 남김 |
| 월대 석재(갑석·지대석) | 위와 같은 `stoneMaterial` 변형 | `granite-bakseok-tile`(줄눈 폭을 줄인 변형 후속) | 미터 uv | 갑석은 줄눈이 없으니 후속으로 줄눈 없는 변형 레시피 필요 |
| 행각·담 회벽 | `plasterWallTextured` | `plaster-wall` | 미터 uv /2 | 밑동 습기·흙탕은 재질에서 `groundDist` 로 얹음(텍스처에 안 구움) |
| 지붕 바탕(윗면) | `tileMaterial` 의 변형 | `roof-tile-gray` | 처마 끝에서 잰 호 길이(v), 가로 호 길이(u) | LOD 가장 먼 단계(기와 인스턴스를 뺀 단계)에서 보이는 면. 노멀에 거시 굴곡이 있어 이 용도에 맞음 |
| 기와 한 쌍 인스턴스 | 새 재질(정점색 `vcol` 대신 텍스처) | `roof-tile-gray` | 한 쌍 uv 0~1 | 노멀은 `normalScale` 0.3~0.5 로 낮추거나 마이크로만 담은 변형 필요(실제 굴곡이 지오메트리에 있음). 인스턴스 색은 곱하기로 유지 |
| 합각 벽 | `plasterWallTextured` | `plaster-wall` | (z, 높이) 미터 | |

### 4.2 지오메트리 수정 목록 (파일 · 함수)

| 파일 | 함수 | 수정 |
|---|---|---|
| `src/stages/parts.js` | `Batch` 클래스(`add`, `box`, `slab`, `flush`) | `uvMats`(uv 를 남길 재질 집합) 도입. 그 재질이면 `deleteAttribute('uv')` 건너뛰고 `boxMetricUV` 적용. 나머지 재질은 지금처럼 지움 |
| `src/stages/parts.js` | `columnGeo` | uv 를 지우지 말고 v 를 `y/h` 로 다시 씀. 기둥마다 u 오프셋은 `Batch.add` 에서 |
| `src/stages/parts.js` | `chosokGeo`, `balusterGeo`, `deumeGeo` 등 Lathe 류 | 원통 미터 uv(필요해질 때) |
| `src/stages/parts-detail.js` | `bevelGeo`, `prep` | `bevelGeo` 가 uv 를 지우는 줄 제거 또는 `prep(g, { keepUV })`. 품계석 압출은 `prep` 호출만 바꾸면 됨 |
| `src/stages/roof-util.js` | `Mesh3` (`v`, `toGeometry`, `addGeo`), `sweep` | 정점에 uv 배열 추가: `v(x,y,z,c,k,u,vv)`. `toGeometry` 가 uv 가 있으면 속성으로 설정. `addGeo` 는 uv 복사. `sweep` 은 단면 호 길이와 `lens[i]` 로 u·v 계산 |
| `src/stages/roof-surface.js` | `buildShell` (`make`, 처마 끝 단면, 합각 벽) | 격자 호 길이를 누적해 u·v 를 `mesh.v(...)` 에 전달 |
| `src/stages/roof-tiles.js` | `tilePairGeo` (+ `sumaksaeGeo`·`amaksaeGeo`) | 암키와 격자·수키와 링에 u(단면 둘레 0~1)·v(0~1) 부여, 처마 쪽 두께 면은 별도 uv 영역 |
| `src/stages/kit.js` | 새 재질 함수들 | `woodColumnTextured`, `plasterWallTextured`, `bakseokSlabMaterial`, `stoneMaterial`·`tileMaterial` 변형(새 export) |
| `src/stages/geunjeongjeon.js` | `M` 객체, `yard` | `M` 에 텍스처 재질 추가, 마당 평면은 월드 투영 재질로 교체 |
| `src/render/` 또는 `src/main.js:43` | 새 `texture-assets.js` | 텍스처 로더(아래), `build({ textures })` 의 `textures` 에 `assets` 로 합쳐 전달 |

### 4.3 three 0.187 로드·연결 코드 스케치 (미실행)

```js
// src/render/texture-assets.js (새 파일 스케치)
import * as THREE from 'three/webgpu';

// 빌드 실험으로 확인: eager + ?url 이면 해시된 URL 이 나오고 base './' 에서도 상대 경로로 풀린다는 뜻
const urls = import.meta.glob('../../assets/textures/**/*.png', { eager: true, query: '?url', import: 'default' });
const loader = new THREE.TextureLoader();

const load = (rel, { srgb = false, wrapU = true, wrapV = true } = {}) => {
  const t = loader.load(urls[`../../assets/textures/${rel}`]);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;   // 색만 sRGB, 나머지는 데이터
  if (wrapU) t.wrapS = THREE.RepeatWrapping;
  if (wrapV) t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};
const set = (cat, id, o = {}) => ({
  albedo: load(`${cat}/${id}_albedo.png`, { srgb: true, ...o }),
  normal: load(`${cat}/${id}_normal.png`, o),
  roughness: load(`${cat}/${id}_roughness.png`, o),
  ao: load(`${cat}/${id}_ao.png`, o),
});

export function loadTextureAssets() {
  return {
    bakseok: set('stone', 'granite-bakseok'),
    bakseokSlab: set('stone', 'granite-bakseok-tile', { wrapU: false, wrapV: false }),
    column: set('wood', 'wood-column', { wrapV: false }),     // 둘레(u)만 이어진다
    roofTile: set('roof', 'roof-tile-gray'),
    plaster: set('plaster', 'plaster-wall'),
  };
}
```

```js
// src/stages/kit.js 에 추가할 새 export 스케치: 기둥 (지오메트리에 uv 가 있다고 가정)
import { texture, uv, normalMap, vec2 } from 'three/tsl';
export function woodColumnTextured(assets) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  const A = assets.column;
  m.colorNode = texture(A.albedo, uv()).rgb;              // 위쪽 빛바램·밑동 때는 구워져 있음
  m.roughnessNode = texture(A.roughness, uv()).g;         // 회색 PNG 라 r=g=b
  m.normalNode = normalMap(texture(A.normal, uv()));      // 노멀은 OpenGL 규칙(초록 v+), uv 로 탄젠트를 구한다
  m.aoNode = texture(A.ao, uv()).r;                       // 접촉·갈라짐 어둠. 소스: aoNode 가 있으면 그것을 쓴다
  return m;
}
```

주의 사항(스케치 검증 못 함, 소스 읽기로 확인한 것만): `colorNode` 를 쓰면 `material.map` 은 무시됨(`NodeMaterial.js setupDiffuseColor`). 커스텀 uv 노드를 `texture(tex, uvNode)` 에 넘기면 `texture.repeat/offset` 은 안 먹음(`TextureNode.js` `setUpdateMatrix(uvNode === null)`) → 반복 횟수는 uv 식에 곱한다. `aoNode` 는 `setupAmbientOcclusion` 에서 `this.aoNode` 로 읽힘(`NodeMaterial.js`). 노멀맵 탄젠트는 uv 미분으로 만들기 때문에 **uv 가 없는 지오메트리에서는 쓰지 말 것**.

### 4.4 UV 보조 함수 스케치 (미실행)

```js
// parts-detail.js 근처: 합치기 전에 조각마다 미터 uv 를 쓴다는 뜻 (행렬 적용 뒤에 호출)
export function boxMetricUV(g, scale = 1) {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [a, b] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = a * scale; uv[i * 2 + 1] = b * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// parts.js columnGeo 끝: Lathe 의 v(점 번호)를 높이로 바꾼다는 뜻
const P = g.attributes.position, UV = g.attributes.uv;
for (let i = 0; i < P.count; i++) UV.setY(i, P.getY(i) / h);

// roof-util.js Mesh3.v 확장: uv 를 같이 받는다는 뜻
v(x, y, z, c = [1, 1, 1], k = 1, u = 0, vv = 0) { this.pos.push(x, y, z); this.col.push(c[0] * k, c[1] * k, c[2] * k); this.uvs.push(u, vv); return this.count - 1; }
// sweep() 안 링 정점: u = 단면 둘레 누적 길이 / 둘레, v = lens[i]
```

### 4.5 단계(제안)와 검증

1. **기반**: `texture-assets.js` + `main.js` 에서 `textures` 에 합치기. 아직 아무 재질도 안 바꿈. (R22 스모크: 화면 변화 없음 확인)
2. **기둥**: `columnGeo` v 보정, `Batch` 의 `uvMats`, `woodColumnTextured` 로 교체. 전후 `cam=low`, `detail` 스틸 비교, 삼각형 수 변화 없음(정점 수 동일) 확인.
3. **돌**: `bevelGeo` 미터 uv, 박석 마당 평면 월드 투영, 근경 한 장.
4. **회벽**.
5. **지붕**: `Mesh3` uv 지원 → 바탕 면 → 기와 쌍. 이 단계에서만 인스턴스 수만 개의 비용을 측정(R25: fps·삼각형·드로우콜 전후).
6. 매 단계 `node tools/check.mjs`, `pnpm build`, 콘솔 에러 0, 스모크 스크린샷을 눈으로 본다(R17 R22).

### 4.6 아직 모르는 것

- 구운 텍스처가 three 안에서 실제로 어떻게 보이는지(브라우저 사용 금지 상태라 렌더 확인을 못 함). 특히 노멀 세기(`bump` 2~4)와 색 톤이 기존 절차적 재질과 어울리는지.
- 기와 인스턴스에 텍스처를 붙였을 때의 GPU 비용.
- `normalMap(texture(...))` 를 `normalNode` 에 꽂았을 때 `dFdx` 기반 `bumpNormal` 과 합치는 방법(둘 다 쓰려면 노멀 합성 필요).
- 창방·평방 같은 긴 각재는 `wood-column` 한 장으로 못 덮음: 길이 방향으로 이어지는 `wood-beam` 변형 레시피가 필요합니다.
- 어도의 큰 판석(장대석 줄눈)·갑석의 줄눈 없는 변형은 아직 레시피가 없습니다.
