// 천체 계산. 날짜·시각(KST)과 위경도만 넣으면 해·달·별의 자리가 나오는 순수 함수 모음이라는 뜻.
// three 도 시계도 난수도 안 쓴다(같은 입력이면 늘 같은 값, R20 결정론).
//
// 근거와 정확도 (한계는 build-log/parts/11-celestial-clouds.md 에 따로 적었다)
//  · 해: Meeus 『Astronomical Algorithms』 25장 낮은 정확도 식 + 겉보기 보정. 각도 오차 0.01도 안쪽
//  · 달: Meeus 47장 주요 항만 쓴 간략판(경도 33항, 위도 30항). 각도 오차 0.1~0.3도 안쪽 목표
//  · 항성시: Meeus 12장. 세차·장동은 무시(수 초 이내)
//  · 대기굴절: Sæmundsson 식(표준 기압·기온)

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const wrap360 = (a) => ((a % 360) + 360) % 360;
const wrap180 = (a) => ((a + 180) % 360 + 360) % 360 - 180;
const sinD = (a) => Math.sin(a * RAD);
const cosD = (a) => Math.cos(a * RAD);

/** 경복궁 근정전 위경도. 동경이 +, 북위가 + 라는 뜻 */
export const GYEONGBOKGUNG = { lat: 37.5796, lon: 126.977 };
/** 명소가 천체에 넘기는 자리. northBearingDeg 는 건물 -z 쪽이 가리키는 진방위(도)라는 뜻 (근정전은 남향 정면이라 0) */
export const DEFAULT_PLACE = { ...GYEONGBOKGUNG, northBearingDeg: 0 };
/** 한국시 = UTC+9, 일광절약시간 없음 */
export const KST_OFFSET_H = 9;
/** 2026년 무렵 ΔT(TT−UT) 약 69초. 해는 영향 없고 달은 0.01도쯤이라 상수로 둔다는 뜻 */
const DELTA_T_S = 69;
const AU_KM = 149597870.7;
const EARTH_RADIUS_KM = 6378.14;

// ---------- 시각 변환 ----------

/** 'YYYY-MM-DD' 와 KST 시(소수)를 UTC 밀리초로. 예: kstToUtcMs('2026-12-22', 17.5) */
export function kstToUtcMs(dateStr, hours = 0) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 0, 0, 0) + (hours - KST_OFFSET_H) * 3600000;
}
/** UTC 밀리초를 KST 의 { date: 'YYYY-MM-DD', hours } 로 */
export function utcMsToKst(ms) {
  const k = new Date(ms + KST_OFFSET_H * 3600000);
  const date = `${k.getUTCFullYear()}-${String(k.getUTCMonth() + 1).padStart(2, '0')}-${String(k.getUTCDate()).padStart(2, '0')}`;
  const hours = k.getUTCHours() + k.getUTCMinutes() / 60 + k.getUTCSeconds() / 3600 + k.getUTCMilliseconds() / 3600000;
  return { date, hours };
}
/** 날짜 문자열에 일수를 더한다는 뜻 */
export function addDays(dateStr, n) {
  return utcMsToKst(kstToUtcMs(dateStr, 12) + n * 86400000).date;
}
export const hhmm = (h) => {
  const m = Math.round(wrap360(h * 15) / 15 * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** UTC 밀리초 → 율리우스일(UT) */
export const julianDay = (utcMs) => utcMs / 86400000 + 2440587.5;
/** 율리우스일 → J2000 부터의 율리우스 세기. 천체력은 TT 기준이라 ΔT 를 더한다는 뜻 */
const centuries = (jd) => (jd + DELTA_T_S / 86400 - 2451545) / 36525;

// ---------- 해 ----------

/** 해의 겉보기 황경·적경·적위(도), 거리(AU), 균시차(분) */
export function sunPosition(jd) {
  const T = centuries(jd);
  const L0 = wrap360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
  const M = wrap360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
  const e = 0.016708634 - 0.000042037 * T;
  const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * sinD(M) + (0.019993 - 0.000101 * T) * sinD(2 * M) + 0.000289 * sinD(3 * M);
  const trueLon = L0 + C;
  const nu = M + C;
  const R = (1.000001018 * (1 - e * e)) / (1 + e * cosD(nu));
  const omega = 125.04 - 1934.136 * T;
  const lon = wrap360(trueLon - 0.00569 - 0.00478 * sinD(omega));       // 광행차·장동 보정
  const eps = 23.43929111 - 0.0130041667 * T - 1.64e-7 * T * T + 0.00256 * cosD(omega);
  const ra = wrap360(Math.atan2(cosD(eps) * sinD(lon), cosD(lon)) * DEG);
  const dec = Math.asin(sinD(eps) * sinD(lon)) * DEG;
  // 균시차(분): 평균태양 황경에서 겉보기 적경을 뺀 값. 장동 항은 1초 안쪽이라 뺐다는 뜻
  const eqTime = wrap180(L0 - 0.0057183 - ra) * 4;
  return { lon, ra, dec, distAU: R, eps, eqTimeMin: eqTime };
}

// ---------- 항성시와 지평 좌표 ----------

/** 그리니치 평균 항성시(도) */
export function gmst(jd) {
  const d = jd - 2451545;
  const T = d / 36525;
  return wrap360(280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - (T * T * T) / 38710000);
}
/** 지방 항성시(도). 동경 +. 이 값이 지금 자오선을 지나는 적경이라는 뜻 */
export const lst = (jd, lonDeg) => wrap360(gmst(jd) + lonDeg);

/** 적경·적위 → 고도·방위. 방위는 북 0도에서 동쪽으로(시계 방향) 잰다는 뜻 */
export function toHorizontal(raDeg, decDeg, jd, latDeg, lonDeg) {
  const H = lst(jd, lonDeg) - raDeg;
  const sinAlt = sinD(latDeg) * sinD(decDeg) + cosD(latDeg) * cosD(decDeg) * cosD(H);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt))) * DEG;
  // Meeus 는 남쪽 기준 서쪽으로 재니까 180도를 더해 북 기준으로 바꾼다
  const aSouth = Math.atan2(sinD(H), cosD(H) * sinD(latDeg) - Math.tan(decDeg * RAD) * cosD(latDeg)) * DEG;
  return { alt, az: wrap360(aSouth + 180) };
}

