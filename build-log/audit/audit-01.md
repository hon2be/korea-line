# 세부 오브젝트 감사 01 (AG-W, 읽기 전용)

- 대상: 근정전 장면 (`?stage=1`), 기준 루브릭 `harness/규칙.md` R21 · R23 · R24, 감시 규격 `harness/에이전트.md` 5절
- 화면 기준 시각: 2026-12-03 01:10 KST 에 감사용 탭을 띄웠고(그 시점 코드 고정, HMR 소켓은 막아 둠), 샷은 01:15~01:53 KST 에 찍었다. 낮 12시 상당(`tod.set(0.3)`)으로 고정해서 찍었다.
- 코드 읽은 시각: parts.js · kit.js · geunjeongjeon.js 는 01:24 KST, roof-*.js 는 01:27 KST. **roof-tiles/eave/ridge/util/roof.js 와 scenery-trees/far/north 는 그 뒤(01:38~01:51)에도 계속 바뀌었다.** 줄 번호는 읽은 시점 기준이라 조금 밀릴 수 있다 (함수 이름을 같이 적음). 화면 판정은 01:10 로드 기준이다.
- 스크린샷: `/Users/honeybee/projects/korea-line/refs/probe/auditW-<오브젝트>-<거리>.png` (거리 2m · 8m · 30m, 일부는 가까운 거리만 찍음, 아래 표에 명시)
- 콘솔 에러 0건. 이번이 첫 감사라 "이전 감사 대비 변화" 항목은 없음.
- 정직하게 밝힐 한계: 대부분 샷의 "30m" 는 화각을 넓혀 오브젝트가 프레임에 들어오게 잡은 것이라 정확히 30m 는 아니다 (±5m). 같은 시각에 다른 에이전트가 장면을 고치고 있었고 GPU 경쟁으로 샷마다 몇 분씩 걸렸다. 막새·수키와처럼 작은 부재는 2m 한 장으로만 확정했다.

## 1. 한눈에 보기

레벨 분포 (오브젝트 20종, 행각·근정문은 한 줄로 묶음): **레벨 0: 0 · 레벨 1: 3 · 레벨 2: 12 · 레벨 3: 5**

- 레벨 3: 서까래 · 추녀·선자서까래 · 용마루·적새 · 기둥(배흘림·초석) · (참고) 드므·향로
- 레벨 1: 단청 · 창호 · 박석
- 합격선(기와·서까래·공포·난간·기둥·지붕 곡선 2 이상, 단청 문양+1 이상)은 **형식상 모두 통과**다. 다만 공포는 하한(2)에 겨우 걸렸고, 사용자 요구("평면화 금지, 단청·기와도 굴곡과 존재")에 비추면 아래 2절의 위반이 남아 있다.
- 노멀(범프) 처리는 이번 로드 시점에 이미 들어와 있다 (kit.js `bumpNormal` 이 stoneMaterial · tileMaterial · dancheongBand · woodColumn · woodBeam · dancheongMoro · changhoPanel · marbleStone 에 적용). 아직 `plasterWall` · `yangseong` · `vcolWeathered` · `windowPaper` 는 `normalNode` 가 없다.
- 지붕은 AG-F 가 `roof.js` + `roof-*.js` 로 이미 교체해 놓았다 (곡면 + 기와 InstancedMesh + 막새 + 적새 + 서까래·부연·선자). 이번 감사로 지붕이 이 장면에서 가장 앞선 부재임이 확인됐다.

## 2. 오브젝트별 채점표

레벨 표기: 0 평면 · 1 노멀 요철만 · 2 실제 지오메트리(상자 포함) · 3 곡률·접합 처리. "미확정" 은 근거가 약하다는 뜻.

