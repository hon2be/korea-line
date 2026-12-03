// 한옥 부품 모음. 공포·서까래·지붕·마루 장식·서수상·드므 같은 반복 부품과 그걸 쌓는 함수라는 뜻
// 원칙: 판은 맞닿게 두지 않고 겹쳐 둔다 (틈이 벌어져서 하늘이 비치는 걸 막는다는 뜻)
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { color, mix, step, fract, positionWorld, vertexColor } from 'three/tsl';
import { dancheongMoro, changhoPanel, windowPaper } from './kit.js';
import { buildHanokRoof } from './roof.js';
import { bevelGeo, lodChunks, gongpoDetailGeo, windowDetailGeo, windowFarGeo, corridorInnerGeo, prep, boxMetricUV, aoPaint } from './parts-detail.js';

/** 재질을 복제해서 정점 밝기(color)를 곱한다는 뜻. 접합부 어둡기를 지오메트리에 담아 쓰는 자리이고 복제본은 재질에 붙여 둔다 */
function aoMaterial(base) {
  if (!base.userData.aoMat) {
    const m = base.clone();
    m.colorNode = base.colorNode.mul(vertexColor().rgb);
    base.userData.aoMat = m;
  }
  return base.userData.aoMat;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sgn = (x) => (x < 0 ? -1 : 1);

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1);

/** 이동·회전(YXZ)·크기를 한 번에 묶은 행렬이라는 뜻 */
export const xf = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));

/** 점 a에서 b로 향하는 막대의 행렬. 길이는 z 크기로 늘린다는 뜻 */
export function beam(a, b, w, h, lenScale = 1, lift = 0) {
  _a.copy(b).sub(a);
  const len = _a.length();
  _q.setFromUnitVectors(FWD, _a.normalize());
  const mid = _b.copy(a).add(b).multiplyScalar(0.5);
  return new THREE.Matrix4().compose(_v.set(mid.x, mid.y + lift, mid.z), _q, _s.set(w, h, len * lenScale));
}

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

function paintColor(g, hex) {
  const c = new THREE.Color(hex);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

/** 색 있는 상자 조각들을 하나로 합친 지오메트리라는 뜻. 조각은 {w,h,d,x,y,z,color,rx,ry,rz} (y 는 바닥 기준) */
export function pieces(list) {
  const geos = list.map((p) => {
    const g = UNIT_BOX.clone();
    g.applyMatrix4(xf(p.x ?? 0, (p.y ?? 0) + p.h / 2, p.z ?? 0, p.rx, p.ry, p.rz, p.w, p.h, p.d));
    g.deleteAttribute('uv');
    paintColor(g, p.color ?? 0x888888);
    return g;
  });
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return merged;
}

/** 같은 재질끼리 한 덩어리로 합쳐서 드로우콜을 줄이는 통이라는 뜻. frame 은 지금 쌓는 면의 기준 행렬 */
export class Batch {
  // swap 은 합치기 전에 재질을 바꿔치는 표라는 뜻 (instanced 쪽엔 uv 없는 절차 재질이 남아 있어서 Batch 만 텍스처판으로 돌린다)
  constructor() { this.map = new Map(); this.frame = null; this.swap = null; }

  /**
   * mat.userData.uvMode 로 uv 를 남길 재질을 가린다는 뜻. 'own' 은 지오메트리 uv 그대로(o.uOff 만큼 u 를 민다),
   * 'metric' 은 행렬 적용 뒤 미터 uv 에 userData.uvScale 을 곱한다. 나머지 재질은 예전처럼 지운다
   */
  add(geo, mat, matrix, color, o) {
    mat = this.swap?.get(mat) ?? mat;
    const g = geo.clone();
    let m = matrix;
    if (this.frame) m = m ? this.frame.clone().multiply(m) : this.frame;
    if (m) g.applyMatrix4(m);
    const mode = mat.userData.uvMode;
    if (mode === 'metric') boxMetricUV(g, mat.userData.uvScale ?? 1);
    else if (mode === 'own') {
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (o?.uOff) { const t = g.attributes.uv; for (let i = 0; i < t.count; i++) t.setX(i, t.getX(i) + o.uOff); }
    } else g.deleteAttribute('uv');
    if (color !== undefined) paintColor(g, color);
    if (!this.map.has(mat)) this.map.set(mat, []);
    this.map.get(mat).push(g);
  }

  /** 모서리를 깎은 판 (베벨). 바닥 기준 y, o.b 가 깎는 크기라는 뜻 */
  slab(mat, w, h, d, x, y, z, o = {}) {
    this.add(bevelGeo(w, h, d, o.b ?? 0.025), mat, xf(x, y + h / 2, z, o.rx, o.ry, o.rz), o.color);
  }

  /** 바닥 기준 y 상자라는 뜻 (kit 의 box 와 같은 규칙) */
  box(mat, w, h, d, x, y, z, o = {}) {
    this.add(UNIT_BOX, mat, xf(x, y + h / 2, z, o.rx, o.ry, o.rz, w, h, d), o.color);
  }

  flush(parent, { cast = true, receive = true } = {}) {
    for (const [mat, list] of this.map) {
      const merged = mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
      if (!merged) throw new Error('지오메트리 합치기 실패: 속성이 서로 다릅니다');
      list.forEach((g) => g.dispose());
      const m = new THREE.Mesh(merged, mat);
      m.castShadow = cast; m.receiveShadow = receive;
      parent.add(m);
    }
    this.map.clear();
  }
}

/** 같은 부품을 여러 개 찍는 인스턴스 메시라는 뜻 */
export function instanced(geo, mat, matrices, { colors, cast = true, receive = true } = {}) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, matrices.length));
  matrices.forEach((m, i) => im.setMatrixAt(i, m));
  if (colors) colors.forEach((c, i) => im.setColorAt(i, c));
  im.count = matrices.length;
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = cast; im.receiveShadow = receive;
  im.frustumCulled = false;
  return im;
}

