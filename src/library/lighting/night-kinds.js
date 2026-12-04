// 야경 광원 종류표. 순수 데이터와 순수 함수뿐이라서 three 를 import 하지 않고, 이후 20곳이 같이 쓴다는 뜻 (R26 R31).
// 시계·난수는 안 쓴다(R20). 깜빡임은 시뮬레이션 위상(starPhase)의 정수배 sin 이라서 하루가 접히는 자리에서도 이음매가 없다는 뜻.

/** 색온도(K) → sRGB 0..1. Tanner Helland 근사식이고 1000~12000K 에서만 믿는다는 뜻 */
export function kelvinToSrgb(kelvin) {
  const t = Math.min(12000, Math.max(1000, kelvin)) / 100;
  const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592;
  const g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  const c = (v) => Math.min(1, Math.max(0, v / 255));
  return [c(r), c(g), c(b)];
}

/**
 * 광원 한 줄의 계열: 3500K 이하는 따뜻함, 4500K 이상은 차가움, 그 사이와 색을 직접 준 것(네온 등)은 연출색이라는 뜻.
 * 하네스(C29)가 "색이 다른 광원이 여러 계열로 보이는가"를 이걸로 센다
 */
export function familyOf(entry) {
  const k = entry.kelvin ?? KINDS[entry.kind]?.kelvin;
  if (entry.color || KINDS[entry.kind]?.color) return 'accent';
  if (k === undefined) return null;
  return k <= 3500 ? 'warm' : k >= 4500 ? 'cool' : 'accent';
}

/**
 * 종류표. glow 는 빌보드 번짐(반지름 m, 세기), pool 은 바닥 위 빛 웅덩이(반지름 m, 세기), flicker 는 깜빡임(amp 진폭, k 정수 주파수),
 * lamp 는 진짜 동적 라이트를 써야 하는지(소수만), body 는 발광 몸체 부품이 따로 있는지라는 뜻.
 * 세기는 눈대중으로 맞춘 값이다(광도 측정값이 아님)
 */
