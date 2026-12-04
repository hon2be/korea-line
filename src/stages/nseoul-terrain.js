// N서울타워 정상의 땅: 평평한 정상 광장 · 가장자리부터 떨어지는 사면 · 겨울 숲 · 광장 바닥.
// 좌표: 광장 한복판(타워 자리)이 원점이고 y=0 이 광장 바닥. 북쪽이 +z, 동쪽이 -x (진북 기준 northBearingDeg=180).
// 높이는 전부 "광장 바닥 기준 미터"라서 도시 분지는 대략 -205 쯤이라는 뜻
import * as THREE from 'three/webgpu';
import {
  float, vec3, mix, smoothstep, step, floor, fract, abs, max, mod, texture, length, positionWorld, cameraPosition, hash as nodeHash,
} from 'three/tsl';
import { Rng } from '../core/rng.js';
import { hazeLink } from '../render/haze-link.js';
import { createNoise } from '../core/noise.js';
import { terrain, farMaterial } from './scenery-far.js';
import { stoneMaterial } from './kit.js';
import { scatter } from '../library/core/scatter.js';
import { color } from '../library/core/mesh-parts.js';
import { pineModel } from '../library/nature/tree-pine.js';
import { broadleafModel } from '../library/nature/tree-broadleaf.js';
import { treeMaterial } from '../library/material/foliage-bark.js';

const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** 진방위(도)·거리(m) → 장면 좌표. 북이 +z, 동이 -x 라는 뜻 */
export const atBearing = (az, dist) => {
  const a = (az * Math.PI) / 180;
  return [-Math.sin(a) * dist, Math.cos(a) * dist];
};

// ---------- 광장과 정상 ----------
// 광장은 타원: 북쪽으로 넓고 남쪽은 타워 앞 50m 에서 끊긴다. 로드뷰 노드 간격(약 15m)으로 어림한 값이라 '추정'이라는 뜻
export const PLAZA = { cx: 0, cz: 25, ax: 100, az: 75 };
/** 광장 타원 안쪽 정도. 1 이면 가장자리, 작을수록 안쪽이라는 뜻 */
export const plazaQ = (x, z) => Math.hypot((x - PLAZA.cx) / PLAZA.ax, (z - PLAZA.cz) / PLAZA.az);

// ---------- 도시 분지 ----------
// 정상 지반 해발 243m(02-materials 검색요약×2), 시가지는 해발 약 38m(추정) → 분지 바닥은 광장보다 약 205m 아래
export const BASIN = -205;
// 한강 중심선: 다리 좌표로 잰 방위·거리(02-materials §10, 지도 계산)를 장면 좌표로 옮긴 점들 [x, z].
// 마포(247°,5.0km) 원효(234°,4.5) 한강대교(214°,4.8) 동작(187°,4.5) 반포(170°,4.1) 한남(141°,3.5) 동호(121°,3.45) 성수(111°,4.4) 영동(110°,6.5).
// 양 끝은 지도를 안 재서 완만하게 이은 값이라 '추정'이다. 강폭도 일반 상식(0.8~1.2km)이다
const RIVER_PTS = [[-9500, -3300], [-6108, -2223], [-4108, -1577], [-2957, -1777], [-2208, -2716], [-712, -4038], [556, -4465], [2714, -3959], [3654, -2626], [4599, -1961], [9500, 0]];
/** 한강 중심선 z(x). 점들 사이를 부드러운 3차 곡선(에르미트)으로 잇는다는 뜻 */
export function riverCenterAt(x) {
  const P = RIVER_PTS, n = P.length;
  if (x <= P[0][0]) return P[0][1];
  if (x >= P[n - 1][0]) return P[n - 1][1];
  let k = 0;
  while (P[k + 1][0] < x) k++;
  const slope = (m) => (m <= 0 ? (P[1][1] - P[0][1]) / (P[1][0] - P[0][0]) : m >= n - 1 ? (P[n - 1][1] - P[n - 2][1]) / (P[n - 1][0] - P[n - 2][0]) : (P[m + 1][1] - P[m - 1][1]) / (P[m + 1][0] - P[m - 1][0]));
  const h = P[k + 1][0] - P[k][0], t = (x - P[k][0]) / h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * P[k][1] + (t3 - 2 * t2 + t) * h * slope(k) + (-2 * t3 + 3 * t2) * P[k + 1][1] + (t3 - t2) * h * slope(k + 1);
}
export const RIVER_HALF = 450;
/** 강 중심선까지의 수직 거리(m). 강이 비스듬히 흐르는 곳에서도 강폭이 같게 하려고 기울기로 나눈다는 뜻 */
export function riverDist(x, z) {
  const s = (riverCenterAt(x + 2) - riverCenterAt(x - 2)) / 4;
  return Math.abs(z - riverCenterAt(x)) / Math.sqrt(1 + s * s);
}
const hillNoise = createNoise(77).fbm;

