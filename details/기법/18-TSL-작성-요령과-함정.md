# TSL 작성 요령과 함정

> TSL 은 "JS 로 셰이더 그래프를 조립하는 도구" 라서, JS 연산자(`+` `-` `*`)가 아니라 노드 메서드(`.add` `.sub` `.mul`)로 써야 한다. 이 파일은 three 0.187 소스와 r187 공식 예제를 직접 읽어서 확인한 요령과, 우리 프로젝트에서 실제로 터진 에러를 정리한 것이다.

## 한마디로 뭐냐면

셰이더는 GPU 가 화소 수백만 개를 한꺼번에 칠할 때 돌리는 작은 프로그램이다. 원래는 GPU 전용 언어(WGSL)로 글자를 써야 한다.

TSL(Three Shading Language)은 그 글자를 JS 로 "조립" 하게 해 준다. 레고처럼 `mix` 블록과 `smoothstep` 블록을 이어 붙이면 three.js 가 알아서 WGSL 글자로 번역한다.

그런데 이 블록들은 JS 숫자가 아니라 "노드" 라는 물건이다. JS 에게 `노드 + 1` 이라고 말하면 JS 는 블록 두 개를 이어 붙일 줄 모르고 그냥 글자로 이어 붙여 버린다. 그래서 블록에는 `노드.add(1)` 처럼 블록 전용 말을 써야 한다. 이 약속 하나만 지켜도 대부분의 에러가 사라진다.

## 원리

**1. 어디에 무엇을 꽂나 (재질 속성).**
`NodeMaterial` 소스 (`src/materials/nodes/NodeMaterial.js`)에서 확인한 속성이다.

| 속성 | 단계 | 뜻 |
|---|---|---|
| `positionNode` | 정점 | 정점 위치를 바꾼다. 인스턴싱이 이미 적용된 뒤의 `positionLocal` 을 읽는다 (`setupPosition` 에서 `instancedMesh()` 가 먼저 실행됨) |
| `colorNode` | 화소 | 바탕색. 정점색 · 인스턴스 색이 있으면 그 뒤에 자동으로 곱해진다 |
| `opacityNode` · `alphaTestNode` | 화소 | 불투명도와 알파 컷 |
| `normalNode` | 화소 | 법선. 예제(`transformNormalToView`)와 우리 `bumpNormal` 모두 뷰 공간 벡터를 넣는다 |
| `roughnessNode` · `metalnessNode` | 화소 | `MeshStandardNodeMaterial` 에 있다 |
| `emissiveNode` | 화소 | 자체 발광 |
| `aoNode` | 화소 | 간접광에만 곱해진다 (19번 파일 참고) |
| `maskNode` | 화소 | 거짓이면 화소를 버린다 |
| `backdropNode` · `backdropAlphaNode` | 화소 | 이미 그려진 배경을 읽어 합성 (굴절용, 16번 참고) |
| `outputNode` | 마지막 | 조명 계산 뒤의 최종 색을 바꾼다 (우리 산 재질이 대기색을 섞는 자리) |
| `castShadowPositionNode` 등 | 그림자 | 그림자 투영 위치. 기본값은 `positionLocal` |

**2. `Fn`: 함수 하나를 셰이더 조각으로.**

- 선언: `const f = Fn(([a, b]) => { ... return 결과; });` 호출: `f(x, y)`.
- 선언만 하고 호출을 빼먹으면 `TSL: "Fn()" was declared but not invoked. Try calling it like "Fn()( ...params )".` 오류가 난다 (`TSLCore.js` 에서 확인). 인자 없는 함수는 `Fn(() => {...})()` 로 끝에 `()` 가 하나 더 붙는다.
- `Fn` 안에서만 `If` · `assign` 을 쓸 수 있다. 밖에서 `assign` 하면 `TSL: No stack defined for assign operation. Make sure the assign is inside a Fn().` 오류다 (소스 확인).
- 값을 돌려주는 삼항식은 `select(조건, 참값, 거짓값)` 이고 `Fn` 밖에서도 된다 (three.js 공식 위키 설명).
- `.toVar()` 는 노드를 변수로 만든다. 같은 계산을 여러 번 쓰거나, 나중에 `.assign()` · `.addAssign()` 으로 값을 바꿀 때 쓴다. 이름을 주면(`toVar('mask')`) 생성된 WGSL 에서 읽기 쉽다. `.toConst()` 는 인라인 상수다.

