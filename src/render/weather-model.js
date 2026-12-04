// 날씨 계산 모듈. three 도 시계도 난수도 안 쓰는 순수 함수 모음이라는 뜻(R20 결정론).
// 브라우저의 weather.js(입자·하늘)와 Node 의 tools/weather-fetch.mjs 가 같이 쓴다.
//
// 상태는 넷뿐이다: 평온(calm) · 바람(wind) · 비(rain) · 눈(snow) — 사용자 지정(2026-12-04).

export const STATES = ['calm', 'wind', 'rain', 'snow'];
export const STATE_LABEL = { calm: '평온', wind: '바람', rain: '비', snow: '눈' };

/** 기상청 예보용어 '약간 강한 바람' 아래 경계(4m/s). 이 이상이면 바람 상태로 본다는 뜻 */
export const WIND_THRESHOLD_MS = 4.0;
/** 관측값이 이보다 오래되면 못 믿는다는 뜻(밀리초). 3시간 */
export const STALE_MS = 3 * 3600 * 1000;

const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------- 기상청 초단기실황 ----------

/**
 * 초단기실황 값 → 네 상태. PTY(강수형태) 코드: 0 없음 · 1 비 · 2 비/눈 · 3 눈 · 5 빗방울 · 6 빗방울눈날림 · 7 눈날림.
 * 비와 눈이 섞이면(2·6) 눈 쪽으로 본다는 뜻. 강수가 없고 풍속이 임계값 이상이면 바람, 아니면 평온.
 */
export function classifyKma({ ptyCode = 0, windMs = 0 }) {
  if (ptyCode === 3 || ptyCode === 7 || ptyCode === 2 || ptyCode === 6) return 'snow';
  if (ptyCode === 1 || ptyCode === 5) return 'rain';
  if (windMs >= WIND_THRESHOLD_MS) return 'wind';
  return 'calm';
}

const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;   // '강수없음' 같은 글자는 0 으로 읽는다는 뜻
};

/** 'YYYYMMDD' 와 'HHMM' (한국시) → ISO 문자열(+09:00) */
const kstIso = (d, t) => `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${t.slice(0, 2)}:${t.slice(2, 4)}:00+09:00`;

/**
 * 초단기실황 응답(JSON) → { state, source, observedAt, tempC, humidity, windMs, windFromDeg, rainMmH, ptyCode, nx, ny }.
 * 응답 모양: response.body.items.item = [{ baseDate, baseTime, category, nx, ny, obsrValue }]
 * 항목이 없거나 오류 코드(resultCode != '00')면 null 을 돌려준다는 뜻.
 */
export function normalizeUltraSrtNcst(json) {
  const header = json?.response?.header;
  if (header && header.resultCode !== '00') return null;
  const raw = json?.response?.body?.items?.item;
  const items = Array.isArray(raw) ? raw : raw ? [raw] : [];
  if (!items.length) return null;
  const by = Object.fromEntries(items.map((it) => [it.category, it.obsrValue]));
  const first = items[0];
  const ptyCode = Math.round(num(by.PTY));
  const windMs = num(by.WSD);
  return {
    state: classifyKma({ ptyCode, windMs }),
    source: 'kma',
    observedAt: kstIso(String(first.baseDate), String(first.baseTime)),
    tempC: num(by.T1H),
    humidity: num(by.REH),
    windMs,
    windFromDeg: num(by.VEC),   // 바람이 불어오는 방위(북 0도, 시계 방향)
    rainMmH: num(by.RN1),
    ptyCode,
    nx: Number(first.nx),
    ny: Number(first.ny),
  };
}

/**
 * 호출할 base_date·base_time. 초단기실황은 매 정시 자료를 만들어 40분 뒤부터 받을 수 있으니,
 * 지금(한국시) 분이 40 미만이면 한 시간 전 정시를 쓴다는 뜻.
 */
export function baseTimeFor(utcMs) {
  const k = new Date(utcMs + 9 * 3600000 - (new Date(utcMs + 9 * 3600000).getUTCMinutes() < 40 ? 3600000 : 0));
  const pad = (n) => String(n).padStart(2, '0');
  return {
    baseDate: `${k.getUTCFullYear()}${pad(k.getUTCMonth() + 1)}${pad(k.getUTCDate())}`,
    baseTime: `${pad(k.getUTCHours())}00`,
  };
}

/**
 * 위경도 → 기상청 동네예보 격자(nx, ny). 기상청이 공개한 람베르트 정각원추 변환식 그대로라는 뜻
 * (RE 6371.00877km · 격자 5km · 표준위도 30·60 · 기준점 38N 126E → 격자 43,136).
 */
