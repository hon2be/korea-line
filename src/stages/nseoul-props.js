// 02 N서울타워 정상 광장의 소품을 얹는 자리: 가장자리 연석·배수구, 금속 파이프 난간, 접이식 차단기, 한양도성 낮은 석축, 벤치·가로등 기둥·안내판.
// 모양은 library 부품(pavement-edge · railing-pipe · wall-stone-dry · park-furniture)이 만들고 여기서는 자리와 재질만 정한다는 뜻.
// 좌표: 타워 자리가 원점, 광장 바닥 y=0, 북쪽 +z, 서쪽 +x (진북 방위 b 의 점은 x = -sin(b)·d, z = cos(b)·d).
// 근거: build-log/research/02-materials.md §5 · §10, 로드뷰 refs/roadview/02-nseoul-*. 기록: build-log/parts/26-nseoul-props.md
import * as THREE from 'three/webgpu';
import { PLAZA, atBearing } from './nseoul-terrain.js';
import { curbStripGeometry, drainGrateGeometry, drainSpots } from '../library/structure/pavement-edge.js';
import { pipeRailingPlan, buildPipeRailing, buildFoldBarriers } from '../library/structure/railing-pipe.js';
import { wallStonePlan, buildWallStone } from '../library/structure/wall-stone-dry.js';
import { benchGeometry, lampPostGeometry, lampHeadAt, signBoardGeometry, placeProps } from '../library/structure/park-furniture.js';
import { propPaint, hazardStripePost, wallStoneMaterial } from '../library/material/props-paint.js';

const RX = PLAZA.ax + 1.2, RZ = PLAZA.az + 1.2;   // 광장 바닥 판의 실제 반지름(뼈대의 plazaFloor 와 같은 값)
const DEG = Math.PI / 180;
const CURB_H = 0.14;                                 // 연석 높이(추정)

/** 바닥 판 가장자리에서 inset 만큼 들인 타원 위의 점. t 는 북(0)에서 서쪽(+x) 쪽으로 도는 각이라는 뜻 */
const rimAt = (t, inset) => [PLAZA.cx + (RX - inset) * Math.sin(t), PLAZA.cz + (RZ - inset) * Math.cos(t)];
/** 장면 점의 탑신 기준 진방위(도, 0~360) */
const bearingOf = (x, z) => ((Math.atan2(-x, z) / DEG) + 360) % 360;
const inRanges = (b, ranges) => ranges.some(([a, c]) => b >= a && b <= c);

/** 탑신에서 방위 b 로 쏜 직선이 inset 만큼 들인 광장 타원과 만나는 점이라는 뜻 */
function rimAtBearing(bDeg, inset) {
  const A = RX - inset, B = RZ - inset, s = Math.sin(bDeg * DEG), c = Math.cos(bDeg * DEG);
  const a = (s * s) / (A * A) + (c * c) / (B * B), b = (-2 * PLAZA.cz * c) / (B * B), k = (PLAZA.cz * PLAZA.cz) / (B * B) - 1;
  const t = (-b + Math.sqrt(b * b - 4 * a * k)) / (2 * a);
  return [-s * t, c * t];
}

/** 타원 한 바퀴를 뺄 방위 구간(gaps)을 빼고 이어진 호들로 나눈다는 뜻 */
function rimArcs(inset, gaps, n = 1440) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const [x, z] = rimAt(t, inset);
    pts.push({ x, z, keep: !inRanges(bearingOf(x, z), gaps) });
  }
  const first = pts.findIndex((p) => !p.keep);
  if (first < 0) return [pts.map((p) => [p.x, p.z])];
  const arcs = [];
  let cur = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(first + i) % n];
    if (p.keep) cur.push([p.x, p.z]);
    else if (cur.length) { arcs.push(cur); cur = []; }
  }
  if (cur.length) arcs.push(cur);
  return arcs.filter((a) => a.length > 3);
}

/** 광장 중심(타원 가운데)에서 점으로 향하는 바깥쪽 단위 벡터라는 뜻 */
const outward = (x, z) => { const dx = x - PLAZA.cx, dz = z - PLAZA.cz, l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };

export function addProps(parts, { textures } = {}) {
  const g = parts.props;
  const info = { lampHeads: [], barriers: [], benches: [], boards: [], wall: null };
  parts.propsInfo = info;
  const keepOut = (name, x, z, r) => parts.reserved?.push({ name, x, z, r });   // 숲이 이 자리를 비키게 한다는 뜻
  const disposables = [];

  // ---------- 재질 ----------
  const pipe = propPaint({ roughness: 0.38, metalness: 0.55, grain: 0.04 });
  const hazard = hazardStripePost();
  const wood = propPaint({ roughness: 0.78, metalness: 0.05, grain: 0.12 });
  const concrete = propPaint({ roughness: 0.92, metalness: 0, grain: 0.1 });
  const stone = wallStoneMaterial();

  // ---------- 가장자리 연석과 배수구 ----------
  // 연석은 길이 열린 두 곳(케이블카 계단 쪽 · 동쪽 진입로 쪽)만 끊는다는 뜻 (둘 다 방위는 지도와 로드뷰로 어림한 값)
  const curbGaps = [[326, 336], [92, 104]];
  const curbArcs = rimArcs(0.45, curbGaps);
  const drainGeo = drainGrateGeometry();
  const drains = [];
  curbArcs.forEach((arc, i) => {
    const geo = curbStripGeometry({ path: arc, width: 0.4, height: CURB_H, stone: 2, seed: 30 + i });
    const m = new THREE.Mesh(geo, concrete);
    m.name = `plaza-curb-${i}`;
    m.castShadow = false;
    m.receiveShadow = true;
    g.add(m);
    disposables.push(geo);
    // 배수구는 연석 안쪽 면에 붙여 18m 마다. 호의 왼쪽이 바깥이라서 inset 을 음수로 줘 안쪽으로 들인다는 뜻
    drains.push(...drainSpots({ path: arc, gap: 18, inset: -0.45, seed: 40 + i }));
  });
  const inwardDrains = drains.map((d) => ({ x: d.x, y: 0.004, z: d.z, yaw: d.yaw }));
  const drainMesh = placeProps(drainGeo, inwardDrains, concrete, 'plaza-drains');
  drainMesh.castShadow = false;
  g.add(drainMesh);
  disposables.push(drainGeo);

  // ---------- 금속 파이프 난간 ----------
  // 난간은 한양도성 석축 구간과 두 진입로를 빼고 둘레를 돈다는 뜻 (로드뷰에서 광장 가장자리와 도시 쪽 조망 자리에 가는 파이프 난간이 보인다)
  const railGaps = [[304, 336], [92, 104]];
  const railArcs = rimArcs(0.45, railGaps);
  let railPosts = 0;
  railArcs.forEach((arc, i) => {
    const plan = pipeRailingPlan({ path: arc, gap: 2.2, height: 1.05, groundAt: () => CURB_H, seed: 50 + i });
    railPosts += plan.posts.length;
    g.add(buildPipeRailing(plan, { pipe }, { name: `railing-pipe-${i}` }));
  });

  // ---------- 접이식 차단기 ----------
  // 로드뷰에서 노랑검정 차단기는 광장을 도는 타원 곡선 위에 길 양옆으로 짝지어 놓여 있다. 곡선은 뼈대 바닥 재질의 q=0.82 타원을 따른다는 뜻
  const barriers = [];
  const ovalAt = (t) => [PLAZA.cx + 0.82 * PLAZA.ax * Math.sin(t), PLAZA.cz + 0.82 * PLAZA.az * Math.cos(t)];
  for (const t0 of [0, Math.PI / 2, -Math.PI / 2]) {
    for (const sg of [-1, 1]) {
      const t = t0 + sg * (t0 === 0 ? 0.075 : 0.1);
      const [x, z] = ovalAt(t);
      const tx = 0.82 * PLAZA.ax * Math.cos(t), tz = -0.82 * PLAZA.az * Math.sin(t);
      barriers.push({ x, y: 0, z, yaw: Math.atan2(-tz, tx) + sg * 0.12 });
    }
  }
  info.barriers = barriers;
  g.add(buildFoldBarriers(barriers, { pipe, hazard }));

  // ---------- 한양도성 낮은 석축 ----------
  // 로드뷰에서 팔각정 바로 뒤로 낮은 석축이 이어져 광장 가장자리 쪽으로 뻗는다. 02-materials §5 의 호(314~323°, 64~270m)는 점열을 못 구해서
  // 정자 뒤 7m 에서 시작해 가장자리로 붙는 완만한 곡선으로 어림했다(추정). 몸체 1.1m + 여장 0.4m 는 로드뷰 사람 키와 견준 눈대중이다
  const wallCtl = [[302, 97], [308, 91.5], [314, 89.5], [320, 92.5], [326, 98], [332, 102]].map(([b, d]) => { const [x, z] = atBearing(b, d); return new THREE.Vector3(x, 0, z); });
  const wallPath = new THREE.CatmullRomCurve3(wallCtl).getPoints(48).map((v) => [v.x, v.z]);
  const mid = wallPath[Math.floor(wallPath.length / 2)];
  const prev = wallPath[Math.floor(wallPath.length / 2) - 1], next = wallPath[Math.floor(wallPath.length / 2) + 1];
  const tx = next[0] - prev[0], tz = next[1] - prev[1];
  const [ox, oz] = outward(mid[0], mid[1]);
  if (-tz * ox + tx * oz < 0) wallPath.reverse();   // 돌 앞면이 광장 바깥(사면 쪽)을 보게 경로 방향을 맞춘다는 뜻
  const wallPlan = wallStonePlan({ path: wallPath, seed: 61, height: 1.1, thick: 0.9, regular: 0.75, merlon: { pitch: 1.5, w: 0.8, h: 0.4 } });
  const wall = buildWallStone(wallPlan, textures?.models?.props?.wallStone, stone);
  g.add(wall);
  info.wall = { path: wallPath, stones: wallPlan.stones.length, length: wallPlan.length };
  for (let s = 0; s < wallPlan.length; s += 4) {
    const p = wallPath[Math.min(wallPath.length - 1, Math.round((s / wallPlan.length) * (wallPath.length - 1)))];
    keepOut('prop-wall', p[0], p[1], 3.4);
  }

  // ---------- 벤치 ----------
  // 로드뷰에 벤치가 광장 가장자리 쪽에 놓여 있다. 자리는 눈대중이라 가장자리 여섯 곳에 바깥(도시 쪽)을 보게 둔다는 뜻
  const benchSpots = [8, 30, 346, 168, 192, 72].map((b) => {
    const [x, z] = rimAtBearing(b, 4.2);
    const [ox2, oz2] = outward(x, z);
    return { x, y: 0, z, yaw: Math.atan2(ox2, oz2) };
  });
  info.benches = benchSpots;
  const benchGeo = benchGeometry();
  g.add(placeProps(benchGeo, benchSpots, wood, 'benches'));
  disposables.push(benchGeo);
  benchSpots.forEach((s) => keepOut('prop-bench', s.x, s.z, 2.4));

  // ---------- 가로등 기둥 ----------
  // 기둥과 자리만 둔다는 뜻. 불빛은 야간 광원 선언 담당이 info.lampHeads 의 점으로 선언한다. 로드뷰에는 기둥 둘이 보여서 둘 더 놓은 자리는 추정이다
  const LAMP_H = 4.6;
  const lampSpots = [[36, null], [322, 80], [178, null], [100, null]].map(([b, d]) => {
    const [x, z] = d ? atBearing(b, d) : rimAtBearing(b, 6.5);   // 하나는 석축 안쪽(광장 쪽)에 세운다는 뜻
    const [ox2, oz2] = outward(x, z);
    return { x, y: 0, z, yaw: Math.atan2(oz2, -ox2) };   // 팔이 광장 안쪽을 향하게 돌린다는 뜻 (팔은 +x 로 뻗는다)
  });
  const head = lampHeadAt(LAMP_H);
  info.lampHeads = lampSpots.map((s) => ({
    x: s.x + head.x * Math.cos(s.yaw), y: head.y, z: s.z - head.x * Math.sin(s.yaw),
  }));
  const lampGeo = lampPostGeometry({ height: LAMP_H });
  g.add(placeProps(lampGeo, lampSpots, wood, 'lamp-posts'));
  disposables.push(lampGeo);
  lampSpots.forEach((s) => keepOut('prop-lamp', s.x, s.z, 1.6));

  // ---------- 안내판 ----------
  // 로드뷰 북쪽 가장자리에 초록 안내판 두 쌍이 서 있다. 광장 안쪽을 보게 두는 자리는 눈대중이라는 뜻
  const boardSpots = [354, 12].map((b) => {
    const [x, z] = rimAtBearing(b, 3.4);
    const [ox2, oz2] = outward(x, z);
    return { x, y: 0, z, yaw: Math.atan2(-ox2, -oz2) };
  });
  info.boards = boardSpots;
  const boardGeo = signBoardGeometry();
  g.add(placeProps(boardGeo, boardSpots, wood, 'sign-boards'));
  disposables.push(boardGeo);
  boardSpots.forEach((s) => keepOut('prop-board', s.x, s.z, 1.8));

  info.counts = { railPosts, drains: drains.length, barriers: barriers.length, wallStones: wallPlan.stones.length };
  // 지오메트리만 치운다(재질은 캐시라 다른 곳도 쓴다는 뜻)
  parts.hooks.dispose.push(() => {
    g.traverse((o) => { if (o.isMesh || o.isInstancedMesh) o.geometry?.dispose(); });
    disposables.forEach((d) => d.dispose());
  });
  return info;
}