| 오브젝트 | 레벨 | 근거 스크린샷 | 코드 근거 | 담당 | 고칠 점 한 줄 |
|---|---|---|---|---|---|
| 기와 (암·수키와 줄) | **2** (3 후보, 미확정) | `gaewa-2m` `gaewa-8m` `gaewa-30m` | `roof-tiles.js` `tilePairGeo`(L14~) 암키와 얕은 홈통 + 두께 립 + 정점 AO, 수키와 반원통, `buildTiles`(L174~) LOD 3단 InstancedMesh | AG-F | 2m·8m 에서 수키와 줄(마루)이 거의 안 읽혀 생선비늘처럼 보임. 수키와를 키우고 줄 이음을 또렷하게. 중경에서 지붕 가운데에 세로 이음선과 어두운 쐐기가 보임(아래 3번 위반) |
| 막새 | **2** | `makse-2m` | `roof-tiles.js` `sumaksaeGeo`(L77) · `amaksaeGeo`(L110), 연꽃 고리 돌출 | AG-F | 2m 에서 수막새가 원판이 아니라 갈고리 모양 곡선으로 보임(방향·크기 의심). 암막새는 창백한 삼각판이 너무 크고 밝다 |
| 서까래 | **3** (낮은 확신) | `rafter-2m` `rafter-8m` `rafter-30m` | `roof-eave.js` `rafterGeo`(L15) 8각 단면 + 뿌리 어둡고 끝 밝은 그라데이션, `maguriGeo`(L37) 연꽃 마구리 돌출, 곡면 따라 깊이 일정 | AG-F | 8각 막대가 곡면과 같은 곡률로 휘지 않고 직선. 가까이서 보면 단면이 각져 보임(12각 이상 권장). 그래도 현재 장면에서 가장 좋은 부재 |
| 부연 | **2** (미확정) | `rafter-2m` `rafter-8m` | `roof-eave.js` `buyeonGeo`(L62) rrect 단면(반경 0.018) 스윕 + `buyeonTipGeo`(L71) 단청 마구리 4겹 | AG-F | 단면이 사각 + 아주 작은 베벨이라 상자 느낌이 남음. 끝을 살짝 들리게(앙곡 따라 휨) |
| 추녀·선자서까래 | **3** | `chunyeo-8m` `chunyeo-2m` | `roof-eave.js` `buildEave`(L111~) 추녀·사래 rrect 스윕, 선자서까래 부채꼴 배치 | AG-F | 8m 에서 모서리 부채꼴이 읽히고 청록 서까래 면이 곱다. 2m 에서 추녀 끝 사래 머리(붉은 상자)가 단순 상자 |
| 공포 | **2** (하한) | `gongpo-2m` `gongpo-8m` `gongpo-30m` | `parts.js` `gongpoGeo`(L124~143): `pieces()` 로 `UNIT_BOX` 조각을 쌓음 (`xf` 로 크기만 줌), 베벨 없음, 곡선 살미(앙서·수서) 없음 | **AG-M** (색: AG-S) | 장면 최악의 "쌓은 블록". 2m 에서 모서리가 칼처럼 각지고 정점색 한 가지로 칠해 단청 문양이 없음. 살미 끝을 곡선 윤곽으로 압출(`ExtrudeGeometry`)하고 모서리 베벨, 첨차 끝 쇠서·연봉 모양을 넣어야 함 |
| 단청 (창방·평방) | **1** (문양 있음, 합격선 통과) | `dancheong-2m` `gongpo-8m` `changho-8m` | `kit.js` `dancheongMoro`(L366~) 머리초 6겹 고리 + 긋기 + 마름모 꽃, L434 `bumpNormal(raised)`; `dancheongBand`(L196~) 도 L238 범프 | AG-S | 문양은 풍부하나 2m 에서 평평한 인쇄 느낌. 머리초 고리 사이 선·바림 단계의 튀어나온 두께가 약함. **공포 · 평방 위 장혀 · 추녀 부위에는 단청 문양이 아예 없음**(정점색 단색 `vcolWeathered`) |
| 단청 (서까래 끝) | **3** | `rafter-2m` `makse-2m` | `roof-eave.js` `maguriGeo` 연꽃잎 6장 입체, `buyeonTipGeo` 4겹 | AG-F | 좋음. 유지 |
| 용마루·적새 | **3** | `chidu-8m` `chidu-2m` `japsang-2m` | `roof-ridge.js` `ridgeTube`(L23) rrect·dome 코스를 곡선 경로에 스윕(착고 + 양성 3단 + 덮개 기와), `ridgePaths` | AG-F | 곡선 마루, 층층이 쌓인 흰 적새, 합각 풍판·붉은 틀까지 좋음. 2m 에서 마루 옆면 단색 느낌(양성바름 노멀 없음) |
| 취두 | **2** | `chidu-2m` `chidu-8m` | `roof-ridge.js` `chiduGeo`(L67) bezier 윤곽 압출(bevel 0.07) + 등지느러미 원뿔 3 + 눈알 구 | AG-F | 2m 에서 아무 특징 없는 매끈한 베이지 덩어리, 8m 에서도 눈 한 점 있는 비누 모양. 비늘·말린 꼬리 돌기·입을 더해야 함 |
| 용두 | **2** | `chunyeo-2m` | `roof-ridge.js` `yongduGeo`(L103) 측면 윤곽 압출 + 뿔·수염 | AG-F | 회청색 플라스틱 같은 매끈한 고리. 눈·코·이빨·갈기 윤곽이 거의 안 보임. 색도 기와와 안 맞게 보라빛 |
| 잡상 | **2** | `japsang-2m` | `roof-ridge.js` `japsangGeo`(L142) 박스·원통·구·원뿔 조합 | AG-F | 눈사람 같은 원통 + 구 + 원뿔. 앉은 자세·얼굴·들고 있는 물건 윤곽 필요 |
| 기둥(배흘림·초석) | **3** | `gidung-2m` `gidung-8m` `changho-8m` | `parts.js` `columnGeo`(L111) 배흘림 Lathe, `chosokGeo`(L322) 곡선 초석, `kit.js` `woodColumn`(L317) 나뭇결 + L334 범프 | AG-M · AG-S | 좋음. 기둥과 초석·창방이 만나는 자리에 접합 음영(정점 AO·그림자 베벨)이 없음 |
| 창호 (문살·창호지) | **1** | `changho-2m` `changho-8m` | `kit.js` `changhoPanel`(L443~) 문살·청판 3단이 전부 `colorNode` 로 그린 그림, L501 `bumpNormal` 로 살이 솟은 척. 지오메트리는 두께 0.16 평면 상자(`parts.js` `buildLevel` 의 `B.box(lv.changho …)`) | AG-M (+AG-S) | 문살이 평면에 인쇄된 그림. 2m 에서 시차·그림자가 없어 평면으로 읽힘. 가까운 칸은 실제 문살 InstancedMesh(막대) + 창호지 면으로 분리 |
| 벽체 (회벽·담) | **2** (표면 0) | `byeokche-2m` | `geunjeongjeon.js` 담 `wallB.box(M.plaster, 40, 3.6, 1.1 …)`, `kit.js` `plasterWall`(L531) 에 **normalNode 없음** | AG-S (재질) · AG-M (담 형태) | 완전한 평판처럼 보임(2m 에서 흙손 자국·균열이 색 번짐뿐 굴곡 0). 노멀 추가, 담 기초석과 몸체 사이 단·몰딩, 모서리 기둥(보강) 추가 |
| 월대 석재(갑석·면석·지대석) | **2** | `woldae-2m` `woldae-8m` | `geunjeongjeon.js` `tier()`(L61~) 상자 4겹(지대석·면석·갑석 2단), 이수 상자 3개, `kit.js` `stoneMaterial` 줄눈 + L111 범프 | AG-M · AG-S | 면석이 긴 직사각 상자 한 장. 장대석 줄눈이 셰이더 선뿐이라 돌 한 덩이씩의 두께·어긋남 없음. 2m 에서 면석 텍스처가 줄무늬로 미끄러지는 아티팩트(수평 층 경계 불일치). 이수는 상자 3개 |
| 난간(동자석·서수) | **2** (동자 3) | `nangan-2m` `nangan-8m` | `parts.js` `balusterGeo`(L331) Lathe 하엽동자 10분할, `seosuGeo`(L298) 박스 조합, 엄지석·지복석은 `S.box` (`geunjeongjeon.js` `rail`) | AG-M | 동자석은 곡선 좋음(10분할이라 각이 보임, 16분할 이상). 엄지석·지복석은 칼 같은 상자. 서수상은 토끼·곰 같은 둥근 덩어리 (기록에도 "토끼처럼 둥글다" 명시) |
| 계단·답도 | **2** | `gyedan-2m` `gyedan-8m` | `geunjeongjeon.js` `stairs()`(L85~) 단마다 `S.box`, 소맷돌 박스, 답도는 기울인 박스 겹 | AG-M | 칼 같은 박스. 답도 위 겹판들이 서로 파고들어 어수선하게 겹침(2m). 봉황 양각이 없고 네모 겹판뿐. 계단 모서리 베벨(챔퍼)·답도 가장자리 테두리 필요 |
| 박석 | **1** | `bakseok-2m` `gyedan-8m` | `geunjeongjeon.js` L52 `PlaneGeometry(120,150)` 한 장 + `stoneMaterial`(seam 셰이더 + L111 범프) | AG-S (+AG-M) | 땅이 평면 한 장이라 돌마다 높이 차·기울어짐·모서리 닳음이 지오메트리로는 0. 풀 포기(`grass-tufts`)와 이끼 얼룩은 좋음. 가까운 구역은 돌 한 장씩 얇은 판(+약간의 기울기)으로 InstancedMesh |
| 품계석 | **2** | `pumgye-2m` | `parts.js` `pumgyeGeo`(L378) 박스 4단 + 검은 표지판 | AG-M | 위가 둥글어야 하는데 계단식 각진 상자. 표지판이 순수 검정 평면(2m 에서 눈에 띔) |
| 행각 · 근정문 | **2** | `haenggak-8m` `geunjeongmun-8m` | `buildHall` 공용 (공포·기둥·지붕 모두 위와 같음), `geunjeongjeon.js` `corridor()`(L~240) `doors:'void'` | AG-M · AG-F | 지붕은 공용이라 3 수준, 공포·창호는 위와 동일 한계. 행각 칸이 새까만 빈 상자(내부 없음), 근정문 문짝·문지방 없음 |
| 나무 | **2** | `namu-2m` `namu-8m` `namu-30m` | `scenery-trees.js` `clump`(L11) 이코사헤드론 + fbm 변형, `limb`(L33) 6각 원통 줄기 (정점색 단색) | AG-D | 2m 에서 잎덩이는 큼직한 로우폴리 덩어리, 줄기는 매끈한 주황 관 (수피 요철·갈라짐 없음). 잎 알갱이는 셰이더 무늬. 수피 노멀·가지 분기 곡선·잎 카드가 필요 |
| 산·능선 | **2** | `san-far` `san-near` | `kit.js` `mountain`(L707) 높이장 + 정점색, `scenery-far.js` 7겹, 안개 합성 | AG-D | 멀리서는 겹겹 능선과 공기 원근이 좋음(R21 원경 합격). 가까이(100m 급)서 보면 분홍 점토 같은 매끈한 면에 리본처럼 얇게 떠 있는 능선 아티팩트, 숲·바위 결 없음 |
| (참고) 드므·향로 | 3 | `nangan-2m` `nangan-8m` | `parts.js` `deumeGeo`(L342) · `hyangroGeo`(L353) Lathe + 다리·귀 | AG-M | 좋음 |

