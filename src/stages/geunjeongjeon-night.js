// 근정전의 밤 광원 선언 (R31). 순수 데이터라서 three 를 import 하지 않고, 하네스(C29)가 node 로 바로 읽는다는 뜻.
// 항목마다 evidence 는 근거, grade 는 확인·추정이다. 근거는 build-log/research/01-night.md 에 있고
// 못 찾은 것(근정전 마당의 정료대·횃불, 창호 안 불빛, 근정문 조명)은 일부러 넣지 않았다는 뜻.
import { Rng } from '../core/rng.js';

// 월대 높이(geunjeongjeon.js 의 TIER 와 같은 값)와 월대 앞단 z. 바뀌면 같이 고친다는 뜻
const TIER = 1.36;

// 지중등 자리: 하월대 앞 땅 위 한 줄과 상월대 앞 하월대 바닥 한 줄. 계단 앞은 비운다는 뜻
function uplights() {
  const pts = [];
  for (let x = -22.5; x <= 22.6; x += 4.5) if (Math.abs(x) > 5) pts.push({ x, y: 0.12, z: 33.6, groundY: 0, noPool: false });
  for (let x = -18; x <= 18.1; x += 4.5) if (Math.abs(x) > 5.2) pts.push({ x, y: TIER + 0.12, z: 27.3, groundY: TIER });
  return pts;
}

// 초롱 든 관람객: 조정(마당) 박석 위 몇 무리가 어도 양옆에서 근정전 쪽을 향한다는 뜻. 품계석(x ±8.5)은 피한다
function bearers() {
  const rng = new Rng(31);
  const groups = [[-5.6, 49], [5.4, 56], [-13.5, 60], [12.8, 64], [-6.2, 63], [-14.5, 50], [15, 53], [6, 67]];
  const pts = [];
  for (const [gx, gz] of groups) {
    const n = rng.int(2, 3);
    for (let i = 0; i < n; i++) {
      pts.push({ x: gx + rng.range(-1.1, 1.1), y: 0, z: gz + rng.range(-1.4, 1.4), yaw: Math.PI + rng.range(-0.5, 0.5), seed: rng.next() });
    }
  }
  return pts;
}

// 먼 불빛: 방위 az(도, 북 0 동 90)와 거리 d(m)의 부채꼴에 모아 뿌린다. 높이는 지형 위 + 건물 높이라는 뜻
function farCluster(rng, heightAt, { az0, az1, d0, d1, n, hMin, hMax, spread = 1 }) {
  const out = [];
  const centers = Array.from({ length: Math.max(2, Math.round(n / 14)) }, () => [rng.range(az0, az1), rng.range(d0, d1)]);
  // 눈높이 4m 로 마당 끝(z=90)에서 봤을 때 앞 지형에 가려지는 자리는 버린다는 뜻(숨은 불빛은 그려 봐야 낭비)
  const seen = (x, y, z) => {
    for (let t = 0.04; t < 0.98; t += 0.04) {
      const px = x * t, pz = 90 + (z - 90) * t;
      if (4 + (y - 4) * t < heightAt(px, pz) + 1.5) return false;
    }
    return true;
  };
  for (let tries = 0; out.length < n && tries < n * 8; tries++) {
    const [ca, cd] = centers[rng.int(0, centers.length - 1)];
    const az = (ca + rng.range(-3.2, 3.2) * spread) * (Math.PI / 180);
    const d = Math.max(d0 * 0.8, cd + rng.range(-160, 160) * spread);
    const x = Math.sin(az) * d, z = -Math.cos(az) * d;
    const y = heightAt(x, z) + rng.range(hMin, hMax);
    const s = rng.range(0.55, 1.5), seed = rng.next();
    if (seen(x, y, z)) out.push({ x, y, z, s, seed });
  }
  return out;
}
const SECTORS = [
  { az0: 38, az1: 98, d0: 900, d1: 2600, n: 1, hMin: 3, hMax: 22 },       // 삼청동·북촌·성북동 쪽(동북~동)
  { az0: 250, az1: 312, d0: 1100, d1: 2700, n: 1, hMin: 3, hMax: 22 },    // 서촌·부암동 쪽(서~서북)
  { az0: 150, az1: 215, d0: 1400, d1: 3400, n: 1, hMin: 8, hMax: 60 },    // 광화문·도심 쪽(남)
];
const farPoints = (seed, total, ratio) => ({ heightAt }) => {
  const rng = new Rng(seed);
  return SECTORS.flatMap((s, i) => farCluster(rng, heightAt, { ...s, n: Math.round(total * ratio[i]) }));
};