/** 분지 바닥 높이: 시가지는 거의 평평하고, 바깥 산기슭에서 서서히 올라가고, 한강 쪽은 둑으로 내려간다는 뜻 */
export function basinH(x, z) {
  const d = Math.hypot(x, z);
  const foothill = 75 * sm(5500, 14000, d);
  const dz = riverDist(x, z);
  const trough = -26 * sm(RIVER_HALF + 380, RIVER_HALF - 40, dz);
  return BASIN + foothill + trough + hillNoise(x / 900 + 4, z / 900 - 2, 3) * 7 * sm(300, 1500, d);
}

const mountNoise = createNoise(41).fbm;
/** 남산이 분지 위로 솟은 높이(광장 가장자리에서 급하게, 멀수록 완만하게 줄어든다) */
export function moundH(x, z) {
  const dOut = Math.max(0, plazaQ(x, z) - 1) * 70;
  const dr = Math.hypot(x * 0.45, z - PLAZA.cz);
  // 광장 둘레 옹벽(약 12m) → 급사면(약 48m) → 긴 완사면(약 145m). 합계가 분지와의 높이차 205m
  const drop = 12 * sm(0, 16, dOut) + 48 * sm(8, 150, dOut) + 145 * sm(100, 1700, dr);
  const rough = mountNoise(x / 170 + 9, z / 170 - 5, 4) * 16 * sm(30, 220, dOut) * (1 - sm(1100, 1800, dr));
  return Math.max(0, -BASIN - drop + rough);
}

/** 실제 땅 높이: 분지 위에 남산을 얹은 값이라는 뜻 */
export const groundAt = (x, z) => basinH(x, z) + moundH(x, z);

// 겨울 숲 색: 짙은 소나무 · 잎 진 참나무의 회갈색 · 낙엽층 · 드러난 화강암
// 먼 산은 안개 속에서도 읽히도록 더 어둡게 한 벌 (회갈색 활엽수 · 짙은 소나무 · 어두운 화강암)
export const WINTER_FAR = { pine: new THREE.Color(0x24382d), oak: new THREE.Color(0x4f473c), autumn: new THREE.Color(0x5a4d3a), granite: new THREE.Color(0x7d786f) };
export const WINTER = { pine: new THREE.Color(0x2f4a3a), oak: new THREE.Color(0x6a6153), autumn: new THREE.Color(0x76664c), granite: new THREE.Color(0x9a968c) };
const LIFT = 260;   // terrain() 은 높이를 -2 아래로 못 내려서 전부 이만큼 올려 만들고 메시를 내린다는 뜻

/** 사면 재질: 먼 산 재질에 가까이서만 보이는 낙엽층 알갱이와 바위 부스러기 얼룩을 곱한다는 뜻 (멀면 지운다) */
function slopeMaterial(textures) {
  const m = farMaterial(textures, { haze: 0.04 });
  const tex = texture(textures.noise);
  const p = positionWorld.xz;
  const dist = length(positionWorld.sub(cameraPosition));
  const near = float(1).sub(smoothstep(20, 110, dist));
  const litter = mix(float(0.68), float(1.3), tex.sample(p.div(1.3)).b).mul(mix(float(0.84), float(1.16), tex.sample(p.div(0.4)).a));
  const patch = mix(float(0.8), float(1.2), tex.sample(p.div(9)).g);
  m.colorNode = m.colorNode.mul(mix(float(1), litter.mul(patch), near));
  return m;
}

