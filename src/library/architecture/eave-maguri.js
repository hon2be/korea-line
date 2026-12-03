// 처마 끝 마구리 부품: 서까래 끝 연화문 원판과 부연 끝 머리초 네모판. 모양은 블렌더 모델(tools/blender/maguri.py → assets/models)이라는 뜻.
// 판은 서까래 몸통(길이 배율이 늘 걸림)과 따로 길이 배율 1 로 세워서 양각 두께가 서까래 길이만큼 늘어나지 않게 한다.
// 모델이 안 읽혔으면 null 을 돌려주고, 부르는 쪽(roof-eave.js)이 옛 코드 판으로 돌아간다

// 가까울수록 상세. 거리는 묶음(10m 칸) 가운데 기준이고, 그 밖은 부르는 쪽의 단순 판을 쓴다는 뜻
export const MAGURI_LOD = { mid: 8, simple: 40 };
export const MAGURI_CHUNK = 10;

/** 서까래 끝(raf)·부연 끝(buy) LOD 지오메트리. 원점은 판 뒷면 가운데, 앞면이 +z 라는 뜻 */
export function maguriModelLods(textures) {
  const m = textures?.models?.maguri;
  if (!m?.detail?.raf || !m?.mid?.raf || !m?.detail?.buy || !m?.mid?.buy) return null;
  return {
    raf: [{ geo: m.detail.raf, dist: 0 }, { geo: m.mid.raf, dist: MAGURI_LOD.mid }],
    buy: [{ geo: m.detail.buy, dist: 0 }, { geo: m.mid.buy, dist: MAGURI_LOD.mid }],
    simpleDist: MAGURI_LOD.simple,
    chunk: MAGURI_CHUNK,
  };
}
