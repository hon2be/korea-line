// 가까이서만 보이는 상세형 부품. 곡선 윤곽 압출 · 베벨 상자 · 거리별(LOD) 묶음이라는 뜻
// 먼 곳은 단순형이나 비워 두어 삼각형을 아낀다. 여기 지오메트리는 모두 인덱스 없이(non-indexed) 만든다
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const mx = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) =>
  new THREE.Matrix4().compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));

/** uv 를 지우고 인덱스를 푼다는 뜻 (합칠 때 속성이 어긋나지 않게) */
export function prep(g) {
  g.deleteAttribute('uv');
  return g.index ? g.toNonIndexed() : g;
}

/** 정점 위치로 색을 정한다는 뜻. fn(x, y, z) 는 색 hex 를 돌려준다 */
export function colorize(g, fn) {
  const p = g.attributes.position, n = p.count, arr = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    c.set(typeof fn === 'function' ? fn(p.getX(i), p.getY(i), p.getZ(i)) : fn);
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const bevelCache = new Map();
/** 모서리를 깎은 상자(베벨). 같은 크기는 원본을 한 번만 만들고, 돌려줄 땐 복제본이라는 뜻 */
export function bevelGeo(w, h, d, b = 0.025) {
  const r = Math.min(b, w / 2.05, h / 2.05, d / 2.05);
  const key = [w, h, d, r].map((v) => v.toFixed(3)).join();
  let g = bevelCache.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, 1, r);
    g.deleteAttribute('uv');
    bevelCache.set(key, g);
  }
  // 호출하는 쪽이 applyMatrix4 로 옮겨 쓰니까 원본을 주면 캐시가 밀려서 상자가 하늘에 뜬다는 뜻
  return g.clone();
}

/** 윤곽(Shape)을 두께만큼 밀어낸 판. 모서리는 베벨, 가운데를 원점에 맞춘다는 뜻 */
export function extrudeShape(shape, depth, bevel = 0.02, seg = 6) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: seg });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------- 공포 상세형 ----------
const C = { dark: 0x1b3a35, dark2: 0x24473f, red: 0xa5362a, green: 0x2f8f6f, blue: 0x2a5390 };

/**
 * 공포 상세형. 주두는 나팔(윗면이 넓다), 살미는 끝이 위로 휘어 올라가는 곡선 윤곽(앙서),
 * 첨차는 양끝을 둥글게 깎고, 소로는 베벨 상자라는 뜻. +z 가 바깥, 좌표 규칙은 단순형과 같다
 */
