// 20곳 명소 목록. done 이 true 인 곳만 만든 명소이고, 나머지는 임시 장면으로 열린다는 뜻
// time 은 시간대 곡선 위치 (0 황금빛 오후 → 0.46 해 질 녘 → 0.78 황혼 → 1 푸른 시간)
import * as geunjeongjeon from './geunjeongjeon.js';
import * as nseoultower from './nseoul-tower.js';
import { buildPlaceholder } from './placeholder.js';

// 임시 장면은 자기 자신(meta)과 번호를 넘겨서 짓는다는 뜻
// water 가 있으면 물 시뮬레이션이 올라간다는 뜻 (종류 pond · river · sea 와 놓을 자리)
const planned = (id, name, place, time = 0.08, order = 0, water = null) => {
  const stage = { id, name, place, time, done: false, water };
  stage.build = (ctx) => buildPlaceholder(ctx, stage, order);
  return stage;
};

// 바다는 카메라 쪽(+z)에 펼치고 해변이 돌비석 앞 10m 에 오도록 물그릇을 180도 돌려 놓는다는 뜻
const SEA_Z = 276, SEA_TURN = Math.PI;

const defs = [
  { id: 'geunjeongjeon', name: '경복궁 근정전', place: '서울 종로구', time: 0.06, done: true, build: geunjeongjeon.build },
  // 뼈대만 있고 타워·팔각정·플라자는 아직이라 done 은 false. sky 는 천체 자리, haze 는 박무층 설정이라는 뜻
  { id: 'nseoul-tower', name: 'N서울타워', place: '서울 용산구 남산', time: 0.46, done: false, water: null, build: nseoultower.build, sky: nseoultower.SKY, haze: nseoultower.HAZE },
  ['suwon-hwaseong', '수원 화성', '경기 수원시'],
  ['namiseom', '남이섬 메타세쿼이아길', '강원 춘천시'],
  ['ulsanbawi', '설악산 울산바위', '강원 속초시'],
  ['jeongdongjin', '정동진 해변', '강원 강릉시', 0.08, { kind: 'sea', z: SEA_Z, angle: SEA_TURN, amp: 0.8, period: 7 }],
  ['hahoe', '안동 하회마을', '경북 안동시', 0.08, { kind: 'river', z: 20, width: 24, meander: 6, flow: [1.5, 0] }],
  ['buseoksa', '영주 부석사', '경북 영주시'],
  ['bulguksa', '경주 불국사', '경북 경주시'],
  ['cheomseongdae', '경주 첨성대', '경북 경주시'],
  ['wolji', '경주 동궁과 월지', '경북 경주시', 0.62, { kind: 'pond', z: 30 }],
  ['boseong-tea', '보성 녹차밭', '전남 보성군'],
  ['suncheonman', '순천만 갈대밭', '전남 순천시', 0.3, { kind: 'river', z: 16, width: 14, meander: 8, flow: [0.8, 0], rocks: [] }],
  ['jeonju-hanok', '전주 한옥마을', '전북 전주시'],
  ['juknokwon', '담양 죽녹원', '전남 담양군'],
  ['haeundae-gwangan', '해운대와 광안대교', '부산', 0.55, { kind: 'sea', z: SEA_Z, angle: SEA_TURN, amp: 0.6, period: 6 }],
  ['gamcheon', '감천문화마을', '부산 사하구'],
  ['seongsan', '제주 성산일출봉', '제주 서귀포시', 0.02, { kind: 'sea', z: SEA_Z, angle: SEA_TURN, amp: 0.9, period: 8 }],
  ['hallasan', '제주 한라산 백록담', '제주', 0.04],
  ['dokdo', '독도', '경북 울릉군', 0.1, { kind: 'sea', z: SEA_Z, angle: SEA_TURN, amp: 1.1, period: 9 }],
];

export const STAGES = defs.map((d, i) => (Array.isArray(d) ? planned(d[0], d[1], d[2], d[3], i, d[4]) : d));

/** 눈금으로 들어갈 수 있는 곳은 20곳 전부라는 뜻 */
export const stageReady = (i) => !!STAGES[i]?.build;
/** 실제로 만든 명소인지. 감독 모드는 이런 곳만 돈다는 뜻 */
export const stageDone = (i) => !!STAGES[i]?.done;