### 원근 (R21) 샷별 한 줄

- `overview` (60m): 근경 박석·풀, 중경 월대·본당·행각, 원경 산·구름이 한 샷에 읽힘. 합격
- `gongpo-30m` · `rafter-30m` · `gaewa-30m`: 근경(박석·월대) · 중경(본당) · 원경(산 실루엣)이 모두 읽힘. 합격
- `chidu-8m` · `chidu-30m` (지붕 위): 근경 마루 · 중경 숲과 건물 · 원경 7겹 능선과 안개가 읽힘. **가장 좋은 샷**
- `namu-2m`~`30m`: 근경 풀·나무 줄기 · 중경 숲 줄 · 원경 능선이 읽히나, 나무 줄이 규칙적이고 같은 모양이 반복(`far-pine` 인스턴스 반복)
- `san-near`: 앞쪽 땅이 평평한 어두운 면 하나로 읽히고 근경 소품이 없음 (이 거리에서는 근경이라 할 것이 없음, 정상)
- `bakseok-2m` `pumgye-2m` `gyedan-2m`: 근경 풀·이끼 얼룩은 있지만 2m 거리의 돌 틈 폭·모서리 닳음은 거리 비례로 안 줄어 선이 선명하고 같은 굵기

## 3. 합격선 미달 · 평면화 위반 요약 (심한 순)

