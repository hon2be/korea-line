// N서울타워의 밤 광원 선언 (R31). 순수 데이터라서 하네스(C29)가 node 로 바로 읽는다는 뜻.
// 항목마다 evidence 는 근거, grade 는 확인·추정이다. 근거는 build-log/research/02-materials.md §8 과 build-log/parts/27-nseoul-night.md.
// 영상 투사(미디어 파사드)는 행사성이라 일부러 안 넣었다(사용자 2026-12-05). 팔각정·광장 경관등은 근거를 못 찾아 안 넣었다.
// 좌표: 타워 자리가 원점, 광장 바닥 y=0, 북쪽 +z, 서쪽 +x. 점 목록 함수는 ctx 로 지형 도우미를 받는다는 뜻
import { Rng } from '../core/rng.js';
import { pmColor, DEFAULT_PM25 } from '../render/tower-led.js';

// 탑신 LED 색은 미세먼지 4색 중 하나. 지금은 stub(좋음 = 파랑)이라는 뜻
const LED_RGB = pmColor(DEFAULT_PM25).rgb;

/** 원경 건물 창 색 분포(선형 RGB, 비율). 따뜻한 전구색이 절반, 차가운 LED 사무실, 연한 초록 형광, 분홍·청록 간판이 조금이라는 뜻(추정) */
export const CITY_WINDOW_HUES = [
  { color: [1.0, 0.62, 0.3], w: 0.27 },    // 전구색(주거)
  { color: [0.45, 0.72, 1.0], w: 0.27 },   // 차가운 LED 사무실
  { color: [1.0, 0.9, 0.7], w: 0.06 },     // 흰 형광
  { color: [0.35, 1.0, 0.6], w: 0.1 },     // 연두 형광
  { color: [1.0, 0.18, 0.5], w: 0.15 },    // 분홍 간판
  { color: [0.1, 0.9, 1.0], w: 0.15 },     // 청록 간판
];

// 마스트 꼭대기 높이(tower-broadcast.js DIMS 와 같은 값)와 KBS 송신탑 높이
const MAST_TOP = 236.7;
const KBS_TOP = 113;

// 광장 가로등 불빛: 기둥은 소품 담당(nseoul-props.js)이 세우고 머리 자리를 ctx.lampHeads 로 넘긴다는 뜻. 기둥이 없으면 불도 없다
const plazaLamps = (ctx) => (ctx.lampHeads ?? []).map((h, i) => ({ x: h.x, y: h.y, z: h.z, groundY: 0, s: 0.8, seed: (i * 0.37) % 1 }));

// 로비 유리 둘레 창불빛: 지름 30m 원형 로비(추정)를 따라 12곳이라는 뜻
const lobbyWindows = (y) => () => Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  return { x: Math.sin(a) * 15.2, y, z: Math.cos(a) * 15.2, s: 0.8, seed: (i * 0.31) % 1, noPool: y > 5 };
});

// 도시 원경: 번화가 방위(진북 기준 도)·거리(m)·반경(m). nseoul-skyline.js 의 DISTRICTS 를 줄여 옮긴 값이고 눈대중이라는 뜻
const DOWNTOWN = [
  { az: 340, d: 2200, r: 1500, h: 90 },   // 시청·종로
  { az: 289, d: 1400, r: 800, h: 60 },    // 서울역·남대문
  { az: 221, d: 3200, r: 1300, h: 80 },   // 용산
  { az: 55, d: 3000, r: 1800, h: 70 },    // 동대문·성동
  { az: 232, d: 5600, r: 1500, h: 110 },  // 마포·여의도
  { az: 149, d: 6600, r: 1300, h: 120 },  // 강남
  { az: 113, d: 10000, r: 1800, h: 120 }, // 잠실
  { az: 160, d: 2000, r: 800, h: 40 },    // 이태원·한남
];

