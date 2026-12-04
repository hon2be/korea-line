// The one sun (cascaded shadows) and the sky fill. Materials may add `userData.horizonNode`, a 0..1 factor
// that carries the baked long shadows of distant hills; it applies inside and beyond the shadow cascades.
import * as THREE from 'three/webgpu';
import { Fn, vec4 } from 'three/tsl';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { LAYER } from './globals.js';
import { applyAmbientFloor } from './night.js';

const MAX_FAR = 650;
const SPLITS = [17, 62, 200, MAX_FAR];
const LIGHT_MARGIN = 750;
const SHADOW_FAR = 3200;
const FAR_HEADROOM = SHADOW_FAR - LIGHT_MARGIN;   // 마진 뒤로 남기는 깊이. 마진을 키우면 far 도 그만큼 같이 키운다는 뜻

export function createLighting({ scene, camera, renderer, atmosphere }) {
  let splits = SPLITS;   // 명소가 shadow 를 넘기면 setShadow 가 바꾼다는 뜻
  const sun = new THREE.DirectionalLight(0xffffff, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = SHADOW_FAR; // must exceed lightMargin + the depth of the widest cascade
  sun.shadow.bias = -0.000018;
  sun.shadow.normalBias = 0;
  sun.shadow.radius = 1.6;
  scene.add(sun, sun.target);
  sun.shadow.camera.layers.enable(LAYER.NO_REFLECT);

  const csm = new CSMShadowNode(sun, {
    cascades: SPLITS.length,
    maxFar: MAX_FAR,
    mode: 'custom',
    lightMargin: LIGHT_MARGIN,        // at a low sun a tree casts about ten times its height
    customSplitsCallback: (count, near, far, target) => {
      for (const split of splits) target.push(Math.min(1, split / far));
    },
  });
  csm.fade = true;
  csm._init({ camera, renderer });    // pin the cascades to the one cinematic camera

  sun.shadow.shadowNode = Fn((builder) => {
    const horizon = builder.material.userData?.horizonNode;
    const cascaded = vec4(csm);
    return horizon ? cascaded.mul(vec4(horizon, horizon, horizon, 1)) : cascaded;
  })();

  for (const light of csm.lights) light.shadow.autoUpdate = false;
  // Long low-sun shadows are cast from far off, so the cascades that carry them get a softer edge.
  [1.6, 2.9, 2.4, 2.5].forEach((radius, i) => { csm.lights[i].shadow.radius = radius; });

  // 캐스케이드마다 처음 bias 를 적어 둔다. far 를 늘리면 같은 미터 값이 되게 나눠 쓴다는 뜻
  const biases = csm.lights.map((light) => light.shadow.bias);
  const shadowNow = { maxFar: MAX_FAR, lightMargin: LIGHT_MARGIN, splits: SPLITS };

  const hemi = new THREE.HemisphereLight(0x9db8de, 0x8c6e48, 0.9);
  scene.add(hemi);

  const offset = new THREE.Vector3();
  return {
    sun,
    csm,
    hemi,
    apply(p) {
      offset.copy(atmosphere.uniforms.lightDir.value).multiplyScalar(600);
      sun.position.copy(offset);
      sun.target.position.set(0, 0, 0);
      // 키 라이트는 해와 달빛을 세기대로 더한 것(밤엔 달이 그림자를 만든다는 뜻)
      sun.color.copy(p.keyColor);
      sun.intensity = p.keyIntensity;
      hemi.color.copy(p.hemiSky);
      hemi.groundColor.copy(p.hemiGround);
      hemi.intensity = p.hemiIntensity;
      applyAmbientFloor(p, hemi);   // 달 없는 밤에도 남는 최소 환경광(해가 지평선 위면 0 이라 낮 화면은 그대로라는 뜻)
      scene.environmentIntensity = 0.55;
    },
    /** Once per frame, before rendering, so extra cameras (lake mirror) don't redraw the cascades. */
    beforeRender() {
      for (const light of csm.lights) light.shadow.needsUpdate = true;
    },
    cameraChanged() {
      csm.updateFrustums();
    },
    /**
     * 명소가 넘기는 그림자 범위 { maxFar?, lightMargin?, splits? }. 안 넘기면(null) 근정전 기본값이라는 뜻.
     * maxFar: 그림자가 그려지는 카메라 앞 거리(m), lightMargin: 해 쪽으로 캐스터를 더 담는 길이(m),
     * splits: 캐스케이드 경계(m, 마지막이 maxFar). 높은 물체는 lightMargin ≥ (높이 + 지형 낙차) / sin(해 고도).
     */
    setShadow(opt) {
      const margin = opt?.lightMargin ?? LIGHT_MARGIN;
      const far = opt?.maxFar ?? MAX_FAR;
      // splits 를 안 주면 앞 세 칸은 그대로 두고 마지막만 maxFar 로 맞춘다는 뜻 (maxFar 가 200 이하면 통째로 비율 축소)
      splits = opt?.splits ?? (far === MAX_FAR ? SPLITS : far > SPLITS[2] ? [...SPLITS.slice(0, 3), far] : SPLITS.map((v) => (v * far) / MAX_FAR));
      csm.maxFar = far;
      csm.lightMargin = margin;
      const depth = Math.max(SHADOW_FAR, margin + FAR_HEADROOM);
      csm.lights.forEach((light, i) => {
        light.shadow.camera.far = depth;
        light.shadow.camera.updateProjectionMatrix();
        light.shadow.bias = biases[i] * (SHADOW_FAR / depth);
      });
      sun.shadow.camera.far = depth;
      shadowNow.maxFar = far; shadowNow.lightMargin = margin; shadowNow.splits = splits;
      csm.updateFrustums();
    },
    /** 지금 적용 중인 그림자 범위(점검용)라는 뜻 */
    get shadowConfig() { return { ...shadowNow, depth: sun.shadow.camera.far }; },
  };
}
