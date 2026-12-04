# 23 · 야경 광원 (AG-N, 2026-12-05)

요구(사용자 원문): "밤이 되면 광원이 없어서 너무 칠흑같은걸?" · "밤의 다채로운 광원을 추가해서 야경을 느끼게 해주는 것도 하네스에 넣어".
기본 시각이 실시간 KST(R29)라 한밤에 열면 장면이 거의 검었다(`refs/probe/night-now-stage1.png`: 근정전은 실루엣뿐, 마당 칠흑). 이걸 규칙(R31)·프레임워크·첫 사례(근정전)로 풀었다.

## 한 줄 요약
달 없는 밤에도 최소 환경광이 남고, 명소가 `NIGHT_LIGHTS` 로 선언한 광원(경관 투광·지중등·청사초롱·원경 불빛)이 "소수의 진짜 라이트 + 발광 몸체 + 빌보드 번짐 + 바닥 빛 웅덩이" 로 얹힌다. 하네스는 선언(C29)과 야간 스크린샷 픽셀 통계(스모크)를 둘 다 본다.

## 만든 것
| 파일 | 내용 |
|---|---|
| `harness/규칙.md` 등 | R31, 훅계획 C29·스모크 야간 샷, 변경이력, 에이전트 명부(AG-N) |
| `src/render/night.js` | `ambientFloor`·`nightAmount`(순수), `applyAmbientFloor`, `heightSampler`, `createNight` (선언 → 렌더) |
| `src/render/lighting.js` | 반구광에 `applyAmbientFloor` 한 줄 |
| `src/library/lighting/night-kinds.js` | 종류표 17종(등롱·횃불·석등·처마 등롱·창불빛·가로등·네온·차량·배·원경 도시), `kelvinToSrgb`·`familyOf`·`flickerAt` (순수, registry 등록) |
| `src/library/structure/lantern-cheongsa.js` | 청사초롱 · 초롱 든 사람 실루엣 지오메트리 (registry 등록) |
| `src/stages/geunjeongjeon-night.js` | 근정전 `NIGHT_LIGHTS` 선언 (순수 데이터) |
| `src/stages/geunjeongjeon.js` | 야간 블록 8줄(import 2 · `createNight`·`addLights`·`root.add`)과 반환값의 `update`, `build({ textures, atmosphere })` |
| `tools/check.mjs` · `tools/smoke.mjs` | C29, 야간 샷·PNG 통계 판정(`SMOKE_ONLY=night` 로 야간만) |
| `build-log/research/01-night.md` | 야간 고증 조사 (확인·추정·미확인) |

## 구조
1. **최소 환경광** (`ambientFloor`): `need = nightAmount(sunAlt) × (1 − 0.7·달빛몫)`. 푸른 회색 하늘(+도시 불빛 주황 섞임)과 주황 바닥 반사를 반구광에 **세기대로 섞어** 더한다. 비·눈·구름층(`rain·snow·snowCover·overcast`)이 짙을수록 세기와 주황이 는다. 해가 지평선 1.5도 위면 0 을 돌려주고 반구광을 건드리지 않는다.
2. **광원 풀** (`createNight`):
   - 진짜 라이트 `SpotLight` 4개(근정전 앞 투광 2 · 처마 올려 비춤 1 · 월대 앞면 쓸기 1). 그림자 없음. 세기는 `lamps` 에 묶고 **끄지 않고 세기 0**(켜고 끄면 모든 재질 셰이더가 다시 구워져 끊긴다).
   - 같은 종류는 `InstancedMesh` 하나로: 빌보드 번짐(카메라를 향한 사각형, 정점 셰이더에서 뷰 공간 오프셋, 먼 불빛은 약 3px 밑으로 안 작아지고 그만큼 어둡게), 바닥 빛 웅덩이(누운 사각형, polygonOffset), 발광 몸체(정점색 × 켜진 정도, HDR 이라 블룸이 속을 집는다). 낮엔 `root.visible=false`.
   - 비·눈이 올 때 번짐이 퍼진다(`overcast`).
3. **깜빡임**: `starPhase`(시뮬레이션 위상)의 **정수배** sin 두 겹. 정수 주파수라서 위상이 한 주기(40π)를 돌아도 값이 이어진다. 실시계·난수 없음(C26 이 night.js 도 검사). C29 가 종류표의 깜빡임이 정수 주파수인지 본다.
4. **종류표**: `{ kelvin | color, glow{radius,strength}, pool, flicker{amp,k}, lamp?, body?, far? }`. 계열은 3500K 이하 따뜻함 · 4500K 이상 차가움 · 색 직접 지정은 연출색.
5. **땅 높이 조회** (`heightSampler`): 먼 불빛을 지형 위에 앉히려고 삼각형을 위에서 본 칸(250m)에 나눠 담는다. 근정전은 `far-scenery` 의 산·구릉 메시를 쓴다(노드 부하 약 수십 ms).