**3. `uniform` 과 시간.**

- `const k = uniform(0.6);` 값은 `k.value = 0.8` 로 바꾼다. 색 · 벡터도 된다 (`uniform(color('#ff0a81'))`, `uniform(new THREE.Vector3())`).
- 자동 갱신: `.onFrameUpdate(cb)` (프레임당 한 번) · `.onRenderUpdate(cb)` (렌더당) · `.onObjectUpdate(cb)` (오브젝트당) (`Node.js` 확인).
- `time` 은 렌더 갱신 uniform 이다 (`Timer.js`: `uniform(0).setGroup(renderGroup).onRenderUpdate((frame) => frame.time)`).

**4. 정점 → 화소 전달: `varying` 과 `vertexStage`.**
`varying(노드)` 나 `vertexStage(노드)` 는 그 계산을 정점 단계에서 하고 화소로 보간해서 넘긴다. 무거운 계산을 정점 수만큼만 하게 만들 때 쓴다. `positionLocal` 자체가 `positionGeometry.toVarying('positionLocal')` 이다. 예제 `procedural_terrain` 은 `varying(vec3())` 을 먼저 만들고 `positionNode` 안에서 `.assign()` 으로 채운다.

**5. 위치 · 법선 노드.**

- `positionGeometry`: 정점 속성 그대로. `positionLocal`: 스키닝 · 인스턴싱 · 변위가 반영된 값. 소스 주석이 "변환 전 원본 위치가 필요하면 `positionGeometry`" 라고 안내한다.
- `positionWorld` · `positionView` · `cameraPosition` · `normalWorld` · `normalView` · `normalLocal` 모두 존재한다.
- `transformNormalToView(법선)`: 로컬 법선을 뷰 공간으로 (`Normal.js`).

**6. JS 숫자와 노드를 섞을 때.**

- 노드 메서드 인자로 JS 숫자를 주는 건 된다. 소스에서 숫자는 "약한 상수(weak ConstNode)" 로 바뀌어 상대 노드의 타입에 맞춰진다 (`TSLCore.js` `getConstNode`: `node.isWeak = !type && typeof value === 'number'`). `x.mul(0.5)` · `smoothstep(0.2, 0.8, x)` 는 안전하다고 읽힌다 (실행 확인은 안 했다).
- 문제는 **JS 연산자로 노드를 섞는 경우**다.
  - `0.1 + 노드` 는 JS 가 문자열로 이어 붙인다. 문자열은 노드로 바뀌지 않고 그대로 넘어가서(`getValueType` 이 `'string'` 을 돌려주고 `ShaderNodeObject` 가 그대로 반환), `OperatorNode` 가 `bNode.getNodeType(builder)` 를 부를 때 `this.bNode.getNodeType is not a function` 으로 터진다. 이게 우리 `01-shader.md` 에 기록된 실제 에러다.
  - `0.5 - 0.12 - 노드` · `노드 * 2` 는 `NaN` 이 되어 `NaN` 상수가 셰이더에 들어간다 (기록상 증상. 추정).
- 해결: 왼쪽이 JS 숫자인 연산은 `float(0.1).add(노드)` 처럼 `float()` 로 감싸서 시작하거나, `노드.add(0.1)` 로 순서를 바꾼다. `1 - x` 는 `float(1).sub(x)` 나 `x.oneMinus()`.
- `Math.min(노드, 1)` · `if (노드 > 0)` 도 같은 이유로 안 된다. `min(노드, 1)` · `If(노드.greaterThan(0), () => {...})` 를 쓴다.
- 우리 `01-shader.md` 는 "`min/max/step` 에 맨 숫자를 넘기는 것도 같은 문제" 라고 적었다. 0.187 소스로는 숫자가 약한 상수로 바뀌어서 대부분 된다고 읽히지만, 두 인자가 모두 맨 숫자일 때 등은 확인하지 못했다. 습관상 `float()` 로 감싸는 것이 안전하다.

**7. 조건문 · 반복.**

