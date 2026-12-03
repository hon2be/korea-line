// 놓을 자리 뽑기: 나무마다 필요한 간격을 달리 줘서 줄 선 듯한 규칙성을 깨는 산포라는 뜻.
// 시드 난수만 쓴다
import { Rng } from '../../core/rng.js';

/**
 * 후보 자리를 뿌린다. 나무마다 필요한 간격을 제각각으로 줘서 줄 선 듯한 규칙성을 깬다는 뜻.
 * 자리는 칸 안에서 한 번 더 흔든다
 */
export function scatter({ seed, count, inner, outer, density, keepOut, spacing, centerBias = 0 }) {
  const rng = new Rng(seed);
  const cell = spacing * 1.7, grid = new Map();
  const out = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 60) {
    const a = rng.range(0, Math.PI * 2);
    const r = inner + (outer - inner) * Math.pow(rng.next(), 1 - centerBias);
    const x = Math.cos(a) * r + rng.range(-0.3, 0.3) * spacing, z = Math.sin(a) * r + rng.range(-0.3, 0.3) * spacing;
    if (keepOut(x, z) || rng.next() > density(x, z)) continue;
    const need = spacing * rng.range(0.55, 1.6);
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    let clash = false;
    for (let i = -1; i <= 1 && !clash; i++) for (let j = -1; j <= 1; j++) {
      const q = grid.get(`${cx + i},${cz + j}`);
      if (q && q.some((o) => Math.hypot(o[0] - x, o[1] - z) < (o[2] + need) * 0.5)) { clash = true; break; }
    }
    if (clash) continue;
    const key = `${cx},${cz}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push([x, z, need]);
    out.push([x, z, rng.next()]);
  }
  return out;
}
