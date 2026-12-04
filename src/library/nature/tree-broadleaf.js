// 활엽수 부품(느티·회화 등): 시드·LOD 단계·수관 설정만 받아 병합된 지오메트리를 돌려준다는 뜻.
// 원점 바닥 중심, +Y 위. 재질은 material/foliage-bark 를 호출한 쪽이 붙인다
import { Rng } from '../../core/rng.js';
import { color, V, clump, leafCards, tube, merge } from '../core/mesh-parts.js';

/**
 * 잎 진 겨울 활엽수: 굵은 줄기에서 큰 가지가 위로 벌어지고, 가지가 두 번 더 갈라져 잔가지로 끝난다는 뜻.
 * 가까운 나무는 가지를 전부 지오메트리로, 먼 나무는 큰 가지 몇 개와 회갈색 덩어리 하나로 줄인다.
 * 난수는 따로 시드를 파서 써서 잎 달린 나무의 모양을 건드리지 않는다
 */
function leaflessModel(seed, lod, { spread, trunkH }) {
  const rng = new Rng(seed * 3 + 101);
  const bark = color(0x625b53);
  const twig = color(0x6a6155);
  const parts = [];
  const lean = rng.range(-0.5, 0.5);
  const fork = V(lean, trunkH, 0);
  const spec = [{ radial: 4, rings: 2 }, { radial: 6, rings: 3 }, { radial: 12, rings: 8 }][lod];
  parts.push(tube({ pts: [V(0, 0, 0), V(lean * 0.3, trunkH * 0.5, 0.15), fork], r0: 0.62, r1: 0.42, ...spec, tone: bark, flare: lod === 2 ? 1.0 : lod === 1 ? 0.35 : 0, groove: lod === 2 ? 0.3 : 0, seed }));
  const limbs = [3, 4, 6][lod];
  const subsPer = [0, 3, 5][lod], twigsPer = [0, 3, 6][lod];
  const polar = (a, reach, rise, from) => V(from.x + Math.cos(a) * reach, from.y + rise, from.z + Math.sin(a) * reach);
  for (let k = 0; k < limbs; k++) {
    const a = (k / limbs) * Math.PI * 2 + rng.range(-0.4, 0.4);
    // 느티처럼 큰 가지가 위로 비스듬히 벌어지는 꽃병 모양이라는 뜻
    const tip = polar(a, spread * rng.range(0.3, 0.5), spread * rng.range(0.5, 0.8), fork);
    const mid = fork.clone().lerp(tip, 0.4).add(V(0, 0.3, 0));
    parts.push(tube({ pts: [fork, mid, tip], r0: 0.3, r1: 0.06, radial: lod === 2 ? 6 : 4, rings: lod === 2 ? 5 : 3, tone: bark, groove: lod === 2 ? 0.2 : 0, seed: seed + k }));
    for (let m = 0; m < subsPer; m++) {
      const base = mid.clone().lerp(tip, 0.1 + 0.8 * ((m + rng.next()) / subsPer));
      const b = a + rng.range(-1.2, 1.2);
      const sTip = polar(b, spread * rng.range(0.14, 0.26), spread * rng.range(0.12, 0.3), base);
      const sMid = base.clone().lerp(sTip, 0.5).add(V(0, 0.15, 0));
      parts.push(tube({ pts: [base, sMid, sTip], r0: 0.085, r1: 0.022, radial: lod === 2 ? 4 : 3, rings: 2, tone: bark, seed: seed * 5 + k * 7 + m }));
      for (let w = 0; w < twigsPer; w++) {
        const tb = base.clone().lerp(sTip, 0.45 + 0.5 * rng.next());
        const c = b + rng.range(-1.4, 1.4);
        const wTip = polar(c, spread * rng.range(0.06, 0.12), spread * rng.range(0.06, 0.16), tb);
        parts.push(tube({ pts: [tb, tb.clone().lerp(wTip, 0.5), wTip], r0: 0.03, r1: 0.008, radial: 3, rings: 2, tone: twig, seed: seed * 9 + k * 13 + m * 3 + w }));
      }
    }
    // 큰 가지 끝마다 잔가지 뭉치가 만드는 회갈색 안개(먼 나무는 이게 수관 전부)라는 뜻
  }
  // 먼 나무는 가지 끝 전체를 납작한 어두운 덩어리 하나로 묶는다는 뜻
  if (lod === 0) parts.push(clump({ x: fork.x, y: trunkH + spread * 0.55, z: fork.z, rx: spread * 0.2, ry: spread * 0.34, rz: spread * 0.2, tone: color(0x5a5147), seed: seed * 7, detail: 0, bump: 0.7 }));
  return merge(parts);
}