- `If(조건, () => {...}).ElseIf(...).Else(...)` 는 `Fn` 안에서만.
- `Loop({ start, end, condition }, ({ i }) => {...})`. 예제 `procedural_terrain` 이 `Loop({ type: 'float', start: float(1), end: noiseIterations.toFloat(), condition: '<=' }, ...)` 를 쓴다. 반복 횟수는 `uniform` 으로 줄 수도 있다.
- **분기 안에서 `dFdx` · `dFdy` · `fwidth` · 일반 `texture.sample()` 을 쓰면 WGSL 이 `derivative_uniformity` 를 error 로 올린다** (W3C WGSL 명세에서 기본 심각도 error 확인). 해결은 둘 중 하나다. (a) 미분 · 샘플을 `If` 밖에서 계산해 두고 안에서는 결과만 쓴다. (b) 분기 안에서는 `.level(n)` 으로 명시 밀레벨 샘플을 쓴다 (`TextureNode.level` 존재 확인, 우리 `ridges.js` 가 `If(el.lessThan(HIGHEST), ...)` 안에서 `.level(1.0)` 을 쓰는 방식).

**8. 정점색 · 인스턴스 색은 자동으로 곱해진다.**
`NodeMaterial.setupDiffuseColor` (소스)는 `vertexColors === true` 이고 지오메트리에 `color` 속성이 있으면 `vertexColor()` 를 `colorNode` 뒤에 곱하고, `object.instanceColor` 가 있으면 그것도 곱한다.

- 그래서 `vertexColors: true` 로 두고 `colorNode` 안에서도 `vertexColor()` 를 곱하면 두 번 곱해져 색이 제곱으로 어두워진다 (소스를 읽고 내린 결론이고 실행은 안 했다).
- 우리 `vcolWeathered` 가 `vertexColors: false` 로 두고 `colorNode` 에서 `vertexColor()` 를 직접 쓰는 이유가 이것이다. 이렇게 하면 곱하는 순서와 횟수를 직접 정한다.
- 인스턴스 색은 끌 수 없다. 의도치 않은 곱을 피하려면 `instanceColor` 를 안 만든다.

**9. 재질을 몇 번 빌드하나.**
각 재질은 자기 `uniform` 을 가져서 셰이더를 따로 빌드한다. 예제 `webgpu_materials_node_instance` 가 이를 대비시킨다. 메시마다 `uniform(색)` 을 가진 재질을 만들면 빌드가 메시 수만큼이고, `materialReference('myColor')` 로 한 재질이 정의하고 `NodeMaterialInstance` 가 값만 갖게 하면 빌드가 한 번이다. 재질을 많이 쓰는 우리 장면(재질 함수 수십 개)에서 재질별 값만 다르고 구조가 같은 경우 고려할 만하다. 컴파일 지연을 미리 치르려면 예제처럼 `await renderer.compileAsync(scene, camera)` 를 쓴다.

## 코리아 라인에서 쓸 곳

이 파일은 모든 재질에 해당한다. 특히 다음에서 이 요령을 쓴다.

- 근정전 재질 전부 (`kit.js`): 돌 · 기와 · 기둥 · 단청 · 창호 · 회벽.
- 식생 바람 (15번): `positionNode` · `uniform` · `instanceIndex` · `hash`.
- 물 (16번): `Fn` 으로 감싼 화소 셰이더, `backdropNode`.
- 인스턴스 변이 (17번): `instanceColor` 자동 곱, `instancedBufferAttribute`.
- 모든 명소의 지면 · 물 · 바위 재질이 새로 생길 때 공통 헬퍼(`shaders.js`)로 쓴다.

## 우리 코드는 지금

