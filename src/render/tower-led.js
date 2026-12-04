// 타워 탑신 경관조명(LED) 켜는 자리. 색 규칙은 서울시 보도자료 구간을 그대로 옮긴 순수 함수이고,
// 입력(초미세먼지 값)은 stub 이라서 지금은 인자로만 받는다는 뜻 (latest.json 같은 입력 파일은 일부러 안 만든다).
// 시계는 안 읽는다(R29). 몇 시인지는 호출한 쪽이 넘기고, 안 넘기면 시간 제한 없이 밤(lamps)에만 켠다는 뜻.
// 근거: build-log/research/02-materials.md §8-1 (서울시 2023-11-29 https://news.seoul.go.kr/env/archives/556301)
import * as THREE from 'three/webgpu';
import { float, vec4, uniform, smoothstep, attribute, normalize, dot, abs, sqrt, normalWorld, positionWorld, cameraPosition } from 'three/tsl';
import { hazeLink } from './haze-link.js';
import { attachTowerLed } from '../library/material/tower-paint.js';

/**
 * 초미세먼지(PM2.5, ㎍/㎥) 구간과 조명 색. 구간 수치는 보도자료 문구 그대로라는 뜻
 * (공식 초미세먼지 등급 15/35/75 와 다르지만 보도자료 표기를 따랐다). rgb 는 눈으로 고른 sRGB 값이라 실제 LED 색 사양은 아니다
 */
export const PM_BANDS = [
  { id: 'good', label: '좋음', name: '파랑', max: 15, rgb: [0.1, 0.4, 1.0] },
  { id: 'normal', label: '보통', name: '초록', max: 50, rgb: [0.1, 0.85, 0.3] },
  { id: 'bad', label: '나쁨', name: '노랑', max: 100, rgb: [1.0, 0.82, 0.08] },
  { id: 'worst', label: '매우나쁨', name: '빨강', max: Infinity, rgb: [1.0, 0.1, 0.08] },
];

/** stub 기본값: 좋음(파랑). 나중에 실제 값을 이 자리에 끼운다는 뜻 */
export const DEFAULT_PM25 = 10;

/** 초미세먼지 값 → 구간. 값이 숫자가 아니거나 음수면 기본(좋음)으로 둔다는 뜻 */
export function pmColor(pm25) {
  const v = Number.isFinite(pm25) && pm25 >= 0 ? pm25 : DEFAULT_PM25;
  return PM_BANDS.find((b) => v <= b.max);
}

// 갱신은 하루 두 번 18시·21시(확인·1차, 보도자료). 구현은 stub 이라 값 하나를 그대로 쓴다는 뜻
export const LED_REFRESH_HOURS = [18, 21];

/**
 * 점등 시간. 서울시 2012 자료는 일몰~23시·동절기 22시, 2026-11 신문 사진 설명은 '일몰 후 자정'이라 상충한다.
 * 동절기가 몇 월부터인지는 못 찾아서 11~2월을 동절기로 둔 것이 추정이라는 뜻
 */
export const ledCutoffHour = (month) => ([11, 12, 1, 2].includes(month) ? 22 : 23);

/** 지금 LED 를 켜도 되는 시각인가. 낮엔 lamps 가 0 이라 어차피 안 보이고, 자정~새벽은 규칙상 꺼져 있다는 뜻 */
export function ledLit(kstHours, cutoff = 22) {
  if (!Number.isFinite(kstHours)) return true;
  return kstHours >= 12 && kstHours < cutoff;
}

/**
 * 탑신 LED 를 켠다. led 는 타워 본체가 모아 둔 면({shaft: 메시들}), 재질은 조각 전부가 하나를 같이 쓴다는 뜻.
 * 돌려주는 값: { halo(탑신 둘레 빛무리 메시, 호출한 쪽이 장면에 붙인다), setPm25, update(dt, env), color, uniforms }. env.kstHours·env.month 가 오면 점등 시간을 지키고, 없으면 밤에만 켠다
 */
export function connectTowerLed(led, { pm25 = DEFAULT_PM25, gain = 0.7, haloGain = 0.45 } = {}) {
  const color = uniform(new THREE.Color());
  const on = uniform(1);   // 0~1. 점등 시간이 끝나면 천천히 꺼진다는 뜻
  const state = { pm25, on: 1, band: null };
  const apply = () => {
    state.band = pmColor(state.pm25);
    color.value.setRGB(...state.band.rgb, THREE.SRGBColorSpace);
  };
  apply();
  const mats = new Set();
  for (const mesh of led?.shaft ?? []) mats.add(mesh.material);
  for (const m of mats) {
    // 밤 정도는 night.js 의 불 켜짐과 같은 식(lamps 가 해 지는 무렵부터 오른다는 뜻)
    const night = smoothstep(0.12, 0.85, hazeLink.uniforms.lamps);
    attachTowerLed(m, { color, amount: night.mul(on).mul(gain), mask: attribute('led', 'float'), dim: night.mul(on) });
  }
  // 탑신 둘레 빛무리: 탑신을 감싼 열린 원통에 '축에서 얼마나 떨어져 보이는가'로만 밝기를 정한다는 뜻.
  // 번짐 사각형(빌보드)을 축에 놓으면 탑신 표면과 만나는 자리에 둥근 경계가 비쳐서 원통으로 바꿨다
  const R = 13, y0 = 6, y1 = 108;
  const hm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const nh = normalize(normalWorld.xz), vh = normalize(cameraPosition.sub(positionWorld).xz);
  const c = abs(dot(nh, vh));
  const rho = sqrt(float(1).sub(c.mul(c)));                       // 0 이면 축 위, 1 이면 원통 가장자리
  // 탑신 위로 겹쳐 보이는 안쪽(rho 0.4 아래)은 약하게 해서 탑신 색이 흰 쪽으로 날아가지 않게 한다는 뜻
  const falloff = float(1).sub(smoothstep(0.4, 1.0, rho)).pow(2).mul(smoothstep(0.2, 0.5, rho).mul(0.75).add(0.25));
  const yy = positionWorld.y;
  const ends = smoothstep(y0, y0 + 14, yy).mul(float(1).sub(smoothstep(y1 - 22, y1, yy)));
  const lowBoost = float(1).sub(smoothstep(8, 110, yy).mul(0.55));
  const night = smoothstep(0.12, 0.85, hazeLink.uniforms.lamps);
  hm.colorNode = vec4(color.mul(night).mul(on).mul(haloGain).mul(lowBoost), falloff.mul(ends));
  const halo = new THREE.Mesh(new THREE.CylinderGeometry(R, R, y1 - y0, 48, 1, true), hm);
  halo.position.y = (y0 + y1) / 2;
  halo.name = 'tower-led-halo';
  halo.frustumCulled = false;
  halo.renderOrder = 9;
  halo.castShadow = false; halo.receiveShadow = false;

  return {
    halo, color, uniforms: { on },
    get band() { return state.band; },
    setPm25(v) { state.pm25 = v; apply(); },
    update(dt, env = {}) {
      const target = ledLit(env.kstHours, ledCutoffHour(env.month)) ? 1 : 0;
      state.on += Math.sign(target - state.on) * Math.min(Math.abs(target - state.on), dt * 0.5);
      on.value = state.on;
    },
  };
}
