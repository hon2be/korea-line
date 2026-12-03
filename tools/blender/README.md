# tools/blender — 블렌더 헤드리스 모델링

R27: 조형은 도형 덩이가 아니라 모델링 연산으로 만든다. 스크립트가 원본이고 `assets/models/*.glb` 는 산출물이다 (R02, C24).
블렌더 5.2.3 (`/opt/homebrew/bin/blender`)로 확인했다. 시스템 파이썬엔 bpy 가 없고 블렌더 내장 파이썬만 쓴다.

## 실행

```sh
# 서수상: 상세·중간·단순 LOD 셋을 assets/models 에 내보내고 manifest.json 을 갱신한다 (약 10초)
blender -b --python tools/blender/seosu.py -- --seed 7 --out assets/models

# 모양 확인용 4면 미리보기도 같이 (Workbench 렌더, 2x2 한 장)
blender -b --python tools/blender/seosu.py -- --seed 7 --preview refs/probe/ab-blender-new.png
# 보는 방향을 바꾸려면: --views "방위각,올려다봄;..." --size 600  (방위 0 = 정면, 90 = 오른쪽)
# 임시로 다른 곳에 내보내 보려면: --out /경로 --no-manifest
```

`--` 뒤가 스크립트 인자다: `--seed N`(기본 7), `--out 폴더`(기본 assets/models), `--preview 파일.png`, `--voxel 0.0055`(합집합 리메시 칸 크기, m), `--no-manifest`.
같은 시드 · 같은 블렌더 버전이면 같은 모양이 나온다(난수는 전부 시드 numpy). 블렌더 버전이 바뀌면 리메시·감량 결과가 조금 달라질 수 있어서 매니페스트에 버전을 적는다.

## 지붕 장식 (용두·취두·잡상)

```sh
blender -b --python tools/blender/dragon_ornaments.py -- --seed 11 --out assets/models   # 용두 + 취두 (약 40초)
blender -b --python tools/blender/japsang.py -- --seed 21 --out assets/models            # 잡상 4종 (약 25초)
# 확인용: --preview refs/probe/xx.png --views "방위,올려다봄;..." (dragon_ornaments 는 --only yongdu|chidu, japsang 은 --kinds sonhaeng,jeopal)
```

공통 유틸은 `lib/dragon.py`(용 머리), `lib/pipeline.py`(좌표 변환·LOD 복제·합치기·마감·LOD별 내보내기), `lib/carve.py` 의 `scales`(비늘 요철).

## 내보내기 규약 (lib/export_glb.py)

- 단위 미터, 블렌더 Z 위 · 정면 -Y → glTF 로 나가며 +Y 위 · 정면 +Z (three 기준). 원점은 부품 바닥 가운데.
- 법선 포함, UV 포함(상자 투영, 미터 좌표 그대로), 정점색 `COLOR_0` 에 정점 AO(흑백) 포함.
- 재질은 비워 둔다(three 쪽에서 입힌다: `src/library/material/seosu-granite.js`). Draco 는 안 쓴다(디코더 필요).
- 파일은 LOD 별로 나눈다: `seosu-detail.glb` · `seosu-mid.glb` · `seosu-far.glb`.
- 한도: 파일당 2MB, 전체 20MB (C24).

## 구조

| 파일 | 하는 일 |
|---|---|
| `seosu.py` | 서수상 모델링. 부품 스윕 → 합집합 → 깎기 → LOD → 내보내기 |
| `lib/rng.py` | 시드 난수기, 3차원 값 노이즈 |
| `lib/sweep.py` | 곡선 스윕(경로 따라 각진 타원 단면을 민다, 마디 변주 가능), 회전체(연꽃 받침) |
| `lib/mesh_ops.py` | 조각 모으기(Builder) · 보셀 리메시 · 불리언 · 베벨 · 감량 · 각도별 스무스 · 상자 투영 UV · 정점 AO |
| `lib/carve.py` | 돌 깎는 흉내: 평면 깎임(정으로 친 면) · 칼 홈 · 파임 · 잔 요철 · 정 자국 |
| `lib/export_glb.py` | glb 내보내기 래퍼, 매니페스트 갱신 |
| `lib/preview.py` | Workbench 4면 미리보기 |

## 서수 모델링 순서 (seosu.py)

1. 곡선 스윕 조각(몸통·목·머리·주둥이·턱·볼·귀·뿔·송곳니·앞다리·발가락·뒷다리·꼬리·갈기)과 연꽃 받침(회전체 + 꽃잎 14장 스윕)을 만든다.
2. 보셀 리메시(5.5mm)로 겹친 조각을 한 덩이로 합친다(합집합, 이음이 매끈하게 아물린다).
3. 평면 깎임: 표면 점 근처에 법선에 수직인 평면을 대고 그 위로 튀어나온 정점을 눌러 편다(정으로 친 평평한 면). 가는 부위(뿔·갈기·꼬리 끝)는 약하게.
4. 칼 홈: 입 가름선, 눈꺼풀 둘레, 눈썹 아래, 이마 주름, 허벅지·어깨 윤곽, 갈비 선. 콧등은 솟은 선.
5. 잔 요철(3옥타브 노이즈) + 한 방향 정 자국.
6. 불리언: 콧구멍, 귀 안쪽.
7. 감량(collapse)으로 LOD 3단: 상세 8500 · 중간 2200 · 단순 340 삼각형. LOD 마다 각도별 스무스(40도) → 상자 UV → 정점 AO.

## 새 모델을 추가할 때

1. `tools/blender/<이름>.py` 를 만들고 `lib/` 를 가져다 쓴다(`seosu.py` 를 본보기로).
2. 내보낸 glb 는 `assets/models/` 에 두고 `manifest.json` 항목(id · files · generator · seed · blender · tris(LOD별) · units · axes · use)을 적는다 — `update_manifest` 가 해 준다.
3. `src/render/model-assets.js` 에 읽는 줄을 늘리고, 부품은 `src/library/` 에 만들어 `registry.js` 에 등록한다(kind `'model'`).
4. `node tools/check.mjs` (C24 포함) 로 확인한다.

## 서수 3종 (2차)

`seosu.py` 는 해치 · 말 · 이리를 한 번에 내보낸다(파일 `seosu-*` · `seosu-horse-*` · `seosu-wolf-*`). 하나만: `--only horse`. 크기: `--scale 0.72`(기본, 받침 포함 약 0.66m). 풍화는 `lib/carve.py` 의 `convex_smooth`, 정 방향 맞춤은 `facet_cuts(snap=...)`.
