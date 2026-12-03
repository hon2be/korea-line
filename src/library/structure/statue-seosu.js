// 서수상(월대 난간 위 석조 법수) 부품. 모양은 블렌더 모델(tools/blender/seosu.py → assets/models)이라는 뜻.
// 종류 셋(해치·말·이리)을 난간 방향별로 섞어 놓는다. 모델이 안 읽혔으면 null 을 돌려주고,
// 부르는 쪽이 옛 코드 모델(parts-detail 의 seosuDetailGeo)로 돌아간다
import { seosuGranite } from '../material/seosu-granite.js';

// 가까울수록 상세. 거리는 청크 가운데 기준이고, 마지막 단계만 그림자를 드리운다(lodChunks 규칙)는 뜻
export const SEOSU_LOD = { mid: 26, far: 75 };

/**
 * 서수 종류별 LOD 목록과 재질을 돌려준다. kinds[종류] 는 lodChunks 가 바로 받는 [{ geo, dist }].
 * 모델은 받침 바닥이 원점이라 받침 바닥이 엄지기둥 윗면에 앉고, 키는 약 0.66m 라서 배치 스케일은 1 이라는 뜻
 */
export function seosuModelLods(textures) {
  const g = textures.models?.seosu;
  if (!g) return null;
  const lv = (set) => [{ geo: set.detail, dist: 0 }, { geo: set.mid, dist: SEOSU_LOD.mid }, { geo: set.far, dist: SEOSU_LOD.far }];
  return {
    levels: lv(g),
    kinds: { haechi: lv(g), horse: lv(g.horse ?? g), wolf: lv(g.wolf ?? g) },   // 말·이리 모델이 안 읽히면 해치로 대신한다는 뜻
    material: seosuGranite(textures, { tint: [0.9, 0.86, 0.82] }),
    scale: 1,
    sink: 0.01,
  };
}

/**
 * 난간 한 변의 k 번째 엄지기둥에 올릴 서수 종류. side 는 바깥 방향 'S' 남 · 'N' 북 · 'E' 동 · 'W' 서.
 * 경복궁영건일기(1867.10.9) 서수 목록: 남 해치·말·들개·주작, 동 토끼·용(협: 낙타·교룡), 서 닭·호랑이(협: 원숭이·이리), 북 쥐·거북.
 * 모델은 해치·말·이리 셋뿐이라 남쪽은 해치와 말, 서쪽은 이리 위주, 동쪽은 말(낙타 대신)과 해치(용 대신), 북쪽은 해치로 섞는다는 뜻.
 * 기록의 층·칸별 정확한 순서는 재현하지 않은 근사다
 */
export function seosuKind(side, k) {
  const cycle = { S: ['haechi', 'horse'], N: ['haechi'], E: ['horse', 'haechi'], W: ['wolf', 'wolf', 'haechi'] }[side] ?? ['haechi'];
  return cycle[k % cycle.length];
}