## 다른 명소(타워 등)가 쓰는 법
```js
// src/stages/<id>-night.js — 순수 데이터. three 를 import 하지 않는다 (하네스가 node 로 읽는다)
export const NIGHT_LIGHTS = [
  { id: 'deck-led', kind: 'lampLed', grade: '확인', count: 24, evidence: '… 출처 URL …', points: [{ x, y, z }] },
  { id: 'window-warm', kind: 'windowWarm', grade: '추정', count: 80, evidence: '…', points: ({ heightAt }) => [...] },
  { id: 'city', kind: 'cityWindowsCool', grade: '추정', count: 200, far: true, evidence: '…', points: ({ heightAt }) => [...] },
  { id: 'flood', kind: 'floodWarm', grade: '확인', count: 3, glow: false, evidence: '…',
    spots: [{ position: [x, y, z], target: [x, y, z], intensity: 2500, angle: 0.4, penumbra: 1, distance: 110 }] },
];

// src/stages/<id>.js — build({ textures, atmosphere })
import { createNight, heightSampler } from '../render/night.js';
import { NIGHT_LIGHTS } from './<id>-night.js';
const night = createNight({ atmosphere });
root.updateMatrixWorld(true);
night.addLights(NIGHT_LIGHTS, { heightAt: heightSampler(farMeshes, { cell: 250 }) });
root.add(night.root, night.lights);
return { root, focus, update: () => night.update() };   // update 를 안 부르면 밤에도 낮처럼 숨어 있다
```
- `points` 의 `s` 는 번짐·웅덩이 크기 배율, `seed` 는 깜빡임 시작점(0..1), `groundY` 는 웅덩이를 깔 바닥 높이, `noPool` 은 웅덩이 끔. 몸체가 있는 종류(`lanternCheongsa`)는 `points` 가 발 밑 `{x,y,z,yaw}` 다.
- 새 종류는 `night-kinds.js` 에 추가(세기는 눈대중, 깜빡임 `k` 는 정수). 새 몸체 부품은 `src/library/` 에 두고 registry 등록, `BODIES` 에 만드는 법을 한 항목 더한다.
- registry 의 `night-kinds`·`lantern-cheongsa` `usedBy` 에 그 명소 번호를 더해야 C23 이 통과한다.
- 타워는 AG-S 몫이고 이 구조를 쓰면 된다. 타워 조명(적백 항공장애등 같은 것)은 고증 후 `boatLamp`·`neonSign` 같은 종류를 쓰거나 새 종류를 추가한다.
- 먼 불빛이 눈높이에서 지형에 가려 안 보이는 문제는 `geunjeongjeon-night.js` 의 `farCluster` 의 `seen()` 처럼 눈 위치에서 가시선을 걸러 해결했다.

## 라운드별 변경
**라운드 1** 첫 렌더. 근정전 건물이 투광에 읽히는 것을 확인(`night-r1-dark.png`). 문제: 초롱 번짐이 가장자리가 딱 잘린 큰 덩어리, 바닥 웅덩이가 아예 안 보임.
**라운드 2~3** 번짐 모양을 중심 점 + 옅은 후광 + 가장자리 제곱 감쇠로 바꾸고 크기를 줄임. 웅덩이는 누운 사각형의 감는 방향이 뒤집혀 뒷면 컬링으로 사라졌던 것(`side: DoubleSide` 로 해결). 웅덩이가 보이자 너무 강해 세기를 낮춤(`night-r4`, `r6`).
**라운드 4** 투광 위치가 월대 가까이(높이 3m)라 월대 석재가 하얗게 날아가 부분 포화·무대조명 같은 반원이 생김(`night-r5-drone.png`). 투광을 마당 쪽 멀리(40m, 눈높이 1.5m)로 옮기고 각도를 좁히고 세기를 낮춤(`night-r7-dark.png`).
**라운드 5** 먼 불빛이 거의 안 보임. 눈높이 4m 에서 가려지는 자리를 버리는 가시선 필터와 군집 퍼짐을 넣고 번짐을 키움(`night-r8/r9-far-east.png`). 초롱 든 무리 하나가 카메라 앞에 서서 화면을 가리는 샷이 스모크에서 나와 무리를 마당 안쪽(z≤67)으로 옮김.
**라운드 6** 낮 회귀·성능·날씨 확인, 스모크 야간 샷과 C29 구현, 위반 실험.