- `src/stages/shaders.js`: TSL 헬퍼 모음. 해시 · 값 노이즈 · `planarUV` · `groundDist` · `farness` · `stripe` · `bayLane` · `diamondBars` · `woodPaintNode` · `bumpNormal`. 일반 JS 함수가 노드를 돌려주는 형태다 (`Fn` 은 쓰지 않는다).
- `bumpNormal(h, scale)`: 화면 미분(`dFdx` · `dFdy`)으로 법선을 비튼다. `bumpMap()` 은 텍스처 노드만 받아서 쓰지 못해 직접 만들었다. 소스에서 확인하면 `bumpMap` 은 `textureNode.isolate().context(...)` 로 같은 텍스처를 UV 를 옮겨 여러 번 샘플해 높이 차이를 구하는 구조라서, 절차적 높이 값(노드)을 못 받는다.
- `Fn` 사용처: `src/water/surface.js` (`lerpFetch` · `shade`), `src/water/sim.js` (컴퓨트), `src/render/atmosphere.js`, `src/render/lighting.js`. 재질 쪽(`kit.js`)은 `Fn` 없이 노드 식을 직접 조립한다. `ridges.js` 의 `paint` 는 `Fn` 이 아닌 일반 함수인데, `atmosphere.js` 의 `Fn` 안에서 불려서 그 안의 `If` 가 동작한다 (`If` 는 현재 스택이 있어야 한다).
- `If` 사용처: `sim.js` · `ridges.js` 뿐이다 (둘 다 `Fn` 스택 안). 재질 코드에는 `If` 가 없다 (미분 오류 위험이 낮은 이유).
- `kit.js` 에서 `float(` 가 들어간 줄이 134줄이다. 이전에 `getNodeType is not a function` 에러를 맞은 뒤의 습관이다.
- 디버그 장치는 코드에 없다. 프로브 페이지를 임시로 만들었다가 지웠다 (`01-shader.md`).

부족한 점:

1. **디버그 헬퍼가 없다.** 마스크 하나를 화면에 흑백으로 띄워 보는 표준 방법이 없고, 임시 프로브 페이지를 새로 만든다.
2. **같은 구조의 재질이 값만 다르게 여러 개 빌드된다.** (정확한 개수는 이번에 세지 않았다. 미확인)
3. `shaders.js` 가 `Fn` 을 안 쓰고 JS 함수로만 조립한다. 장점(디버그 쉽고 `If` 가 필요 없다)도 있지만, 큰 식이 한 줄로 길어져 `toVar()` 로 끊는 곳이 거의 없다. 같은 하위 식이 중복 계산될 수 있다 (WGSL 컴파일러가 합칠 수도 있다. 추정).

## TSL 구현 스케치

스케치(미실행). 모든 이름은 `three/tsl` 819개 export 목록에서 하나씩 확인했다.

```js
import * as THREE from 'three/webgpu';
import {
  Fn, If, select, uniform, varying, float, vec3, color, mix, smoothstep, time, texture,
  positionLocal, positionWorld, normalWorld, transformNormalToView, debug,
} from 'three/tsl';

// 재질 하나의 뼈대: 어떤 속성에 무엇을 꽂는지 한눈에 보이게 쓰는 자리
export function exampleMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, metalness: 0 });
  const tex = texture(textures.noise);
  const strength = uniform(0.5);                       // 밖에서 값을 바꿀 수 있는 손잡이라는 뜻

  // Fn 은 만들고 나서 꼭 호출해야 한다는 뜻 (끝의 () 를 빼먹으면 에러)
  const mask = Fn(() => {
    const n = tex.sample(positionWorld.xz.div(16)).g;
    return smoothstep(0.4, 0.7, n);
  })();

  m.colorNode = mix(color(0x8d8a82), color(0x4d5a30), mask.mul(strength));
  m.roughnessNode = mix(float(0.9), float(1.0), mask);
  return m;
}

// JS 숫자와 노드를 섞는 올바른 · 틀린 예
// 틀림: const w = 0.1 + mask.div(3);          // 문자열이 돼서 getNodeType 에러
// 맞음: const w = float(0.1).add(mask.div(3)); // 또는 mask.div(3).add(0.1)
// 틀림: Math.min(mask, 1)                      // NaN
// 맞음: min(mask, 1)                           // three/tsl 의 min

// 디버그 1: 마스크를 색으로 직접 꽂아서 눈으로 본다는 뜻
// m.colorNode = vec3(mask);

// 디버그 2: 생성되는 셰이더 글자를 콘솔에 찍는다는 뜻 (debug 는 three/tsl 에 있다)
// m.colorNode = debug(m.colorNode);

// 디버그 3: 완성된 WGSL 을 통째로 받아 본다는 뜻 (renderer.debug.getShaderAsync 는 Renderer.js 에서 확인)
// const code = await renderer.debug.getShaderAsync(scene, camera, someMesh);
```

