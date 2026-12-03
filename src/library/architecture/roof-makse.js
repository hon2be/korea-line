// 막새 한 쌍(수막새 연화문 + 암막새 당초문) 부품. 모양은 블렌더 모델(tools/blender/makse.py → assets/models)이라는 뜻.
// 모델이 안 읽혔으면 null 을 돌려주고, 부르는 쪽(roof-tiles.js)이 옛 코드 모델로 돌아간다

// 가까울수록 상세. 거리는 묶음(8m 칸) 가운데 기준이고, 45m 밖은 부르는 쪽의 단순 원판 쌍을 쓴다는 뜻
export const MAKSE_LOD = { mid: 6, far: 18, simple: 45 };
export const MAKSE_CHUNK = 8;

/** 막새 쌍 LOD 목록. levels 는 chunkedLod 가 바로 받는 [{ geo, dist }] 이고 원점은 수막새 몸통 가운데 · 기와 면 위라는 뜻 */
export function maksePairLods(textures) {
  const g = textures?.models?.makse;
  if (!g) return null;
  return { levels: [{ geo: g.detail, dist: 0 }, { geo: g.mid, dist: MAKSE_LOD.mid }, { geo: g.far, dist: MAKSE_LOD.far }], chunk: MAKSE_CHUNK, simpleDist: MAKSE_LOD.simple };
}
