// 01 경복궁 근정전. 치수는 아직 대략값이라는 뜻 (build-log/01-근정전.md 에서 출처 확인 중)
// 좌표: 건물 정면이 +Z 를 보고, 어도는 +Z 쪽 근정문까지 뻗는다. 땅 높이는 y=0 이라는 뜻
import * as THREE from 'three/webgpu';
import { createNoise } from '../core/noise.js';
import { Rng } from '../core/rng.js';
import {
  stoneMaterial, paint, tileMaterial, dancheongBand, latticePanel, rafterUnderside, roofGeometry, mesh, box,
} from './kit.js';

const TIER = 1.3;          // 월대 한 단 높이
const HALL = { bay: 6, bayZ: 4.2, nx: 5, nz: 5, h1: 5.4 };

export function build({ textures }) {
  const root = new THREE.Group();
  root.name = 'geunjeongjeon';

  const stone = stoneMaterial(textures, { base: 0x8f8b83, tile: 56, cells: 1 });
  const stoneLight = stoneMaterial(textures, { base: 0xa8a49b, tile: 40, cells: 1.4 });
  const stoneDark = stoneMaterial(textures, { base: 0x77746d, tile: 30, cells: 1.6 });
  const red = paint(0x9b2f25, 0.7);
  const plaster = paint(0xd2c9b6, 0.95);
  const roofTile = tileMaterial(textures);
  const band = dancheongBand(textures);
  const lattice = latticePanel();
  const rafters = rafterUnderside();
  const dark = paint(0x0b0907, 1);

  // ---------- 땅: 바깥은 흙, 조정은 박석 ----------
  const earth = stoneMaterial(textures, { base: 0x6d655a, tile: 120, seam: 0, rough: 1 });
  const outer = mesh(new THREE.PlaneGeometry(9000, 9000), earth, { cast: false });
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -0.05;
  root.add(outer);

  const yard = mesh(new THREE.PlaneGeometry(120, 150), stone, { cast: false });
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(0, 0, 55);
  root.add(yard);

  // ---------- 월대: 2단 ----------
  const lower = box(66, TIER, 56, stoneLight, 0, 0, 11);
  const upper = box(54, TIER, 40, stoneLight, 0, TIER, 3);
  root.add(lower, upper);
  const floorY = TIER * 2;

  // 하월대 앞면 z=39, 상월대 앞면 z=23 에서 바깥으로 튀어나오는 계단이라는 뜻
  const flight = (cx, topY, edgeZ, width, baseY, steps = 6) => {
    const rise = TIER / steps;
    for (let k = 0; k < steps; k++) {
      const run = (steps - k) * 0.36;
      const m = box(width, rise * (k + 1), run, stoneLight, cx, baseY, edgeZ + run / 2);
      root.add(m);
    }
  };
  flight(0, TIER, 39, 7, 0);
  flight(-20, TIER, 39, 3.6, 0);
  flight(20, TIER, 39, 3.6, 0);
  flight(0, TIER, 23, 7, TIER);
  flight(-14, TIER, 23, 3.6, TIER);
  flight(14, TIER, 23, 3.6, TIER);
  // 답도: 계단 가운데 놓인 매끈한 돌판
  root.add(box(2.6, 0.08, 2.4, stoneDark, 0, TIER + 0.001, 23.1 + 0.9));

  // ---------- 난간 ----------
  const balusters = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.7, 0.16), stone, 1400);
  balusters.castShadow = balusters.receiveShadow = true;
  let bi = 0;
  const m4 = new THREE.Matrix4();
  const rail = (x0, z0, x1, z1, y0) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const dx = (x1 - x0) / len, dz = (z1 - z0) / len;
    const yaw = Math.atan2(dx, dz);
    const bar = (h, y, w) => {
      const b = box(w, h, len, stone, (x0 + x1) / 2, y0 + y, (z0 + z1) / 2);
      b.rotation.y = yaw;
      root.add(b);
    };
    bar(0.22, 0.88, 0.3);
    bar(0.14, 0.12, 0.24);
    for (let s = 0.3; s < len - 0.2; s += 0.62) {
      m4.makeTranslation(x0 + dx * s, y0 + 0.5, z0 + dz * s);
      balusters.setMatrixAt(bi++, m4);
    }
    // 끝마다 동자기둥과 서수 대신 작은 돌 머리
    for (const [px, pz] of [[x0, z0], [x1, z1]]) {
      root.add(box(0.42, 1.25, 0.42, stone, px, y0, pz));
      root.add(box(0.3, 0.3, 0.3, stoneDark, px, y0 + 1.25, pz));
    }
  };
  const doRail = (hw, z0, z1, y0, gaps) => {
    // 앞면은 계단 틈을 비워 두고, 옆·뒷면은 통으로 놓는다는 뜻
    rail(-hw, z0, -hw, z1, y0);
    rail(hw, z0, hw, z1, y0);
    rail(-hw, z0, hw, z0, y0);
    let x = -hw;
    for (const [g0, g1] of gaps) { if (g0 > x) rail(x, z1, g0, z1, y0); x = g1; }
    if (x < hw) rail(x, z1, hw, z1, y0);
  };
  doRail(33, -17, 39, TIER, [[-22, -18], [-3.8, 3.8], [18, 22]]);
  // 위 단은 아래 단 난간 위에 한 단 더 올린다는 뜻
  doRail(27, -17, 23, TIER * 2, [[-16, -12], [-3.8, 3.8], [12, 16]]);
  balusters.count = bi;
  balusters.instanceMatrix.needsUpdate = true;
  root.add(balusters);

  // ---------- 본당 ----------
  const hall = buildTwoStory({ ...HALL, floorY, textures, red, band, lattice, rafters, roofTile, dark, stone, stoneDark, open: true });
  root.add(hall);

  // ---------- 어도와 품계석 ----------
  root.add(box(6.4, 0.16, 62, stoneLight, 0, 0, 40));
  const rank = new Rng(7);
  for (let i = 0; i < 12; i++) {
    for (const side of [-1, 1]) {
      const z = 49 + i * 4;
      const s = box(0.55, 1.15 + rank.range(-0.05, 0.05), 0.55, stoneDark, side * 10, 0, z);
      root.add(s);
      root.add(box(0.44, 0.24, 0.44, stoneDark, side * 10, 1.1, z));
    }
  }

  // ---------- 행각 ----------
  const corridor = (cx, z0, z1) => {
    const len = z1 - z0;
    const g = new THREE.Group();
    g.add(box(8, 0.9, len, stone, 0, 0, 0));
    g.add(box(0.5, 4.3, len, plaster, cx > 0 ? -2.6 : 2.6, 0.9, 0));
    const cols = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.22, 4.3, 10), red, Math.ceil(len / 4.2) + 1);
    cols.castShadow = true;
    for (let i = 0; i < cols.count; i++) {
      m4.makeTranslation(cx > 0 ? 2.2 : -2.2, 0.9 + 2.15, -len / 2 + i * 4.2);
      cols.setMatrixAt(i, m4);
    }
    g.add(cols);
    g.add(box(0.6, 0.8, len, band, cx > 0 ? 2.2 : -2.2, 5.0, 0));
    // 용마루가 x 방향으로 나오는 지붕을 만든 뒤 90도 돌려서 긴 방향을 z 에 맞춘다는 뜻
    const roof = roofGeometry({ hx: len / 2 + 1.2, hz: 5.4, rise: 2.2, gx: 1, curve: 1.2, lift: 0.5, nx: 60, nz: 24 });
    const rg = new THREE.Group();
    rg.add(mesh(roof.top, roofTile), mesh(roof.under, rafters, { cast: false }), mesh(roof.rim, roofTile));
    rg.rotation.y = Math.PI / 2;
    rg.position.y = 5.8;
    g.add(rg);
    g.position.set(cx, 0, (z0 + z1) / 2);
    return g;
  };
  // 동서 행각. 폭이 좁은 쪽이 x 가 되도록 지붕을 만든 거라 길이는 z 방향이라는 뜻
  root.add(corridor(-60, -12, 98), corridor(60, -12, 98));

  // 근정문
  const gate = buildTwoStory({ bay: 5.2, bayZ: 3.6, nx: 3, nz: 2, h1: 5.0, floorY: 0.8, textures, red, band, lattice, rafters, roofTile, dark, stone, stoneDark, open: true, single: true });
  gate.position.set(0, 0, 103);
  gate.rotation.y = 0;
  root.add(box(30, 0.8, 14, stoneLight, 0, 0, 103));
  root.add(gate);
  // 문 양옆으로 이어지는 낮은 담
  root.add(box(36, 4.2, 1.2, plaster, -33, 0, 103), box(36, 4.2, 1.2, plaster, 33, 0, 103));

  // ---------- 배경 산 (북악산, 인왕산) ----------
  root.add(mountain({ x: 0, z: -1250, w: 3400, d: 1500, h: 360, seed: 3, textures }));
  root.add(mountain({ x: -1250, z: -150, w: 1500, d: 2600, h: 240, seed: 9, textures, rock: true }));
  root.add(mountain({ x: 1700, z: -300, w: 1500, d: 2400, h: 120, seed: 14, textures }));

  const focus = {
    center: new THREE.Vector3(0, 11, 0),
    size: 64,
    height: 24,
    front: new THREE.Vector3(0, 0, 1),
    eye: 1.65,
    clearance: 0.9,
    // 카메라가 월대 위로 올라섰을 때 파고들지 않게 땅 높이를 알려 준다는 뜻
    groundAt: (x, z) => {
      if (Math.abs(x) < 27 && z > -17 && z < 23) return TIER * 2;
      if (Math.abs(x) < 33 && z > -17 && z < 39) return TIER;
      return 0;
    },
    // 걸어 들어가는 장면: 근정문에서 월대 앞까지 어도를 따라간다는 뜻
    walk: { from: new THREE.Vector3(0, 1.65, 84), to: new THREE.Vector3(0, 1.65, 46), look: new THREE.Vector3(0, 8.5, 0) },
    // 가까이 보는 장면: 공포·처마·난간 같은 디테일 자리라는 뜻
    details: [
      { pos: new THREE.Vector3(7.5, 5.2, 33), look: new THREE.Vector3(2, 8.6, 12) },
      { pos: new THREE.Vector3(-22, 3.4, 33), look: new THREE.Vector3(-30, 3.8, 26) },
      { pos: new THREE.Vector3(30, 6.4, 40), look: new THREE.Vector3(14, 12.6, 12) },
    ],
  };
  return { root, focus };
}