합격선 수치(레벨)로는 미달이 없다. 다만 사용자 요구("오브젝트를 평면화하지 마라, 작은 부재도 굴곡과 존재")와 R23 에 비추어 심한 순으로 적는다.

1. **공포 = 칼 같은 상자 쌓기, 단청 없음** (레벨 2 하한). 장면에서 가장 크게 보이는 처마 밑이 계단식 블록이다. 베벨·곡선 살미·단청 문양이 모두 없다. (AG-M 형태, AG-S 색)
2. **창호 = 평면에 인쇄한 문살** (레벨 1). 문살·꽃살이 모두 `colorNode`. 근경에서 그림처럼 보이고 요철에 시차가 없다. (AG-M + AG-S)
3. **기와 중경 이음·수키와 줄 안 읽힘** (레벨 2). `gaewa-30m` 에서 지붕 중앙 x≈0 에 세로 이음선과 어두운 쐐기가 있고 좌우 색조가 다르다 (LOD 묶음 경계 또는 합각·추녀 경계 처리). 8m 에서도 왼쪽 묶음이 한 줄씩 어긋나고 세로 틈이 보인다. R09(구멍) 점검 대상. (AG-F)
4. **박석·벽체 = 평면 한 장** (박석 1, 벽체 표면 0). 땅과 담이 판 하나에 셰이더 줄눈이다. 계단·월대 면석도 한 장짜리 상자. (AG-M · AG-S)
5. **취두·용두·잡상 = 매끈한 덩어리** (레벨 2). 합격선 목록에는 없지만 지붕 위 가장 눈에 띄는 장식이 비누·눈사람 모양이다. (AG-F)
6. 계단·답도: 겹판이 파고들어 어수선하고 봉황 없음. 품계석: 위가 각진 상자이고 표지판이 순수 검정. (AG-M)
7. 나무·산: 로우폴리 덩어리·점토면. 근경에서는 수피·잎 디테일 없음 (R21 근경 디테일 미달). (AG-D)
8. 단청: 창방·평방은 문양이 있어 합격이지만 **공포·장혀·추녀 몸통에는 단청 문양이 없음**. 공포 띠는 규격 5절 단청 정의에 들어간다. (AG-S)

