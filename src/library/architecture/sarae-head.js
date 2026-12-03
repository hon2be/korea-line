// 사래 머리 부품: 추녀 위 사래 끝을 막는 네모 마구리(붉은 테 · 청록 띠 · 연한 띠 · 연화 원판). 모양은 블렌더 모델(tools/blender/saraehead.py → assets/models)이라는 뜻.
// 모델이 안 읽혔으면 null 을 돌려주고, 부르는 쪽(roof-eave.js)이 옛 코드 판 쌓기로 돌아간다

// 거리는 묶음 가운데 기준. 개수가 장면 전체 서른 개쯤이라 중간 단계도 끝까지 그린다는 뜻
export const SARAE_LOD = { mid: 14 };

/** 사래 머리 LOD 목록. 원점은 앞면 테두리 가운데(z=0), 몸통은 뒤로 0.2m 라는 뜻 */
export function saraeHeadLods(textures) {
  const g = textures?.models?.saraehead;
  if (!g?.detail || !g?.mid) return null;
  return [{ geo: g.detail, dist: 0 }, { geo: g.mid, dist: SARAE_LOD.mid }];
}

/** 추녀(모서리 대각 큰 보) 끝 마구리 LOD 목록. 같은 문양을 큰 보(0.34m)에 맞게 키운 것이라는 뜻 */
export function chunyeoHeadLods(textures) {
  const g = textures?.models?.chunyeohead;
  if (!g?.detail || !g?.mid) return null;
  return [{ geo: g.detail, dist: 0 }, { geo: g.mid, dist: SARAE_LOD.mid }];
}