/** 대기굴절(도). 고도(도, 기하학적)에서 겉보기 고도까지 올려 주는 양 */
export function refraction(altDeg) {
  const h = Math.max(altDeg, -1.9);
  const arcmin = 1.02 / Math.tan((h + 10.3 / (h + 5.11)) * RAD);
  const faded = altDeg < -1 ? Math.max(0, 1 + (altDeg + 1) / 0.9) : 1;     // 지평선 한참 아래에서는 0 으로 접는다는 뜻
  return (arcmin / 60) * faded;
}

/** 해: 기하학적 고도·겉보기 고도·방위 */
export function sunAt(utcMs, latDeg = GYEONGBOKGUNG.lat, lonDeg = GYEONGBOKGUNG.lon) {
  const jd = julianDay(utcMs);
  const s = sunPosition(jd);
  const hz = toHorizontal(s.ra, s.dec, jd, latDeg, lonDeg);
  // 시차(0.0024도)는 무시
  return { altGeo: hz.alt, alt: hz.alt + refraction(hz.alt), az: hz.az, ra: s.ra, dec: s.dec, lon: s.lon, distAU: s.distAU };
}

// ---------- 달 ----------

// Meeus 표 47.A 에서 큰 항만. [D, M, M', F, 경도(1e-6도), 거리(1e-3 km)]
const MOON_LR = [
  [0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968],
  [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149],
  [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733],
  [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743],
  [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0],
  [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210],
  [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824],
  [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831],
  [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403],
  [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056],
  [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884],
];
// [D, M, M', F, 위도(1e-6도)]
const MOON_B = [
  [0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237],
  [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198],
  [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324],
  [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211],
  [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794],
  [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475],
  [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335], [0, 0, 3, 1, 1107],
  [4, 0, 0, -1, 1021], [4, 0, -1, 1, 833],
];