/**
 * 광장 둘레 사면 메시. 가운데가 촘촘하고 바깥이 성긴 극좌표 격자라는 뜻.
 * 남산 능선이 동서로 길어서 반경 4km 까지 깔고, 분지 바닥과 같아지는 삼각형은 지워서 도시 바닥과 겹쳐 깜빡이지 않게 한다
 */
function slopeMesh(textures) {
  const steps = 360, rings = 120, R = 4000;
  const sample = (i, j) => {
    const a = (i / steps) * Math.PI * 2;
    const r = 2 * (R / 2) ** (j / rings);
    const x = PLAZA.cx + Math.sin(a) * r, z = PLAZA.cz - Math.cos(a) * r;   // z 부호가 이래야 삼각형 앞면이 하늘을 본다는 뜻 (hillBelt 와 같은 방향)
    // 사면 아랫자락은 분지 바닥보다 살짝 아래로 눕혀서 도시 바닥 밑으로 숨긴다는 뜻
    const mound = moundH(x, z);
    return [x, z, basinH(x, z) + mound - 0.6 * (1 - sm(0, 4, mound)) - 0.3 * sm(150, 195, mound) + LIFT];   // 광장 쪽은 바닥 판 아래로 0.3m 내린다는 뜻
  };
  const m = terrain({
    nx: steps, nz: rings, wrap: true, sample, relief: LIFT + 205, rock: 0.6, seed: 91, tooth: 0,
    material: slopeMaterial(textures), maxSlope: 0.9, palette: WINTER,
  });
  const geo = m.geometry, P = geo.attributes.position, I = geo.index.array;
  const rise = new Float32Array(P.count);
  for (let v = 0; v < P.count; v++) rise[v] = moundH(P.getX(v), P.getZ(v));
  const keep = [];
  for (let t = 0; t < I.length; t += 3) {
    if (rise[I[t]] > 0.2 || rise[I[t + 1]] > 0.2 || rise[I[t + 2]] > 0.2) keep.push(I[t], I[t + 1], I[t + 2]);
  }
  geo.setIndex(keep);
  m.position.y = -LIFT;
  m.name = 'summit-slope';
  m.receiveShadow = false;
  return m;
}

/** 광장 바닥 재질: 직사각 포장벽돌(20x10cm) 세 톤 · 줄눈 · 어두운 띠 · 타원 곡선. 멀면 평균색으로 녹인다는 뜻.
 *  (본 포장 재질은 나중에 텍스처 생성기로 바꿔 끼울 자리라서 지금은 임시 절차 재질이다) */
function plazaMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const tex = texture(textures.noise);
  const p = positionWorld.xz;
  const dist = length(positionWorld.sub(cameraPosition));
  const row = floor(p.y.div(0.1));
  const shifted = p.x.add(mod(row, 2).mul(0.1));
  const col = floor(shifted.div(0.2));
  const fx = fract(shifted.div(0.2)), fy = fract(p.y.div(0.1));
  const joint = max(step(fx, 0.06), step(fy, 0.1)).mul(float(1).sub(smoothstep(12, 40, dist)));
  const h = nodeHash(col.add(row.mul(91.7)));
  const tone = mix(vec3(0.2, 0.18, 0.16), mix(vec3(0.21, 0.145, 0.12), vec3(0.12, 0.12, 0.125), step(0.66, h)), step(0.4, h));
  const patch = tex.sample(p.div(40)).g.mul(0.3).add(0.85);
  const grain = tex.sample(p.div(1.2)).b.mul(0.2).add(0.9);
  // 길게 이어지는 어두운 띠(9m 마다 폭 1.4m)와 남산공원길 타원 곡선(가는 어두운 선)이라는 뜻
  const band = step(abs(mod(p.y.add(3), 9).sub(0.7)), 0.7);
  const q = length(vec3(p.x.div(PLAZA.ax), 0, p.y.sub(PLAZA.cz).div(PLAZA.az)));
  const oval = step(abs(q.sub(0.82)), 0.0035);
  let c = mix(tone.mul(patch).mul(grain), vec3(0.2, 0.2, 0.21), joint.mul(0.5));
  c = mix(c, vec3(0.26, 0.25, 0.25), band.mul(0.6));
  c = mix(c, vec3(0.1, 0.1, 0.1), oval.mul(0.8));
  const shown = mix(c, vec3(0.18, 0.16, 0.14).mul(patch), smoothstep(60, 220, dist).mul(0.5));
  m.colorNode = shown;
  // 가로등이 아직 없어서 밤 광장이 새까맣지 않도록 바닥에 아주 약한 불빛 번짐을 둔다는 뜻 (진짜 램프가 오면 지운다)
  m.emissiveNode = shown.mul(vec3(1.0, 0.8, 0.55)).mul(hazeLink.uniforms.lamps).mul(0.1);
  return m;
}