export function gridFromLatLon(lat, lon) {
  const D = Math.PI / 180, RE = 6371.00877 / 5.0;
  const slat1 = 30 * D, slat2 = 60 * D, olon = 126 * D, olat = 38 * D;
  let sn = Math.tan(Math.PI * 0.25 + slat2 * 0.5) / Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sn = Math.log(Math.cos(slat1) / Math.cos(slat2)) / Math.log(sn);
  let sf = Math.tan(Math.PI * 0.25 + slat1 * 0.5);
  sf = (Math.pow(sf, sn) * Math.cos(slat1)) / sn;
  let ro = Math.tan(Math.PI * 0.25 + olat * 0.5);
  ro = (RE * sf) / Math.pow(ro, sn);
  let ra = Math.tan(Math.PI * 0.25 + lat * D * 0.5);
  ra = (RE * sf) / Math.pow(ra, sn);
  let theta = lon * D - olon;
  if (theta > Math.PI) theta -= 2 * Math.PI;
  if (theta < -Math.PI) theta += 2 * Math.PI;
  theta *= sn;
  return { nx: Math.floor(ra * Math.sin(theta) + 43 + 0.5), ny: Math.floor(ro - ra * Math.cos(theta) + 136 + 0.5) };
}

// ---------- 상태 → 연속 파라미터 ----------
// rain·snow·dust 는 입자 양(0~1), wind 는 바람 세기(0~1.2), 나머지는 하늘·빛 보정이다.
//  cloud 구름양 보태기 · overcast 하늘 전체를 덮는 구름층 · dark 어둡게 · desat 색을 회색 쪽으로
//  sunBlock 해·달빛이 가려지는 정도 · fog 안개 밀도 곱 · wet 젖음 · snowCover 눈 쌓임 · windExtra 구름이 더 빨리 흐르는 몫
const PARAMS = {
  calm: { rain: 0, snow: 0, dust: 0, wind: 0.15, cloud: 0, overcast: 0, dark: 0, desat: 0, sunBlock: 0, fog: 0, wet: 0, snowCover: 0, windExtra: 0 },
  wind: { rain: 0, snow: 0, dust: 1, wind: 1.0, cloud: 0.12, overcast: 0.05, dark: 0.04, desat: 0.06, sunBlock: 0.06, fog: 0, wet: 0, snowCover: 0, windExtra: 1 },
  rain: { rain: 1, snow: 0, dust: 0, wind: 0.45, cloud: 0.5, overcast: 0.85, dark: 0.4, desat: 0.55, sunBlock: 0.8, fog: 1.6, wet: 1, snowCover: 0, windExtra: 0.25 },
  snow: { rain: 0, snow: 1, dust: 0, wind: 0.2, cloud: 0.5, overcast: 0.75, dark: 0.1, desat: 0.5, sunBlock: 0.7, fog: 1.3, wet: 0.2, snowCover: 1, windExtra: 0.1 },
};
export const PARAM_KEYS = Object.keys(PARAMS.calm);

/** 상태 하나의 목표 파라미터(복사본) */
export function targetOf(state) {
  return { ...(PARAMS[state] ?? PARAMS.calm) };
}

/**
 * 날씨 상태기. 상태가 바뀌면 파라미터를 몇 초에 걸쳐 섞는다는 뜻.
 * 처음 만들 때(또는 instant=true)는 곧바로 그 상태라서, 같은 상태·같은 시각이면 같은 화면이 나온다.
 * heading 은 바람이 가는 쪽 방위(도, 북 0 시계 방향).
 */
export function createWeatherState({ state = 'calm', source = 'manual', heading = 120, seconds = 5 } = {}) {
  const s = {
    state, source, observedAt: null, info: null,
    heading, targetHeading: heading,
    now: targetOf(state), goal: targetOf(state),
    drift: [0, 0],   // 바람이 구름을 더 밀어낸 거리(시뮬레이션 시각으로 쌓는다)
  };
  return {
    s,
    get state() { return s.state; },
    get params() { return s.now; },
    set(next, { instant = false, src = s.source, headingTo = null, observedAt = null, info = null } = {}) {
      s.state = STATES.includes(next) ? next : 'calm';
      s.source = src;
      s.observedAt = observedAt;
      s.info = info;
      s.goal = targetOf(s.state);
      if (headingTo !== null) s.targetHeading = headingTo;
      if (instant) { s.now = { ...s.goal }; s.heading = s.targetHeading; }
    },
    /** 실제 dt(초)만큼 목표 쪽으로 다가간다는 뜻. 전환은 실시간 초 기준 */
    update(dt) {
      const k = 1 - Math.exp(-dt / (seconds / 3));
      for (const key of PARAM_KEYS) s.now[key] = lerp(s.now[key], s.goal[key], k);
      let dh = ((s.targetHeading - s.heading + 540) % 360) - 180;
      s.heading = (s.heading + dh * k + 360) % 360;
    },
    /** 구름 이동: 시뮬레이션이 simDt 초 흘렀을 때 바람이 더 밀어낸 거리를 쌓는다는 뜻 */
    advance(simDt, cloudUnitsPerSec) {
      const a = (s.heading * Math.PI) / 180;
      const v = s.now.windExtra * cloudUnitsPerSec;
      // 구름 이동값은 바람 반대 부호로 쌓이는 규약(timeofday 의 cloudShift 와 같다는 뜻)
      s.drift[0] -= Math.sin(a) * v * simDt;
      s.drift[1] += Math.cos(a) * v * simDt;
    },
  };
}