/** 색을 여러 개 섞어 쓰는 재질(정점색)이라는 뜻 */
export const vertexPaint = (rough = 0.78, metal = 0, double = false) =>
  new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: rough, metalness: metal, side: double ? THREE.DoubleSide : THREE.FrontSide });

/** 인스턴스마다 색을 따로 주는 단색 재질이라는 뜻 */
export const tintPaint = (hex = 0xffffff, rough = 0.7, metal = 0) => new THREE.MeshStandardNodeMaterial({ color: hex, roughness: rough, metalness: metal });

/** 배흘림 기둥: 가운데가 살짝 불룩한 회전체라는 뜻 */
export function columnGeo(h, r = 0.37, seg = 14) {
  const pts = [[0, 0], [r * 1.12, 0], [r * 1.12, 0.08], [r * 1.0, 0.16], [r * 1.08, h * 0.28], [r * 1.02, h * 0.7], [r * 0.92, h - 0.2], [r * 1.12, h - 0.06], [r * 1.12, h], [0, h]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, seg);
  // 선반 기본 v 는 점 번호 기준이라 높이가 고르지 않으니 높이로 다시 쓴다는 뜻 (u 는 둘레 0~1 그대로)
  const P = g.attributes.position, T = g.attributes.uv;
  for (let i = 0; i < P.count; i++) T.setY(i, P.getY(i) / h);
  return g;
}

// ---------- 공포 ----------
const COL = {
  dark: 0x1b3a35, dark2: 0x24473f, red: 0xa5362a, green: 0x2f8f6f, blue: 0x2a5390, gold: 0xc9a14a, wood: 0x4a2a1c,
};

/** 다포 공포 한 덩어리. 주두 위에 살미(바깥으로 나온 팔)와 첨차(벽과 나란한 팔)를 계단처럼 쌓는다는 뜻. +z 가 바깥 */
export function gongpoGeo(tiers = 4) {
  const P = [];
  P.push({ w: 0.66, h: 0.3, d: 0.66, color: COL.dark });
  for (let t = 0; t < tiers; t++) {
    const y = 0.3 + t * 0.42;
    const L = 0.9 + 0.62 * t;
    const half = 0.4 + 0.1 * t;
    const tip = t % 2 ? COL.green : COL.red;
    P.push({ w: 0.22, h: 0.2, d: L + 0.4, x: 0, y, z: (L - 0.4) / 2, color: COL.dark2 });
    P.push({ w: 0.25, h: 0.34, d: 0.26, x: 0, y: y + 0.1, z: L - 0.04, color: tip });
    P.push({ w: half * 2, h: 0.2, d: 0.22, x: 0, y: y + 0.2, z: L - 0.18, color: t % 2 ? COL.blue : COL.dark });
    P.push({ w: 0.3, h: 0.2, d: 0.3, x: -half + 0.15, y: y + 0.4, z: L - 0.18, color: COL.dark2 });
    P.push({ w: 0.3, h: 0.2, d: 0.3, x: half - 0.15, y: y + 0.4, z: L - 0.18, color: COL.dark2 });
    P.push({ w: half * 2 - 0.2, h: 0.2, d: 0.22, x: 0, y: y + 0.2, z: 0.12, color: COL.dark });
  }
  const topY = 0.3 + tiers * 0.42;
  P.push({ w: 0.5, h: 0.2, d: 0.5, x: 0, y: topY, z: 0.9 + 0.62 * (tiers - 1) - 0.18, color: COL.dark });
  return pieces(P);
}
export const gongpoHeight = (tiers = 4) => 0.3 + tiers * 0.42 + 0.2;
export const gongpoReach = (tiers = 4) => 0.9 + 0.62 * (tiers - 1) + 0.12;

/** 서까래 한 줄(길이 1 로 만들고 늘려 쓴다는 뜻) */
export function shaftGeo(w = 0.2, h = 0.22, color = 0x24403a) {
  const g = UNIT_BOX.clone();
  g.applyMatrix4(xf(0, 0, 0, 0, 0, 0, w, h, 1));
  g.deleteAttribute('uv');
  paintColor(g, color);
  return g;
}
export function discGeo(r, depth) {
  const g = new THREE.CylinderGeometry(r, r, depth, 10);
  g.rotateX(Math.PI / 2);
  g.deleteAttribute('uv');
  return g;
}
export function tipBoxGeo(w, h, depth) {
  const g = new THREE.BoxGeometry(w, h, depth);
  g.deleteAttribute('uv');
  return g;
}

// ---------- 지붕 ----------
/**
 * 팔작지붕 모양의 높이장. 처마는 완만하고 용마루 쪽은 가파른 오목 곡선이라는 뜻.
 * 모서리 처마는 끝에서만 살짝 치켜올리고(앙곡), 평면도 모서리가 바깥으로 불룩 나오게(안허리곡) 한다.
 * ex·ez 는 처마 끝 반폭·반깊이, run 은 처마에서 지붕이 다 올라가는 데까지의 거리라는 뜻
 */
