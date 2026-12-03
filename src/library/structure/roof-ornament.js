// 지붕 장식 부품(취두·용두·잡상) 묶음. 모양은 블렌더 모델(tools/blender/dragon_ornaments.py · japsang.py → assets/models)이라는 뜻.
// 모델이 안 읽힌 종류는 null 이라 부르는 쪽이 옛 코드 모델(roof-ridge 의 chiduGeo·yongduGeo·japsangGeo)로 돌아간다
import { ornamentClay } from '../material/ornament-clay.js';

// LOD 거리(그룹 원점=지붕 가운데 기준, m): 상세 → 중간 → 단순. 마지막 단계는 아무도 그림자를 안 드리우니 단순형도 가볍게
export const ORNAMENT_LOD = { mid: 45, far: 120 };

/** 모델 묶음에서 장식 LOD 셋과 재질을 꺼낸다는 뜻. 읽힌 것만 값이 있다 */
export function ridgeOrnamentSets(models) {
  return {
    chidu: models?.chidu ?? null,
    yongdu: models?.yongdu ?? null,
    japsang: models?.japsang ?? null,   // 네 종 [대당사부, 손행자, 저팔계, 사화상]
    material: ornamentClay(),
  };
}

/**
 * 추녀마루 위 잡상의 종류 번호. fromEave 는 처마 끝에서 몇 번째인지(0 이 맨 끝).
 * 어우야담 순서(대당사부·손행자·저팔계·사화상·마화상·삼살보살·이구룡…)의 앞 넷을 모델로 만들었고,
 * 다섯째부터(마화상·삼살보살·이구룡)는 모델이 없어서 승려형(사화상)·돼지형·원숭이형을 대신 쓴다는 뜻
 */
export function japsangKind(fromEave) {
  return fromEave < 4 ? fromEave : [3, 2, 1][(fromEave - 4) % 3];
}