/** 광장 바닥 판 + 둘레 옹벽. 바닥은 y=0 평면이고 옹벽이 사면과 이어 준다는 뜻 */
function plazaFloor(textures) {
  const g = new THREE.Group();
  g.name = 'plaza-floor';
  const rx = PLAZA.ax + 1.2, rz = PLAZA.az + 1.2;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 120), plazaMaterial(textures));
  floor.rotation.x = -Math.PI / 2;
  floor.scale.set(rx, rz, 1);
  floor.position.set(PLAZA.cx, 0, PLAZA.cz);
  floor.receiveShadow = true;
  g.add(floor);
  // 옹벽: 속이 빈 원통을 타원으로 눌러서 바닥 가장자리에서 아래로 6m 내려보낸다는 뜻 (그 아래는 사면 메시가 받는다)
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 6, 120, 1, true), stoneMaterial(textures, { base: 0x7d7a72, tile: 30, cells: 1.6 }));
  wall.scale.set(rx, 1, rz);
  wall.position.set(PLAZA.cx, -3, PLAZA.cz);
  wall.receiveShadow = true;
  g.add(wall);
  return g;
}

/**
 * 겨울 숲: 소나무(그대로)와 잎 진 활엽수를 InstancedMesh 로 심는다는 뜻.
 * 가까운 것(112m 안)은 상세 모델, 320m 까지 중간, 그 밖은 단순 모델. 방위 8조각으로 나눠 화면 밖 조각을 건너뛴다
 */