/**
 * 활엽수: 굵은 줄기가 갈라지고 작은 잎덩이 여럿이 둥글게 모여 꽃양배추 같은 수관을 이룬다는 뜻.
 * leafless 가 true 면 잎 진 겨울 나무(가지만)를 만든다. 안 주면 지금까지 모양 그대로
 */
export function broadleafModel(seed, lod, { spread, trunkH, tone, blobs, leafless = false }, smooth = true) {
  if (leafless) return leaflessModel(seed, lod, { spread, trunkH });
  const rng = new Rng(seed);
  const bark = color(0x625b53);
  const parts = [];
  const lean = rng.range(-0.5, 0.5);
  const fork = V(lean, trunkH, 0);
  const spec = [{ radial: 4, rings: 2 }, { radial: 6, rings: 3 }, { radial: 12, rings: 8 }][lod];
  parts.push(tube({ pts: [V(0, 0, 0), V(lean * 0.3, trunkH * 0.5, 0.15), fork], r0: 0.62, r1: 0.45, ...spec, tone: bark, flare: lod === 2 ? 1.0 : lod === 1 ? 0.35 : 0, groove: lod === 2 ? 0.3 : 0, seed }));
  if (lod === 2) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rng.range(0, 1);
      const tip = V(Math.cos(a) * spread * 0.42, trunkH + spread * rng.range(0.4, 0.6), Math.sin(a) * spread * 0.42);
      const mid = V(fork.x + (tip.x - fork.x) * 0.45, fork.y + (tip.y - fork.y) * 0.25, fork.z + (tip.z - fork.z) * 0.45);
      parts.push(tube({ pts: [fork, mid, tip], r0: 0.3, r1: 0.1, radial: 6, rings: 4, tone: bark, groove: 0.2, seed: seed + k }));
    }
  }
  const count = [Math.max(3, Math.round(blobs / 4)), Math.round(blobs * 0.55), Math.round(blobs * 1.7)][lod];
  const radiusScale = [1.6, 1.15, 0.72][lod];
  for (let k = 0; k < count; k++) {
    const a = rng.range(0, Math.PI * 2);
    // 가장자리일수록 낮고 가운데일수록 높은 둥근 지붕 모양으로 자리를 잡는다는 뜻
    const ring = Math.sqrt(rng.next()) * spread * 0.55;
    const dome = Math.sqrt(Math.max(0, 1 - (ring / (spread * 0.62)) ** 2));
    const h = trunkH + spread * (0.32 + 0.62 * dome) + rng.range(-0.5, 0.5);
    const r = spread * rng.range(0.19, 0.3) * radiusScale;
    const blobTone = tone.clone().multiplyScalar(rng.range(0.8, 1.2)).offsetHSL(rng.range(-0.02, 0.02), 0, 0);
    const cx = Math.cos(a) * ring + lean, cz = Math.sin(a) * ring;
    // 가깝거나 중간 나무는 속 덩어리를 작게 두고 잎 카드로 윤곽을 풀어 준다는 뜻
    const core = lod === 2 ? 0.32 : lod === 1 ? 0.4 : 1;
    parts.push(clump({
      x: cx, y: h, z: cz, rx: r * core, ry: r * 0.8 * core, rz: r * core,
      tone: lod >= 1 ? blobTone.clone().multiplyScalar(0.45) : blobTone, seed: seed * 11 + k, detail: lod === 0 && smooth ? 1 : 0, bump: [0.25, 0.3, 0.3][lod],     // 잎 카드 속 덩어리는 그늘진 안쪽처럼 어둡게 둔다는 뜻
    }));
    if (lod >= 1) parts.push(leafCards({ x: cx, y: h, z: cz, rx: r, ry: r * 0.8, rz: r, count: lod === 2 ? 32 : 16, size: r * (lod === 2 ? 0.5 : 0.62), tone: blobTone, seed: seed * 17 + k }));
  }
  return merge(parts);
}
