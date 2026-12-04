// 01 경복궁 근정전. 치수는 아직 대략값이라는 뜻 (build-log/01-근정전.md 에서 출처 확인 중)
// 좌표: 건물 정면이 +Z 를 보고, 어도는 +Z 쪽 근정문까지 뻗는다. 땅 높이는 y=0 이라는 뜻
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.js';
import { buildScenery } from './scenery.js';
import { outerGround } from './scenery-ground.js';
import {
  stoneMaterial, paint, tileMaterial, dancheongBand, mesh, GRANITE,
  woodColumn, woodColumnTextured, bakseokYardMaterial, bakseokBlockMaterial, graniteTextured, plasterWallTextured, woodBeam, plasterWall, yangseong, marbleStone, vcolWeathered, dancheongGongpo, dancheongBoard,
} from './kit.js';
import {
  Batch, instanced, buildHall, xf, tintPaint, plaqueMaterial,
  deumeGeo, hyangroGeo,
} from './parts.js';
import { seosuModelLods, seosuKind } from '../library/structure/statue-seosu.js';
import { createNight, heightSampler } from '../render/night.js';
import { NIGHT_LIGHTS } from './geunjeongjeon-night.js';
import {
  bevelGeo, lodChunks, seosuDetailGeo, seosuFarGeo, balusterSegGeo, pumgyeShapeGeo, pumgyeTabGeos, bonghwangGeo, isuGeo,
} from './parts-detail.js';

const TIER = 1.36;         // 월대 한 단 높이. 상하 합 2.72m 에 맞췄다는 뜻 (계단 여섯 칸이면 한 칸 약 0.23m)
// 중층 본당: 아래층은 기둥 높이를 낮추고 처마를 깊게, 위층은 한 칸 안으로 들인다는 뜻
const HALL_LOWER = {
  bays: [5.29, 6.53, 6.84, 6.53, 5.29], baysZ: [5.29, 3.42, 3.42, 3.42, 5.29],   // 정면 17·21·22·21·17척, 측면 17·11·11·11·17척
  colH: 4.84, ovh: 5.2, rise: 2.8, run: 6.5, open: [0, 2, 4], lift: 0.8, swell: 0.7, kx: 1.3, nearWindows: true,
};
const HALL_UPPER = {
  bays: [3.9, 6.53, 6.84, 6.53, 3.9], baysZ: [3.89, 3.42, 3.42, 3.42, 3.89],   // 위층은 모서리 퇴칸만 줄어 폭이 아래의 0.91배
  colH: 4.1, ovh: 5.0, rise: 4.6, scale: 0.85, pad: false, lift: 0.9, swell: 0.7, kx: 1.4, plaque: {}, nearWindows: true,
};