## 낮 화면 회귀
프레임 고정 시계(rAF 와 performance.now 를 갈아 끼움, 큐가 빈 틱은 세지 않음)로 `?stage=1&cam=hero&date=2026-12-22&kst=16.2&weather=calm&speed=0` 152프레임 PNG 를 야간 코드 전/후로 비교(전: 야간 블록과 환경광 호출 주석 처리).
- **md5 는 같지 않다**: 전 `d694dd47…` 후 `c14f0700…`. 차이는 **6픽셀, 최대 1/255**(눈으로 구별 불가). 같은 코드로 두 번 찍으면 md5 가 같으니(`c14f07…` 두 번) 재현되는 차이다.
- 원인(추정): 낮에도 세기 0 인 SpotLight 4개가 장면에 있어 재질 셰이더가 라이트 루프를 하나 더 거쳐 부동소수 반올림이 달라진다. 라이트를 낮에 `visible=false` 로 빼면 전과 같아지지만 해 질 때 모든 재질 셰이더가 다시 구워져 한 번 끊긴다(실시간 모드에서 해 질 녘에 일어남). 끊김 대신 6픽셀을 택했다. **이제 낮 hero 의 기준 md5 는 `c14f07…` 다.**
- 낮 hero(`night-day-after.png`)와 일몰 전 낮 스모크는 눈으로 같다.

## 성능 (스모크 헤드리스, vsync·프레임 제한 해제, 같은 기계, 에이전트 탭이 렌더 중)
| 장면 | 야간 코드 없음 | 지금 |
|---|---|---|
| 낮 hero | 98.5~100.0fps · 삼각형 322만 | 100.4~107.6fps · 삼각형 321~322만 |
| 달 없는 밤 hero | 94.8~99.6fps · 315~316만 | 98.7~107.0fps · 317만 |
- 삼각형은 거의 안 늘었다(초롱·사람 합쳐 수천). 드로우콜은 측정이 60~66 으로 흔들려서 이 지표로는 차이를 못 가린다(번짐·웅덩이·몸체로 종류마다 1~3개, 지금 약 17개 더 그리는 것으로 추정). fps 는 둘 다 같은 범위라 영향이 측정 잡음 안쪽이다. 예산(45fps, 400만) 안이다.
- 셰이더 컴파일(부팅)은 잴 도구가 없어 못 쟀다(체감 차이 없음).

## 임계값 근거 (스모크 야간 샷)
스크린샷 PNG 를 직접 풀어 계산한다(휘도 = 0.2126R+0.7152G+0.0722B, sRGB 값 그대로).
| 화면 | 평균 | 밝은 픽셀(>0.35) | 칠흑(<0.04) | 포화(최대채널>0.98) | 색 구간(≥0.2%) |
|---|---|---|---|---|---|
| 예전 칠흑 `night-now-stage1.png` | 0.029 | 1.3% | 76% | 0 | 1 |
| 예전 칠흑 타워 임시 장면 | 0.041 | 2.4% | 77% | 0 | 3 (불빛 띠) |
| 합격 달 없는 밤 `night-r7-dark.png` | 0.093 | 8.2% | 57% | 0.13% | 4 |
| 스모크(1600×900, HUD 포함) 달 없는 밤 | 0.114 | 10.3% | 43% | 0.14% | 4 |
| 스모크 달 밝은 밤 | 0.154 | 10.7% | 25% | 0.13% | 3 |
| 비 오는 밤(눈으로 본 합격) | 0.139 | 13.7% | 37% | 0.27% | 2(주황 계열만) |
| 눈 오는 밤 | 0.222 | 20% | 7% | 0.31% | 7 |
합격선: 평균 휘도 **0.06~0.40**, 밝은 픽셀 **≥4%**, 칠흑 **≤68%**, 포화 **≤1%**, 색 구간 **≥3**, 달 밝은 밤 평균 ≥ 달 없는 밤 ×0.9. 칠흑 화면(0.029)과 합격 화면(0.093) 사이의 기하평균 근처로 평균·밝은 픽셀·칠흑 선을 잡았고, 포화는 합격 화면의 5~8배 여유, 색 구간은 합격 화면(4)보다 하나 낮게 뒀다.
- **한계**: 달 밝은 밤은 색 구간이 3 이라 합격선과 같다(여유 0). 비 오는 밤처럼 주황 한 계열만 나오는 장면은 색 구간 판정에 걸릴 수 있다(스모크는 비·눈 밤 샷을 안 찍는다). 카메라가 움직이는 hero 의 한 프레임이라 어느 프레임에 찍히느냐에 따라 값이 흔들린다(스모크 두 번 사이 평균 0.107 / 0.114 / 0.107).
- 판정은 근정전 한 곳 기준이다. 다른 명소의 합격선은 그 명소의 합격 화면을 눈으로 확인하고 정해야 한다(스모크는 지금 stage 1 야간만 찍음).