## 4. 담당별 수정 요청문 (메인이 그대로 SendMessage 로 전달)

### 4-1. 재질 AG-S (`a4f7686114b4c0e3b`)

```
[감사 01 · AG-S] 소유 범위(kit.js 재질 함수, shaders.js) 안에서만 고쳐 주세요. 새 재질은 새 export 로 추가, 기존 함수 이름·인자 유지.
근거 스샷은 /Users/honeybee/projects/korea-line/refs/probe/auditW-*.png, 보고서는 /Users/honeybee/projects/korea-line/build-log/audit/audit-01.md.

1) 공포·장혀·추녀 몸통에 단청이 없음 (auditW-gongpo-2m/8m). 지금은 vcolWeathered 정점색 단색이라 공포가 칠한 블록으로만 보입니다.
   - 공포 전용 재질(예: dancheongGongpo)을 새로 만드세요. 살미 끝은 연한 바림, 살미 옆면은 적·청·녹 층별 색, 공포 아래쪽은 먹선(긋기), 첨차 끝에 흰 점. 부재 로컬 y·z 로 층을 구분해 정점색을 쓰는 대신 positionLocal 기반 줄.
   - 노멀(범프)로 먹선 홈과 바림 경계를 살짝 파고, 거리 페이드(farness)로 멀리서는 평균색.
2) plasterWall(kit.js ~L531) 에 normalNode 가 없어 담·행각 뒷벽이 완전한 평면(auditW-byeokche-2m). bumpNormal 로 흙손 자국·회반죽 갈라짐·밑동 습기 얼룩을 파 주세요. yangseong(~L556)도 마루 면에 흙손 결 범프.
3) windowPaper · vcolWeathered 에도 약한 범프(창호지 섬유, 정점색 부재 표면의 나뭇결 홈)를 넣을 수 있으면.
4) 월대 면석 2m 샷에서 수평 층 경계마다 텍스처가 미끄러지는 아티팩트(auditW-woldae-2m): stoneMaterial 의 side 투영 uv(planarUV)가 상자 높이 경계에서 끊기는 것으로 의심됩니다. 확인하고 고쳐 주세요 (미확정).
5) 박석(auditW-bakseok-2m): 지금은 줄눈 셰이더 선뿐. 돌마다 높이·기울기가 어긋나 빛에 반응하게 bumpNormal 에 판석별 기울기(tilt)를 반영해 주세요 (AG-M 이 지오메트리 쪽을 맡으면 중복 확인).
검증: node tools/check.mjs, 낮 12시(tod 0.3)에 auditW 와 같은 거리 2m·8m 샷을 다시 찍어 눈으로 비교.
```

