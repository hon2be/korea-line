# 코리아 라인

이미지 파일도 3D 모델도 없이, **코드만으로 그린 한국의 명소 20곳**. three.js WebGPU로 만든 영화 같은 풍경 투어입니다.

**보기: https://hon2be.github.io/korea-line/**

데스크톱 최신 크롬이나 엣지가 필요해요(WebGPU). `?director=1` 을 붙이면 카메라가 알아서 샷을 바꾸는 감독 모드로 시작합니다.

## 지금 상태

| 번호 | 명소 | 상태 |
|---|---|---|
| 01 | 경복궁 근정전 | 뼈대 완성 (치수·질감 보정 중) |
| 02–20 | N서울타워 · 수원 화성 · 남이섬 · 울산바위 · 정동진 · 하회마을 · 부석사 · 불국사 · 첨성대 · 월지 · 보성 녹차밭 · 순천만 · 전주 한옥마을 · 죽녹원 · 해운대와 광안대교 · 감천문화마을 · 성산일출봉 · 백록담 · 독도 | 제작 예정 |

20곳 목록은 공식 순위가 아니라, 알아보기 쉬운 실루엣과 코드로 재현할 수 있는지를 기준으로 고른 것입니다.

## 조작

| 키 | 동작 |
|---|---|
| **D** | 감독 모드 (샷을 알아서 이어 붙이고, 한 곳을 한 바퀴 돌면 다음 명소로) |
| **1**–**6** | 전경 · 걸어 들어가기 · 앙각 · 공중 선회 · 디테일 · 상승 |
| **[** **]** | 이전 · 다음 명소 |
| **T** | 시간대 (황금빛 오후 → 해 질 녘 → 황혼 → 푸른 시간) |
| **H** | 사진 모드 (화면 글자 숨김) |
| **P** | 물이 있는 명소에서 돌 하나 떨어뜨리기 (감독 모드에서는 몇 초마다 저절로) |
| 드래그 | 둘러보기 |

| URL 옵션 | 효과 |
|---|---|
| `director=1` | 감독 모드로 시작 |
| `stage=1` | 시작 명소 번호 |
| `cam=hero` | 시작 샷 (`hero` `walk` `low` `drone` `detail` `crane`) |
| `time=0.3` | 시간대 (0 황금빛 → 1 푸른 시간) |
| `dayspeed=1` | 시간이 흐르는 속도 |
| `hud=0` | 화면 글자 전부 숨김 (녹화용) |
| `physics=0` | 물리(Rapier)와 돌·낙엽 소품 끄기. 물 시뮬레이션은 그대로 돈다 (기본은 켬) |

## 만드는 방식

- 모든 건물·지형·재질을 코드가 만듭니다. 기와 골, 단청 띠, 박석 이음매도 절차적 셰이더입니다.
- 명소마다 참고 자료를 조사하고, 카카오 로드뷰를 눈으로 보며 모양을 이해한 뒤 코드로 재현합니다. 로드뷰 이미지는 이 저장소에 없고, 화면에 나오는 것은 전부 코드가 그린 것입니다.
- 제작 과정은 명소별로 `build-log/` 에 기록합니다 (참고 수집 → 지시 → 생성 과정 → 틀린 곳과 고친 곳).
  `build-log/research/` 의 조사 파일은 AI가 모은 **초안**이라, 수치는 검증 전까지 믿으면 안 됩니다.

```
src/
  main.js        부팅, 프레임 루프, URL 옵션
  stages/        명소 하나가 파일 하나 (index.js 가 20곳 목록)
  director/      카메라 샷과 감독 모드
  render/        렌더러, 대기, 해와 그림자, 시간대
  physics/       Rapier 월드(고정 걸음·보간), 돌·낙엽 소품
  water/         물 시뮬레이션(컴퓨트)과 표면, 연못·강·바다 프리셋
  ui/            로딩 화면, HUD
```

새 명소를 넣으려면 `src/stages/` 에 `build({ textures })` 가 `{ root, focus }` 를 돌려주는 파일을 만들고 `index.js` 의 해당 줄에 연결하면 됩니다. 카메라 샷은 `focus` (중심, 크기, 정면, 디테일 자리)만 보고 구도를 잡습니다.