## 위반 실험 (FAIL 확인 후 원복)
- **C29**: ① 항목 세 개의 kind 를 따뜻한 것으로 바꿔 계열 1가지로 → `✗ 색 계열 1가지`. ② 청사초롱의 evidence 를 비움 → `✗ evidence·grade 가 빠진 항목: cheongsa / grade 가 확인인데 출처 URL 이 없는 항목: cheongsa`. 원복 후 통과(첫 실행에서 내 지중등 항목이 출처 URL 이 없어 실제로 걸렸고 URL 을 채움).
- **스모크**: ① 광원 선언을 렌더에 안 넘김(환경광 바닥은 유지) → `✗ 평균 휘도 0.046 < 0.06 / 밝은 픽셀 0.9% < 4% / 색상환 구간 1개 < 3`. ② 환경광 바닥까지 끔 → `✗ 평균 0.025 / 밝은 0.9% / 칠흑 85% > 68% / 색 구간 1`. 둘 다 원복(`if (false)`·주석 0줄 확인) 후 전체 스모크 통과.

## 상태별 확인(눈으로 봄, `refs/probe/`)
- 달 없는 밤 `night-final-dark.png`, `night-r7-dark.png` · 달 밝은 밤 `night-moon-bright.png` · 비 `night-rain.png` · 눈 `night-snow.png` · 일몰(해 -3°, 불 켜짐) `night-sunset.png` · 낮 `night-day-after.png` · 드론 `night-r5-drone.png` · 광원 없는 타워 임시 장면의 환경광만 `night-r10-stage2-floor.png`.
- 콘솔 에러·경고 0. `pnpm build --outDir <scratchpad>/dist-n` 통과. `node tools/check.mjs`: 내 C29 통과, **C20 실패 1건은 다른 에이전트의 새 파일** `src/library/architecture/roof-octagonal.js`(registry 미등록)로 내 몫이 아니다. C25 경고는 기존 것.

## 아직 다른 점 · 한계 (솔직하게)
- 광원 기구의 위치·세기·초롱 불빛 색은 **눈대중**이다. ERCO 자료는 3000K·간접광·처마와 단청 강조·멀리서 좁은 빔까지만 알려 준다. 실제 야간 사진과 나란히 대조하지 못했다.
- 청사초롱 모양·색(붉은 몸통, 청색 띠)은 기억에 기댄 것이고, 든 사람은 서 있는 실루엣이다(걷지 않음). 관람객 무리의 자리는 연출이다.
- 원경 불빛은 전부 추정이다(개수·색·밀도). 지형이 숲 구릉이라 동네가 숲 위에 점으로 떠 보일 수 있다. 가시선 필터 때문에 눈높이 4m 근처에서는 일부 군집만 보이고 hero 샷에서는 거의 안 보인다(hero 가 북악산 쪽을 보기 때문). 드론·크레인에서 더 보인다.
- 정료대·횃불·근정문 조명·내부 불빛은 못 찾아 넣지 않았다. 그래서 근정문과 행각은 어둡다(고증 없이 밝히지 않았다).
- 번짐·웅덩이는 **바닥 재질과 무관하게 더해지는 가짜 빛**이다. 젖은 바닥의 반사, 초롱 빛이 사람·기둥에 닿는 간접 효과가 없다. 사람 실루엣은 불빛을 받아도 거의 검다.
- 투광은 그림자를 안 만든다. 월대·난간이 서로에게 그림자를 못 드리운다.
- 최소 환경광 세기는 눈대중이다. 광원이 없는 명소(타워 임시 장면)에서는 바닥이 보이는 정도로 읽히지만 "야경 같다"까지는 광원 선언이 있어야 한다.
- 낮 hero 와 6픽셀(±1) 차이가 남았다(위 회귀 절).
- `lamps` 가 해 고도로만 오르므로 비 오는 낮 같은 어두운 낮에는 불이 안 켜진다.

## 영상 자막 후보
1. "달이 없는 밤이라 하늘은 거의 검다. 그래도 근정전이 보이는 건, 3000K 전구색 투광을 처마에 비추기 때문이다. 실제 경복궁 조명 사양 그대로."
2. "밤 장면의 불은 진짜 라이트 네 개와 가짜 수백 개다. 초롱 한 줄은 발광 재질에 번짐 사각형 한 장, 바닥의 빛 웅덩이도 그냥 누운 그림 한 장이다."