function winterForest(textures, keepOut) {
  const group = new THREE.Group();
  group.name = 'winter-forest';
  const material = treeMaterial(textures);
  const { fbm } = createNoise(505);
  const kindNoise = createNoise(808).fbm;
  const stand = (x, z) => 0.5 + 0.5 * fbm(x * 0.008 + 11, z * 0.008 - 3, 3);

  // 사면 숲: 광장 둘레부터 남산 기슭까지. 분지 바닥(시가지)에는 안 심는다는 뜻
  const density = (x, z) => {
    const mound = moundH(x, z);
    if (mound < 5) return 0;
    return (0.35 + 0.65 * sm(0.35, 0.6, stand(x, z))) * sm(5, 40, mound);
  };
  const nearPts = scatter({ seed: 21, count: 560, inner: 30, outer: 340, density, keepOut, spacing: 7 });
  const farPts = scatter({ seed: 27, count: 1500, inner: 340, outer: 760, density, keepOut, spacing: 9 });   // 그 밖 숲은 사면 메시의 숲 무늬가 맡는다는 뜻

  // 광장 가장자리 둘레 나무: 서·북·동쪽 가장자리를 줄지어 두르고 남쪽은 전망이 트이도록 비운다는 뜻 (로드뷰 pan000)
  const ring = new Rng(33);
  const rim = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + ring.range(-0.04, 0.04);
    const qq = ring.range(0.9, 0.985);
    const x = PLAZA.cx + Math.sin(a) * PLAZA.ax * qq, z = PLAZA.cz + Math.cos(a) * PLAZA.az * qq;
    if (z < -8 || keepOut(x, z, true)) continue;
    rim.push([x, z, ring.next()]);
  }

  const kinds = [
    { name: 'pine', make: (s, l) => pineModel(s, l), tint: [0x2d4a3a, 0x365540, 0x2a4437] },
    { name: 'zelkova', make: (s, l) => broadleafModel(s, l, { spread: 15, trunkH: 4.5, blobs: 18, tone: color(0x5a5348), leafless: true }), tint: [0x5a5348, 0x625a4d, 0x51493f] },
    { name: 'sophora', make: (s, l) => broadleafModel(s, l, { spread: 11, trunkH: 3.8, blobs: 14, tone: color(0x564f45), leafless: true }), tint: [0x564f45, 0x5e564a, 0x4d463c] },
  ];
  const kindOf = (p) => {
    const t = 0.5 * p[2] + 0.5 * (0.5 + kindNoise(p[0] * 0.012 + 3, p[1] * 0.012 - 8, 2));
    return t < 0.4 ? 0 : t < 0.72 ? 1 : 2;
  };
  const rimKind = (p) => (p[2] < 0.3 ? 0 : p[2] < 0.7 ? 1 : 2);

  const SECTORS = 8;
  const sectorOf = (x, z) => Math.min(SECTORS - 1, Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * SECTORS));
  const build = (pts, lod, shadow, label, pickKind = kindOf) => {
    const variants = lod === 0 ? 1 : 2;
    kinds.forEach((k, ki) => {
      const mine = pts.filter((p) => pickKind(p) === ki);
      for (let v = 0; v < variants; v++) {
        const list = mine.filter((_, i) => i % variants === v);
        if (!list.length) continue;
        const geo = k.make(31 + v * 17 + ki * 5, lod);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
        const rng = new Rng(900 + v + lod * 7 + ki);
        const c = new THREE.Color();
        const slots = list.map((p) => {
          const sc = rng.range(0.7, 1.45);
          q.setFromEuler(new THREE.Euler(rng.range(-0.06, 0.06), rng.range(0, Math.PI * 2), rng.range(-0.06, 0.06), 'YXZ'));
          pos.set(p[0], groundAt(p[0], p[1]) - 0.3, p[1]);
          s.set(sc * rng.range(0.85, 1.2), sc * rng.range(0.85, 1.25), sc * rng.range(0.85, 1.2));
          m4.compose(pos, q, s);
          const t = new THREE.Color(rng.pick(k.tint)), base = new THREE.Color(k.tint[0]);
          c.set(t.r / base.r, t.g / base.g, t.b / base.b).multiplyScalar(rng.range(0.88, 1.12));
          return { m: m4.clone(), c: c.clone(), sec: sectorOf(p[0], p[1]) };
        });
        for (let sec = 0; sec < SECTORS; sec++) {
          const mineSec = slots.filter((o) => o.sec === sec);
          if (!mineSec.length) continue;
          const inst = new THREE.InstancedMesh(geo, material, mineSec.length);
          mineSec.forEach((o, i) => { inst.setMatrixAt(i, o.m); inst.setColorAt(i, o.c); });
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          inst.castShadow = shadow;
          inst.receiveShadow = false;
          inst.name = `${label}-${k.name}-${v}-s${sec}`;
          group.add(inst);
        }
      }
    });
  };
  const dist = (p) => Math.hypot(p[0], p[1]);
  build(rim, 2, true, 'rim', rimKind);
  build(nearPts.filter((p) => dist(p) < 112), 2, true, 'near');
  build(nearPts.filter((p) => dist(p) >= 112), 1, false, 'mid');
  build(farPts, 0, false, 'far');
  group.userData.count = nearPts.length + farPts.length + rim.length;
  return group;
}

/**
 * 정상 지형 전부. keepOut(x,z,rimOnly) 은 나무를 심지 않는 자리라는 뜻.
 * 광장 안쪽은 늘 비우고, 나중에 타워·정자·플라자가 들어갈 자리는 extraKeepOut 으로 받는다
 */
export function buildSummit({ textures, extraKeepOut = () => false }) {
  const g = new THREE.Group();
  g.name = 'summit';
  g.add(slopeMesh(textures));
  const plaza = plazaFloor(textures);
  g.add(plaza);
  // 남쪽 가장자리는 전망이 트이도록 나무를 비운다는 뜻 (로드뷰에서도 난간 너머로 도시가 보인다)
  const lookout = (x, z) => z < -12 && plazaQ(x, z) < 1.5;
  const keepOut = (x, z, rimOnly = false) => (rimOnly ? false : plazaQ(x, z) < 0.99) || lookout(x, z) || extraKeepOut(x, z);
  const forest = winterForest(textures, keepOut);
  g.add(forest);
  return { group: g, plaza, forest };
}
