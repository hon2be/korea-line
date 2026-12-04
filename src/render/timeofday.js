// 시간대 한 줄기. 날짜와 한국시(KST)를 시뮬레이션 시계로 쥐고, 해·달·별 자리는 celestial.js 에서 계산한다는 뜻.
// 하늘색·안개·노출 같은 값은 "해 고도" 로 키를 읽어 섞는다(낮 → 황금빛 → 노을 → 푸른 시간 → 밤). 해와 하늘과 가로등이 늘 같은 시각을 본다는 뜻.
// 같은 날짜·시각이면 늘 같은 하늘이 나온다(R20 결정론). 실시계와 Math.random 은 안 쓴다.
import * as THREE from 'three/webgpu';
import { clamp, lerp, smoothstep } from '../core/math.js';
import {
  DEFAULT_PLACE, kstToUtcMs, utcMsToKst, sunAt, moonAt, skyRotation, worldDirection, moonAgeDays,
} from './celestial.js';

const COLOR_KEYS = [
  'sunColor', 'skyZenith', 'skyMid', 'skyHorizonSun', 'skyHorizonAway', 'skyGlow',
  'fogSun', 'fogAway', 'hemiSky', 'hemiGround', 'cloudLit', 'cloudShade',
];

// elev(해 겉보기 고도, 도) 순으로 내림차순. 숫자 다음에 sRGB 색.
// groundFill 은 하늘빛이 땅과 작물에 닿는 몫: 해가 떠 있을 땐 낮게 두어서 볕 받는 땅과 그늘이 갈리게 한다는 뜻.
// 11도 아래 키는 예전 황금빛 → 푸른 시간 트랙(t 0~1) 그대로이고, 위(낮)와 아래(깊은 밤)는 이번에 보탰다.
const KEYS = [
  {
    elev: 45, sunIntensity: 6.2, hemiIntensity: 1.0, groundFill: 0.5, fogDensity: 0.00017, valleyDensity: 0.0011,
    exposure: 0.9, lamps: 0.0, cloudAmount: 0.5, glow: 0.55, stars: 0,
    sunColor: 0xfff1dc, skyZenith: 0x2f67b5, skyMid: 0x8fb4de, skyHorizonSun: 0xe9eef0, skyHorizonAway: 0xcfdbe6, skyGlow: 0xfff0d0,
    fogSun: 0xdfe3e2, fogAway: 0xb9c8d6, hemiSky: 0x9fbfe8, hemiGround: 0x8f7a58, cloudLit: 0xffffff, cloudShade: 0x9aa8c0,
  },
  {
    elev: 24, sunIntensity: 5.8, hemiIntensity: 1.0, groundFill: 0.56, fogDensity: 0.00018, valleyDensity: 0.0014,
    exposure: 0.94, lamps: 0.0, cloudAmount: 0.48, glow: 0.8, stars: 0,
    sunColor: 0xffe2b8, skyZenith: 0x3d6fae, skyMid: 0x9cb4cf, skyHorizonSun: 0xf4dcb4, skyHorizonAway: 0xd8d2c2, skyGlow: 0xffe0b0,
    fogSun: 0xe9d3b0, fogAway: 0xbac2c8, hemiSky: 0xa6bde0, hemiGround: 0xa07e52, cloudLit: 0xfff0d8, cloudShade: 0x8f98ae,
  },
  {
    elev: 11.0, sunIntensity: 5.4, hemiIntensity: 1.0, groundFill: 0.64, fogDensity: 0.00019, valleyDensity: 0.0017,
    exposure: 0.98, lamps: 0.0, cloudAmount: 0.46, glow: 1.0, stars: 0,
    sunColor: 0xffc683, skyZenith: 0x537aa9, skyMid: 0xa8b2bb, skyHorizonSun: 0xf6cd98, skyHorizonAway: 0xe3cbac, skyGlow: 0xffbd72,
    fogSun: 0xe9bd8c, fogAway: 0xc3b1a6, hemiSky: 0xb3bbd2, hemiGround: 0x97744a, cloudLit: 0xffe0b6, cloudShade: 0x93929f,
  },
  {
    elev: 6.2, sunIntensity: 5.0, hemiIntensity: 0.92, groundFill: 0.68, fogDensity: 0.00021, valleyDensity: 0.0021,
    exposure: 1.02, lamps: 0.0, cloudAmount: 0.48, glow: 1.15, stars: 0,
    sunColor: 0xffac5e, skyZenith: 0x48699c, skyMid: 0x949db2, skyHorizonSun: 0xffbd78, skyHorizonAway: 0xc4aca8, skyGlow: 0xffa653,
    fogSun: 0xea9f68, fogAway: 0xa19dac, hemiSky: 0x93a8d2, hemiGround: 0x7f5b3c, cloudLit: 0xffc08a, cloudShade: 0x7f7890,
  },
  {
    elev: 1.8, sunIntensity: 2.9, hemiIntensity: 1.12, groundFill: 0.84, fogDensity: 0.00022, valleyDensity: 0.0022,
    exposure: 1.12, lamps: 0.3, cloudAmount: 0.5, glow: 1.25, stars: 0,
    sunColor: 0xff7a34, skyZenith: 0x3d5880, skyMid: 0x8a8b92, skyHorizonSun: 0xff8c44, skyHorizonAway: 0x93809e, skyGlow: 0xff7a30,
    fogSun: 0xd57a52, fogAway: 0x7a7494, hemiSky: 0x978cb4, hemiGround: 0x77492f, cloudLit: 0xff8d58, cloudShade: 0x584f73,
  },
  {
    elev: -1.2, sunIntensity: 0.62, hemiIntensity: 0.9, groundFill: 1.0, fogDensity: 0.00022, valleyDensity: 0.002,
    exposure: 1.24, lamps: 0.78, cloudAmount: 0.5, glow: 0.9, stars: 0.08,
    sunColor: 0xff6a46, skyZenith: 0x233763, skyMid: 0x51598a, skyHorizonSun: 0xe8784e, skyHorizonAway: 0x5d628c, skyGlow: 0xf2663a,
    fogSun: 0x9c6366, fogAway: 0x51587c, hemiSky: 0x6674ae, hemiGround: 0x332a33, cloudLit: 0xe97a6a, cloudShade: 0x353a5c,
  },
  {
    elev: -4.2, sunIntensity: 0.3, hemiIntensity: 0.84, groundFill: 1.0, fogDensity: 0.0002, valleyDensity: 0.0017,
    exposure: 1.38, lamps: 1.0, cloudAmount: 0.46, glow: 0.55, stars: 0.4,
    sunColor: 0x8a8fd0, skyZenith: 0x142348, skyMid: 0x2e3d6c, skyHorizonSun: 0x9c6270, skyHorizonAway: 0x34426c, skyGlow: 0xb05a58,
    fogSun: 0x584a66, fogAway: 0x2f3b61, hemiSky: 0x4d609c, hemiGround: 0x1d1c28, cloudLit: 0x84607a, cloudShade: 0x222b4a,
  },
  {
    elev: -7.5, sunIntensity: 0.26, hemiIntensity: 0.76, groundFill: 1.0, fogDensity: 0.00018, valleyDensity: 0.0014,
    exposure: 1.5, lamps: 1.0, cloudAmount: 0.42, glow: 0.28, stars: 0.85,
    sunColor: 0x7c8cc8, skyZenith: 0x0b1634, skyMid: 0x1c2a54, skyHorizonSun: 0x574a6c, skyHorizonAway: 0x212e55, skyGlow: 0x5c4668,
    fogSun: 0x35344f, fogAway: 0x1f2a4a, hemiSky: 0x394c86, hemiGround: 0x141520, cloudLit: 0x453e60, cloudShade: 0x161d38,
  },
  {
    elev: -12, sunIntensity: 0.12, hemiIntensity: 0.7, groundFill: 1.0, fogDensity: 0.00017, valleyDensity: 0.0012,
    exposure: 1.58, lamps: 1.0, cloudAmount: 0.42, glow: 0.1, stars: 1.0,
    sunColor: 0x6a7cb8, skyZenith: 0x08112a, skyMid: 0x121c3c, skyHorizonSun: 0x2c3050, skyHorizonAway: 0x141c3a, skyGlow: 0x2c2c4c,
    fogSun: 0x222640, fogAway: 0x141c34, hemiSky: 0x2a3a6c, hemiGround: 0x0f1018, cloudLit: 0x2c2c48, cloudShade: 0x0e1428,
  },
  {
    elev: -18, sunIntensity: 0.05, hemiIntensity: 0.62, groundFill: 1.0, fogDensity: 0.00016, valleyDensity: 0.001,
    exposure: 1.62, lamps: 1.0, cloudAmount: 0.42, glow: 0.04, stars: 1.0,
    sunColor: 0x5a6aa8, skyZenith: 0x050b20, skyMid: 0x0c1430, skyHorizonSun: 0x161c38, skyHorizonAway: 0x0e1530, skyGlow: 0x161c34,
    fogSun: 0x181c32, fogAway: 0x0e1428, hemiSky: 0x1e2c58, hemiGround: 0x0a0b12, cloudLit: 0x1c1c32, cloudShade: 0x080d1e,
  },
];