/** 정면 nx칸 측면 nz칸 건물. single 이면 1층 지붕만, 아니면 중층 지붕이라는 뜻 */
function buildTwoStory({ bay, bayZ, nx, nz, h1, floorY, textures, red, band, lattice, rafters, roofTile, dark, stone, stoneDark, open, single = false }) {
  const g = new THREE.Group();
  g.position.y = floorY;
  const hw = (bay * nx) / 2, hd = (bayZ * nz) / 2;

  // 건물 안쪽은 어둡게 막아 둔다는 뜻
  g.add(box(hw * 2 - 0.6, h1, hd * 2 - 0.6, dark, 0, 0, 0));

  // 기둥과 초석
  const colGeo = new THREE.CylinderGeometry(0.34, 0.38, h1, 14);
  const pad = new THREE.CylinderGeometry(0.62, 0.7, 0.35, 14);
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= nz; j++) {
      if (i > 0 && i < nx && j > 0 && j < nz) continue;
      const x = -hw + i * bay, z = -hd + j * bayZ;
      const c = mesh(colGeo, red); c.position.set(x, 0.35 + h1 / 2, z); g.add(c);
      const p = mesh(pad, stoneDark); p.position.set(x, 0.17, z); g.add(p);
    }
  }
  // 정면 창호: 가운데 칸은 열어 둔다는 뜻
  const wallH = h1 - 1.0;
  for (let i = 0; i < nx; i++) {
    const x = -hw + (i + 0.5) * bay;
    const mid = open && i === Math.floor(nx / 2);
    if (!mid) g.add(box(bay - 0.8, wallH, 0.22, lattice, x, 0.6, hd - 0.35));
    else g.add(box(bay - 0.8, wallH, 0.2, dark, x, 0.6, hd - 0.9));
    g.add(box(bay - 0.5, 0.55, 0.3, red, x, 0.35, hd - 0.3));          // 하방
    g.add(box(bay - 0.4, 0.28, 0.34, red, x, h1 - 0.3, hd - 0.3));     // 창방
  }
  for (const s of [-1, 1]) {
    for (let j = 0; j < nz; j++) g.add(box(0.22, wallH, bayZ - 0.8, lattice, s * (hw - 0.35), 0.6, -hd + (j + 0.5) * bayZ));
  }
  g.add(box(hw * 2 - 0.5, wallH, 0.22, red, 0, 0.6, -(hd - 0.35)));   // 뒷벽은 한 번만 세운다는 뜻

  // 다포 띠
  const bandH = 1.7;
  g.add(box(hw * 2 + 1.0, bandH, hd * 2 + 1.0, band, 0, h1 + 0.35, 0));

  // 아래 지붕
  const y1 = h1 + 0.35 + bandH;
  const over = 4.4;
  const lowerRoof = roofGeometry({ hx: hw + over, hz: hd + over, rise: single ? 5.2 : 4.4, gx: single ? 1.5 : 1.9, lift: 1.4 });
  const lr = new THREE.Group();
  lr.add(mesh(lowerRoof.top, roofTile), mesh(lowerRoof.under, rafters, { cast: false }), mesh(lowerRoof.rim, roofTile));
  lr.position.y = y1 + 0.5;
  g.add(lr);
  if (single) { ridgeOrnament(g, lr.position.y + (single ? 5.2 : 4.4) + 0.2, hw + over, hd + over, 1.5, roofTile, stoneDark); return g; }

  // 위층 몸체
  const bh = 4.3;
  const bx = hw * 0.72, bz = hd * 0.62;
  const by = y1 + 0.5 + 2.4;
  g.add(box(bx * 2, bh, bz * 2, dark, 0, by, 0));
  const upLat = [[0, bz], [0, -bz]];
  for (const [, z] of upLat) {
    for (let i = 0; i < 5; i++) {
      const x = -bx + ((i + 0.5) * bx * 2) / 5;
      g.add(box((bx * 2) / 5 - 0.6, bh - 1.0, 0.2, lattice, x, by + 0.4, z + (z > 0 ? 0.05 : -0.05)));
    }
  }
  for (const s of [-1, 1]) g.add(box(0.2, bh - 1.0, bz * 2 - 1, lattice, s * bx, by + 0.4, 0));
  const upCols = new THREE.CylinderGeometry(0.28, 0.3, bh, 12);
  for (let i = 0; i <= 5; i++) {
    for (const z of [-bz, bz]) { const c = mesh(upCols, red); c.position.set(-bx + (i * bx * 2) / 5, by + bh / 2, z); g.add(c); }
  }
  for (const s of [-1, 1]) { const c = mesh(upCols, red); c.position.set(s * bx, by + bh / 2, 0); g.add(c); }
  g.add(box(bx * 2 + 1.0, 1.5, bz * 2 + 1.0, band, 0, by + bh, 0));

  // 위 지붕
  const y2 = by + bh + 1.5 + 0.5;
  const upperRoof = roofGeometry({ hx: bx + 5.2, hz: bz + 5.0, rise: 7.2, gx: 2.0, lift: 1.6 });
  const ur = new THREE.Group();
  ur.add(mesh(upperRoof.top, roofTile), mesh(upperRoof.under, rafters, { cast: false }), mesh(upperRoof.rim, roofTile));
  ur.position.y = y2;
  g.add(ur);
  ridgeOrnament(g, y2 + 7.2 + 0.15, bx + 5.2, bz + 5.0, 2.0, roofTile, stoneDark);
  return g;
}