### 4-2. 모델링 AG-M (`a05798ddda83eba6e`)

```
[감사 01 · AG-M] 소유 범위(geunjeongjeon.js, parts.js) 안에서만. 지붕 관련(roof*.js)은 AG-F 소관이니 건드리지 마세요.
근거: /Users/honeybee/projects/korea-line/build-log/audit/audit-01.md , 스샷 refs/probe/auditW-*.png

1) 공포(parts.js gongpoGeo L124~143) — 가장 심한 위반. 지금은 pieces() 로 UNIT_BOX 를 쌓은 칼 같은 블록(auditW-gongpo-2m/8m).
   - 살미(바깥으로 나온 팔) 끝을 측면 윤곽 곡선(앙서·수서 모양)으로 ExtrudeGeometry(bevel 0.02 이상) 해서 만드세요. 첨차 끝은 둥글게 깎은 소로 모양, 주두는 Lathe 또는 8각 베벨 상자(윗면이 넓고 아래가 좁은 '나팔').
   - 소로(작은 받침)를 첨차 사이에 박스가 아닌 베벨 상자로. 모서리에 최소 베벨(0.015~0.03).
   - 인스턴스 수가 큰 부품이므로 LOD: 가까운 건 위 상세형, 멀면 지금의 단순형(gongpoGeo(tiers, simple)).
2) 창호(parts.js buildLevel 의 B.box(lv.changho …), 현재 두께 0.16 평면) — 평면 인쇄. 가까운 칸은 실제 문살(가는 막대 InstancedMesh, 문짝당 가로·세로 살)과 문틀·중방을 지오메트리로. 창호지 면은 문살 안쪽 약간 들어간 면. 먼 칸은 지금 방식 유지(LOD).
3) 월대(geunjeongjeon.js tier() L61~): 면석을 한 장짜리 상자로 두지 말고 장대석 한 줄 한 줄을 약간 어긋나고 모서리가 베벨된 InstancedMesh 로 쌓으세요. 갑석은 아래 쪽을 깎은 모양(지금은 상자 2단)을 단면 스윕(사다리꼴+둥근 모서리)으로. 이수(spout L71~)는 용머리 윤곽 압출로.
4) 계단·답도(stairs() L85~): 단 모서리에 베벨(챔퍼 0.02~0.03). 답도는 겹판이 서로 파고드는 상태(auditW-gyedan-2m)를 정리하고 가장자리 테두리 돌과 봉황 양각을 실제 윤곽 압출 판으로(간단한 날개 모양이라도). 소맷돌 윗면 경사 마무리.
5) 난간: 엄지석·지복석(rail() L~140) 을 Lathe 연잎 받침·곡선 단면으로. 하엽동자 Lathe 를 10분할에서 16분할 이상으로 (balusterGeo L331). 서수상(seosuGeo L298)은 박스 조합이라 토끼처럼 보임 — 해치 윤곽(머리·갈기·앞다리)을 최소한의 압출 윤곽으로.
6) 품계석(pumgyeGeo L378): 위가 둥근 모양을 윤곽 압출로(계단식 상자 금지), 표지판은 순수 검정 말고 어두운 석재색 + 얕은 홈.
7) 박석(geunjeongjeon.js L52 PlaneGeometry 한 장): 근정전 월대 앞 가까운 구간(어도 양옆 ±15m, z 36~70)만이라도 돌 한 장씩 판(두께 0.12, 높이 ±0.01, 기울기 ±0.4도, 모서리 베벨)을 InstancedMesh 로. 나머지는 평면 유지.
8) 행각·근정문: 열린 칸이 새까만 빈 상자(auditW-haenggak-8m). 안쪽 바닥·뒷벽·천장을 어두운 나무·회색으로 채우되 근정문은 문지방·문짝(열림)·문설주를 넣으세요.
9) 접합: 기둥↔초석, 기둥↔창방 만나는 자리에 접합 음영(정점 AO 또는 얇은 목재 마감재)을 넣으면 레벨 3.
검증: node tools/check.mjs, 드로우콜·삼각형 수 증가량 보고, 같은 거리 2m·8m 샷 재촬영.
```

### 4-3. 지붕 AG-F (곧 붙을 예정, 요청문만)