/** 달의 겉보기 황경·황위·적경·적위(도)와 거리(km). 지심 좌표라는 뜻 */
export function moonPosition(jd) {
  const T = centuries(jd);
  const Lp = wrap360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
  const D = wrap360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T);
  const M = wrap360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T);
  const Mp = wrap360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T);
  const F = wrap360(93.272095 + 483202.0175233 * T - 0.0036539 * T * T);
  const A1 = wrap360(119.75 + 131.849 * T);
  const A2 = wrap360(53.09 + 479264.29 * T);
  const A3 = wrap360(313.45 + 481266.484 * T);
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const eFactor = (m) => (Math.abs(m) === 1 ? E : Math.abs(m) === 2 ? E * E : 1);
  let sl = 0, sr = 0, sb = 0;
  for (const [d, m, mp, f, l, r] of MOON_LR) {
    const arg = d * D + m * M + mp * Mp + f * F;
    const k = eFactor(m);
    sl += l * k * sinD(arg);
    sr += r * k * cosD(arg);
  }
  for (const [d, m, mp, f, b] of MOON_B) {
    sb += b * eFactor(m) * sinD(d * D + m * M + mp * Mp + f * F);
  }
  sl += 3958 * sinD(A1) + 1962 * sinD(Lp - F) + 318 * sinD(A2);
  sb += -2235 * sinD(Lp) + 382 * sinD(A3) + 175 * sinD(A1 - F) + 175 * sinD(A1 + F) + 127 * sinD(Lp - Mp) - 115 * sinD(Lp + Mp);
  const omega = 125.04 - 1934.136 * T;
  const lon = wrap360(Lp + sl / 1e6 - 0.00478 * sinD(omega));            // 장동 보정(근사)
  const lat = sb / 1e6;
  const dist = 385000.56 + sr / 1000;
  const eps = 23.43929111 - 0.0130041667 * T + 0.00256 * cosD(omega);
  const ra = wrap360(Math.atan2(sinD(lon) * cosD(eps) - Math.tan(lat * RAD) * sinD(eps), cosD(lon)) * DEG);
  const dec = Math.asin(sinD(lat) * cosD(eps) + cosD(lat) * sinD(eps) * sinD(lon)) * DEG;
  return { lon, lat, ra, dec, distKm: dist };
}

/** 달: 지평 좌표(시차·굴절 보정)와 위상 */
export function moonAt(utcMs, latDeg = GYEONGBOKGUNG.lat, lonDeg = GYEONGBOKGUNG.lon) {
  const jd = julianDay(utcMs);
  const m = moonPosition(jd);
  const s = sunPosition(jd);
  const hz = toHorizontal(m.ra, m.dec, jd, latDeg, lonDeg);
  // 지평시차: 달은 가까워서 지심 고도보다 1도 가까이 낮게 보인다는 뜻
  const sinPi = EARTH_RADIUS_KM / m.distKm;
  const altTopo = Math.atan2(sinD(hz.alt) - sinPi, cosD(hz.alt)) * DEG;
  // 위상: 해-달 이각 ψ 와 위상각 i
  const cosPsi = sinD(s.dec) * sinD(m.dec) + cosD(s.dec) * cosD(m.dec) * cosD(s.ra - m.ra);
  const psi = Math.acos(Math.max(-1, Math.min(1, cosPsi))) * DEG;
  const R = s.distAU * AU_KM;
  const phaseAngle = Math.atan2(R * sinD(psi), m.distKm - R * cosPsi) * DEG;
  const illum = (1 + cosD(phaseAngle)) / 2;
  const elong = wrap360(m.lon - s.lon);                                  // 0 삭, 90 상현, 180 망, 270 하현
  return {
    altGeo: hz.alt, altTopo, alt: altTopo + refraction(altTopo), az: hz.az,
    ra: m.ra, dec: m.dec, lon: m.lon, lat: m.lat, distKm: m.distKm,
    elongation: elong, illumination: illum, waxing: elong < 180,
  };
}

/** 가장 가까운 지난 삭(합삭)의 UTC 밀리초. 이각 0도가 되는 때를 뉴턴법으로 찾는다는 뜻 */
export function lastNewMoonMs(utcMs) {
  const el = (ms) => {
    const jd = julianDay(ms);
    return wrap180(moonPosition(jd).lon - sunPosition(jd).lon);
  };
  let t = utcMs - (wrap360(el(utcMs)) / 12.19075) * 86400000;            // 달은 하루 평균 12.19도 앞서 간다
  for (let i = 0; i < 6; i++) t -= (el(t) / 12.19075) * 86400000;
  return t > utcMs ? t - 29.530588 * 86400000 : t;
}
/** 월령(일). 마지막 삭으로부터 지난 날수. 한국천문연구원 음력 날짜와는 정의가 다르다(음력은 삭이 든 날이 1일) */
export const moonAgeDays = (utcMs) => (utcMs - lastNewMoonMs(utcMs)) / 86400000;

// ---------- 출몰·박명 ----------