/** 용마루와 양끝 취두라는 뜻 */
function ridgeOrnament(g, y, hx, hz, gx, mat, accent) {
  const half = Math.max(1, hx - hz / gx);
  g.add(box(half * 2 + 0.4, 0.55, 0.9, mat, 0, y, 0));
  for (const s of [-1, 1]) {
    const w = box(0.9, 1.6, 1.1, accent, s * (half + 0.1), y, 0);
    g.add(w);
  }
}

/** 소리 없이 멀리 서 있는 산. 낮은 곳은 숲 초록, 높은 곳은 바위 빛으로 칠한다는 뜻 */
function mountain({ x, z, w, d, h, seed, textures, rock = false }) {
  const nx = 120, nz = 70;
  const { fbm, ridged } = createNoise(seed);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const col = new Float32Array((nx + 1) * (nz + 1) * 3);
  const idx = [];
  const forest = new THREE.Color(0x3f5236), stoneC = new THREE.Color(rock ? 0x8e897e : 0x6f6a5e), tmp = new THREE.Color();
  let k = 0;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = i / nx - 0.5, v = j / nz;
      const shape = Math.max(0, 1 - Math.pow(Math.abs(u) * 2, 1.7)) * Math.pow(Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.5), 1.4) * (1 - 0.5 * v);
      // 큰 덩어리(fbm)에 뾰족한 능선(ridged)을 섞어 한국 산 같은 암릉을 낸다는 뜻
      const n = Math.min(1.1, Math.max(0.35, 0.75 + 0.9 * fbm(u * 3.2 + 10, v * 2.6)));
      const crag = ridged(u * 7, v * 5 + 4);
      const y = h * shape * n * (0.72 + 0.42 * crag);
      pos[k] = u * w; pos[k + 1] = y; pos[k + 2] = -v * d + d / 2;
      const rockMix = Math.min(1, Math.max(0, (y / h - (rock ? 0.18 : 0.45)) / 0.3));
      tmp.copy(forest).lerp(stoneC, rockMix);
      col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b;
      k += 3;
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d2 = c + 1;
      idx.push(a, b, c, b, d2, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const m = mesh(geo, mat, { cast: false });
  m.position.set(x, -2, z);
  return m;
}