```
[감사 01 · AG-F] 소유 범위 roof.js · roof-*.js. 지붕 전반이 이 장면에서 가장 앞서 있습니다(서까래·추녀·적새·기둥 레벨 3). 아래는 남은 것입니다. 근거: /Users/honeybee/projects/korea-line/build-log/audit/audit-01.md , 스샷 refs/probe/auditW-gaewa-*, makse-2m, chidu-*, chunyeo-*, japsang-2m.

1) 기와 가독성(roof-tiles.js tilePairGeo L14~): 2m·8m 에서 수키와 줄이 안 읽혀 생선비늘 모양(auditW-gaewa-2m/8m). 수키와를 암키와 폭 대비 더 굵고 높게(반지름 0.085 이상, 윗면이 실제 반원통으로 읽히게), 수키와 사이 암키와 골이 더 깊게 보이도록 암키와 곡률(cd) 키우기. 수키와 줄이 처마에서 마루까지 연속된 선으로 읽혀야 합니다.
2) 중경 이음(auditW-gaewa-30m, gaewa-8m): 지붕 가운데 x≈0 에 세로 이음선과 어두운 쐐기, 좌우 색조가 다름, 왼쪽 묶음이 한 줄씩 어긋남. LOD 묶음 경계(chunk=12)의 색·위치 불일치로 의심 — 묶음 경계에서 같은 행 정렬과 같은 색 함수(tileColor 의 seed·patch 가 chunk 기준이 아니게)를 확인하고, 틈에서 밑 바탕(shell.top)이 비치지 않게. 쐐기가 구멍(R09)인지 확인해서 알려 주세요.
3) 막새(roof-tiles.js sumaksaeGeo L77, amaksaeGeo L110): 2m 에서 수막새가 원판이 아니라 갈고리 곡선으로 보임(auditW-makse-2m). 원판 면이 처마 바깥(정면)을 향하는지 법선·회전 확인(원판이 눕거나 90도 돌아간 것 같음). 암막새는 삼각판이 너무 크고 밝아서(회백색) 기와 톤과 안 맞음 — 크기 줄이고 톤 낮추기.
4) 취두·용두·잡상(roof-ridge.js chiduGeo L67, yongduGeo L103, japsangGeo L142): 합격선 밖이지만 가장 눈에 띄는 장식이 매끈한 덩어리(auditW-chidu-2m, chunyeo-2m, japsang-2m).
   - 취두: 비늘 줄(가로 홈 5~6줄)·부리·등지느러미를 윤곽 압출 위에 실제 돌기로. 색도 약간 짙은 회청색으로(지금 베이지 분홍).
   - 용두: 눈·콧구멍·이빨·갈기를 윤곽선에서 뚜렷하게(눈 돌기 키우기), 회청 기와색으로.
   - 잡상: 앉은 자세 몸통(어깨·팔·무릎)과 얼굴 이목구비를 윤곽 압출 판 하나로 + 기본 받침. 눈사람(원통+구+원뿔) 탈피.
5) 서까래(roof-eave.js rafterGeo L15): 8각 단면을 12각 이상으로(2m 근경 LOD 에서만), 곡면 따라 살짝 휘게. 부연 끝을 앙곡에 맞춰 살짝 들리게.
6) 추녀 끝 사래 머리(붉은 상자, auditW-chunyeo-2m)는 윤곽 압출 + 단청 띠.
검증: node tools/check.mjs, auditW 샷과 같은 위치·거리 재촬영, 삼각형 수 보고.
```

### 4-4. 원근 AG-D (`a15a29607433080fe`)