/** 번화가 둘레에 불빛을 뿌린다. rng 시드가 같으면 같은 자리라는 뜻. 강 위·산 위·너무 가까운 자리는 버린다 */
function downtown(seed, n, { hMin = 4, hScale = 1, near = 450 } = {}) {
  return (ctx) => {
    const rng = new Rng(seed);
    const out = [];
    for (let tries = 0; out.length < n && tries < n * 12; tries++) {
      const z0 = DOWNTOWN[rng.int(0, DOWNTOWN.length - 1)];
      const [cx, cz] = ctx.atBearing(z0.az, z0.d);
      const rr = z0.r * Math.sqrt(rng.next()), th = rng.range(0, Math.PI * 2);
      const x = cx + Math.cos(th) * rr, z = cz + Math.sin(th) * rr;
      if (Math.hypot(x, z) < near || ctx.riverDist(x, z) < ctx.riverHalf + 140 || ctx.moundH(x, z) > 55) continue;
      out.push({ x, y: ctx.heightAt(x, z) + hMin + rng.next() ** 1.6 * z0.h * hScale, z, s: rng.range(0.6, 1.5), seed: rng.next() });
    }
    return out;
  };
}

/** 한강 양쪽 강변도로(강변북로·올림픽대로 쪽, 추정) 차량 줄: 한쪽은 전조등(흰색), 반대 차로는 후미등(적색) */
function riverRoad(side, lane, seed) {
  return (ctx) => {
    const rng = new Rng(seed);
    const out = [];
    for (let x = -7000; x <= 6200; x += rng.range(70, 130)) {
      const off = side * (ctx.riverHalf + 70) + lane * 12;
      const z = ctx.riverCenterAt(x) + off;
      if (Math.hypot(x, z) < 600 || ctx.moundH(x, z) > 40) continue;
      out.push({ x, y: ctx.heightAt(x, z) + 2.5, z, s: rng.range(0.7, 1.3), seed: rng.next() });
    }
    return out;
  };
}

