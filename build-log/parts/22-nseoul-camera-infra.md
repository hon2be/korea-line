# 22 · N서울타워용 카메라·그림자 인프라 (AG-I, 2026-12-05)

근정전은 그대로 두고, 236.7m 초고층 한 점을 찍을 수 있게 공유 카메라·그림자 경로를 일반화했다.
바꾼 파일은 `src/director/shots.js`, `src/director/cameraman.js`, `src/render/lighting.js`, `src/render/pipeline.js` 네 개뿐이다.
`main.js`·`atmosphere.js`·`celestial.js`·`src/stages/**` 는 읽기만 했다. main 에 필요한 한 줄 변경은 아래 §5.

## 1. 라운드별 변경

| 라운드 | 내용 |
|---|---|
| R1 샷 일반화 (S5) | `focus.shots[id]` 명세로 hero·drone·crane·low·walk·detail 이 명소 좌표를 쓰게 함. 안 넘기면 기존 공식 그대로. `walk` 에 `rise·travel·fov·focusDistance·near`, `details[i]` 에 `fov·fovTo·slide·focusDistance·near` 추가 칸 |
| R1 도우미 | `aimUp`(눈높이에서 위로 틸트한 시선 끝점), `focusAt`(카메라 축으로 잰 거리), `nearFor`(가장 가까운 물체 거리의 1/10, 0.3~4m), `orbit`(선회 명세) |
| R2 샷별 초점 (S6) | 샷이 `focusDistance` 를 내면 cameraman 이 `onFocus` 콜백과 `'focus'` 이벤트로 알림. `pipeline.setFocus()` 로 이어 붙이는 건 main 쪽 한 줄(§5). 안 준 샷은 기본 70m 로 복귀 |
| R3 그림자 (S2) | `lighting.setShadow({ maxFar?, lightMargin?, splits? })`. 안 넘기면(`null`) `[17,62,200,650]`·650·750 그대로. 마진을 키우면 캐스케이드 `far` 와 bias 를 미터 값이 같게 같이 조정 |
| R4 깊이 정밀도 (S1) | 코드로 확인(§3). 샷이 `near` 를 주면 cameraman 이 `camera.near` 를 바꾸고 `update()` 가 true 를 돌려줘 main 의 기존 `lighting.cameraChanged()` 가 그림자 범위를 다시 잡음. 안 준 샷은 처음 near(0.3)로 복귀 |
| R5 감독 순서 | `focus.shots` 에 여섯 개 말고 새 id(예: `deck`)를 넣으면 감독 순서 끝에 덧붙음. 안 넣은 명소는 순서가 그대로. 모르는 id 로 `select` 하면 hero 로 대체 |

## 2. 명소가 쓰는 계약

```js
// 명소 build() 가 돌려주는 값
return {
  root, focus, update, dispose,
  shadow: { lightMargin: 1100 },        // 선택. 안 주면 근정전 기본값 (main 이 setShadow 에 넘겨야 함, §5)
};
// focus 안
focus.shots = {
  hero:  { from: { position, target, fov, focusDistance, near }, to: { position, target }, min: 8, max: 10 },
  drone: orbit({ center, radius: [130, 110], height: [150, 230], angle: [-40, 30], aimY: [110, 150],
                 fov: 50, focusDistance: [150, 170], near: nearFor(40) }),
  deck:  { label: '전망대', from: { position, target, fov: 55, focusDistance: 300, near: 1 } },   // 새 id
};
focus.walk = { from, to, look, rise: 90, travel: 0.9, fov: 55, focusDistance: 60 };   // 기존 3칸 + 선택 칸
```