export const NIGHT_LIGHTS = [
  {
    id: 'flood', kind: 'floodWarm', grade: '확인', count: 4, glow: false,
    evidence: '경복궁 경관조명을 3000K 전구색 LED 투광등(좁은 6° 빔)으로 근정전·경회루에 멀리서 비춤. 처마·기둥·단청을 강조하는 간접광 (ERCO 보도자료 2021-04-22, https://press.erco.com/en/press-release/projects/light-for-the-palace-of-radiant-happiness-erco-outdoor-luminaires-in-the-gyeongbokgung-palace-seoul). 근정전 조명 사진 캡션·기사로도 확인 (서울신문 2018-09-07, https://seoul.co.kr/news/plan/photo-documentary/2018/09/07/20180907019008)',
    // 앞 둘은 건물 전면 투광, 셋째는 처마 아래 올려 비춤, 넷째는 월대 앞면 쓸어 올림. 멀리서 비추니까 마당 쪽에 놓았고 세기(cd)는 눈대중이다
    spots: [
      { position: [-17, 1.6, 42], target: [-3, 14, 8], intensity: 2500, angle: 0.4, penumbra: 1, distance: 110 },
      { position: [17, 1.6, 42], target: [3, 14, 8], intensity: 2500, angle: 0.4, penumbra: 1, distance: 110 },
      { position: [0, 1.4, 41], target: [0, 18, 6], intensity: 1500, angle: 0.5, penumbra: 0.9, distance: 100 },
      { position: [0, 0.4, 56], target: [0, 1.8, 32], intensity: 400, angle: 0.4, penumbra: 0.9, distance: 80 },
    ],
  },
  {
    id: 'uplight', kind: 'groundUplight', grade: '확인', count: 20, points: uplights,
    evidence: '같은 사업에서 정사각 지중 매입등(Tesis)으로 벽을 쓸어 올리는 조명을 씀 (ERCO 보도자료 2021-04-22, https://press.erco.com/en/press-release/projects/light-for-the-palace-of-radiant-happiness-erco-outdoor-luminaires-in-the-gyeongbokgung-palace-seoul). 월대 앞에 한 줄로 놓았다는 위치는 추정',
  },
  {
    id: 'cheongsa', kind: 'lanternCheongsa', grade: '확인', count: 20, points: bearers,
    evidence: '야간해설탐방·별빛야행 관람객이 청사초롱을 들고 근정전 앞을 걸음, 행사 마무리도 근정전 (서울신문 2018-09-07; 서울시 미디어허브 https://mediahub.seoul.go.kr/archives/1158214). 초롱 속 불빛은 전구색(2300K)으로 둔 것이 추정(LED 촛불 여부 미확인)이고 무리의 자리는 연출',
  },
  {
    id: 'city-warm', kind: 'cityWindowsWarm', grade: '추정', count: 260, far: true, points: farPoints(5, 260, [0.42, 0.36, 0.22]),
    evidence: '근정전 동·서·남쪽에 삼청동·북촌, 서촌·부암동, 광화문 도심이 있다는 위치는 지도로 확인. 창불빛의 수와 색은 일반적인 주거지 야경을 따른 추정이고 사진 대조는 못 했다',
  },
  {
    id: 'city-cool', kind: 'cityWindowsCool', grade: '추정', count: 180, far: true, points: farPoints(9, 180, [0.18, 0.2, 0.62]),
    evidence: '남쪽 광화문·세종대로 일대 업무 빌딩의 형광·LED 창불빛과 도시 조명(차가운 흰빛). 위치는 지도로 확인했고 불빛 색온도와 밀도는 추정',
  },
  {
    id: 'city-glow', kind: 'citySkyGlow', grade: '추정', count: 4, far: true,
    points: ({ heightAt }) => [[170, 3600], [205, 3300], [70, 3300], [275, 3300]].map(([az, d]) => {
      const a = (az * Math.PI) / 180, x = Math.sin(a) * d, z = -Math.cos(a) * d;
      return { x, y: heightAt(x, z) + 45, z, s: 1, seed: 0.3 };
    }),
    evidence: '도심에서 올라온 불빛이 낮은 구름·먼지에 번져 지평선이 주황으로 밝아 보이는 일반 현상. 방향은 남(도심)과 동·서 마을 쪽으로 둔 추정이고 이 장소에서 측정한 값은 없다',
  },
];