/** 어떤 고도 함수가 기준 고도를 가로지르는 때를 하루 안에서 모두 찾는다는 뜻 (10분 격자 + 이분법) */
function crossings(altFn, threshold, startMs) {
  const step = 600000;
  const out = [];
  let prevT = startMs, prev = altFn(prevT) - threshold;
  for (let t = startMs + step; t <= startMs + 86400000 + 1; t += step) {
    const cur = altFn(t) - threshold;
    if ((prev < 0) !== (cur < 0)) {
      let lo = prevT, hi = t;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        if ((altFn(mid) - threshold < 0) === (prev < 0)) lo = mid; else hi = mid;
      }
      out.push({ ms: (lo + hi) / 2, rising: cur > prev });
    }
    prevT = t; prev = cur;
  }
  return out;
}
/** 남중 시각: 하루 안에서 고도가 가장 높은 때 (황금분할 탐색) */
function transit(altFn, startMs) {
  let lo = startMs, hi = startMs + 86400000;
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = hi - phi * (hi - lo), b = lo + phi * (hi - lo);
  for (let i = 0; i < 40; i++) {
    if (altFn(a) > altFn(b)) { hi = b; } else { lo = a; }
    a = hi - phi * (hi - lo); b = lo + phi * (hi - lo);
  }
  return (lo + hi) / 2;
}

/**
 * 하루(KST 0시~24시)의 해 출몰·박명. 값은 KST 시(소수) 이고 없으면 null.
 * 일출·일몰은 해 중심이 기하 고도 -0.8333도(굴절 34' + 반지름 16')일 때라는 뜻
 */
export function sunTimes(dateStr, latDeg = GYEONGBOKGUNG.lat, lonDeg = GYEONGBOKGUNG.lon) {
  const start = kstToUtcMs(dateStr, 0);
  const alt = (ms) => sunAt(ms, latDeg, lonDeg).altGeo;
  const toH = (ms) => (ms - start) / 3600000;
  const pick = (h0) => {
    const c = crossings(alt, h0, start);
    return {
      rise: c.find((x) => x.rising) ? toH(c.find((x) => x.rising).ms) : null,
      set: c.find((x) => !x.rising) ? toH(c.find((x) => !x.rising).ms) : null,
    };
  };
  const sun = pick(-0.8333), civil = pick(-6), nautical = pick(-12), astro = pick(-18);
  const noonMs = transit(alt, start);
  return {
    sunrise: sun.rise, sunset: sun.set, transit: toH(noonMs), noonAlt: sunAt(noonMs, latDeg, lonDeg).altGeo,
    civilDawn: civil.rise, civilDusk: civil.set,
    nauticalDawn: nautical.rise, nauticalDusk: nautical.set,
    astroDawn: astro.rise, astroDusk: astro.set,
  };
}
/** 하루의 달 출몰·남중(KST 시). 달은 하루에 한 번 안 뜨는 날도 있어서 null 이 나온다는 뜻 */
export function moonTimes(dateStr, latDeg = GYEONGBOKGUNG.lat, lonDeg = GYEONGBOKGUNG.lon) {
  const start = kstToUtcMs(dateStr, 0);
  const alt = (ms) => moonAt(ms, latDeg, lonDeg).altTopo;
  const toH = (ms) => (ms - start) / 3600000;
  const c = crossings(alt, -0.8333, start);
  const rise = c.find((x) => x.rising), set = c.find((x) => !x.rising);
  // 남중은 달이 지평선 위 정점일 때. 하루 안의 최고 고도 시각이 자정 가장자리면 의미가 없다
  const t = transit(alt, start);
  const edge = t - start < 1800000 || start + 86400000 - t < 1800000;
  return { moonrise: rise ? toH(rise.ms) : null, moonset: set ? toH(set.ms) : null, transit: edge ? null : toH(t) };
}

// ---------- 별 하늘 ----------

/**
 * 밝은 별과 별자리 선 별 33개. [이름, 적경(시), 적위(도), 등급]. J2000 좌표이고 세차(2026년까지 0.36도)는 무시한다는 뜻.
 * 북극성·북두칠성·카시오페이아·오리온은 북극을 도는 방향을 눈으로 알아보라고 넣었다
 */
