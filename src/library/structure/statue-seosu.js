// 서수상(월대 난간 위 석조 법수) 부품. 모양은 블렌더 모델(tools/blender/seosu.py → assets/models)이라는 뜻.
// 모델이 안 읽혔으면 null 을 돌려주고, 부르는 쪽이 옛 코드 모델(parts-detail 의 seosuDetailGeo)로 돌아간다
import { seosuGranite } from '../material/seosu-granite.js';

// 가까울수록 상세. 거리는 청크 가운데 기준이고, 마지막 단계만 그림자를 드리운다(lodChunks 규칙)는 뜻
export const SEOSU_LOD = { mid: 26, far: 75 };

/**
 * 서수 LOD 목록과 재질을 돌려준다. levels 는 lodChunks 가 바로 받는 [{ geo, dist }].
 * 모델 키 높이는 원점(연꽃 받침 바닥)에서 0.9m 쯤이라 배치 스케일은 1 이고, 받침 바닥이 엄지기둥 윗면에 앉는다는 뜻
 */
export function seosuModelLods(textures) {
  const g = textures.models?.seosu;
  if (!g) return null;
  return {
    levels: [{ geo: g.detail, dist: 0 }, { geo: g.mid, dist: SEOSU_LOD.mid }, { geo: g.far, dist: SEOSU_LOD.far }],
    material: seosuGranite(textures, { tint: [0.9, 0.86, 0.82] }),
    scale: 1,
    sink: 0.01,
  };
}