## 물과 물리

**2.5차원 얕은 물 시뮬레이션**(GPU 컴퓨트)과 **강체 물리**(Rapier)를 씁니다. 3차원 나비에-스토크스가 아니라서 물방울이 튀거나 소용돌이치지는 않습니다.

- 물: 높이장 한 장을 파동 방정식으로 풀고(깊을수록 빠르고 얕을수록 느려서 해변에서 파도가 휘고 솟음), 미리 구워 둔 흐름 속도장에 실어 흘려보냅니다. 포말은 부서지는 파도·기슭·돌 떨어진 자리에서 생겨 흐름 따라 흘러갑니다.
- 물리: 60Hz 고정 걸음 + 화면 보간. 명소를 바꿀 때마다 월드를 통째로 새로 만듭니다.
- 연동: 돌이 수면을 뚫으면 속도에 맞는 물결이 생기고, 낙엽·꽃잎은 물높이와 흐름을 읽어 떠서 흘러갑니다.

명소에서 물을 쓰려면 `createWater` 하나만 부르면 됩니다.

```js
import { createWater } from '../water/index.js';
import { createWaterProps } from '../physics/props.js';

// build({ textures, renderer, atmosphere, physics }) 로 들어오는 값을 그대로 넘깁니다
const water = createWater({ renderer, atmosphere, textures, physics, kind: 'river', x: 0, z: 20, angle: 0 });
root.add(water.group);                              // 물 표면 + 바닥. apron 을 주면 둘레 땅까지 덮음
const props = physics ? createWaterProps({ physics, water, root, focus }) : null;   // 낙엽 + 돌

return { root, focus, update(dt, env) { water.update(dt); props?.update(dt, env); }, dispose() { props?.dispose(); water.dispose(); } };
```

| 호출 | 뜻 |
|---|---|
| `kind` | `pond` 연못 · `river` 한 방향 흐름 · `sea` 해안으로 밀려오는 파도 |
| `x y z angle` | 놓을 자리와 방향. 흐름은 +x, 바다의 해변은 +z 쪽이고 `angle` 로 돌린다 |
| `size nx aspect depth` | 가로 길이(m) · 격자 수(256 이하) · 세로 비율 · 가장 깊은 곳(m). 나머지 값(`width` `meander` `flow` `amp` `period` `rocks` `islands` …)은 `src/water/shapes.js` 의 PRESETS 를 보고 덮어쓴다 |
| `water.splash(x, z, 반지름, 깊이)` | 돌 떨어짐·발자국. 월드 좌표, 단위 m |
| `water.setFlow(vx, vz)` | 흐름 (m/s, 월드 좌표). 구워 둔 물길 모양에 곱해진다 |
| `water.sample(x, z)` | `{ h, depth, vx, vz, slopeX, slopeZ, wet }`. 물에 뜨는 것들이 읽는 값 |
| `water.addEmitter({ x, z })` | 바위처럼 흐름에 박혀 꼬리 물결을 만드는 점 |
| `props.drop()` | 돌 하나 떨어뜨리기 (`P` 키) |

`src/physics/world.js` 는 `addStaticBox` `addHeightfield` `addProp` `onBeforeStep` `pushOut` 을 줍니다. 정적 충돌체는 눈에 보이는 상자마다 하나씩 등록하세요. 수동 모드 카메라는 이 충돌체를 뚫지 않고, 감독 모드 샷은 대본대로 움직입니다.

## 개발

```
pnpm install
pnpm dev        # 개발 서버
pnpm build      # dist/ 로 빌드
```

`main` 에 푸시하면 GitHub Actions 가 빌드해서 GitHub Pages 로 자동 배포합니다.

폰트는 Google Fonts 의 Noto Serif KR · Noto Sans KR 을 씁니다.

## 출처

렌더 파이프라인(대기, 하늘, 조명, 시간대, 노이즈)은 [StarKnightt/golden-line](https://github.com/StarKnightt/golden-line) (MIT)에서 가져와 고쳐 썼습니다. 그 프로젝트의 연출 방식(영화식 카메라, 감독 모드, 시간대 흐름)을 참고했고, 기차 다큐 부분은 가져오지 않았습니다. 라이선스는 MIT 입니다.