## 비용과 함정

자주 터지는 에러와 대처 (우리가 직접 겪은 것은 표시).

| 증상 · 에러 문구 | 원인 | 대처 |
|---|---|---|
| `this.bNode.getNodeType is not a function` (**우리가 겪음**) | `0.1 + 노드` 처럼 JS 연산자가 문자열을 만들었다 | `float()` 로 감싸거나 메서드로 순서를 바꾼다 |
| `NaN` 상수가 섞여 화면이 이상 (**우리가 겪음, 기록**) | `0.5 - 0.12 - 노드` | 같은 방식으로 고친다 |
| `TSL: "Fn()" was declared but not invoked` | `Fn(...)` 만 쓰고 `()` 를 안 붙였다 | 끝에 `()` 를 붙인다 |
| `TSL: No stack defined for assign operation` | `Fn` 밖에서 `.assign()` | `Fn` 안으로 옮기거나 `select` 로 값을 만든다 |
| `atan2` 가 없다 (**우리가 겪음**) | TSL 은 `atan2` 를 export 하지 않는다 (export 목록에서 확인) | `atan(y, x)` 두 인자 (`MathNode.js` 의 `atan` 은 인자 1~2개 허용을 확인) |
| `bumpMap()` 이 절차적 높이를 못 받는다 (**우리가 겪음**) | 텍스처 노드 전용 | 직접 만든 `bumpNormal` |
| WGSL `derivative_uniformity` 오류 | 분기(`If`) 안의 `dFdx` · `fwidth` · `sample` | 분기 밖에서 계산하거나 `.level(n)` |
| 정점색이 제곱으로 어둡다 | `vertexColors: true` + `colorNode` 의 `vertexColor()` | 둘 중 하나만 쓴다 (소스로 추론, 미실행) |
| 정점 위치를 바꿨는데 조명이 어긋난다 | `positionNode` 는 법선을 안 다시 구한다 | 작게만 흔들거나 법선도 직접 넣는다 (`procedural_terrain` 예제는 이웃 점 차분으로 법선을 구해 `normalNode` 에 넣는다) |
| 법선이 엉뚱한 방향으로 번쩍인다 | `normalNode` 에 월드 법선을 그대로 넣었다 | `transformNormalToView()` 를 거친다 (`raging_sea` · `procedural_terrain` 예제) |
| 먼 가는 물체가 하얗게 번쩍인다 (**우리가 겪음**) | 화면 미분 범프가 먼 거리에서 법선을 크게 비튼다 | 거리 페이드 (`bumpNormal` 의 25~90m) |
| 재질마다 셰이더가 따로 빌드되어 느려진다 | 재질별 `uniform` | `materialReference` + `NodeMaterialInstance` (예제 `materials_node_instance`) |

그 밖의 함정.

- **`export` 목록에 없는 이름은 `undefined` 라서 호출 순간 `TypeError`.** 기억으로 쓰지 말고 `node -e "import('three/tsl').then(m => console.log('이름' in m))"` 처럼 확인한다 (이번 조사에서도 이 방식으로 819개 export 와 대조했다). 없는 이름과 대체: `atan2` 는 `atan(y, x)`, `overlay` 는 `blendOverlay`, `screen` 은 `blendScreen`, `discard` 는 `Discard`, `oscillators` 는 `oscSine` · `oscSquare` · `oscTriangle` · `oscSawtooth`. `hash2` · `positionClip` · `inspector` 도 export 에 없다. `And` · `Or` · `Not` 대문자 함수도 없고 메서드 `.and()` `.or()` `.not()` 를 쓴다.
- **`positionNode` 안의 `positionLocal` 은 이미 인스턴싱된 값이다.** 인스턴스 로컬 좌표가 아니다. 그림자 위치 기본값도 `positionLocal` 이라 `positionNode` 변위가 그림자에도 반영된다 (소스 확인).
- **`positionWorld` 를 `positionNode` 안에서 쓰는 것은 안전한지 확인하지 못했다 (미확인).** `positionWorld` 가 `positionLocal` 에서 파생되는데 `positionNode` 가 `positionLocal` 을 다시 `assign` 하기 때문이다. 위상 계산에는 `positionLocal` 이나 `instanceIndex` 를 쓰는 편이 안전해 보인다.
- **`If` 는 분기 안에서 양쪽을 다 계산하는 `select` 와 다르다.** `select` 는 둘 다 계산하는 경우가 많다 (GPU 에서 일반적. three 소스에서 확인은 못 했다).
- **브라우저 확인 없이는 TSL 에러를 못 본다.** 에러는 WebGPU 컴파일 시점에 콘솔로 나온다. 우리 `tools/smoke.mjs` 가 헤드리스 Chrome 으로 콘솔 에러를 본다.
- three 쪽 예제 `Inspector` (`three/addons/inspector/Inspector.js`)와 `.toInspector(이름)` 은 노드 값을 시각화한다. r187 예제 다수가 쓴다. 우리 파이프라인에 붙이는 비용은 미확인이다.