export function gongpoDetailGeo(tiers = 4) {
  const parts = [];
  const put = (g, fn, m) => { if (m) g.applyMatrix4(m); parts.push(colorize(prep(g), fn)); };
  const jd = new THREE.LatheGeometry([[0, 0], [0.2, 0], [0.22, 0.09], [0.29, 0.17], [0.35, 0.26], [0.36, 0.3], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 8);
  jd.rotateY(Math.PI / 8);
  put(jd, C.dark);
  for (let t = 0; t < tiers; t++) {
    const y = 0.3 + t * 0.42, L = 0.9 + 0.62 * t, half = 0.4 + 0.1 * t;
    const tipColor = t % 2 ? C.green : C.red;
    // 살미: 옆모습(z,y) 윤곽을 그려 x 방향으로 민다. 아랫변이 끝에서 휘어 올라가며 위로 들린다
    const sm = new THREE.Shape();
    sm.moveTo(-0.4, 0); sm.lineTo(L - 0.55, 0);
    sm.quadraticCurveTo(L - 0.08, 0, L + 0.07, 0.22);
    sm.lineTo(L + 0.1, 0.4);
    sm.quadraticCurveTo(L - 0.2, 0.27, L - 0.5, 0.2);
    sm.lineTo(-0.4, 0.2); sm.closePath();
    const g1 = extrudeShape(sm, 0.17, 0.02);
    g1.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
    put(g1, (x, yy, z) => (z > L - 0.4 ? tipColor : C.dark2), mx(0, y, 0));
    // 첨차: 위쪽은 평평하고 양끝 아래 모서리를 둥글게 깎는다
    const mk = (hf) => {
      const s = new THREE.Shape();
      s.moveTo(-hf + 0.13, 0); s.lineTo(hf - 0.13, 0);
      s.quadraticCurveTo(hf, 0, hf, 0.12); s.lineTo(hf, 0.2); s.lineTo(-hf, 0.2); s.lineTo(-hf, 0.12);
      s.quadraticCurveTo(-hf, 0, -hf + 0.13, 0);
      return extrudeShape(s, 0.16, 0.02);
    };
    put(mk(half), t % 2 ? C.blue : C.dark, mx(0, y + 0.2, L - 0.18));
    put(mk(half - 0.1), C.dark, mx(0, y + 0.2, 0.12));
    // 소로: 첨차 끝 위에 앉는 작은 받침 (모서리를 깎은 상자)
    for (const s of [-1, 1]) put(bevelGeo(0.28, 0.2, 0.28, 0.035), C.dark2, mx(s * (half - 0.14), y + 0.5, L - 0.18));
  }
  const topY = 0.3 + tiers * 0.42;
  put(bevelGeo(0.5, 0.2, 0.5, 0.03), C.dark, mx(0, topY + 0.1, 0.9 + 0.62 * (tiers - 1) - 0.18));
  const m = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return m;
}

// ---------- 서수·난간·품계석 ----------
const ptsOf = (a) => a.map(([x, y]) => new THREE.Vector2(x, y));

/** 서수(해치) 상세형: 옆모습 윤곽(갈기·이마·주둥이·가슴)을 압출하고 엉덩이·귀·갈기·눈을 덧붙인다는 뜻 */
export function seosuDetailGeo() {
  const parts = [];
  const put = (g, m) => { if (m) g.applyMatrix4(m); parts.push(prep(g)); };
  const s = new THREE.Shape();
  const P = [[-0.34, 0.02], [-0.37, 0.16], [-0.3, 0.3], [-0.16, 0.36], [0.0, 0.37], [0.08, 0.44], [0.13, 0.6], [0.2, 0.72], [0.31, 0.74], [0.39, 0.66], [0.43, 0.57], [0.48, 0.5], [0.46, 0.43], [0.36, 0.42], [0.3, 0.36], [0.28, 0.2], [0.33, 0.1], [0.34, 0.0]];
  s.moveTo(P[0][0], P[0][1]);
  P.slice(1).forEach(([x, y]) => s.lineTo(x, y));
  s.closePath();
  const body = extrudeShape(s, 0.2, 0.04);
  body.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
  put(body);
  const sp = (r, x, y, z, sx = 1, sy = 1, sz = 1) => put(new THREE.SphereGeometry(r, 8, 6), mx(x, y, z, 0, 0, 0, sx, sy, sz));
  sp(0.15, 0.1, 0.2, -0.14, 0.9, 1, 1.15); sp(0.15, -0.1, 0.2, -0.14, 0.9, 1, 1.15);   // 엉덩이
  sp(0.035, 0.1, 0.62, 0.34); sp(0.035, -0.1, 0.62, 0.34);                              // 눈
  for (const sx of [-1, 1]) {
    put(new THREE.ConeGeometry(0.045, 0.12, 5), mx(sx * 0.1, 0.78, 0.2));              // 귀
    put(bevelGeo(0.09, 0.3, 0.12, 0.02), mx(sx * 0.1, 0.14, 0.32));                     // 앞다리
  }
  for (let i = 0; i < 4; i++) put(new THREE.ConeGeometry(0.05, 0.14, 5), mx(0, 0.48 + i * 0.07, 0.04 + i * 0.05, 0.5, 0, 0));   // 갈기
  put(new THREE.ConeGeometry(0.06, 0.2, 5), mx(0, 0.22, -0.4, -1.1, 0, 0));          // 꼬리
  const lotus = new THREE.LatheGeometry(ptsOf([[0, -0.14], [0.27, -0.14], [0.3, -0.08], [0.22, 0.0], [0.26, 0.04], [0.0, 0.06]]), 14);
  put(lotus);
  const m = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return m;
}

/** 서수 단순형: 멀리서 덩어리로 읽히는 정도만 (삼각형 아끼기) */
export function seosuFarGeo() {
  const parts = [];
  const put = (g, m) => { g.applyMatrix4(m); parts.push(prep(g)); };
  put(new THREE.BoxGeometry(0.28, 0.32, 0.5), mx(0, 0.18, -0.08));
  put(new THREE.BoxGeometry(0.24, 0.5, 0.2), mx(0, 0.27, 0.2));
  put(new THREE.BoxGeometry(0.24, 0.24, 0.26), mx(0, 0.6, 0.26));
  put(new THREE.CylinderGeometry(0.26, 0.3, 0.12, 8), mx(0, -0.08, 0));
  const m = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return m;
}

/** 하엽동자: 연잎 받침 달린 난간 기둥. seg 가 클수록 가까이 쓰는 상세형이라는 뜻 */
export function balusterSegGeo(seg = 16, simple = false) {
  const full = [[0, 0], [0.19, 0], [0.19, 0.06], [0.1, 0.12], [0.1, 0.2], [0.2, 0.3], [0.22, 0.38], [0.12, 0.43], [0.12, 0.5], [0.23, 0.56], [0.26, 0.62], [0.2, 0.66], [0, 0.66]];
  const few = [[0, 0], [0.19, 0], [0.1, 0.14], [0.22, 0.36], [0.12, 0.46], [0.26, 0.62], [0, 0.66]];
  const g = new THREE.LatheGeometry(ptsOf(simple ? few : full), seg);
  return prep(g);
}

/** 품계석: 아래는 받침, 위는 둥글게 깎인 얇은 돌. 윤곽을 압출한다는 뜻 */
export function pumgyeShapeGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.26, 0.2); s.lineTo(-0.26, 1.0);
  s.quadraticCurveTo(-0.26, 1.28, 0, 1.3);
  s.quadraticCurveTo(0.26, 1.28, 0.26, 1.0);
  s.lineTo(0.26, 0.2); s.closePath();
  const body = extrudeShape(s, 0.2, 0.03);
  const base = bevelGeo(0.78, 0.22, 0.56, 0.04);
  base.applyMatrix4(mx(0, 0.11, 0));
  const g = mergeGeometries([prep(body), prep(base.clone())], false);
  return g;
}