export function hipRoof({ ex, ez, rise, run = ez, a = 0.32, p = 2.1, lift = 0.8, swell = 0.7, thick = 0.5, cell = 0.4, kx = 1 }) {
  // kx 가 1보다 크면 추녀마루가 옆으로 눕고 용마루가 길어진다는 뜻
  const dist = (x, z) => Math.min(ez - Math.abs(z), (ex - Math.abs(x)) * kx);
  const corner = (x, z) => smooth(0.5, 1, Math.abs(x) / ex) * smooth(0.5, 1, Math.abs(z) / ez);
  const q = (x, z) => clamp(dist(x, z) / run, 0, 1);
  const top = (x, z) => {
    const qq = q(x, z);
    return rise * (a * qq + (1 - a) * Math.pow(qq, p)) + lift * corner(x, z) * (1 - 0.7 * qq);
  };
  const under = (x, z) => top(x, z) - (thick - 0.12 * q(x, z));
  const warp = (x, z) => {
    const c = corner(x, z) * swell;
    return [x + sgn(x) * c, z + sgn(z) * c];
  };
  // y0 를 더한 월드(건물 안) 좌표 점이라는 뜻
  const pt = (x, z, y0 = 0, kind = 'top', out = new THREE.Vector3()) => {
    const [wx, wz] = warp(x, z);
    return out.set(wx, y0 + (kind === 'top' ? top(x, z) : under(x, z)), wz);
  };

  function geometry(y0 = 0) {
    const nx = Math.round((2 * ex) / cell), nz = Math.round((2 * ez) / cell);
    const grid = (heightAt, flip) => {
      const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
      let k = 0;
      for (let j = 0; j <= nz; j++) {
        for (let i = 0; i <= nx; i++) {
          const x = -ex + (2 * ex * i) / nx, z = -ez + (2 * ez * j) / nz;
          const [wx, wz] = warp(x, z);
          pos[k++] = wx; pos[k++] = y0 + heightAt(x, z); pos[k++] = wz;
        }
      }
      const idx = [];
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const aa = j * (nx + 1) + i, bb = aa + 1, cc = aa + nx + 1, dd = cc + 1;
          if (flip) idx.push(aa, bb, cc, bb, dd, cc); else idx.push(aa, cc, bb, bb, cc, dd);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    // 처마 두께 면: 둘레를 한 바퀴 돌며 윗면과 밑면을 이어 붙인다는 뜻. 감는 방향은 바깥을 보게 맞춰 둔다
    const ring = [];
    for (let i = 0; i < nx; i++) ring.push([-ex + (2 * ex * i) / nx, -ez]);
    for (let j = 0; j < nz; j++) ring.push([ex, -ez + (2 * ez * j) / nz]);
    for (let i = nx; i > 0; i--) ring.push([-ex + (2 * ex * i) / nx, ez]);
    for (let j = nz; j > 0; j--) ring.push([-ex, -ez + (2 * ez * j) / nz]);
    const rp = [];
    ring.forEach(([x, z]) => {
      const [wx, wz] = warp(x, z);
      rp.push(wx, y0 + top(x, z), wz, wx, y0 + under(x, z), wz);
    });
    const ri = [];
    for (let i = 0; i < ring.length; i++) {
      const aa = i * 2, bb = ((i + 1) % ring.length) * 2;
      ri.push(aa, aa + 1, bb, bb, aa + 1, bb + 1);
    }
    // 삼각형마다 법선이 중심에서 바깥을 보는지 확인하고 아니면 뒤집는다는 뜻
    for (let t = 0; t < ri.length; t += 3) {
      const A = _a.fromArray(rp, ri[t] * 3), Bv = _b.fromArray(rp, ri[t + 1] * 3);
      const C = new THREE.Vector3().fromArray(rp, ri[t + 2] * 3);
      const n = Bv.clone().sub(A).cross(C.clone().sub(A));
      const out = (A.x + Bv.x + C.x) / 3 * n.x + (A.z + Bv.z + C.z) / 3 * n.z;
      if (out < 0) { const tmp = ri[t + 1]; ri[t + 1] = ri[t + 2]; ri[t + 2] = tmp; }
    }
    const rim = new THREE.BufferGeometry();
    rim.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
    rim.setIndex(ri);
    rim.computeVertexNormals();
    return { top: grid(top, false), under: grid(under, true), rim };
  }

  return { ex, ez, rise, run, kx, top, under, warp, pt, geometry, dist };
}

// ---------- 마루 장식 ----------
const WHITE_A = 0xd8d3c4, WHITE_B = 0xc9c4b3;
const TILE_DARK = 0x35383c, TILE_MID = 0x484b50, TILE_LITE = 0x5d6064, STONE_GRAY = 0x8c8f8c;

/** 취두: 용마루 끝에 서는 큰 장식. 계단처럼 좁아지며 위로 올라가다 안쪽으로 말린다는 뜻. +x 가 바깥 */
export function chiduGeo() {
  const P = [
    { w: 1.1, h: 0.55, d: 1.15, x: 0.1, y: 0, color: TILE_DARK },
    { w: 0.9, h: 0.55, d: 0.95, x: 0.2, y: 0.55, color: TILE_MID },
    { w: 0.7, h: 0.5, d: 0.8, x: 0.3, y: 1.1, color: TILE_DARK },
    { w: 0.55, h: 0.45, d: 0.65, x: 0.32, y: 1.6, color: TILE_MID },
    { w: 0.5, h: 0.3, d: 0.5, x: 0.05, y: 1.95, color: TILE_DARK },
    { w: 0.4, h: 0.25, d: 0.4, x: -0.25, y: 2.15, color: TILE_MID },
    { w: 0.2, h: 1.1, d: 0.16, x: 0.55, y: 0.5, z: 0.62, color: TILE_LITE },
    { w: 0.2, h: 1.1, d: 0.16, x: 0.55, y: 0.5, z: -0.62, color: TILE_LITE },
    { w: 0.34, h: 0.34, d: 0.34, x: 0.62, y: 1.0, color: STONE_GRAY },
  ];
  return pieces(P);
}

/** 용두: 추녀마루 끝에 바깥으로 내민 용 머리라는 뜻. +z 가 바깥 */
export function yongduGeo() {
  return pieces([
    { w: 0.42, h: 0.42, d: 0.55, y: 0, z: -0.1, color: TILE_DARK },
    { w: 0.5, h: 0.44, d: 0.62, y: 0.08, z: 0.4, color: TILE_MID },
    { w: 0.36, h: 0.24, d: 0.42, y: 0.1, z: 0.95, color: TILE_DARK },
    { w: 0.3, h: 0.22, d: 0.22, y: 0.3, z: 1.2, color: TILE_MID },
    { w: 0.08, h: 0.42, d: 0.1, x: 0.15, y: 0.5, z: 0.3, color: STONE_GRAY },
    { w: 0.08, h: 0.42, d: 0.1, x: -0.15, y: 0.5, z: 0.3, color: STONE_GRAY },
    { w: 0.18, h: 0.5, d: 0.5, y: 0.2, z: -0.45, color: TILE_LITE },
  ]);
}

/** 잡상: 추녀마루 위에 줄지어 앉는 작은 토속 신상이라는 뜻 */
export function japsangGeo() {
  return pieces([
    { w: 0.28, h: 0.12, d: 0.28, y: 0, color: TILE_MID },
    { w: 0.2, h: 0.34, d: 0.2, y: 0.12, color: STONE_GRAY },
    { w: 0.4, h: 0.08, d: 0.12, y: 0.32, color: STONE_GRAY },
    { w: 0.17, h: 0.17, d: 0.17, y: 0.46, color: TILE_LITE },
    { w: 0.24, h: 0.05, d: 0.24, y: 0.63, color: TILE_MID },
    { w: 0.08, h: 0.14, d: 0.08, y: 0.68, color: TILE_LITE },
  ]);
}

// ---------- 서수상 · 난간 · 소품 ----------
/** 법주 위에 앉는 서수(돌 짐승)라는 뜻. 연꽃 받침 위에 둥근 몸통·가슴·머리를 겹쳐 앉힌다. +z 가 앞 */
export function seosuGeo() {
  const parts = [];
  const blob = (rx, ry, rz, x, y, z, rotX = 0) => {
    const g = new THREE.SphereGeometry(1, 12, 9);
    g.applyMatrix4(xf(x, y, z, rotX, 0, 0, rx, ry, rz));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const lotus = new THREE.LatheGeometry([[0, -0.14], [0.27, -0.14], [0.3, -0.08], [0.22, 0.0], [0.26, 0.04], [0.0, 0.06]].map(([x, y]) => new THREE.Vector2(x, y)), 12);
  lotus.deleteAttribute('uv');
  parts.push(lotus);
  blob(0.17, 0.17, 0.24, 0, 0.2, -0.08);            // 엉덩이
  blob(0.15, 0.22, 0.14, 0, 0.26, 0.12, -0.3);      // 가슴
  blob(0.13, 0.13, 0.13, 0, 0.5, 0.2);              // 머리
  blob(0.07, 0.06, 0.08, 0, 0.46, 0.33);            // 주둥이
  blob(0.04, 0.07, 0.04, 0.09, 0.62, 0.16);         // 귀
  blob(0.04, 0.07, 0.04, -0.09, 0.62, 0.16);
  blob(0.07, 0.07, 0.17, 0, 0.18, -0.3);            // 꼬리
  const g = mergeGeometries(parts, false);
  parts.forEach((q) => q.dispose());
  return g;
}

/** 초석: 아래가 넓고 위로 갈수록 곡선으로 좁아지는 둥근 주춧돌이라는 뜻 */
export function chosokGeo(r = 0.4) {
  const k = r / 0.4;
  const pts = [[0, 0], [0.74 * k, 0], [0.78 * k, 0.07], [0.72 * k, 0.2], [0.58 * k, 0.32], [0.48 * k, 0.38], [0.44 * k, 0.4], [0, 0.4]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 16);
  g.deleteAttribute('uv');
  return g;
}

/** 하엽동자: 연잎 받침이 달린 난간 기둥이라는 뜻 */
export function balusterGeo() {
  const pts = [
    [0, 0], [0.19, 0], [0.19, 0.06], [0.1, 0.12], [0.1, 0.2], [0.2, 0.3], [0.22, 0.38], [0.12, 0.43], [0.12, 0.5],
    [0.23, 0.56], [0.26, 0.62], [0.2, 0.66], [0, 0.66],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 10);
  g.deleteAttribute('uv');
  return g;
}

/** 드므: 불귀신을 쫓는 큰 청동 항아리. 입이 넓다는 뜻 */
export function deumeGeo() {
  const pts = [
    [0, 0.5], [0.3, 0.5], [0.46, 0.62], [0.66, 0.9], [0.76, 1.25], [0.74, 1.5], [0.8, 1.56], [0.74, 1.6],
    [0.68, 1.52], [0.66, 1.3], [0.58, 1.0], [0, 0.95],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const g = new THREE.LatheGeometry(pts, 20);
  g.deleteAttribute('uv');
  return g;
}

/** 향로: 세 발 달린 청동 솥에 양쪽 귀가 달린 모양이라는 뜻 */
export function hyangroGeo() {
  const body = new THREE.LatheGeometry([
    [0, 0.5], [0.3, 0.52], [0.52, 0.72], [0.56, 1.0], [0.46, 1.18], [0.5, 1.24], [0.42, 1.26], [0.38, 1.14], [0.46, 0.98], [0.42, 0.78], [0, 0.78],
  ].map(([x, y]) => new THREE.Vector2(x, y)), 18);
  body.deleteAttribute('uv');
  const parts = [body];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const leg = new THREE.CylinderGeometry(0.1, 0.07, 0.62, 8);
    leg.applyMatrix4(xf(Math.sin(a) * 0.34, 0.31, Math.cos(a) * 0.34));
    leg.deleteAttribute('uv');
    parts.push(leg);
  }
  for (const s of [-1, 1]) {
    const ear = new THREE.TorusGeometry(0.16, 0.04, 6, 12);
    ear.applyMatrix4(xf(s * 0.56, 1.26, 0, 0, 0, 0));
    ear.deleteAttribute('uv');
    parts.push(ear);
  }
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return g;
}

/** 품계석: 아래가 넓고 위가 둥근 얇은 돌이라는 뜻. 앞면에 작은 표지판이 붙는다 */
export function pumgyeGeo() {
  return pieces([
    { w: 0.75, h: 0.2, d: 0.55, y: 0, color: 0xffffff },
    { w: 0.5, h: 0.95, d: 0.26, y: 0.2, color: 0xffffff },
    { w: 0.4, h: 0.12, d: 0.2, y: 1.15, color: 0xffffff },
    { w: 0.28, h: 0.08, d: 0.14, y: 1.27, color: 0xffffff },
    { w: 0.26, h: 0.36, d: 0.03, y: 0.52, z: 0.145, color: 0x2b2824 },
  ]);
}

// ---------- 한 채 쌓기 ----------
/**
 * 정면 nx칸 측면 nz칸 건물. 아래층에 다포 공포와 겹처마 지붕, upper 가 있으면 한 층 더 올린다는 뜻.
 * 반환: { group, topY } (group 의 y=0 은 건물 바닥)
 */
export function buildHall(o) {
  const { M, seed = 1 } = o;
  const group = new THREE.Group();
  const B = new Batch();
  const L = { extras: [], lods: [], g: {}, shaft: [], shaftTip: [], shaftTipC: [], buyeon: [], buyeonTip: [], buyeonTipC: [], makse: [], jab: [], chidu: [], yongdu: [] };
  const geo = { chidu: chiduGeo(), yongdu: yongduGeo(), jab: japsangGeo() };
  let rnd = seed * 9301 + 49297;
  const rand = () => { rnd = (rnd * 9301 + 49297) % 233280; return rnd / 233280; };

  const levels = [o.lower, ...(o.upper ? [o.upper] : [])];
  let yBase = 0;
  const info = [];
  levels.forEach((lv, li) => {
    const r = buildLevel({ ...lv, M, B, L, geo, y: yBase, top: li === levels.length - 1, rand, first: li === 0 });
    info.push(r);
    yBase = r.nextBase - 0.5;   // 위층 기둥이 지붕에 살짝 박혀 서 있게 한다는 뜻
  });
  B.frame = null;

  B.flush(group);
  L.extras.forEach((e) => group.add(e));
  L.lods.forEach((e) => group.add(e));
  const tint = M.tint;
  const add = (g, mat, list, opt) => { if (list.length) group.add(instanced(g, mat, list, opt)); };
  // 공포는 가까우면 윤곽 압출 상세형, 멀면 상자 단순형으로 바꾼다는 뜻 (칸 단위 LOD)
  for (const [t, list] of Object.entries(L.g)) {
    const gm = M.gongpoMat ? aoMaterial(M.gongpoMat(Number(t))) : M.vcol;
    // 단순형은 색을 재질이 칠하니 밝기 1(곱해도 그대로)로 맞춘다는 뜻
    const far = M.gongpoMat ? aoPaint(prep(gongpoGeo(Number(t))), 1) : prep(gongpoGeo(Number(t)));
    lodChunks(group, [{ geo: gongpoDetailGeo(Number(t)), dist: 0 }, { geo: far, dist: 22 }], gm, list, { chunk: 7 });
  }
  add(shaftGeo(0.2, 0.22, 0x23403a), M.vcol, L.shaft);
  add(discGeo(0.105, 0.06), tint, L.shaftTip, { colors: L.shaftTipC });
  add(shaftGeo(0.17, 0.15, 0x1d3733), M.vcol, L.buyeon);
  add(tipBoxGeo(0.17, 0.15, 0.05), tint, L.buyeonTip, { colors: L.buyeonTipC });
  add(discGeo(0.125, 0.06), M.makse, L.makse, { cast: false });
  add(geo.jab, M.vcol, L.jab);
  add(geo.chidu, M.vcol, L.chidu);
  add(geo.yongdu, M.vcol, L.yongdu);
  return { group, topY: info[info.length - 1].topY, info };
}

const COLORS_TIP = [new THREE.Color(0xb23a2a), new THREE.Color(0xa83226), new THREE.Color(0x2d7f66), new THREE.Color(0x244c82)];
const COLORS_TIP2 = [new THREE.Color(0x2d8a74), new THREE.Color(0x3a7fa0), new THREE.Color(0x2d8a74), new THREE.Color(0x9b2f25)];

function buildLevel(o) {
  const { M, B, L, geo, y, rand } = o;
  const { colH, ovh, rise, open = [], scale = 1, lift = 0.8, swell = 0.7, pad = true, plaque = null, tiers = 4, doors = 'paper', plasterBack = false, openBoth = false, kx = 1 } = o;
  // 칸 폭은 칸마다 다를 수 있다는 뜻 (퇴칸은 좁고 어칸은 넓다)
  const bxs = o.bays ?? Array(o.nx).fill(o.bay), bzs = o.baysZ ?? Array(o.nz).fill(o.bayZ);
  const nx = bxs.length, nz = bzs.length;
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const hw = sum(bxs) / 2, hd = sum(bzs) / 2;
  const colX = bxs.reduce((acc, w) => { acc.push(acc[acc.length - 1] + w); return acc; }, [-hw]);
  const colZ = bzs.reduce((acc, w) => { acc.push(acc[acc.length - 1] + w); return acc; }, [-hd]);
  const ex = hw + ovh, ez = hd + ovh;
  const run = o.run ?? ez;
  const gl = (L.g[tiers] ??= []);
  const colTop = y + colH;

  // 층마다 기둥 줄이 달라서 단청·창호 재질은 층별로 만든다는 뜻 (좌표는 건물 로컬)
  const beamY = colTop - 0.72;          // 창방 아랫면
  const yb0 = y + 0.55, H0 = beamY - yb0;
  const tx = M.textures;
  const lv = {
    changbang: dancheongMoro(tx, { colX, colZ, y0: beamY, h: 0.66, kind: 'changbang' }),
    pyeongbang: dancheongMoro(tx, { colX, colZ, y0: colTop - 0.06, h: 0.5, kind: 'pyeongbang' }),
    changho: changhoPanel(tx, { colX, colZ, y0: yb0, h: H0 - 0.05 }),
    paperW: windowPaper(tx, { y0: yb0, h: H0 - 0.1 }),
  };
  const wood = M.woodBeam;

  // ----- 건물 안쪽 어두운 덩어리: 열린 칸으로 보이는 속이 비지 않게 한다는 뜻
  B.frame = null;
  // 행각·문루는 열린 칸 속이 새까맣지 않게 어두운 나무색으로 칠한다는 뜻
  if (doors === 'void' && o.leaves) {
    // 문루: 가운데 칸은 앞뒤로 뚫린 통로, 양옆은 막힌 방. 통로 천장은 나무판으로 덮는다는 뜻
    const x0 = colX[open[0]] + 0.1, x1 = colX[open[0] + 1] - 0.1, L0 = -hw + 0.45, R0 = hw - 0.45, wd = hd * 2 - 0.9;
    B.box(M.vcol, x0 - L0, colH + 0.4, wd, (x0 + L0) / 2, y - 0.2, 0, { color: 0x3b2f27 });
    B.box(M.vcol, R0 - x1, colH + 0.4, wd, (x1 + R0) / 2, y - 0.2, 0, { color: 0x3b2f27 });
    B.box(M.vcol, x1 - x0 + 0.3, 1.0, wd + 0.6, (x0 + x1) / 2, y + colH - 0.8, 0, { color: 0x4a3a2e });
  } else if (doors === 'void') {
    // 행각: 뒷벽을 deep 만큼 안으로 물려서 열린 칸에 깊이를 준다는 뜻. 창방 높이 위는 원래 앞면까지 메운다
    const deep = o.deep ?? 0, wd = hd * 2 - 0.9;
    B.box(M.vcol, hw * 2 - 0.9, colH + 0.4, wd - deep, 0, y - 0.2, -deep / 2, { color: 0x3b2f27 });
    if (deep) B.box(M.vcol, hw * 2 - 0.9, colTop + 0.2 - (beamY - 0.1), wd, 0, beamY - 0.1, 0, { color: 0x3b2f27 });
  }
  else B.box(M.dark, hw * 2 - 0.9, colH + 0.4, hd * 2 - 0.9, 0, y - 0.2, 0);

  // ----- 기둥과 초석
  const cGeo = columnGeo(colH - 0.05, 0.37 * Math.sqrt(scale));
  const padGeo = chosokGeo(0.4 * Math.sqrt(scale));
  for (let i = 0; i <= nx; i++) {
    for (let j = 0; j <= nz; j++) {
      if (i > 0 && i < nx && j > 0 && j < nz) continue;
      const x = colX[i], z = colZ[j];
      B.add(cGeo, M.woodColumn, xf(x, y + 0.02, z), undefined, { uOff: (i * 0.37 + j * 0.61 + y * 0.13) % 1 });   // 기둥마다 결 시작점이 다르게 민다는 뜻
      if (pad) B.add(padGeo, M.stoneDark, xf(x, y - 0.18, z));
    }
  }

  // ----- 면마다 쌓기. 로컬 좌표: u 는 면을 따라, z 는 바깥으로
  const gh = gongpoHeight(tiers) * scale;
  const reach = gongpoReach(tiers) * scale;
  const faces = [
    { yaw: 0, Lw: hd, W: hw * 2, ws: bxs, main: true },
    { yaw: Math.PI, Lw: hd, W: hw * 2, ws: bxs, main: openBoth, back: true },
    { yaw: Math.PI / 2, Lw: hw, W: hd * 2, ws: bzs, main: false },
    { yaw: -Math.PI / 2, Lw: hw, W: hd * 2, ws: bzs, main: false },
  ];
  const gY = colTop + 0.5;              // 공포 바닥
  const winBays = faces.map(() => []);
  const deepBays = faces.map(() => []);   // 안쪽을 깊게 판 행각 칸들 (가까울 때 보·바닥을 깐다는 뜻)
  const nearWin = !!o.nearWindows;
  for (const [fi, f] of faces.entries()) {
    B.frame = xf(0, 0, 0, 0, f.yaw, 0);
    const { Lw, W, ws } = f;
    const nb = ws.length;
    const wallZ = Lw - 0.5;
    const yb = y + 0.55, yt = beamY, H = yt - yb;

    // 창방(단청 보)과 평방(그 위 붉은 보): 모서리에서 보머리가 튀어나온다는 뜻
    B.box(lv.changbang, W + 0.9, 0.66, 0.5, 0, beamY, Lw);
    B.box(lv.pyeongbang, W + 1.1, 0.5, 0.78, 0, colTop - 0.06, Lw);
    B.box(lv.changbang, 0.55, 0.62, 0.55, -W / 2 - 0.5, beamY + 0.02, Lw);
    B.box(lv.changbang, 0.55, 0.62, 0.55, W / 2 + 0.5, beamY + 0.02, Lw);
    // 공포 뒤를 채우는 장혀(긴 가로 판). 층마다 한 줄씩 깔아 빈틈 없이 빽빽하게 보인다는 뜻
    for (let t = 0; t < tiers; t++) {
      B.box(M.board ?? M.vcol, W + 1.0, 0.2, 0.34, 0, gY + 0.3 * scale + t * 0.42 * scale, Lw + 0.1 + t * 0.62 * scale, { color: t % 2 ? 0x1f4a42 : 0x1b3a35 });
    }
    B.box(M.vcol, W + 1.0, gh - 0.1, 0.6, 0, gY, Lw - 0.1, { color: 0x15302c });
    // 처마도리(둥근 가로 보): 바깥 첨차 위에 올라앉는다는 뜻
    B.box(wood, W + 1.6, 0.36, 0.5, 0, gY + gh - 0.05, Lw + reach - 0.5);

    let cur = -W / 2;
    for (let i = 0; i < nb; i++) {
      const bw = ws[i];
      const u = cur + bw / 2;
      cur += bw;
      const pw = bw - 0.86;
      const isOpen = f.main && open.includes(i);
      // 하방(문 밑 붉은 판)
      B.box(wood, bw - 0.4, 0.6, 0.32, u, y, wallZ + 0.02);
      if (f.back && plasterBack) {
        B.box(M.plasterTex ?? M.plaster, bw, H + 0.5, 0.3, u, yb - 0.5, wallZ + 0.1);
      } else if (!isOpen) {
        if (nearWin) winBays[fi].push({ u, bw });
        else B.box(lv.changho, bw - 0.1, H - 0.05, 0.16, u, yb, wallZ);
      } else {
        // 열린 칸: 문짝은 양쪽 끝으로 몰려 접히고 가운데는 어두운 속이 보인다는 뜻
        const lw = doors === 'void' ? 0 : pw * 0.2;
        if (doors === 'void' && !o.leaves && o.deep) deepBays[fi].push({ u, bw });
        if (doors === 'void' && o.leaves) {
          // 문루 대문: 두 짝을 안쪽으로 열어 젖히고 문지방과 문설주를 세운다는 뜻
          const phi = 1.25, wl = pw * 0.48;
          for (const s of [-1, 1]) {
            const vu = -s * Math.cos(phi) * wl, vz = -Math.sin(phi) * wl;
            B.box(wood, 0.14, H - 0.3, wl, u + s * pw / 2 + vu / 2, yb + 0.1, wallZ + vz / 2, { ry: Math.atan2(vu, vz) });
            B.box(wood, 0.24, H, 0.34, u + s * (pw / 2 + 0.05), yb, wallZ + 0.04);
          }
          B.slab(M.stoneDark, pw + 0.5, 0.2, 0.7, u, yb - 0.1, wallZ + 0.1, { b: 0.03 });
        }
        for (const s of [-1, 1]) {
          if (!lw) break;
          const cx = u + s * (pw / 2 - lw / 2);
          B.box(lv.paperW, lw, H - 0.1, 0.1, cx, yb, wallZ + 0.16);
          B.box(wood, 0.07, H - 0.1, 0.16, cx - s * (lw / 2), yb, wallZ + 0.2);
          B.box(wood, lw + 0.06, 0.07, 0.16, cx, yb, wallZ + 0.2);
          B.box(wood, lw + 0.06, 0.07, 0.16, cx, yb + H - 0.17, wallZ + 0.2);
          for (const fy of [0.33, 0.66]) B.box(wood, lw, 0.04, 0.14, cx, yb + fy * H, wallZ + 0.2);
        }
        B.box(wood, pw + 0.2, 0.12, 0.3, u, yb - 0.06, wallZ + 0.06);          // 문지방
        B.box(wood, 0.14, H, 0.28, u - pw / 2 + lw + 0.04, yb, wallZ + 0.04);
        B.box(wood, 0.14, H, 0.28, u + pw / 2 - lw - 0.04, yb, wallZ + 0.04);
        B.box(wood, pw, 0.12, 0.28, u, yb + H - 0.12, wallZ + 0.04);
        if (i === Math.floor(nb / 2) && lw) {
          // 가운데 칸 안쪽의 붉은 낮은 난간
          const hz = wallZ - 1.0;
          B.box(wood, pw - lw * 2 - 0.3, 0.1, 0.12, u, y + 0.95, hz);
          B.box(wood, pw - lw * 2 - 0.3, 0.08, 0.1, u, y + 0.35, hz);
          const n = 8;
          for (let k = 0; k <= n; k++) B.box(wood, 0.07, 0.7, 0.07, u - (pw - lw * 2 - 0.3) / 2 + ((pw - lw * 2 - 0.3) * k) / n, y + 0.3, hz);
        }
      }
      // 공포: 기둥 위에 한 덩어리, 칸 사이에 주간포 둘
      // 주간포는 칸 폭에 맞춰 3~4구 (어칸·협칸 4구, 퇴칸 3구)
      const nInter = Math.max(1, Math.round(bw / (1.4 * scale)) - 1);
      const inter = Array.from({ length: nInter }, (_, k) => u - bw / 2 + ((k + 1) * bw) / (nInter + 1));
      if (i === 0) gl.push(xf(-W / 2, gY, Lw, 0, 0, 0, scale).premultiply(B.frame));
      gl.push(xf(u + bw / 2, gY, Lw, 0, 0, 0, scale).premultiply(B.frame));
      for (const ux of inter) gl.push(xf(ux, gY, Lw, 0, 0, 0, scale).premultiply(B.frame));
    }
  }
  B.frame = null;

  // ----- 창호: 가까우면 문살·문틀·청판을 실제 지오메트리로, 멀면 평면 패널로 바꾼다는 뜻 (면 단위 LOD)
  faces.forEach((f, fi) => {
    const bays = winBays[fi];
    if (!bays.length) return;
    const F = xf(0, 0, 0, 0, f.yaw, 0), yb = y + 0.55, H = beamY - yb, wz = f.Lw - 0.5;
    const near = windowDetailGeo(bays, yb, H - 0.05, wz + 0.13).applyMatrix4(F);
    const far = windowFarGeo(bays, yb, H, wz).applyMatrix4(F);
    const c = new THREE.Vector3(0, yb + H / 2, f.Lw).applyMatrix4(F);
    const lod = new THREE.LOD();
    lod.position.copy(c);
    const mNear = new THREE.Mesh(near, M.vcol), mFar = new THREE.Mesh(far, lv.changho);
    mNear.position.copy(c).negate(); mFar.position.copy(c).negate();
    mNear.receiveShadow = mFar.receiveShadow = true; mFar.castShadow = true;
    lod.addLevel(mNear, 0); lod.addLevel(mFar, 26);
    L.lods.push(lod);
  });

  // ----- 행각 열린 칸 안쪽: 네 칸씩 묶어 가까울 때만 마루·보를 깐다는 뜻 (멀면 어두운 뒷벽만)
  faces.forEach((f, fi) => {
    const bays = deepBays[fi];
    if (!bays.length) return;
    const F = xf(0, 0, 0, 0, f.yaw, 0), yb = y + 0.55;
    for (let k = 0; k < bays.length; k += 4) {
      const grp = bays.slice(k, k + 4);
      const near = corridorInnerGeo(grp, { yb, yBeam: beamY - 0.42, zBack: f.Lw - 0.45 - o.deep, zFront: f.Lw - 0.35 }).applyMatrix4(F);
      const c = new THREE.Vector3(grp.reduce((a, b) => a + b.u, 0) / grp.length, yb + 1, f.Lw - 0.9).applyMatrix4(F);
      const lod = new THREE.LOD();
      lod.position.copy(c);
      const mNear = new THREE.Mesh(near, M.vcol);
      mNear.position.copy(c).negate();
      mNear.receiveShadow = true;
      lod.addLevel(mNear, 0); lod.addLevel(new THREE.Object3D(), 24);
      L.lods.push(lod);
    }
  });

  // ----- 모서리 귀포: 대각선으로 길게 나와 추녀를 받친다는 뜻
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      gl.push(xf(sx * hw, gY, sz * hd, 0, Math.atan2(sx, sz), 0, scale, scale, scale * 1.25));
    }
  }

  // ----- 지붕: 곡면 · 기와 줄 · 마루 · 처마 부재는 roof.js 가 한꺼번에 짓는다는 뜻
  // 합각 벽은 맨 위 지붕에만 세우고, 위치는 바깥 기둥 줄 가까이에 둔다
  const roof = buildHanokRoof({
    M, hw, hd, ovh, reach, rise, run, lift, swell, top: !!o.top, seed: o.seed ?? Math.floor(ex * 7 + ez * 13),
    seatY: gY + gh + 0.15, gableX: o.top ? hw - 0.5 : null, ridgeLift: o.top ? 0.28 : 0,
    jab: o.jab, chunk: o.chunk ?? 16,
  });
  L.extras.push(roof.group);
  const y0 = roof.y0;
  const topY = roof.topY;
  const nextBase = roof.nextBase;

  // ----- 현판 (맨 위 층 정면 가운데)
  if (plaque && M.plaque) L.extras.push(...plaqueMeshes(M, plaque, y, colH, hd));

  return { topY, nextBase, y0, hw, hd, ex, ez, colTop };
}