```
[감사 01 · AG-D] 소유 범위 scenery*.js 와 필요 시 render/. 원경은 합격(겹겹 능선·안개, auditW-chidu-8m/30m 가 가장 좋은 샷). 남은 것은 근경·중경 디테일입니다. 근거: /Users/honeybee/projects/korea-line/build-log/audit/audit-01.md , refs/probe/auditW-namu-*.png, auditW-san-near.png, auditW-bakseok-2m.png

1) 나무(scenery-trees.js clump L11, limb L33): 2m 에서 잎덩이는 큼직한 로우폴리 덩어리, 줄기는 매끈한 주황 관(auditW-namu-2m). near 인스턴스(near-pine/near-zelkova/near-sophora)에만 — 줄기에 수피 세로 홈과 비늘(노멀 또는 정점 색 줄무늬), 줄기 아래 굵기 퍼짐(뿌리), 가지 분기를 휜 곡선(지금은 직선 원통), 소나무는 솔잎 뭉치 가장자리를 카드(알파 컷) 또는 삐죽한 돌기로. 멀리(far-*)는 지금 방식 유지.
2) 중경 나무 줄이 규칙적(auditW-namu-30m)으로 같은 모양이 반복: 위치 지터와 크기·기울기·종 혼합 비율 변주.
3) 산(kit.js mountain L707 / scenery-far.js): 100m 급 가까이서 매끈한 분홍 점토면에 리본처럼 얇게 떠 있는 능선 조각(auditW-san-near). ridged 노이즈가 높이장에서 접힌 면이 되는지 확인(경사 상한 클램프). 숲 정점색 비율을 낮은 곳 중심으로 확대하고 바위 부분은 노멀 요철. (원경 샷에서는 문제 없으니 거리 조건부 LOD 로 충분.)
4) 근경: 월대 앞 박석 위 균열·풀은 좋음(auditW-gyedan-8m). 줄눈 폭·모서리 선이 2m·8m 에서 같은 굵기로 선명 — R21 "거리별 선명도 차" 를 줄이기 위해 8m 이상에서 줄눈 대비를 거리 함수로 약화.
검증: node tools/check.mjs, 같은 샷 재촬영.
```

### 4-5. 물리 AG-P (`ad8fc721fcc822d85`)

```
[감사 01 · AG-P] 이번 감사에서 물리·유체는 대상이 아님. 장면(?stage=1)에는 물이 없고 감사 샷에서 물리 관련 이상은 보이지 않았습니다. 요청 없음. 다만 두 가지만 확인해 주세요.
1) 월대·난간·품계석·드므 같은 정적 석조물이 강체 충돌체로 등록돼 있다면 형태가 베벨·곡면으로 바뀔 때(AG-M 작업) 충돌 볼륨과 화면 형상이 어긋나지 않게 단순 상자 충돌체를 그대로 두는지 확인. 
2) 카메라(걸어가기) 땅 높이(groundAt)가 월대 형상 변경(장대석 InstancedMesh 화)에 영향 받지 않는지.
```

## 5. 참고: 이번 감사에서 확인한 좋은 점 (유지 대상)

- 지붕 곡선과 앙곡·안허리곡, 적새(층층이 쌓인 흰 마루), 합각 풍판과 붉은 틀 (`auditW-chidu-8m`, `chunyeo-8m`)
- 서까래 단면 + 마구리 연꽃잎 입체, 부연 마구리 4겹 (`auditW-rafter-2m`)
- 배흘림 기둥 + 곡선 초석 + 나뭇결 범프 (`auditW-gidung-2m`)
- 근경 이끼·균열·풀 포기 (`auditW-gyedan-8m`), 원경 7겹 능선과 공기 원근 (`auditW-chidu-30m`)
- 드므·향로·하엽동자 Lathe 곡선 (`auditW-nangan-8m`)

## 6. 샷 목록 (refs/probe/)

`auditW-overview-60m` · `gongpo-2m/8m/30m` · `rafter-2m/8m/30m` · `gaewa-2m/8m/30m` · `chunyeo-2m/8m` · `chidu-2m/8m/30m` · `japsang-2m` · `gidung-2m/8m` · `changho-2m/8m` · `woldae-2m/8m` · `nangan-2m/8m` · `gyedan-2m/8m` · `bakseok-2m` · `pumgye-2m` · `dancheong-2m` · `haenggak-2m/8m` · `geunjeongmun-8m` · `namu-2m/8m/30m` · `byeokche-2m` · `san-far/near` · `makse-2m`

- 막새·부연·단청 서까래 끝·창호지·잡상은 위 샷 안에서 같이 확인했고 독립 30m 샷은 찍지 않았다 (30m 에서는 식별 불가).
- `gongpo-30m` 은 첫 시도가 HMR 새로고침으로 로딩 화면이 찍혀 두 번 다시 찍었고, `gaewa-30m` 은 밤 시각(tod 0.96)으로 한 번 찍힌 것을 낮(tod 0.3)으로 다시 찍었다.
- 한계: `haenggak-2m` 은 구도가 빗나가 문틀만 찍혔다 (판정은 8m 샷 기준). 행각·근정문의 레벨 판정은 공용 `buildHall` 코드와 8m 샷에 의존해서 '미확정'이다.