const NUMBER_KEYS = Object.keys(KEYS[0]).filter((k) => k !== 'elev' && !COLOR_KEYS.includes(k));

// 예전 t(0~1) 트랙과 해 고도의 대응. ?time= 과 명소마다 정해 둔 time 값이 그대로 통한다는 뜻
const TRACK = [[0, 11.0], [0.24, 6.2], [0.46, 1.8], [0.6, -1.2], [0.78, -4.2], [1, -7.5]];
export function elevOfTrack(t) {
  const v = clamp(t, 0, 1);
  let i = 0;
  while (i < TRACK.length - 2 && v > TRACK[i + 1][0]) i++;
  const [t0, e0] = TRACK[i], [t1, e1] = TRACK[i + 1];
  return lerp(e0, e1, (v - t0) / (t1 - t0));
}
export function trackOfElev(e) {
  if (e >= TRACK[0][1]) return 0;
  for (let i = 0; i < TRACK.length - 1; i++) {
    const [t0, e0] = TRACK[i], [t1, e1] = TRACK[i + 1];
    if (e <= e0 && e >= e1) return lerp(t0, t1, (e0 - e) / (e0 - e1));
  }
  return 1;
}

export const DEFAULT_DATE = '2026-12-22';
const HOLD_SECONDS = 70;
// 실제 1초에 시뮬레이션 몇 초가 흐르는지(dayspeed 1 일 때). 황금빛 시간은 이대로, 한낮과 한밤은 더 빨리 감는다는 뜻
const BASE_RATE = 9.4;
const END_ELEV = -15;