- `from` 만 주면 고정 샷, `to` 가 있으면 둘 사이를 이징(기본 smootherstep, `ease: 'linear'` 가능). `to` 에서 빠진 칸은 `from` 값.
- `path: (e, out) => {...}` 로 직접 그릴 수 있다. `orbit()` 이 만드는 게 이것이다.
- `bob: true` 는 walk 와 같은 걸음 흔들림, `keepAbove: false` 는 땅 보정 끔.
- 계약은 `stage.shots` 가 아니라 **`focus.shots`** 다. main 이 cameraman 에 넘기는 게 `built.focus` 라서 main 수정 없이 닿는다.
- 시선 틸트는 85도 이하(카메라 `up` 이 y 축이라 90도 가까이는 뒤집힌다). `aimUp` 이 85도로 막는다.

### 타워 샷 10종 (플랜 §3) 대응

| # | 샷 | 쓰는 법 |
|---|---|---|
| 1 | hero 팔각정+타워 | `shots.hero` · `aimUp(눈높이 1.7m, 타워, 35도)` · fov 50 · `focusAt` 로 초점 |
| 2 | walk | `focus.walk` 의 `rise`(시선 오름 폭을 80~100m 로) · `travel` |
| 3 | low 올려보기 | `shots.low` · `aimUp(…, 75도)` · fov 60 · `near: nearFor(3)` |
| 4 | drone 선회 | `shots.drone = orbit({ radius: [130,110], height: [150,230], … })` |
| 5·6·7 | detail 3종 | 기존 `focus.details[]` 에 `fov`·`focusDistance` 만 선택으로 추가 |
| 8 | crane | `shots.crane` (from·to) |
| 9 | 야간 hero | 같은 `shots.hero`, 시각은 `?kst=` 나 stage `time` |
| 10 | 전망대 조망 | 새 id `deck`. `cam=deck` URL 은 main 의 `SHOT_KEYS` 검사 때문에 안 통한다(§5), 감독 모드나 `cameraman.select('deck')` 는 된다 |

## 3. 확인 결과

### 3-1. 회귀 (근정전 hero·walk·drone). 합격

방법: 코드는 AG-D 가 같은 시각에 계속 고치는 중이라 비교가 흔들리지 않게 **프로젝트를 한 시점에 복제**(전: 내 네 파일 원본, 후: 내 네 파일 새 버전, 나머지 동일)해서 포트 5301·5302 로 따로 띄웠다.
같은 시각·카메라를 만들려고 헤드리스가 아니라 전용 탭에서 `requestAnimationFrame`·`performance.now` 를 프레임 고정 시계(1/60초)로 갈아 끼워 정확히 151프레임·422프레임에서 캡쳐했다.
URL 은 `?stage=1&cam=<샷>&date=2026-12-22&kst=16.2&weather=calm&speed=0&hud=0`, 1280x720.

| 샷 | 시점 | 전 md5 | 후 md5 | 같음 |
|---|---|---|---|---|
| hero | 151프레임 | 17be6a1fca50d621 | 17be6a1fca50d621 | 예 |
| hero | 422프레임 | 71e9938967546647 | 71e9938967546647 | 예 |
| walk | 151프레임 | d64bf1d7c497681101 | d64bf1d7c497681101 | 예 |
| walk | 422프레임 | 76bbe0ab32d2e8cd3f | 76bbe0ab32d2e8cd3f | 예 |
| drone | 151프레임 | 7fc6f083bb5e5355 | 7fc6f083bb5e5355 | 예 |
| drone | 422프레임 | 3899fe127a95c188 | 3899fe127a95c188 | 예 |

- 마지막 파일 수정(감독 순서 지연 계산·id 대체·pipeline 점검 getter) 뒤에 151프레임을 다시 찍은 `infraI-final-*-a.png` 도 전 md5 와 같다(hero 17be6a1f…, walk d64bf1d7…, drone 7fc6f083…).
- 카메라 위치·회전 쿼터니언·fov 값도 전/후가 소수점까지 같았다.
- 샷 여섯 종 전부를 근정전 모양 가짜 focus 로 세 시드·세 번씩 돌려 새 `makeRig` 와 옛 `SHOTS[id].create` 를 40단계씩 비교: **2214개 표본 전부 비트 단위로 같고** 난수 소비 개수도 같다(`low`·`detail`·`crane` 은 화면이 아니라 이 비교로 확인).
- 콘솔 에러·경고 0. `pnpm build --outDir <scratchpad>/dist-i` 통과. `node tools/check.mjs` 는 내 몫(C11)이 통과, 실패 2건(C20 `city-skyline-blocks.js` 레지스트리 누락, C23 `usedBy` 불일치)은 AG-D 작업 중인 파일 문제다.
- 파일: `refs/probe/infraI-{before,after}-{hero,walk,drone}-{a,b}.png`, `infraI-final-*-a.png`.