// ---------- 하늘·빛 덮어쓰기 ----------
const SKY_COLORS = ['skyZenith', 'skyMid', 'skyHorizonSun', 'skyHorizonAway', 'fogSun', 'fogAway', 'hemiSky', 'cloudLit', 'cloudShade'];
// 어두워지는 몫을 색마다 다르게: 구름 윗면은 덜, 그늘과 안개는 더
const DARKEN = { skyZenith: 1, skyMid: 1, skyHorizonSun: 0.9, skyHorizonAway: 0.9, fogSun: 0.9, fogAway: 0.9, hemiSky: 0.8, cloudLit: 0.55, cloudShade: 1.1 };

/** 색(THREE.Color 모양: r g b 속성)을 회색 쪽으로 당기고 어둡게 */
function grade(c, desat, dark, tint) {
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const keep = 1 - dark;
  c.r = lerp(c.r, lum, desat) * keep * tint[0];
  c.g = lerp(c.g, lum, desat) * keep * tint[1];
  c.b = lerp(c.b, lum, desat) * keep * tint[2];
}

/**
 * 시간대 파라미터 p 위에 날씨 w 를 얹는다. 시각이 같고 날씨가 같으면 결과도 같다는 뜻.
 * 해 빛은 가리고 하늘빛(환경광)은 늘려서 그림자가 흐려지게 한다.
 */
export function shapeSky(p, w, headingDeg = 120, drift = [0, 0]) {
  const sb = w.sunBlock;
  const tint = w.snowCover > 0.5 ? [1.0, 1.02, 1.08] : [0.94, 0.99, 1.05];
  const cool = w.overcast > 0.3 ? tint : [1, 1, 1];
  for (const name of SKY_COLORS) grade(p[name], w.desat, w.dark * DARKEN[name], cool);
  // 해 쪽 하늘 번짐을 걷어낸다: 해 있는 쪽과 반대쪽 지평선이 같아진다는 뜻
  p.skyHorizonSun.lerp?.(p.skyHorizonAway, sb * 0.85);
  p.fogSun.lerp?.(p.fogAway, sb * 0.85);
  p.skyGlow.multiplyScalar?.(1 - sb * 0.9);
  p.glow *= 1 - sb * 0.92;
  p.stars *= 1 - w.overcast * 0.97;
  p.moonVis *= 1 - w.overcast * 0.75;
  p.blush *= 1 - sb;
  p.cloudMoonLit *= 1 - w.overcast * 0.5;
  // 빛: 직사광은 줄이고 하늘빛은 늘린다. 밤엔 달빛이 구름 사이로 덜 막힌다는 뜻(안 그러면 거의 새까맣다)
  const night = clamp((-4 - p.sunAlt) / 6, 0, 1);
  p.keyIntensity *= 1 - lerp(0.82, 0.5, night) * sb;
  p.sunIntensity *= 1 - 0.82 * sb;
  p.hemiIntensity *= 1 + 0.45 * sb;
  p.groundFill = lerp(p.groundFill, 1, sb * 0.85);
  p.exposure *= 1 + 0.16 * w.dark + 0.3 * w.dark * night + 0.05 * w.snowCover;
  // 구름과 안개
  p.cloudAmount = clamp(p.cloudAmount + w.cloud, 0.2, 0.97);
  p.overcast = w.overcast;
  p.fogDensity *= 1 + w.fog;
  p.valleyDensity *= 1 + w.fog * 1.3;
  // 바람이 구름을 더 빨리 밀어낸다(누적 거리). 하늘 투영 좌표 단위
  p.cloudShift.x += drift[0];
  p.cloudShift.y += drift[1];
  p.cloudShiftHigh.x += drift[0] * 1.6;
  p.cloudShiftHigh.y += drift[1] * 1.6;
  p.cloudShiftBar.x += drift[0] * 0.7;
  p.cloudShiftBar.y += drift[1] * 0.7;
  // 입자와 땅이 쓰는 값
  p.rain = w.rain;
  p.snow = w.snow;
  p.dust = w.dust;
  p.windStrength = w.wind;
  p.windHeading = headingDeg;
  p.wet = w.wet;
  p.snowCover = w.snowCover;
  return p;
}
