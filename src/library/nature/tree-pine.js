// 소나무 부품: 시드와 LOD 단계(0 먼 것 · 1 중간 · 2 가까운 것)만 받아 병합된 지오메트리를 돌려준다는 뜻.
// 원점 바닥 중심, +Y 위. 재질은 material/foliage-bark 를 호출한 쪽이 붙인다
import { Rng } from '../../core/rng.js';
import { color, V, clump, leafCards, tube, merge } from '../core/mesh-parts.js';

/** 소나무: 아래는 회갈색 갈라진 껍질, 위는 붉은 갈색. 가지 끝마다 납작한 잎 뭉치가 구름처럼 얹힌다는 뜻 */
export function pineModel(seed, lod) {
  const rng = new Rng(seed);
  const barkLow = color(0x58524b), barkHigh = color(0x6c5c4d), needle = color(0x3d6048);
  const parts = [];
  const H = rng.range(10, 13);
  const bend = rng.range(-1.6, 1.6);
  const pts = [0, 1, 2, 3, 4].map((k) => V(Math.sin(k * 0.9 + seed) * 0.35 + bend * (k / 4) ** 2, (k / 4) * H, Math.cos(k * 0.8) * 0.3));
  const spec = [{ radial: 4, rings: 2 }, { radial: 6, rings: 5 }, { radial: 12, rings: 12 }][lod];
  parts.push(tube({ pts, r0: 0.4, r1: 0.1, ...spec, tone: barkLow, tone2: barkHigh, flare: lod === 2 ? 0.9 : lod === 1 ? 0.4 : 0, groove: lod === 2 ? 0.28 : 0, seed }));
  const tufts = [3, 5, 9][lod];
  for (let k = 0; k < tufts; k++) {
    const t = lod === 2 ? 0.5 + (k / (tufts - 1)) * 0.5 : 0.55 + (k / Math.max(1, tufts - 1)) * 0.45;
    const i = Math.min(3, Math.floor(t * 4));
    const base = pts[i].clone().lerp(pts[i + 1], (t * 4) % 1);
    const a = rng.range(0, Math.PI * 2);
    const off = (1.2 + (1 - t) * 6.5) * rng.range(0.5, 1.1);
    const w = rng.range(1.5, 2.5) * (1.1 - t * 0.35);
    const tip = V(base.x + Math.cos(a) * off, base.y + rng.range(-0.2, 0.9), base.z + Math.sin(a) * off);
    const tone = needle.clone().multiplyScalar(rng.range(0.82, 1.22));
    // 가깝거나 중간 나무는 속 덩어리를 작게 두고 솔잎 부채 카드를 바깥으로 펼친다는 뜻
    const core = lod >= 1 ? 0.3 : 1;
    parts.push(clump({
      x: tip.x, y: tip.y, z: tip.z, rx: w * 1.35 * core, ry: w * 0.62 * core, rz: w * 1.35 * core,
      tone: lod >= 1 ? tone.clone().multiplyScalar(0.55) : tone, seed: seed * 7 + k,
      detail: 0, bump: [0.3, 0.3, 0.3][lod], spike: lod === 2 ? 0.2 : 0,
    }));
    if (lod >= 1) parts.push(leafCards({ x: tip.x, y: tip.y, z: tip.z, rx: w * 1.35, ry: w * 0.62, rz: w * 1.35, count: lod === 2 ? 56 : 20, size: w * (lod === 2 ? 0.56 : 0.8), tone, seed: seed * 13 + k, needle: true }));
    // 가까운 나무만 가지를 휜 곡선으로 뻗는다는 뜻
    if (lod === 2 && k > 1) {
      const mid = V(base.x + (tip.x - base.x) * 0.5, base.y + (tip.y - base.y) * 0.5 - 0.35, base.z + (tip.z - base.z) * 0.5);
      parts.push(tube({ pts: [base, mid, V(tip.x * 0.97, tip.y - 0.4, tip.z * 0.97)], r0: 0.16, r1: 0.05, radial: 5, rings: 3, tone: barkHigh, groove: 0.2, seed: seed + k }));
    }
  }
  return merge(parts);
}