/** 현판: 검은 틀에 금빛 글씨 판을 앞에 붙인다는 뜻 (글씨 판은 uv 가 필요해서 따로 만든다) */
function plaqueMeshes(M, plaque, y, colH, hd) {
  const w = plaque.w ?? 4.8, h = plaque.h ?? 1.5;
  const cy = y + colH - 1.85;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.34, h + 0.34, 0.24), M.plaqueFrame);
  frame.position.set(0, cy, hd - 0.4);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), M.plaque);
  face.position.set(0, cy, hd - 0.4 + 0.125);
  frame.castShadow = true;
  return [frame, face];
}

/** 현판 글씨 재질. 캔버스에 그려서 쓴다는 뜻 (글꼴이 늦게 와도 다시 그린다) */
export function plaqueMaterial() {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 320;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const draw = () => {
    const c = cv.getContext('2d');
    c.fillStyle = '#17120e'; c.fillRect(0, 0, 1024, 320);
    c.strokeStyle = '#7a5a22'; c.lineWidth = 8; c.strokeRect(10, 10, 1004, 300);
    c.fillStyle = '#e0b24c'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '700 250px "Noto Serif KR","Noto Serif CJK KR","Hiragino Mincho ProN","Songti SC",serif';
    c.fillText('殿', 190, 170); c.fillText('政', 512, 170); c.fillText('勤', 834, 170);
    tex.needsUpdate = true;
  };
  draw();
  document.fonts?.load('700 100px "Noto Serif KR"', '殿政勤').then(draw).catch(() => {});
  return new THREE.MeshStandardNodeMaterial({ map: tex, roughness: 0.6, metalness: 0 });
}

/** 창호지 문짝. 크림색 바탕에 문살 선이 가로세로로 비친다는 뜻 */
export function paperMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const u = positionWorld.x.add(positionWorld.z).mul(4.2);
  const v = positionWorld.y.mul(2.6);
  const bars = step(0.9, fract(u)).max(step(0.9, fract(v)));
  m.colorNode = mix(color(0xe8e2d2), color(0x94846a), bars.mul(0.55));
  return m;
}
