// 레시피가 만든 실수장 여러 장을 PNG 로 쓸 8비트 네 벌(알베도·노멀·거칠기·AO)로 묶는다는 뜻
import { normalFromHeight, toRGB8, toGray8 } from './field.mjs';

/**
 * r·g·b 는 알베도(0~1, sRGB), height 는 미터 단위 높이장, ppm 은 1미터가 몇 픽셀인지(텍셀 밀도).
 * 노멀은 높이를 실제 길이로 보고 기울기를 구한 뒤 bump 배로 키운다 (1 이면 물리 그대로, 예술적으로 키우려면 2~3)
 * wx·wy 는 그 방향으로 이어붙이는지(false 면 가장자리를 감싸지 않는다)라는 뜻
 */
export function pack({ w, h, r, g, b, height, ppm, bump = 1, rough, ao, wx = true, wy = true }) {
  return {
    albedo: toRGB8(r, g, b),
    normal: normalFromHeight(height, w, h, ppm * bump, wx, wy),
    roughness: toGray8(rough),
    ao: toGray8(ao),
  };
}
