// 02 N서울타워 본체를 뼈대(nseoul-tower.js)의 확장 지점에 얹는 자리: 탑신·드럼·마스트(parts.tower), 서울타워플라자(parts.plaza), KBS 송신탑(parts.props).
// 모양은 library/structure/tower-broadcast.js 와 tools/blender/nseoul_*.py 가 만든 glb 이고 여기서는 자리와 재질만 정한다는 뜻
// 좌표: 타워 자리가 원점, 광장 바닥이 y=0, 북쪽 +z, 서쪽 +x. 조사: build-log/research/02-materials.md, 기록: build-log/parts/24-nseoul-tower-body.md
import * as THREE from 'three/webgpu';
import { towerBroadcast, modelLod } from '../library/structure/tower-broadcast.js';
import { towerGlass, towerVertexPaint, cortenPlate } from '../library/material/tower-paint.js';
import { atBearing } from './nseoul-terrain.js';

/** KBS 남산 송신탑 자리: 탑신 기준 서쪽 263° 75m (지도 계산). 높이 약 113m, 풋프린트 21×23m */
const KBS = { bearing: 263, dist: 75 };

/**
 * 타워 본체를 parts 에 얹고 쓸 만한 값을 돌려준다는 뜻.
 * 야간 LED 가 켜질 면은 parts.led 에 모아 둔다(shaft: 탑신 조각 메시들, underside: 드럼 밑 사발 메시들). 켜는 건 AG-S 몫
 */
export function addTowerBody(parts, { textures, atmosphere } = {}) {
  const tower = towerBroadcast(textures, { aerialAt: atmosphere?.aerialAt });
  parts.tower.add(tower.group);
  parts.led = tower.led;

  const models = textures?.models?.nseoul ?? {};

  // 서울타워플라자: 원점에 그대로 얹는다. 지름 30m 로비 + 계단식 본관 + 매표동 + 램프 블록
  if (models.plaza) {
    const mats = {
      glass: towerGlass({ cols: 60, rowH: 4.4, glow: 0.3, roughness: 0.14 }),
      white: towerVertexPaint({ roughness: 0.82, metalness: 0, grain: 0.09 }),
      corten: cortenPlate(),
      dark: towerVertexPaint({ roughness: 0.3, metalness: 0.25, grain: 0.03 }),
      accent: towerVertexPaint({ roughness: 0.5, metalness: 0, grain: 0.03 }),
    };
    const lod = modelLod(models.plaza, (k) => mats[k], [0, 110, 320], { center: new THREE.Vector3(5, 4, -8), name: 'plaza-building' });
    parts.plaza.add(lod);
    parts.plazaLod = lod;
  }

  // KBS 송신탑: 서쪽 263° 75m. 뼈대의 RESERVED 는 z 부호가 거꾸로(+9) 적혀 있어서 여기서 -9 쪽으로 고쳐 숲이 제 자리를 비우게 한다는 뜻 (숲은 이 호출 뒤에 심긴다)
  const [kx, kz] = atBearing(KBS.bearing, KBS.dist);
  const kr = parts.reserved?.find((r) => r.name === 'kbs-mast');
  if (kr) { kr.x = kx; kr.z = kz; }
  if (models.kbs) {
    const paint = towerVertexPaint({ roughness: 0.55, metalness: 0.25, grain: 0.05 });
    const holder = new THREE.Group();
    holder.name = 'kbs-tower';
    holder.position.set(kx, 0, kz);
    holder.add(modelLod(models.kbs, () => paint, [0, 300], { center: new THREE.Vector3(0, 55, 0), name: 'kbs-tower-lod', receive: false }));
    parts.props.add(holder);
  }
  return { tower, kbsAt: [kx, kz], tris: tower.tris };
}