/** 봉황 양각 판(날개 편 새의 윤곽을 납작하게 민 것)이라는 뜻 */
export function bonghwangGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5); s.quadraticCurveTo(0.2, -0.3, 0.12, -0.05);
  s.quadraticCurveTo(0.7, 0.05, 0.62, 0.38); s.quadraticCurveTo(0.35, 0.22, 0.14, 0.24);
  s.quadraticCurveTo(0.2, 0.42, 0.06, 0.55); s.quadraticCurveTo(0, 0.48, 0, 0.4);
  s.quadraticCurveTo(0, 0.48, -0.06, 0.55); s.quadraticCurveTo(-0.2, 0.42, -0.14, 0.24);
  s.quadraticCurveTo(-0.35, 0.22, -0.62, 0.38); s.quadraticCurveTo(-0.7, 0.05, -0.12, -0.05);
  s.quadraticCurveTo(-0.2, -0.3, 0, -0.5);
  const g = extrudeShape(s, 0.03, 0.012);
  g.rotateX(-Math.PI / 2);
  return prep(g);
}

/** 이수(용머리 배수구): 옆모습을 압출한 용머리. +z 가 바깥이라는 뜻 */
export function isuGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.1, 0); s.lineTo(0.5, 0); s.quadraticCurveTo(0.95, 0, 0.98, 0.14);
  s.lineTo(0.9, 0.3); s.quadraticCurveTo(0.8, 0.34, 0.6, 0.3); s.lineTo(0.5, 0.5);
  s.quadraticCurveTo(0.3, 0.56, 0.1, 0.46); s.lineTo(-0.1, 0.4); s.closePath();
  const g = extrudeShape(s, 0.34, 0.03);
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
  return prep(g);
}

// ---------- 거리별(LOD) 묶음 ----------
/**
 * 같은 부품 여러 개를 공간 칸(chunk)별로 묶고, 칸마다 거리별 LOD 를 단다는 뜻.
 * levels: [{ geo, dist }] 가까운 것부터. geo 가 null 이면 그 거리부터는 아무것도 안 그린다.
 * 마지막 단계만 그림자를 드리운다(그림자 패스는 카메라가 멀어 마지막 단계를 고르므로 삼각형이 줄어든다)
 */