// ---------- 구름 바람 ----------
// 구름이 흘러간 거리를 시뮬레이션 시각의 닫힌 식으로 준다. 같은 시각이면 같은 자리라서 되감아도 어긋나지 않는다는 뜻.
// 단위는 하늘 투영 좌표(proj). 바람은 계절을 따라 방향이 돌고, 몇 시간 주기로 세기와 방향이 천천히 흔들린다.
const WIND = 0.0009;              // proj/시뮬초. 영상에서 실제 8m/s 바람처럼 보이는 빠르기라는 뜻
const wrap = (v, period) => v - period * Math.floor(v / period);
const dirOf = (azDeg) => { const a = (azDeg * Math.PI) / 180; return [Math.sin(a), -Math.cos(a)]; };   // 북 0도 시계 방향 → (x, z)

/** 닫힌 식 이동량. 속도는 V·(1 + 0.35cos) 로 변하고 옆으로 0.3 만큼 흔들린다는 뜻 */
function drift(sec, V, az, p1, p2, f1, f2) {
  const [ex, ez] = dirOf(az);
  const w1 = (2 * Math.PI) / p1, w2 = (2 * Math.PI) / p2;
  const along = sec + (0.35 / w1) * Math.sin(w1 * sec + f1);
  const side = (0.3 / w2) * Math.sin(w2 * sec + f2);
  return [V * (ex * along - ez * side), V * (ez * along + ex * side)];
}