export const STARS = [
  ['Polaris', 2.5303, 89.2641, 1.98],
  ['Dubhe', 11.0621, 61.7510, 1.79], ['Merak', 11.0307, 56.3824, 2.37], ['Phecda', 11.8972, 53.6948, 2.44],
  ['Megrez', 12.2571, 57.0326, 3.31], ['Alioth', 12.9005, 55.9598, 1.77], ['Mizar', 13.3987, 54.9254, 2.04], ['Alkaid', 13.7923, 49.3133, 1.86],
  ['Schedar', 0.6751, 56.5373, 2.24], ['Caph', 0.1530, 59.1498, 2.27], ['Gamma Cas', 0.9451, 60.7167, 2.47],
  ['Ruchbah', 1.4303, 60.2353, 2.68], ['Segin', 1.9066, 63.6701, 3.37],
  ['Betelgeuse', 5.9195, 7.4071, 0.5], ['Rigel', 5.2423, -8.2016, 0.13], ['Bellatrix', 5.4189, 6.3497, 1.64],
  ['Alnilam', 5.6036, -1.2019, 1.69], ['Alnitak', 5.6793, -1.9426, 1.77], ['Mintaka', 5.5334, -0.2991, 2.23], ['Saiph', 5.7959, -9.6697, 2.06],
  ['Sirius', 6.7525, -16.7161, -1.46], ['Procyon', 7.6550, 5.2250, 0.34], ['Capella', 5.2782, 45.9980, 0.08],
  ['Vega', 18.6156, 38.7837, 0.03], ['Altair', 19.8464, 8.8683, 0.76], ['Deneb', 20.6905, 45.2803, 1.25],
  ['Arcturus', 14.2610, 19.1824, -0.05], ['Spica', 13.4199, -11.1613, 0.97], ['Aldebaran', 4.5987, 16.5093, 0.85],
  ['Regulus', 10.1395, 11.9672, 1.35], ['Antares', 16.4901, -26.4320, 1.06], ['Pollux', 7.7553, 28.0262, 1.14], ['Castor', 7.5767, 31.8883, 1.58],
];
/** 별의 적도 좌표 단위 벡터 [x(춘분점), y, z(북극)] */
export const starVector = (raH, decDeg) => [cosD(decDeg) * cosD(raH * 15), cosD(decDeg) * sinD(raH * 15), sinD(decDeg)];

/**
 * 건물 좌표계 방향(+x 동, +y 위, -z 북, 북쪽이 northBearing 만큼 돌아가 있으면 그만큼 보정)을
 * 적도 좌표(춘분점 방향 x, 북극 z)로 옮기는 3x3 행렬 (행 3개, 행 우선).
 * 별은 적도 좌표에 붙어 있으니, 하늘 방향에 이 행렬을 곱해서 별을 찾으면 시각에 따라 북극을 중심으로 돈다는 뜻
 */
export function skyRotation(utcMs, latDeg = GYEONGBOKGUNG.lat, lonDeg = GYEONGBOKGUNG.lon, northBearingDeg = 0) {
  const phi = latDeg, th = lst(julianDay(utcMs), lonDeg);
  const nb = northBearingDeg * RAD;
  // 건물 좌표 (x,y,z) → 지평 (북 N, 동 E, 위 U). 건물의 -z 가 진북에서 nb 만큼 시계 방향으로 돌아가 있다는 뜻
  const toNEU = (x, y, z) => {
    const n0 = -z, e0 = x;                                     // 건물이 진북 정렬일 때
    return [n0 * Math.cos(nb) - e0 * Math.sin(nb), e0 * Math.cos(nb) + n0 * Math.sin(nb), y];
  };
  const sp = sinD(phi), cp = cosD(phi), sT = sinD(th), cT = cosD(th);
  // 지평(N,E,U) → 시간각 프레임: Xh = (-sinφ, 0, cosφ), Yh = (0,-1,0), Zh = (cosφ, 0, sinφ)
  // 시간각 → 적도: xe = cosθ·Xh + sinθ·Yh, ye = sinθ·Xh − cosθ·Yh, ze = Zh
  const Xh = [-sp, 0, cp], Yh = [0, -1, 0], Zh = [cp, 0, sp];
  const rowE = (r) => (v) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2];
  const xe = (v) => cT * rowE(Xh)(v) + sT * rowE(Yh)(v);
  const ye = (v) => sT * rowE(Xh)(v) - cT * rowE(Yh)(v);
  const ze = rowE(Zh);
  // 행렬 행은 건물 기저벡터를 넣어서 열을 얻은 뒤 전치한다
  const cols = [toNEU(1, 0, 0), toNEU(0, 1, 0), toNEU(0, 0, 1)];
  return [
    cols.map(xe), cols.map(ye), cols.map(ze),
  ];
}

// ---------- 건물 좌표계 방향 ----------

/** 방위(북 0도, 동쪽으로)·고도(도) → 건물 좌표 단위벡터. 근정전 정면은 남향(+z), 동쪽 +x, 북쪽 -z 라는 뜻 */
export function worldDirection(azDeg, altDeg, northBearingDeg = 0, out = [0, 0, 0]) {
  const a = (azDeg - northBearingDeg) * RAD, h = altDeg * RAD;
  out[0] = Math.sin(a) * Math.cos(h);
  out[1] = Math.sin(h);
  out[2] = -Math.cos(a) * Math.cos(h);
  return out;
}

