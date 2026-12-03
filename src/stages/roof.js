// 한옥 곡면 지붕 한 채. 곡면 바탕 · 기와 줄(InstancedMesh) · 막새 · 적새 마루 · 처마 밑 부재를 한 번에 쌓는다는 뜻
// 근정전 하층·상층, 근정문, 행각이 인자만 바꿔 같이 쓴다
import * as THREE from 'three/webgpu';
import { makeSurface, buildShell } from './roof-surface.js';
import { buildTiles, buildMakse } from './roof-tiles.js';
import { buildRidges } from './roof-ridge.js';
import { roofShellTextured } from './roof-mat.js';
import { buildEave, DEPTH } from './roof-eave.js';

/**
 * 지붕을 짓는다. 좌표는 건물 로컬(원점이 건물 가운데)이고 y 는 반환한 y0 에서 잰다는 뜻.
 *  - hw·hd 기둥 열 반폭·반깊이, ovh 처마 내밀기, reach 공포 바깥 끝, seatY 앞 처마도리 위 서까래 앉는 높이
 *  - rise·run 물매 높이와 거리, lift 앙곡, swell 안허리곡, ridgeLift 용마루 양끝 들림
 *  - gableX 가 있으면 팔작(합각), 없으면 우진각. top 이면 용마루를 올린다. jab 잡상 개수(7 은 근거 약한 추정)
 * 반환: { group, y0, nextBase(위층이 앉는 평탄 높이), topY, S }
 */
export function buildHanokRoof({
  M, hw, hd, ovh, reach, rise, run, lift = 0.8, swell = 0.7, seatY, gableX = null, ridgeLift = 0, top = false, jab = null, seed = 1, chunk = 16,
}) {
  const ex = hw + ovh, ez = hd + ovh;
  // 잡상 개수는 지붕 크기로 정한다는 뜻 (큰 전각 7, 문 5, 행각은 없음. 모두 근거가 약한 추정)
  if (jab == null) jab = ez >= 10 ? 7 : ez >= 7 ? 5 : 0;
  const S = makeSurface({ ex, ez, rise, run: run ?? ez, lift, swell, gableX: gableX == null ? null : gableX, ridgeLift });
  // 앞 처마도리 자리(z)에서 서까래 중심이 seatY 에 오도록 지붕 기준 높이를 정한다는 뜻
  const zD = hd + reach - 0.5;
  const y0 = seatY + DEPTH.rafter - S.height(0, zD, 'f');

  const group = new THREE.Group();
  group.name = 'roof';
  group.position.y = y0;

  const shell = buildShell(S);
  const mk = (geo, mat, cast = true) => { if (!geo) return; const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };
  // 구운 기와 텍스처가 있으면 바탕 면(먼 거리에서 보이는 면)에 입힌다는 뜻
  const shellTex = M.textures?.assets?.roofTile && !/[?&]rooftex=0/.test(location.search);
  mk(shell.top, shellTex ? roofShellTextured(M.textures.assets) : M.roofTile);
  mk(shell.under, M.vcolDouble, false);
  mk(shell.wall, M.plaster);

  // 평탄한 안쪽(위층 몸체가 앉는 곳)은 건물에 가려서 기와를 깔지 않는다는 뜻
  const plateau = (run ?? ez) < ez;
  const tiles = buildTiles(S, M, { seed, chunk, reach: plateau ? (run ?? ez) * 1.1 + 2.4 : 1e9 });
  group.add(tiles);
  group.add(buildMakse(S, M, { seed }));
  group.add(buildRidges(S, M, { top, jab, seed }));
  group.add(buildEave(S, M, { hw, hd, ovh, reach, seed }));

  const plateauY = y0 + S.height(0, 0, 'h');
  return {
    group, y0, S,
    nextBase: y0 + rise,
    topY: top ? y0 + rise + ridgeLift + 1.4 : plateauY,
    stats: { tiles: tiles.userData.units },
  };
}