/** 날짜 문자열의 그해 몇 번째 날 */
const dayOfYear = (dateStr) => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000;
};

export function createTimeOfDay({ date = DEFAULT_DATE, kst = null, track = 0.06, speed = 1, liveStartMs = null, shape = null } = {}) {
  const linear = KEYS.map((k) => {
    const out = { ...k };
    for (const name of COLOR_KEYS) out[name] = new THREE.Color(k[name]);   // THREE.Color 는 선형 RGB 로 쥔다는 뜻
    return out;
  });

  const params = {};
  for (const name of COLOR_KEYS) params[name] = new THREE.Color();
  Object.assign(params, {
    sunDirW: new THREE.Vector3(), moonDirW: new THREE.Vector3(), moonBright: new THREE.Vector3(),
    keyDir: new THREE.Vector3(), keyColor: new THREE.Color(), keyIntensity: 1,
    cloudLight: new THREE.Vector3(), moonColor: new THREE.Color(),
    cloudShift: new THREE.Vector2(), cloudShiftHigh: new THREE.Vector2(), cloudShiftBar: new THREE.Vector2(), cloudMorph: new THREE.Vector2(),
    barFrame: new THREE.Vector2(0, 1), sunFlat: new THREE.Vector2(0, 1),
    skyRows: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
  });

  // live 면 현재 한국시에서 시작해 실제 1초에 1초씩 흐른다는 뜻(speed 로 가속). fixed 면 date·kst 로 못박는다는 뜻
  const live = liveStartMs !== null && kst === null;
  const state = { ms: 0, startMs: 0, held: 0, date, fixed: kst !== null, live, barAz: 240, barDate: '' };

  // 명소마다 위경도와 정면 방위가 다르다는 뜻. 안 정하면 근정전 값 그대로
  let place = DEFAULT_PLACE;
  const sunAltAt = (ms) => sunAt(ms, place.lat, place.lon).alt;

  /** 그날 일몰 무렵 방위(도). 구름 띠의 결을 하루 동안 고정하는 데 쓴다는 뜻 */
  function sunsetAzimuth(dateStr) {
    if (state.barDate === dateStr) return state.barAz;
    let lo = kstToUtcMs(dateStr, 13), hi = kstToUtcMs(dateStr, 23.9);
    for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; if (sunAltAt(mid) > 0) lo = mid; else hi = mid; }
    state.barDate = dateStr;
    state.barAz = sunAt((lo + hi) / 2, place.lat, place.lon).az;
    return state.barAz;
  }

  /** 그날 오후에 해 고도가 elev 가 되는 시각(UTC ms). 해가 지는 쪽에서 찾는다는 뜻 */
  function afternoonAt(dateStr, elev) {
    let lo = kstToUtcMs(dateStr, 13), hi = kstToUtcMs(dateStr, 23.9);
    for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; if (sunAltAt(mid) > elev) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  function evaluate(ms) {
    const kstNow = utcMsToKst(ms);
    const sun = sunAt(ms, place.lat, place.lon), moon = moonAt(ms, place.lat, place.lon);
    const nb = place.northBearingDeg;   // 진북이 건물 -z 에서 얼마나 돌았는지라는 뜻
    const elev = sun.alt;
    // --- 해 고도로 키 읽기 ---
    let i = 0;
    while (i < linear.length - 2 && elev < linear[i + 1].elev) i++;
    const a = linear[i], b = linear[i + 1];
    const raw = clamp((a.elev - elev) / (a.elev - b.elev), 0, 1);
    const f = smoothstep(0, 1, raw);
    const mixF = lerp(raw, f, 0.35);
    for (const name of NUMBER_KEYS) params[name] = lerp(a[name], b[name], mixF);
    for (const name of COLOR_KEYS) params[name].copy(a[name]).lerp(b[name], mixF);

    // --- 해와 달의 방향(건물 좌표: 동 +x, 남 +z) ---
    const sd = worldDirection(sun.az, sun.alt, nb);
    params.sunDirW.set(sd[0], sd[1], sd[2]);
    const md = worldDirection(moon.az, moon.alt, nb);
    params.moonDirW.set(md[0], md[1], md[2]);
    const sdGeo = worldDirection(sun.az, sun.altGeo, nb);
    // 달의 밝은 쪽 = 해 쪽 방향을 달 시선에 수직으로 눌러 편 것
    params.moonBright.set(sdGeo[0], sdGeo[1], sdGeo[2]);
    params.moonBright.addScaledVector(params.moonDirW, -params.moonBright.dot(params.moonDirW));
    if (params.moonBright.lengthSq() < 1e-8) params.moonBright.set(1, 0, 0);
    params.moonBright.normalize();
    const phaseAngle = Math.acos(clamp(2 * moon.illumination - 1, -1, 1));
    params.moonPhase = [Math.sin(phaseAngle), Math.cos(phaseAngle)];
    params.moonIllum = moon.illumination;
    params.moonAlt = moon.alt;
    // 달 보임(지평선 근처에서 서서히), 달빛 세기(보름이 한 낮 같지 않게 작게)
    params.moonVis = smoothstep(-1.2, 2.5, moon.alt);
    const moonLight = 0.34 * Math.pow(moon.illumination, 1.4) * smoothstep(0, 9, moon.alt);
    params.moonLight = moonLight;
    params.moonColor.setRGB(...(() => {
      const warm = [1.0, 0.8, 0.58], cool = [0.86, 0.9, 1.0], k = smoothstep(0, 28, moon.alt);
      return warm.map((w, j) => lerp(w, cool[j], k));
    })());
    // 밤일수록 달이 환하고, 낮엔 하늘색에 묻혀 희미하게 비친다는 뜻
    params.moonGain = lerp(0.5, 0.85, 1 - smoothstep(-10, 2, elev));

    // --- 키 라이트: 해 + 달빛을 세기대로 더한다 ---
    // 지평선 밑으로 내려간 해도 빛은 1.8도 위에서 온다고 친다(예전과 같다는 뜻)
    const lightEl = (Math.max(elev, 1.8) * Math.PI) / 180;
    const flatLen = Math.hypot(sd[0], sd[2]) || 1;
    const sunDirLight = new THREE.Vector3((sd[0] / flatLen) * Math.cos(lightEl), Math.sin(lightEl), (sd[2] / flatLen) * Math.cos(lightEl));
    const moonUp = Math.max(moon.alt, 3);
    const mflat = Math.hypot(md[0], md[2]) || 1, mce = Math.cos((moonUp * Math.PI) / 180);
    const moonDirLight = new THREE.Vector3((md[0] / mflat) * mce, Math.sin((moonUp * Math.PI) / 180), (md[2] / mflat) * mce);
    const sI = params.sunIntensity, mI = moonLight;
    params.keyDir.copy(sunDirLight).multiplyScalar(sI).addScaledVector(moonDirLight, mI);
    if (params.keyDir.lengthSq() < 1e-9) params.keyDir.copy(sunDirLight);
    params.keyDir.normalize();
    params.keyIntensity = sI + mI;
    const sum = Math.max(1e-6, sI + mI);
    params.keyColor.setRGB(
      (params.sunColor.r * sI + params.moonColor.r * mI) / sum,
      (params.sunColor.g * sI + params.moonColor.g * mI) / sum,
      (params.sunColor.b * sI + params.moonColor.b * mI) / sum,
    );
    params.hemiIntensity += mI * 0.5;

    // --- 구름 조명 방향: 해가 지면서 달로 넘어간다 ---
    const wSun = smoothstep(-10, -4, elev);
    const wMoon = (1 - wSun) * params.moonVis;
    params.cloudLight.copy(params.sunDirW).multiplyScalar(Math.max(wSun, 1e-3)).addScaledVector(params.moonDirW, wMoon).normalize();
    params.cloudMoonLit = (1 - wSun) * params.moonVis * Math.pow(moon.illumination, 1.2);
    // 노을 번짐: 해가 지평선 가까이 있을 때 구름 아랫면이 해색으로 물든다는 뜻
    params.blush = smoothstep(14, 2, elev) * smoothstep(-9, -1.5, elev);
    params.sunAlt = elev;

    // --- 해 방위(수평), 별하늘 회전 ---
    const flat = Math.hypot(sd[0], sd[2]) || 1;
    params.sunFlat.set(sd[0] / flat, sd[2] / flat);
    const rot = skyRotation(ms, place.lat, place.lon, nb);
    for (let r = 0; r < 3; r++) params.skyRows[r].set(rot[r][0], rot[r][1], rot[r][2]);
    params.starPhase = ((ms / 1000) % 251.327) * 0.5;   // 별 반짝임. 주기가 맞아서 이음매가 없다는 뜻

    // --- 구름: 바람에 흘러간 거리와 날씨 ---
    const sec = ms / 1000;
    const doy = dayOfYear(kstNow.date);
    const az = 135 - 45 * (1 - Math.cos((2 * Math.PI * (doy - 15)) / 365));   // 겨울 북서풍 → 여름 남서풍 (가정)
    const low = drift(sec, WIND, az - nb, 21600, 9000, 0.7, 2.1);
    params.cloudShift.set(wrap(-0.115 * low[0], 100), wrap(-0.115 * low[1], 100));
    const high = drift(sec, WIND * 2.3, 95 - nb, 14400, 6300, 2.4, 0.4);
    params.cloudShiftHigh.set(wrap(-high[0] * 0.032, 10), wrap(-high[1] * 0.115, 10));
    const bar = drift(sec, WIND * 0.55, az + 12 - nb, 18000, 7600, 4.0, 1.3);
    const bAz = ((sunsetAzimuth(kstNow.date) - nb) * Math.PI) / 180;
    const bFlat = [Math.sin(bAz), -Math.cos(bAz)];
    params.barFrame.set(bFlat[0], bFlat[1]);
    const across = bar[0] * bFlat[1] - bar[1] * bFlat[0], along = bar[0] * bFlat[0] + bar[1] * bFlat[1];
    params.cloudShiftBar.set(wrap(-across * 0.042, 100), wrap(-along * 0.21, 100));
    const mw = 1.5e-5;
    params.cloudMorph.set(wrap(mw * sec * 0.8 + 0.4 * Math.sin(sec / 5400 + 1.0), 10), wrap(mw * sec * 0.6 + 0.4 * Math.sin(sec / 4100 + 2.2), 10));
    // 구름 양: 날마다 다르고(날짜 해시), 하루 안에서도 천천히 변한다
    const dayJitter = Math.sin(doy * 12.9898 + 1.7) * 0.5 + Math.sin(doy * 4.1414) * 0.5;
    params.cloudAmount = clamp(params.cloudAmount + dayJitter * 0.1 + Math.sin(sec / 7200 + 0.6) * 0.05, 0.2, 0.7);

    params.t = trackOfElev(elev);
    params.simSec = sec;
    params.date = kstNow.date;
    params.kstHours = kstNow.hours;
    params.moonAge = moonAgeDays(ms);
    // 날씨가 하늘·빛·안개를 덮어쓰는 자리. 시각이 같고 날씨가 같으면 같은 값이라는 뜻
    if (shape) shape(params);
  }

  function setClock(dateStr, kstHours) {
    state.live = false;   // 손으로 시각을 맞추면 실시간은 풀린다는 뜻
    state.date = dateStr;
    state.ms = kstToUtcMs(dateStr, kstHours);
    state.held = 0;
    evaluate(state.ms);
  }
  function setTrack(t) {
    state.live = false;
    state.ms = afternoonAt(state.date, elevOfTrack(t));
    state.held = 0;
    evaluate(state.ms);
  }

  if (live) { state.ms = liveStartMs; state.startMs = liveStartMs; evaluate(state.ms); }
  else if (kst !== null) { setClock(date, kst); state.startMs = state.ms; }
  else { setTrack(track); state.startMs = state.ms; }

  /** 시간 흐름 빠르기: 황금빛 시간은 그대로, 한낮과 한밤은 감는다는 뜻 */
  const paceAt = (elev) => 1 + 2 * smoothstep(12, 24, elev) + 2 * smoothstep(-8, -15, elev);

  return {
    params,
    get t() { return params.t; },
    get date() { return params.date; },
    get kstHours() { return params.kstHours; },
    get ms() { return state.ms; },
    speed,
    /** 예전 t 트랙 값으로 그날 오후 그 시각에 맞춘다 */
    set(t) { setTrack(t); },
    /** 날짜·한국시(소수)로 맞춘다. 시작 지점도 여기로 옮겨서 하루가 끝나면 여기서 다시 시작한다는 뜻 */
    setClock(dateStr, kstHours) { setClock(dateStr, kstHours); state.startMs = state.ms; },
    /** 명소에 들어설 때: URL 로 시각을 못박았으면 그대로, 아니면 명소가 정한 트랙 값으로 */
    restart(t) {
      if (state.live) return;   // 실시간이면 명소를 옮겨도 시계는 그대로 간다는 뜻
      if (state.fixed) { state.ms = state.startMs; state.held = 0; evaluate(state.ms); }
      else setTrack(t);
    },
    update(dt) {
      if (this.wantsHold) { state.held += dt * this.speed; evaluate(state.ms); return; }
      // 실시간은 감지 않고 실제 속도로, 그 밖엔 한낮·한밤을 감는다는 뜻
      const rate = state.live ? this.speed : BASE_RATE * this.speed * paceAt(params.sunAlt);
      const step = dt * rate * 1000;
      state.ms += step;
      state.stepMs = step;
      evaluate(state.ms);
    },
    /** 이번 프레임에 시뮬레이션이 흐른 초. 날씨 입자와 구름 이동이 이걸로 쌓인다는 뜻 */
    get stepSec() { return (state.stepMs ?? 0) / 1000; },
    /** 날씨가 바뀌는 중에도 하늘을 다시 계산하라는 뜻(시각은 그대로) */
    refresh() { evaluate(state.ms); },
    get live() { return state.live; },
    /** 저녁에 해가 -15도 밑으로 내려가면 거기서 멈춘다 */
    get wantsHold() { return !state.live && params.sunAlt < END_ELEV && params.kstHours > 12; },
    /** 밤이 한참 머문 뒤 다음 컷에서 하루를 되감는다는 뜻 */
    get wantsNewDay() { return this.wantsHold && state.held > HOLD_SECONDS; },
    newDay() { state.ms = state.startMs; state.held = 0; evaluate(state.ms); },
    sunAt: (ms = state.ms) => sunAt(ms, place.lat, place.lon),
    moonAt: (ms = state.ms) => moonAt(ms, place.lat, place.lon),
    get place() { return place; },
    /** 명소가 넘긴 { lat, lon, northBearingDeg } 로 천체를 다시 계산한다. 안 주면 근정전 값이라는 뜻 */
    setPlace(p) {
      place = p ? { ...DEFAULT_PLACE, ...p } : DEFAULT_PLACE;
      state.barDate = '';
      evaluate(state.ms);
    },
  };
}