export function build({ textures, atmosphere }) {
  const root = new THREE.Group();
  root.name = 'geunjeongjeon';

  const stone = stoneMaterial(textures, { base: GRANITE.mid, tile: 56, cells: 1 });
  const stoneLight = stoneMaterial(textures, { base: GRANITE.light, tile: 40, cells: 1.4 });
  const stoneDark = stoneMaterial(textures, { base: GRANITE.dark, tile: 30, cells: 1.6 });
  const dark = paint(0x0b0907, 1);
  const wood = woodBeam(textures);
  const M = {
    textures, dark, stone, stoneLight, stoneDark,
    woodColumn: woodColumnTextured(textures), woodBeam: wood, plaster: plasterWall(textures), plasterTex: plasterWallTextured(textures), yangseong: yangseong(textures),
    roofTile: tileMaterial(textures), band: dancheongBand(textures),
    plaque: plaqueMaterial(), plaqueFrame: tintPaint(0x14100c, 0.6),
    vcol: vcolWeathered(textures), vcolDouble: vcolWeathered(textures, { double: true }),
    tint: tintPaint(0xffffff, 0.7), makse: tintPaint(0x9a9d97, 0.55),
    board: dancheongBoard(textures),
  };
  const gongpoMats = new Map();   // 공포 재질은 단 수마다 하나씩이라는 뜻
  M.gongpoMat = (t) => { if (!gongpoMats.has(t)) gongpoMats.set(t, dancheongGongpo(textures, { tiers: t })); return gongpoMats.get(t); };
  const rng = new Rng(11);

  // ---------- 땅: 바깥은 흙, 조정은 박석 ----------
  root.add(outerGround({ textures }));   // 풀밭·흙길이 섞인 바깥 땅은 scenery-ground.js 에 있다는 뜻

  const S = new Batch();   // 돌로 된 것(월대·계단·난간·어도)을 한 통에 모은다는 뜻
  // 합치는 통에서만 텍스처판 화강암으로 바꿔친다는 뜻 (톤은 담홍 화강암 세 단계)
  S.swap = new Map([
    [stone, graniteTextured(textures, { tint: [1, 1, 1] })],
    [stoneLight, graniteTextured(textures, { tint: [1.1, 1.06, 1.02] })],
    [stoneDark, graniteTextured(textures, { tint: [0.84, 0.82, 0.8] })],
  ]);
  const PI = Math.PI;

  // 마당 평면 uv 를 월드 (x/8, -z/8) 로 다시 써서 구운 박석 그림이 8m 한 장으로 앉게 한다는 뜻 (회전·위치는 아래와 같다)
  const yardGeo = new THREE.PlaneGeometry(120, 150);
  const yp = yardGeo.attributes.position, yu = yardGeo.attributes.uv;
  for (let i = 0; i < yp.count; i++) yu.setXY(i, yp.getX(i) / 8, (yp.getY(i) - 55) / 8);
  const yard = mesh(yardGeo, bakseokYardMaterial(textures), { cast: false });
  yard.rotation.x = -Math.PI / 2;
  yard.position.set(0, 0, 55);
  root.add(yard);

  // 근경 박석 돌 상자(pave)는 걷어냈다는 뜻: 마당 평면 하나가 근경까지 불규칙 판석 그림으로 맡는다 (줄눈 모양이 36m 에서 끊기지 않게)

  // ---------- 월대: 2단. 지대석 · 면석 · 갑석을 겹쳐 쌓는다는 뜻 ----------
  // 크기는 궁궐지 척수(1척 0.311m)를 미터로 옮긴 값. 동서 폭은 건물 30.5m 에 양옆 4.9m 와 4.8m 씩이라는 뜻
  const UP = { x0: -20.2, x1: 20.2, z0: -15.6, z1: 26.0 };
  const LO = { x0: -25.0, x1: 25.0, z0: -20.4, z1: 32.4 };
  // 면석은 장대석 두 단을 어긋나게 쌓는다. 가까울 때만 그리고 멀면 안쪽 몸체 상자만 남긴다는 뜻
  const faceStones = [], faceStoneC = [];
  const STONE_L = 1.5, STONE_H = 0.46, STONE_D = 0.46;
  const tier = (r, y) => {
    const w = r.x1 - r.x0, d = r.z1 - r.z0, cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    S.slab(stoneDark, w + 0.9, 0.22, d + 0.9, cx, y, cz, { b: 0.04 });                       // 지대석
    S.slab(stoneLight, w - 0.1, TIER - 0.08, d - 0.1, cx, y, cz, { b: 0.02 });                // 몸체(장대석 뒤에 숨는다)
    // 갑석: 윗면은 넓고 아래는 한 단 깎은 두 겹, 모서리는 베벨
    S.slab(stone, w + 0.5, 0.2, d + 0.5, cx, y + TIER - 0.2, cz, { b: 0.05 });
    S.slab(stoneLight, w + 0.3, 0.12, d + 0.3, cx, y + TIER - 0.3, cz, { b: 0.03 });
    const run = (len, put) => {
      const n = Math.max(1, Math.round(len / STONE_L));
      for (let k = 0; k < n; k++) put(((k + 0.5) / n) * len - len / 2, len / n);
    };
    for (let c = 0; c < 2; c++) {
      const yy = y + 0.2 + c * (STONE_H - 0.02) + STONE_H / 2;
      const off = c ? 0.5 : 0;
      const jit = () => rng.range(-0.012, 0.012);
      for (const sz of [-1, 1]) {
        run(w - 2 * STONE_D, (u, l) => { faceStones.push(xf(cx + u + off * (l / 3) + jit(), yy, cz + sz * (d / 2 - STONE_D / 2 + 0.01), 0, 0, 0, l / STONE_L, 1, 1)); });
        run(d - 2 * STONE_D, (u, l) => { faceStones.push(xf(cx + sz * (w / 2 - STONE_D / 2 + 0.01), yy, cz + u + off * (l / 3) + jit(), 0, PI / 2, 0, l / STONE_L, 1, 1)); });
      }
      // 모서리는 한 덩이 우석
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) faceStones.push(xf(cx + sx * (w / 2 - STONE_D / 2 + 0.01), yy, cz + sz * (d / 2 - STONE_D / 2 + 0.01), 0, 0, 0, STONE_D / STONE_L * 1.04, 1, 1.04));
    }
  };
  tier(LO, 0);
  tier(UP, TIER);
  lodChunks(root, [{ geo: bevelGeo(STONE_L, STONE_H, STONE_D, 0.03), dist: 0 }, { geo: null, dist: 45 }], stoneLight, faceStones, { chunk: 10 });
  const floorY = TIER * 2;

  // 이수(용 머리 배수구): 하월대 옆면에 일정 간격으로 내민다는 뜻 (옆모습 윤곽을 압출한 용머리)
  const isu = [];
  const spout = (x, z, yaw) => isu.push(xf(x, TIER * 0.45, z, 0, yaw, 0));
  for (let x = -21; x <= 21; x += 7) if (Math.abs(x) > 6) spout(x, LO.z1 + 0.3, 0);
  for (let x = -21; x <= 21; x += 7) if (Math.abs(x) > 5) spout(x, LO.z0 - 0.3, PI);
  for (let z = -14; z <= 28; z += 7) if (Math.abs(z - 0) > 9.5) { spout(LO.x1 + 0.3, z, PI / 2); spout(LO.x0 - 0.3, z, -PI / 2); }
  root.add(instanced(isuGeo(), stoneLight, isu));

  // 계단: 한 단마다 남 1 · 북 1 · 동 2 · 서 2 곳(경복궁영건일기). 6칸, 한 칸 높이 약 0.2m 라는 뜻
  // 양옆은 소맷돌(계단 옆 벽)이 계단처럼 따라 올라가고, 맨 아래에는 용머리가 나온다
  const stairs = (ox, oz, yaw, width, baseY, way = false, h = TIER) => {
    const steps = 6, rise = h / steps, run = 0.42;
    const F = xf(ox, baseY, oz, 0, yaw, 0);
    S.frame = F;
    for (let k = 0; k < steps; k++) {
      const depth = (steps - k) * run + 0.4;
      const zc = -0.4 + depth / 2;
      S.slab(stoneLight, width, rise * (k + 1), depth, 0, 0, zc);
      for (const s of [-1, 1]) S.slab(stone, 0.46, rise * (k + 1) + 0.42, depth, s * (width / 2 + 0.1), 0, zc);
    }
    // 소맷돌 위를 비스듬한 돌로 덮어 계단 따라 매끈하게 내려오게 한다는 뜻 (아래는 계단식 벽이라 틈이 안 생긴다)
    // 코너(계단 앞모서리)를 잇는 선은 맨 윗단 높이 h 에서 한 칸(rise) 더 올라간 곳을 지난다
    const tot = steps * run, an = Math.atan2(h, tot), slope = h / tot, sn = Math.sin(an), cs = Math.cos(an);
    const lineY = (z) => h + rise - z * slope;
    {
      const zt = -0.3, zb = tot + 0.2, zc = (zt + zb) / 2, ln = (zb - zt) / cs;
      for (const s of [-1, 1]) {
        S.frame = new THREE.Matrix4().multiplyMatrices(F, xf(s * (width / 2 + 0.1), lineY(zc) + 0.27 * cs, zc + 0.27 * sn, an, 0, 0));
        S.slab(stone, 0.5, 0.3, ln, 0, -0.15, 0);
        S.slab(stoneLight, 0.34, 0.06, ln - 0.1, 0, 0.15, 0);
      }
      S.frame = F;
    }
    for (const s of [-1, 1]) {
      S.slab(stoneDark, 0.4, 0.34, 0.5, s * (width / 2 + 0.1), 0, steps * run + 0.2);
      S.slab(stoneDark, 0.3, 0.2, 0.26, s * (width / 2 + 0.1), 0.34, steps * run + 0.28);
    }
    S.frame = null;
    if (!way) return;
    // 답도: 가운데 비스듬히 놓인 큰 돌판. 코너 선보다 살짝 위에 얹고 아래는 계단 속에 박아서 틈이 안 생긴다는 뜻
    {
      const zt = 0.3, zb = tot + 0.15, zc = (zt + zb) / 2, ln = (zb - zt) / cs;
      S.frame = new THREE.Matrix4().multiplyMatrices(F, xf(0, lineY(zc) - 0.18, zc, an, 0, 0));
      S.slab(stoneDark, 2.8, 0.5, ln, 0, -0.25, 0);
      // 가장자리 테두리 돌과 봉황 양각 판 (날개 편 새 윤곽을 압출한 것)
      for (const sx of [-1, 1]) S.slab(stone, 0.14, 0.06, ln - 0.1, sx * 1.28, 0.25, 0, { b: 0.02 });
      // 봉황은 두 마리, 판 길이(ln) 안에 쏙 들어가게 앞뒤로 앉힌다는 뜻 (예전엔 앞 모서리 밖으로 삐져나왔다)
      for (const t of [-0.26, 0.26]) S.add(bonghwangGeo(), stoneLight, xf(0, 0.27, t * ln, 0, 0, 0, 0.97));
      S.frame = null;
    }
  };
  const ring = (r, baseY) => {
    stairs(0, r.z1 + 0.25, 0, 7.6, baseY, true);
    stairs(0, r.z0 - 0.25, PI, 4.4, baseY);
    for (const zz of [-7, 7]) { stairs(r.x1 + 0.25, zz, PI / 2, 3.6, baseY); stairs(r.x0 - 0.25, zz, -PI / 2, 3.6, baseY); }
  };
  ring(LO, 0);
  ring(UP, TIER);

  // ---------- 난간: 하엽동자 + 지복석 + 엄지석, 법주 위에 서수상 ----------
  const balusters = [], seosu = [], seosuBy = { haechi: [], horse: [], wolf: [] };   // seosuBy 는 블렌더 서수 종류별 행렬이라는 뜻
  const seosuModel = seosuModelLods(textures);   // 블렌더 모델이 읽혔으면 그걸 쓰고, 아니면 옛 코드 모델이라는 뜻
  const rail = (x0, z0, x1, z1, y0, outYaw) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const ry = Math.atan2(x1 - x0, z1 - z0);
    const F = xf(x0, y0, z0, 0, ry, 0);
    S.frame = F;
    S.slab(stone, 0.36, 0.2, len + 0.3, 0, 0, len / 2);
    S.slab(stone, 0.44, 0.22, len + 0.3, 0, 0.8, len / 2);
    S.slab(stoneLight, 0.3, 0.06, len + 0.3, 0, 1.02, len / 2);
    const n = Math.max(1, Math.round(len / 3.9));
    for (let k = 0; k <= n; k++) {
      const s = (k * len) / n;
      S.slab(stone, 0.54, 0.24, 0.54, 0, 0, s);
      S.slab(stone, 0.4, 1.0, 0.4, 0, 0.24, s);
      S.slab(stoneLight, 0.52, 0.12, 0.52, 0, 1.22, s);
      S.slab(stoneLight, 0.34, 0.1, 0.34, 0, 1.34, s);
      if (seosuModel) {
        const side = outYaw === 0 ? 'S' : outYaw === PI ? 'N' : outYaw > 0 ? 'E' : 'W';
        seosuBy[seosuKind(side, k)].push(new THREE.Matrix4().multiplyMatrices(F, xf(0, 1.44 - seosuModel.sink, s, 0, outYaw - ry, 0, seosuModel.scale)));
      } else seosu.push(new THREE.Matrix4().multiplyMatrices(F, xf(0, 1.44, s, 0, outYaw - ry, 0, 1.55)));
      if (k < n) {
        const seg = len / n, m = Math.max(1, Math.floor((seg - 0.5) / 0.5));
        for (let j = 0; j < m; j++) balusters.push(new THREE.Matrix4().multiplyMatrices(F, xf(0, 0.18, s + ((j + 0.5) * seg) / m)));
      }
    }
    S.frame = null;
  };
  // 한 변을 계단 자리만 비우고 이어서 놓는다는 뜻. gaps 는 변을 따라 [시작, 끝] 목록
  const side = (a0, a1, gaps, put) => {
    let x = a0;
    for (const [g0, g1] of gaps) { if (g0 > x) put(x, g0); x = g1; }
    if (x < a1) put(x, a1);
  };
  const doRail = (r, y0, gapS, gapN, gapEW) => {
    const x0 = r.x0 + 0.2, x1 = r.x1 - 0.2, z0 = r.z0 + 0.2, z1 = r.z1 - 0.2;
    side(x0, x1, gapS, (a, b) => rail(a, z1, b, z1, y0, 0));
    side(x0, x1, gapN, (a, b) => rail(a, z0, b, z0, y0, PI));
    side(z0, z1, gapEW, (a, b) => { rail(x1, a, x1, b, y0, PI / 2); rail(x0, a, x0, b, y0, -PI / 2); });
  };
  doRail(LO, TIER, [[-4.25, 4.25]], [[-2.85, 2.85]], [[-9.25, -4.75], [4.75, 9.25]]);
  doRail(UP, floorY, [[-4.25, 4.25]], [[-2.85, 2.85]], [[-9.25, -4.75], [4.75, 9.25]]);
  // 하엽동자와 서수는 가까우면 상세형, 멀면 단순형이라는 뜻 (그림자는 단순형만)
  lodChunks(root, [{ geo: balusterSegGeo(16), dist: 0 }, { geo: balusterSegGeo(6, true), dist: 26 }], stone, balusters, { chunk: 9 });
  if (seosuModel) for (const kind of Object.keys(seosuBy)) lodChunks(root, seosuModel.kinds[kind], seosuModel.material, seosuBy[kind], { chunk: 20 });
  else lodChunks(root, [{ geo: seosuDetailGeo(), dist: 0 }, { geo: seosuFarGeo(), dist: 30 }], stoneLight, seosu, { chunk: 12 });

  // ---------- 본당 ----------
  const hall = buildHall({ M, seed: 3, lower: HALL_LOWER, upper: HALL_UPPER });
  hall.group.position.y = floorY;
  root.add(hall.group);

  // ---------- 월대 위 소품: 드므(큰 청동 항아리) · 향로 ----------
  const bronze = tintPaint(0x6a5a3a, 0.55, 0.25);   // 그늘에서 칠흑이 되지 않게 밝은 청동색에 금속성은 낮춘다는 뜻
  bronze.emissive = new THREE.Color(0x1e160c);   // 그늘에서도 완전한 칠흑이 되지 않게 최소 밝기를 준다는 뜻
  const deume = [], hyangro = [];
  const pedestal = (x, y, z, w) => { S.slab(stoneDark, w, 0.5, w, x, y, z); S.slab(stone, w + 0.5, 0.18, w + 0.5, x, y, z); };
  for (const s of [-1, 1]) {
    pedestal(s * 15.5, floorY, 19.5, 1.7);
    deume.push(xf(s * 15.5, floorY - 0.06, 19.5, 0, 0, 0, 1.05));   // 항아리 바닥(로컬 0.5)이 받침 윗면(0.5)에 딱 앉게 낮췄다는 뜻
    pedestal(s * 9.0, floorY, 20.2, 1.9);
    hyangro.push(xf(s * 9.0, floorY + 0.47, 20.2, 0, rng.range(0, 6), 0, 1.15));
    pedestal(s * 12.5, TIER, 28.0, 1.9);
    hyangro.push(xf(s * 12.5, TIER + 0.47, 28.0, 0, rng.range(0, 6), 0, 1.15));
    pedestal(s * 20.5, TIER, 28.5, 1.7);
    deume.push(xf(s * 20.5, TIER - 0.06, 28.5, 0, 0, 0, 1.05));
  }
  root.add(instanced(deumeGeo(), bronze, deume));
  root.add(instanced(hyangroGeo(), bronze, hyangro));

  // ---------- 어도와 품계석 ----------
  // 어도는 가운데 줄이 한 뼘 높고 양옆이 낮은 세 줄 길이라는 뜻
  // 어도는 마당 박석 그림을 미터 uv 로 읽는다는 뜻 (옛 절차 재질은 8m 위에서 사각 깍두기 모자이크로 보였다)
  const doMid = bakseokBlockMaterial(textures, { tint: [1.07, 1.05, 1.0] });
  const doSide = bakseokBlockMaterial(textures, { tint: [0.97, 0.95, 0.92] });
  S.slab(doMid, 3.4, 0.22, 61, 0, 0, 65.5);
  S.slab(doSide, 1.7, 0.13, 61, -2.55, 0, 65.5);
  S.slab(doSide, 1.7, 0.13, 61, 2.55, 0, 65.5);
  const rank = [], tabs = [];
  const tabGeos = pumgyeTabGeos();
  for (let i = 0; i < 12; i++) {
    for (const sd of [-1, 1]) {
      const z = 42 + i * 4.1 + rng.range(-0.04, 0.04);
      const yaw = sd > 0 ? -PI / 2 : PI / 2;
      const sc = 1 + rng.range(-0.03, 0.03);
      rank.push(xf(sd * 8.5, 0, z, 0, yaw + rng.range(-0.02, 0.02), 0, sc));
      tabs.push(xf(sd * 8.5 - sd * 0.15, 0.7 * sc, z, 0, yaw, 0));
    }
  }
  const marble = marbleStone(textures);
  root.add(instanced(pumgyeShapeGeo(), marble, rank.slice(1)));
  root.add(instanced(pumgyeShapeGeo(), marbleStone(textures, { base: 0xd8cba0 }), rank.slice(0, 1)));
  // 표지판은 밝은 석재색 틀과 한 뼘 들어간 조금 어두운 면(칠흑 평면이 아니라는 뜻)
  root.add(instanced(tabGeos.frame, M.tint, tabs, { colors: tabs.map(() => new THREE.Color(0xcfc6b2)), cast: false }));
  root.add(instanced(tabGeos.face, M.tint, tabs, { colors: tabs.map(() => new THREE.Color(0x9a8e78)), cast: false }));
  // 조정 박석 사이 배수 홈: 가늘고 어두운 줄을 몇 가닥 긋는다는 뜻
  const drain = new Batch();
  for (let k = 0; k < 6; k++) {
    const z = 40 + k * 9.3;
    drain.box(M.vcol, 44, 0.02, 0.12, -34, 0.0, z, { color: 0x55504a });
    drain.box(M.vcol, 44, 0.02, 0.12, 34, 0.0, z + 1.2, { color: 0x55504a });
  }
  for (const x of [-12.5, -22, -42, 12.5, 22, 42]) drain.box(M.vcol, 0.12, 0.02, 52, x, 0.0, 66, { color: 0x55504a });
  drain.flush(root, { cast: false });

  // ---------- 행각: 긴 한 칸 건물을 눕혀서 조정 양옆에 둔다는 뜻 ----------
  const corridor = (cx, z0, z1, yaw) => {
    const bays = Math.round((z1 - z0) / 4.2);
    const cor = buildHall({
      M, seed: 5,
      lower: { nx: bays, bay: (z1 - z0) / bays, nz: 2, bayZ: 3.4, colH: 3.7, ovh: 2.8, rise: 2.6, tiers: 2, doors: 'void', plasterBack: true, open: Array.from({ length: bays }, (_, i) => i), lift: 0.5, swell: 0.4, pad: true, deep: 1.15 },
    });
    cor.group.rotation.y = yaw;
    cor.group.position.set(cx, 0.9, (z0 + z1) / 2);
    S.slab(stone, 9.4, 0.9, z1 - z0 + 2.4, cx, 0, (z0 + z1) / 2);
    root.add(cor.group);
  };
  corridor(-60, -12, 98, PI / 2);
  corridor(60, -12, 98, -PI / 2);

  // ---------- 근정문 ----------
  const gate = buildHall({
    M, seed: 8,
    lower: { bays: [5.2, 6.4, 5.2], baysZ: [3.6, 3.6], colH: 4.0, ovh: 4.0, rise: 2.6, run: 4.5, tiers: 3, doors: 'void', open: [1], openBoth: true, leaves: true, nearWindows: true, lift: 0.7, swell: 0.6, kx: 1.2 },
    upper: { bays: [4.4, 5.8, 4.4], baysZ: [3.2, 3.2], colH: 3.4, ovh: 4.0, rise: 4.0, scale: 0.7, tiers: 3, pad: false, lift: 0.8, swell: 0.6, kx: 1.3, nearWindows: true },
  });
  gate.group.position.set(0, 0.8, 103);
  S.slab(stoneLight, 30, 0.8, 14, 0, 0, 103);
  S.slab(stone, 31, 0.2, 15, 0, 0.6, 103);
  stairs(0, 96.4, PI, 9, 0, false, 0.8);
  root.add(gate.group);
  // 문 양옆으로 이어지는 낮은 담. 위에 기와 모자를 씌운다는 뜻
  const wallB = new Batch();
  const wall = (cx) => {
    S.slab(stoneDark, 41, 0.7, 1.9, cx, 0, 103);
    wallB.box(M.plasterTex, 40, 3.6, 1.1, cx, 0.6, 103);
    S.slab(stoneDark, 40, 0.18, 1.5, cx, 4.1, 103);
  };
  wall(-36); wall(36);
  wallB.flush(root);
  const capB = new Batch();
  for (const cx of [-36, 36]) {
    capB.box(M.vcol, 41, 0.3, 2.5, cx, 4.3, 103, { color: 0x3a3d42 });
    capB.box(M.vcol, 41, 0.3, 1.5, cx, 4.55, 103, { color: 0x45484d });
    capB.box(M.vcol, 41, 0.22, 0.7, cx, 4.8, 103, { color: 0x575a5e });
  }
  capB.flush(root);

  S.flush(root);

  // ---------- 배경 산 (북악산, 인왕산) ----------
  // 산·숲·나무·근경 소품은 scenery.js 에서 한꺼번에 짓는다는 뜻
  root.add(buildScenery({ textures, M }));

  // ---------- 밤 광원: 선언(geunjeongjeon-night.js)대로 얹는다. 낮엔 통째로 숨어서 낮 화면은 그대로라는 뜻 ----------
  const night = createNight({ atmosphere });
  const far = root.getObjectByName('far-scenery');
  root.updateMatrixWorld(true);
  night.addLights(NIGHT_LIGHTS, { heightAt: heightSampler(far ? far.children : [], { cell: 250, fallback: 0 }) });
  root.add(night.root, night.lights);

  const focus = {
    center: new THREE.Vector3(0, 11, 0),
    size: 64,
    height: 24,
    front: new THREE.Vector3(0, 0, 1),
    eye: 1.65,
    clearance: 0.9,
    // 카메라가 월대 위로 올라섰을 때 파고들지 않게 땅 높이를 알려 준다는 뜻
    groundAt: (x, z) => {
      if (x > UP.x0 - 0.3 && x < UP.x1 + 0.3 && z > UP.z0 - 0.3 && z < UP.z1 + 0.3) return floorY;
      if (x > LO.x0 - 0.3 && x < LO.x1 + 0.3 && z > LO.z0 - 0.3 && z < LO.z1 + 0.3) return TIER;
      return 0;
    },
    // 걸어 들어가는 장면: 근정문에서 월대 앞까지 어도를 따라간다는 뜻
    walk: { from: new THREE.Vector3(0, 1.65, 84), to: new THREE.Vector3(0, 1.65, 46), look: new THREE.Vector3(0, 8.5, 0) },
    // 가까이 보는 장면: 공포·처마·난간 같은 디테일 자리라는 뜻
    details: [
      { pos: new THREE.Vector3(8, 4.2, 20), look: new THREE.Vector3(0, 10.2, 9) },
      // 드므 바로 앞에 붙으면 항아리가 화면을 가리니까 11m쯤 물러나서 난간·서수상·드므를 같이 잡는 자리라는 뜻
      { pos: new THREE.Vector3(-9, 3.4, 36), look: new THREE.Vector3(-21, 3.0, 28.5) },
      { pos: new THREE.Vector3(31, 5.6, 40.5), look: new THREE.Vector3(17, 10.5, 14) },
    ],
  };
  return { root, focus, update: () => night.update() };
}