export function lodChunks(parent, levels, mat, matrices, { chunk = 8, colors = null, shadowAll = false } = {}) {
  const cells = new Map();
  const pos = new THREE.Vector3();
  matrices.forEach((m, i) => {
    pos.setFromMatrixPosition(m);
    const key = `${Math.floor(pos.x / chunk)},${Math.floor(pos.y / chunk)},${Math.floor(pos.z / chunk)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(i);
  });
  const center = new THREE.Vector3(), rel = new THREE.Matrix4();
  for (const ids of cells.values()) {
    center.set(0, 0, 0);
    ids.forEach((i) => center.add(pos.setFromMatrixPosition(matrices[i])));
    center.multiplyScalar(1 / ids.length);
    const lod = new THREE.LOD();
    lod.position.copy(center);
    levels.forEach((lv, li) => {
      if (!lv.geo) { lod.addLevel(new THREE.Object3D(), lv.dist); return; }
      const im = new THREE.InstancedMesh(lv.geo, mat, ids.length);
      ids.forEach((id, k) => {
        rel.copy(matrices[id]);
        rel.elements[12] -= center.x; rel.elements[13] -= center.y; rel.elements[14] -= center.z;
        im.setMatrixAt(k, rel);
        if (colors) im.setColorAt(k, colors[id]);
      });
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = shadowAll || li === levels.length - 1;
      im.receiveShadow = true;
      lod.addLevel(im, lv.dist);
    });
    parent.add(lod);
  }
}

// ---------- 창호 상세형 ----------
const WIN = { paper: 0xefe6cf, frame: 0x2a8460, bar: 0x3a9c76, panel: 0x2f8566, iron: 0x26221e };
const UNIT = new THREE.BoxGeometry(1, 1, 1);

/**
 * 닫힌 칸들의 창호 상세형(문짝 4짝: 청판 3단 + 문틀 + 가는 문살 + 교창). 면 로컬 좌표(u 는 면을 따라, z 는 바깥)라는 뜻
 * bays: [{ u, bw }], yb: 창호 바닥 높이, H: 높이, z: 창호 면 위치
 */
export function windowDetailGeo(bays, yb, H, z) {
  const list = [];
  const P = (w, h, d, x, y, zz, hex) => {
    const g = UNIT.clone();
    g.applyMatrix4(mx(x, y + h / 2, zz, 0, 0, 0, w, h, d));
    list.push(colorize(prep(g), hex));
  };
  for (const { u, bw } of bays) {
    const pw = bw - 0.86, leaf = pw / 4;
    const hLow = H * 0.3, hTop = H * 0.2, hMid = H - hLow - hTop;
    P(pw, H, 0.04, u, yb, z - 0.03, WIN.paper);
    const zf = z + 0.03;
    for (let k = 0; k < 4; k++) {
      const x0 = u - pw / 2 + k * leaf, cx = x0 + leaf / 2;
      for (let i = 0; i < 3; i++) P(leaf - 0.14, hLow / 3 - 0.07, 0.06, cx, yb + 0.05 + (i * hLow) / 3, zf, WIN.panel);   // 청판 3단
      const ym = yb + hLow;
      P(0.07, hMid, 0.09, x0 + 0.04, ym, zf, WIN.frame); P(0.07, hMid, 0.09, x0 + leaf - 0.04, ym, zf, WIN.frame);
      P(leaf, 0.07, 0.09, cx, ym, zf, WIN.frame); P(leaf, 0.07, 0.09, cx, ym + hMid - 0.07, zf, WIN.frame);
      const nv = Math.max(2, Math.floor((leaf - 0.2) / 0.12)), nh = Math.max(3, Math.floor((hMid - 0.2) / 0.13));
      for (let i = 1; i < nv; i++) P(0.02, hMid - 0.14, 0.045, x0 + 0.08 + (i * (leaf - 0.16)) / nv, ym + 0.07, zf, WIN.bar);
      for (let i = 1; i < nh; i++) P(leaf - 0.16, 0.02, 0.045, cx, ym + 0.07 + (i * (hMid - 0.14)) / nh, zf, WIN.bar);
      // 교창: 문 위의 작은 창, 살이 더 촘촘하다
      const yt = ym + hMid;
      P(leaf, 0.06, 0.09, cx, yt, zf, WIN.frame);
      for (let i = 1; i < nv; i++) P(0.018, hTop - 0.08, 0.04, x0 + 0.08 + (i * (leaf - 0.16)) / nv, yt + 0.06, zf, WIN.bar);
      P(leaf - 0.16, 0.018, 0.04, cx, yt + hTop / 2, zf, WIN.bar);
      if (k) P(0.05, 0.22, 0.11, x0, ym + hMid / 2 - 0.1, zf, WIN.iron);                  // 문짝 사이 쇠 장식
    }
    P(pw + 0.1, 0.07, 0.1, u, yb + hLow + hMid + hTop - 0.07, zf, WIN.frame);
  }
  const m = mergeGeometries(list, false);
  list.forEach((p) => p.dispose());
  return m;
}

/** 평면 창호 패널 단순형(먼 곳): 같은 칸을 얇은 상자로 이어 한 덩어리로 만든다는 뜻 */
export function windowFarGeo(bays, yb, H, z) {
  const list = bays.map(({ u, bw }) => {
    const g = UNIT.clone();
    g.applyMatrix4(mx(u, yb + (H - 0.05) / 2, z, 0, 0, 0, bw - 0.1, H - 0.05, 0.16));
    g.deleteAttribute('uv');
    return g.toNonIndexed();
  });
  const m = mergeGeometries(list, false);
  list.forEach((p) => p.dispose());
  return m;
}