export const KINDS = {
  floodWarm: {
    name: '경관 투광등(건물을 멀리서 비추는 좁은 빔)', kelvin: 3000,
    glow: { radius: 1.2, strength: 0.5 }, lamp: true,
  },
  groundUplight: {
    name: '지중 매입등(바닥에 묻혀 벽을 쓸어 올림)', kelvin: 3000,
    glow: { radius: 0.5, strength: 0.6 }, pool: { radius: 2.8, strength: 0.3 },
  },
  lanternCheongsa: {
    name: '청사초롱(손에 든 등롱)', kelvin: 2300,
    glow: { radius: 0.95, strength: 1.0 }, pool: { radius: 3.6, strength: 0.3 }, flicker: { amp: 0.09, k: 23 }, body: true,
  },
  torch: {
    name: '횃불·정료(마당 화톳불)', kelvin: 1800,
    glow: { radius: 2.6, strength: 1.5 }, pool: { radius: 6, strength: 0.6 }, flicker: { amp: 0.32, k: 37 }, lamp: true,
  },
  stoneLantern: {
    name: '석등(돌 등 안의 불)', kelvin: 2200,
    glow: { radius: 1.8, strength: 1.1 }, pool: { radius: 4, strength: 0.38 }, flicker: { amp: 0.14, k: 29 },
  },
  hangingLantern: {
    name: '처마 등롱', kelvin: 2400,
    glow: { radius: 1.5, strength: 1.1 }, pool: { radius: 3, strength: 0.3 }, flicker: { amp: 0.07, k: 17 },
  },
  windowWarm: {
    name: '창불빛(백열·전구색)', kelvin: 2700,
    glow: { radius: 1.6, strength: 0.8 },
  },
  lampSodium: {
    name: '나트륨 가로등', kelvin: 2100,
    glow: { radius: 2.2, strength: 1.0 }, pool: { radius: 7, strength: 0.4 },
  },
  lampLed: {
    name: 'LED 가로등', kelvin: 5600,
    glow: { radius: 2.0, strength: 1.0 }, pool: { radius: 7, strength: 0.4 }, lamp: true,
  },
  windowCool: {
    name: '사무실 창불빛(형광·LED)', kelvin: 5200,
    glow: { radius: 1.6, strength: 0.8 },
  },
  neonSign: {
    name: '네온·LED 간판', color: [1.0, 0.18, 0.55],
    glow: { radius: 2.4, strength: 1.3 }, flicker: { amp: 0.06, k: 11 },
  },
  carHead: {
    name: '차량 전조등', kelvin: 5000,
    glow: { radius: 1.4, strength: 0.9 },
  },
  carTail: {
    name: '차량 후미등', color: [1.0, 0.1, 0.06],
    glow: { radius: 1.2, strength: 0.7 },
  },
  boatLamp: {
    name: '배 불빛(집어등·항해등)', kelvin: 4200,
    glow: { radius: 2.6, strength: 1.2 }, flicker: { amp: 0.05, k: 7 },
  },
  cityWindowsWarm: {
    name: '원경 마을·도시 창불빛(따뜻한 쪽)', kelvin: 2800,
    glow: { radius: 9, strength: 1.5 }, far: true,
  },
  cityWindowsCool: {
    name: '원경 도시 창불빛·LED(차가운 쪽)', kelvin: 5400,
    glow: { radius: 10, strength: 1.6 }, far: true,
  },
  // ---- N서울타워가 추가한 종류 (순수 데이터, 세기는 눈대중) ----
  towerLed: {
    name: '탑신 경관조명 LED 번짐(색은 선언이 미세먼지 4색 중 하나로 준다)', color: [0.1, 0.4, 1.0],
    glow: { radius: 38, strength: 0.28 },
  },
  lampPlaza: {
    name: '광장 기둥 가로등(중간 흰색 LED, 바닥에 넓고 옅게 번짐)', kelvin: 4500,
    glow: { radius: 0.9, strength: 1.0 }, pool: { radius: 12, strength: 0.5 },
  },
  lobbyGlow: {
    name: '유리 로비 창불빛(전구색, 앞 바닥으로 번짐)', kelvin: 3200,
    glow: { radius: 1.6, strength: 0.8 }, pool: { radius: 20, strength: 0.28 },
  },
  aviationRed: {
    name: '항공장애등(야간 적색 점멸, 맥동으로 흉내)', color: [1.0, 0.08, 0.05],
    glow: { radius: 2.4, strength: 1.7 }, flicker: { amp: 0.95, k: 6 },
  },
  cityNeonPink: {
    name: '원경 번화가 간판(분홍 네온)', color: [1.0, 0.2, 0.6],
    glow: { radius: 10, strength: 1.5 }, far: true,
  },
  cityNeonTeal: {
    name: '원경 번화가 간판(청록 LED)', color: [0.1, 0.9, 0.85],
    glow: { radius: 10, strength: 1.5 }, far: true,
  },
  cityCarHead: {
    name: '원경 도로 차량 전조등 줄(흰색)', kelvin: 5200,
    glow: { radius: 7, strength: 1.2 }, far: true,
  },
  cityCarTail: {
    name: '원경 도로 차량 후미등 줄(적색)', color: [1.0, 0.1, 0.06],
    glow: { radius: 7, strength: 1.1 }, far: true,
  },
  citySkyGlow: {
    name: '도시 불빛이 하늘에 번진 띠', color: [1.0, 0.62, 0.38],
    glow: { radius: 420, strength: 0.3 }, far: true,
  },
};

/** 한 종류의 sRGB 색(항목이 color·kelvin 을 따로 주면 그걸 먼저 쓴다는 뜻) */
export function lightColor(entry) {
  if (entry.color) return entry.color;
  const k = KINDS[entry.kind];
  if (k?.color && entry.kelvin === undefined) return k.color;
  return kelvinToSrgb(entry.kelvin ?? k.kelvin);
}

/**
 * 깜빡임 배율을 JS 로 계산한다(셰이더와 같은 식). phase 는 시뮬레이션 위상, seed 는 0..1 불빛마다 다른 시작점이라는 뜻.
 * k 가 정수라서 phase 가 한 주기(40π)를 돌아도 값이 이어진다
 */
export function flickerAt(spec, phase, seed = 0) {
  if (!spec) return 1;
  const a = Math.sin(phase * spec.k + seed * 6.2831853);
  const b = Math.sin(phase * (spec.k * 2 + 1) + seed * 17.3);
  return 1 + spec.amp * (0.62 * a + 0.38 * b);
}
