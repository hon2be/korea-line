// 20곳 명소 목록. build 가 있는 곳만 들어갈 수 있고, 나머지는 '제작 예정'이라는 뜻
// time 은 시간대 곡선 위치 (0 황금빛 오후 → 0.46 해 질 녘 → 0.78 황혼 → 1 푸른 시간)
import * as geunjeongjeon from './geunjeongjeon.js';

const planned = (id, name, place, time = 0.08) => ({ id, name, place, time, build: null });

export const STAGES = [
  { id: 'geunjeongjeon', name: '경복궁 근정전', place: '서울 종로구', time: 0.06, build: geunjeongjeon.build },
  planned('nseoul-tower', 'N서울타워', '서울 용산구 남산'),
  planned('suwon-hwaseong', '수원 화성', '경기 수원시'),
  planned('namiseom', '남이섬 메타세쿼이아길', '강원 춘천시'),
  planned('ulsanbawi', '설악산 울산바위', '강원 속초시'),
  planned('jeongdongjin', '정동진 해변', '강원 강릉시'),
  planned('hahoe', '안동 하회마을', '경북 안동시'),
  planned('buseoksa', '영주 부석사', '경북 영주시'),
  planned('bulguksa', '경주 불국사', '경북 경주시'),
  planned('cheomseongdae', '경주 첨성대', '경북 경주시'),
  planned('wolji', '경주 동궁과 월지', '경북 경주시', 0.62),
  planned('boseong-tea', '보성 녹차밭', '전남 보성군'),
  planned('suncheonman', '순천만 갈대밭', '전남 순천시', 0.3),
  planned('jeonju-hanok', '전주 한옥마을', '전북 전주시'),
  planned('juknokwon', '담양 죽녹원', '전남 담양군'),
  planned('haeundae-gwangan', '해운대와 광안대교', '부산', 0.55),
  planned('gamcheon', '감천문화마을', '부산 사하구'),
  planned('seongsan', '제주 성산일출봉', '제주 서귀포시', 0.02),
  planned('hallasan', '제주 한라산 백록담', '제주', 0.04),
  planned('dokdo', '독도', '경북 울릉군', 0.1),
];

export const stageReady = (i) => !!STAGES[i]?.build;