## 확인한 것 / 추정인 것

확인한 것

- 재질 속성 목록과 인스턴싱 · `positionNode` 순서, `vertexColor` · `instanceColor` 자동 곱, 숫자의 약한 상수 변환, 문자열 비변환, `Fn` · `assign` 오류 문구 (`node_modules/three/src` 소스 직접 확인).
- `three/tsl` export 819개와 이 파일에 쓴 모든 이름의 존재 여부 (실제 `import * as T from 'three/tsl'` 로 확인).
- `debug()` · `renderer.debug.getShaderAsync` · `renderer.debug.onNodeBuilderCreated` · `toInspector` 의 존재 (소스와 예제 확인).
- WGSL 파생 함수 균일성 규칙과 기본 심각도 (W3C 명세).
- `bumpMap` 이 텍스처 노드 전용인 구조 (`BumpMapNode.js` 확인).
- r187 예제 `webgpu_tsl_procedural_terrain` · `webgpu_tsl_raging_sea` · `webgpu_materials_node_instance` · `webgpu_backdrop_water` 의 사용 패턴 (GitHub r187 태그에서 직접 읽음).
- 우리 프로젝트의 에러 기록과 사용처 (`01-shader.md` · 소스).

추정인 것

- 숫자 `NaN` 증상은 우리 기록에서 가져온 것이고 이번에 재현하지 않았다.
- `vertexColors: true` 이중 곱 결과는 소스를 읽고 내린 결론이다 (미실행).
- `select` 가 양쪽을 다 계산한다는 성능 설명은 일반 GPU 상식이다.
- `shaders.js` 중복 계산이 컴파일러에서 합쳐질지는 미확인이다.
- 스케치 코드는 실행하지 않았다.
- 이 파일을 쓰는 동안 브라우저 · 개발 서버를 쓰지 않았다 (측정 중인 다른 작업과의 충돌 방지). 따라서 어떤 노드 이름도 "존재" 확인이지 "동작" 확인이 아니다.

## 출처

- three.js 0.187 소스 (로컬): `node_modules/three/src/nodes/tsl/TSLCore.js`, `src/materials/nodes/NodeMaterial.js`, `src/nodes/accessors/Instance.js`, `Position.js`, `Normal.js`, `src/nodes/display/BumpMapNode.js`, `src/nodes/utils/DebugNode.js`, `Timer.js`, `src/renderers/common/Renderer.js`
- three.js 위키, Three.js Shading Language: https://github.com/mrdoob/three.js/wiki/Three.js-Shading-Language
- three.js r187 예제 소스: https://github.com/mrdoob/three.js/blob/r187/examples/webgpu_tsl_procedural_terrain.html · https://github.com/mrdoob/three.js/blob/r187/examples/webgpu_tsl_raging_sea.html · https://github.com/mrdoob/three.js/blob/r187/examples/webgpu_materials_node_instance.html · https://github.com/mrdoob/three.js/blob/r187/examples/webgpu_backdrop_water.html
- W3C WGSL, Uniformity: https://www.w3.org/TR/WGSL/#uniformity
- 프로젝트 내부: `build-log/parts/01-shader.md` (막힌 버그 절), `src/stages/shaders.js`, `src/stages/kit.js`, `src/render/ridges.js`