export const NIGHT_LIGHTS = [
  {
    id: 'shaft-led', kind: 'towerLed', grade: '확인', count: 1, color: LED_RGB, glow: false,
    evidence: '탑신 경관조명을 초미세먼지 4단계 색(좋음 0~15㎍/㎥ 파랑 · 보통 16~50 초록 · 나쁨 51~100 노랑 · 매우나쁨 101 이상 빨강)으로 하루 2회(18시·21시) 갱신해 표출 (서울시 보도자료 2023-11-29, https://news.seoul.go.kr/env/archives/556301). 점등은 일몰 후~23시(동절기 22시) (서울시 미디어허브 2012-05, https://mediahub.seoul.go.kr/archives/169822). 탑신 면 발광과 둘레 빛무리는 번짐 사각형이 아니라 tower-led.js 가 직접 그린다(그래서 glow:false 로 선언만 한다). 투광기 위치·개수·밝기와 색 범위는 못 찾았고(미확인) 기본 색은 stub(좋음 = 파랑)',
  },
  {
    id: 'mast-aviation', kind: 'aviationRed', grade: '추정', count: 2,
    points: [{ x: 0, y: MAST_TOP - 1, z: 0, noPool: true, seed: 0.1 }, { x: 0, y: 196, z: 0, noPool: true, seed: 0.6 }],
    evidence: '국토교통부 기준: 높이 60m 이상 철탑 등 골조 구조물에는 항공장애 표시등을 달고, 야간에만 쓰는 것은 적색 (국토교통부 항공장애 표시등 안내, https://www.molit.go.kr/USR/policyTarget/dtl.jsp?idx=569). 236.7m 마스트에 달렸다는 것과 달린 높이·개수·색(150m 이상은 고광도 백색일 수도 있음)은 사진으로 못 확인한 추정이고, 점멸은 사인 맥동으로 흉내냈다',
  },
  {
    id: 'kbs-aviation', kind: 'aviationRed', grade: '추정', count: 2,
    points: (ctx) => { const [kx, kz] = ctx.atBearing(263, 75); return [{ x: kx, y: KBS_TOP, z: kz, noPool: true, seed: 0.35 }, { x: kx, y: 58, z: kz, noPool: true, seed: 0.8 }]; },
    evidence: '같은 국토교통부 기준(철탑 60m 이상 항공장애 표시등, 야간 적색)을 높이 113m 인 KBS 남산 송신탑(SkyscraperPage https://skyscraperpage.com/b151411)에 적용한 추정이다. 실제 설치 높이·개수는 못 확인했다',
  },
  {
    id: 'lobby-windows', kind: 'lobbyGlow', grade: '추정', count: 12, points: lobbyWindows(4.2),
    evidence: '타워 밑동을 두르는 청록 유리 원형 로비와 그 뒤 계단식 플라자 건물은 로드뷰에서 확인(2014-03, refs/roadview/02-nseoul-plaza-A-pan180.png). 밤에 창이 켜진다는 것, 전구색인지, 그 빛이 앞 바닥으로 번진다는 것은 근거가 없는 추정이다',
  },
  {
    id: 'lobby-cool', kind: 'windowCool', grade: '추정', count: 12, points: lobbyWindows(8.5),
    evidence: '로비 위층·플라자 본관 띠창의 사무실·매장 불빛을 차가운 흰빛으로 둔 추정이다(플라자는 식당·카페·매표·전시 용도, 서울시 2015 개장 보도). 창의 위치와 색은 근거가 없다',
  },
  {
    id: 'plaza-lamps', kind: 'lampPlaza', grade: '추정', count: 4, points: plazaLamps,
    evidence: '2014 로드뷰(refs/roadview/02-nseoul-plaza-A-pan000.png)에 광장 가장자리 가는 기둥 가로등이 둘 보이고 둘은 소품 담당이 더 놓은 추정 자리다. 머리 모양·높이·색온도(중간 흰색 4500K)는 근거가 없고 광장에 이것 말고 다른 조명이 있는지도 못 찾았다(그래서 광장 한가운데는 어둡다)',
  },
  {
    id: 'city-warm', kind: 'cityWindowsWarm', grade: '추정', count: 240, far: true, points: downtown(11, 240),
    evidence: '시청·종로·용산·동대문·마포·강남 방향의 번화가·주거지 위치는 지도 계산(research/02-materials.md §10). 창불빛의 수와 따뜻한 색은 일반적인 도시 야경을 따른 추정이고 사진 대조는 못 했다',
  },
  {
    id: 'city-cool', kind: 'cityWindowsCool', grade: '추정', count: 200, far: true, points: downtown(13, 200, { hScale: 1.2 }),
    evidence: '업무지구(시청·강남·여의도)의 형광·LED 사무실 불빛을 차가운 흰빛으로 둔 추정이다. 위치는 지도, 색온도와 밀도는 근거가 없다',
  },
  {
    id: 'city-neon-pink', kind: 'cityNeonPink', grade: '추정', count: 50, far: true, points: downtown(17, 50, { hMin: 6, hScale: 0.25 }),
    evidence: '번화가 간판 네온의 분홍·청록은 야경 연출색이다. 어디에 얼마나 있는지는 근거가 없고, 다채로운 야경을 원한 사용자 요구(2026-12-05)를 따른 추정이다',
  },
  {
    id: 'city-neon-teal', kind: 'cityNeonTeal', grade: '추정', count: 50, far: true, points: downtown(19, 50, { hMin: 6, hScale: 0.25 }),
    evidence: '위 분홍 간판과 같은 이유의 청록 LED 간판 추정이다',
  },
  {
    id: 'river-head', kind: 'cityCarHead', grade: '추정', count: 134, far: true, points: riverRoad(1, 0, 23),
    evidence: '한강 남·북 강변도로가 강 양쪽으로 이어진다는 것은 지도로 알지만(강 중심선은 nseoul-terrain.js riverCenterAt), 도로 위치·차량 수는 근거가 없는 추정이다. 전조등은 흰빛',
  },
  {
    id: 'river-tail', kind: 'cityCarTail', grade: '추정', count: 132, far: true, points: riverRoad(-1, 0, 29),
    evidence: '위 도로의 반대 차로 후미등(적색) 줄이다. 위치·차량 수는 근거가 없는 추정이다',
  },
  {
    id: 'city-glow', kind: 'citySkyGlow', grade: '추정', count: 4, far: true,
    points: (ctx) => [[150, 5200], [225, 4200], [340, 3000], [60, 4200]].map(([az, d]) => {
      const [x, z] = ctx.atBearing(az, d);
      return { x, y: ctx.heightAt(x, z) + 70, z, s: 1, seed: 0.3 };
    }),
    evidence: '도심 불빛이 낮은 구름·먼지에 번져 지평선이 주황으로 밝아 보이는 일반 현상. 방향은 번화가 쪽으로 둔 추정이고 이 장소에서 측정한 값은 없다',
  },
];