### 3-2. S1 깊이 정밀도

- `createRenderer` 는 `WebGPURenderer({antialias:false, powerPreference, trackTimestamp})` 라 **반전 깊이 아님·로그 깊이 아님**(three 0.187 `reversedDepthBuffer` 기본 false). 씬 패스 깊이 텍스처는 `DepthFormat + UnsignedIntType = depth24plus`. 카메라는 near 0.3, far 14000(비율 약 46,667).
- 보수적으로 24비트 고정소수 기준 깊이 간격(m) = z²·(f−n) / (f·n·2²⁴):

| near \ 거리 | 10m | 100m | 300m | 1000m | 3000m |
|---|---|---|---|---|---|
| 0.3 | 0.00001 | 0.002 | 0.018 | 0.20 | 1.79 |
| 1 | 0.000003 | 0.0006 | 0.005 | 0.060 | 0.54 |
| 2 | 0.000001 | 0.0003 | 0.003 | 0.030 | 0.27 |
| 4 | 0.0000007 | 0.0001 | 0.0013 | 0.015 | 0.13 |

- 해석: 타워 상부(300m)에서 near 0.3 이면 1.8cm. 마스트 트러스나 드럼 창틀 같은 5cm 이상 간격 부재는 문제없다. 같은 면에 겹쳐 붙인 데칼·적백 띠(1cm 안쪽)는 near 0.3 에서 300m 이상이면 깜빡일 수 있다. 1000m 밖에서 보는 도심 전신샷은 near 0.3 이면 20cm 라 near 를 1~2 로 키우는 게 안전하다. 그래서 `nearFor()` 를 만들었다.
- 한계: 이건 계산이다. 실제 타워 모델이 올라오면 near 0.3 과 `nearFor` 두 값으로 드론·올려보기 샷의 z-fighting 을 눈으로 한 번 봐야 한다. 임시 원통 타워(§3-3 의 런타임 추가 타워)에서는 near 4(드론)와 0.3(올려보기) 모두 깜빡임 없음.
- 샷별 near 가 효과를 내는 걸 `?stage=2` 임시 장면에서 확인(드론 near 4, 전망대 near 1, 근정전 복귀 시 0.3).

### 3-3. S2 그림자 범위

가설(플랜): 해가 낮으면 타워 상부가 그림자 캐스터에서 빠진다. 결과: **기하학으로는 맞고, 실제 화면에는 거의 영향이 없다.**

- 캐스케이드 캐스터 담는 범위는 `lightMargin`. 광선 길이 s = (높이 + 지형 낙차) / sin(해 고도). 꼭대기 236.7m 가 땅(y=0)에 드리우려면 고도 10도에서 1363m, 고도 18.4도 이하면 750 을 넘는다. 즉 기본 마진 750 으로는 낮은 해에서 상부 캐스터가 빠지는 게 맞다.
- 하지만 보이는 그림자는 카메라 앞 `maxFar`(650m) 안뿐이고, 그 안의 수신점에 닿는 광선은 수평 거리 d 에 대해 s = d / cos(고도) 다. 카메라가 타워에서 200m 이내면 d ≤ 약 850, 고도 30도 이하면 s ≤ 약 980 이다.
- 실제 CSM 코드(`CSMShadowNode.updateBefore`, `lighting.js` 의 `createLighting` 을 노드에서 돌려)로 검증: 카메라 7곳(광장 눈높이 걷기·옆 보기, 드론 40m·200m, 전망대 136m, 도심 400·500·800m 사면) × 해 고도 4·6·10·15·20·30도 × 방위 4개. 타워 축 위 점(0~236.7m)이 드리우는 그림자 중 **화면 안 & 650m 안**에 있는 점 1999개에서 캐스터가 캐스케이드 깊이·좌우 범위 밖인 점:

| 설정 | 잘린 점 / 보이는 점 |
|---|---|
| 기본 (750, 650) | 2 / 1999 (도심 800m 거리 전신샷, 고도 30도, 높이 73~74m 부분) |
| 타워 (1100, 650) | 0 / 1999 |
| 타워 (1500, 650) | 0 / 1999 |
| 타워 (2000, 650) | 0 / 1999 |

  (지형 모델은 가정: 광장 반경 90m 평지, 그 밖은 기울기 0.55 로 하강. 실제 지형은 AG-D 값으로 다시 돌려 볼 것. 계산 스크립트는 scratchpad 에만 있고 저장소에는 안 넣었다.)
- **타워용 권고: `shadow: { lightMargin: 1100 }`, `maxFar` 는 650 그대로.** 근거는 위 표와 s ≤ 1100 이면 d ≤ 1100·cos(고도) 까지 담긴다는 점이다. 비용은 캐스케이드 `far` 3200 → 3550(마진+2450 여유 유지), bias 는 미터 값이 같게 3200/3550 배.
- 더 키울 이유가 없다: 낮은 해(5도 이하)에서 상부 그림자는 어차피 1.3km 이상 떨어져 `maxFar`·지형 밖이다.
- 엔진에서 확인(`?stage=2` 임시 장면에 런타임 원통 타워 236.7m 추가): 마진 750 → 1100 → 되돌림 세 장면이 **같은 md5**(보이는 그림자 변화 없음, 위 계산과 일치. 되돌림 장면 파일은 중복이라 지움). `setShadow` 호출·복귀 시 콘솔 에러 없음, 되돌리면 bias·far 가 원래 값(-0.000018 …, 3200)으로 정확히 돌아옴.
- 한계: 임시 장면의 평지에서는 마진 차이가 보이는 구도가 없었다. 실제 타워·사면이 올라온 뒤 도심 전신샷에서 한 번 더 볼 가치가 있다.

### 3-4. S6 샷별 초점

- 배선과 복귀는 확인(타워 임시 장면에서 hero 86.2m, low 137.3m, drone 150→157m, deck 300m, 근정전 복귀 70m).
- **그런데 지금 DoF 설정으로는 어느 거리에서도 눈에 띄게 안 흐려진다.** `dof(color, viewZ, focus, 2600, 1.1)` 에서 CoC = smoothstep(0, 2600, |거리−초점|), 흐림 반경 = 1.1 × CoC 픽셀이다. 초점 70m 로 둔 채 타워 상부를 봐도 거리 150m 에서 CoC 0.003, 230m 에서 0.011, 300m 에서 0.022 → 반경 0.03픽셀. 가장 먼 산(6km)이라도 최대 1.1픽셀이다. 즉 플랜의 "상부 드럼이 흐려진다"는 현재 파라미터로는 일어나지 않는다. 배선은 나중에 DoF 를 강하게 걸 때를 위한 것이다.

### 3-5. S4 공기 원근 점검 (수정은 AG-D)

- `atmosphere.aerialAt(world)` 는 이미 `createAtmosphere` 의 반환값에 있고, 명소 `build({ atmosphere })` 가 그걸 받는다. 반환은 `vec4(공기색 rgb, 평균 투과율)`. 호출은 `atmosphere.aerialAt(positionWorld)`. 코드 변경 필요 없음.
- 장면 전체에는 `scene.fogNode` 가 이미 같은 식으로 먹는다. 그래서 타워가 완전히 선명한 건 아니다: 눈높이에서 상부(거리 300m, 위 60도)는 투과율 약 0.95(안개 항 0.0002×265m)이고 박무 항은 높이 감쇠로 0.01 안쪽이다.
- 타워 상부를 더 푸르스름하게 하려면 재질에서 `mix(색, a.rgb, (1 - a.w) * 배수)` 로 추가해야 하고, 이미 scene 안개가 덮이므로 이중 적용이니 배수로 조절한다. 밑동 10m 에서는 `air = max(dist − 35, 0)` 이 0 이라 영향이 없다.
- 이 식의 안개 항은 높이를 안 따진다(박무 항만 `rd.y` 로 적분). 전망대(136m)에서 도시를 내려보는 샷은 `setHaze`(AG-D 가 이미 추가) 의 `valleyBase` 가 핵심이다.

## 4. 한계와 남은 일

- 타워가 없는 상태에서 확인한 것이다. `?stage=2` 는 임시 장면이라, 타워 좌표(hero 위치·low 거리·드론 반경)는 **계산 예시**일 뿐 최종 수치가 아니다. 실제 타워 stage 에서 샷 10종을 눈으로 검수하는 일이 남아 있다.
- main 이 §5 두 줄을 넣기 전에는 타워 stage 가 `shadow` 를 줘도 반영되지 않고, `focusDistance` 도 DoF 에 안 닿는다(`near`·`shots` 는 main 수정 없이 동작).
- 위 임시 타워는 브라우저 런타임에서만 추가했고(파일 없음), `refs/probe/infraI-tmp-*.png` 는 그 스크린샷이다. 필요 없으면 지워도 된다.
- 감독 모드는 `round` 이벤트에서 main 이 다음 완성 명소로 넘기므로 타워가 `done` 이 아닐 동안 `deck` 샷은 감독 한 바퀴에 안 나온다(`done: true` 가 되면 나옴).
- DoF 강도 자체와 `focusDistance` 효과는 위 §3-4 대로 사실상 안 보인다. 강하게 쓰려면 `pipeline.js` 의 `dof(..., 2600, 1.1)` 파라미터를 따로 정해야 한다(이번 범위 밖).

## 5. main.js 에 요청 (AG-D 또는 메인이 반영)

1. `const cameraman = createCameraman({ camera, onFocus: post.setFocus });` (이미 `post` 가 앞에서 만들어져 있음)
2. `enterStage` 에서 `lighting.apply(tod.params);` 바로 다음 줄에 `lighting.setShadow(built.shadow);` (명소가 `shadow` 를 안 줘도 **반드시 호출**해야 이전 명소 값이 안 남는다)
3. (선택) `cam=` URL 검사: `SHOT_KEYS.includes(params.get('cam'))` 대신 `|| built.focus.shots?.[cam]` 로 명소가 만든 `deck` 같은 id 도 받게 하려면 `built` 가 만들어진 뒤에 검사해야 해서 구조 변경이 필요하다. 급하지 않으면 `cameraman.select('deck')` 만 써도 된다.
4. (선택) 점검용으로 `window.__korea` 에 `lighting`, `post` 를 넣으면 `lighting.shadowConfig`, `post.focusDistance` 를 브라우저에서 바로 볼 수 있다. 이 두 읽기 전용 getter 는 이미 만들어 두었다.

위 1·2 를 넣은 복제본으로 `?stage=2` 임시 장면에서 끝까지 확인했다: 타워 stage 입장 시 `lightMargin 1100 / depth 3550`, deck 샷 near 1·초점 300m, 근정전 복귀 시 `750 / 3200 / near 0.3 / 초점 70m / bias 원래값`.

## 6. 영상 자막 후보

1. "236m 타워는 건물이 아니라서 카메라 공식부터 새로 짰다. 하지만 근정전 화면은 한 픽셀도 안 바뀌었다."
2. "그림자가 타워 꼭대기를 못 담을까 계산해 봤더니, 보이는 구간에서는 2천 점 중 2점뿐이었다. 그래서 마진만 750에서 1100으로 올렸다."
