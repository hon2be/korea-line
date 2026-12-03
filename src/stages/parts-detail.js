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

/**
 * 위치와 면 방향으로 미터 단위 uv 를 쓴다는 뜻. 법선이 가장 큰 축을 버리고 나머지 두 좌표(미터)에 scale 을 곱한다.
 * 행렬을 적용한 뒤 합치기 전에 불러야 부재 크기와 상관없이 텍셀 밀도가 같다
 */
export function boxMetricUV(g, scale = 1) {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    const [a, b] = ax >= ay && ax >= az ? [p.getZ(i), p.getY(i)] : ay >= az ? [p.getX(i), p.getZ(i)] : [p.getX(i), p.getY(i)];
    uv[i * 2] = a * scale; uv[i * 2 + 1] = b * scale;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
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

/** 정점마다 밝기 0~1 을 회색으로 넣는다는 뜻. 접합부 어둡기(AO) 자리이고, 재질이 이 값을 곱해 쓴다 */
export function aoPaint(g, fn) {
  const p = g.attributes.position, n = p.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const v = typeof fn === 'function' ? fn(p.getX(i), p.getY(i), p.getZ(i)) : fn; arr[i * 3] = arr[i * 3 + 1] = arr[i * 3 + 2] = v; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

const bevelCache = new Map();
/** 모서리를 깎은 상자(베벨). 같은 크기는 원본을 한 번만 만들고, 돌려줄 땐 복제본이라는 뜻 */
export function bevelGeo(w, h, d, b = 0.025, { keepUV = false } = {}) {
  const r = Math.min(b, w / 2.05, h / 2.05, d / 2.05);
  const key = [w, h, d, r].map((v) => v.toFixed(3)).join() + (keepUV ? 'u' : '');
  let g = bevelCache.get(key);
  if (!g) {
    g = new RoundedBoxGeometry(w, h, d, 1, r);
    if (keepUV) {
      // 미터 uv 에 0.5 를 더해 1m 상자 윗면이 정확히 0~1 이 되게 한다는 뜻 (돌 한 장 = 그림 한 장)
      boxMetricUV(g, 1);
      const t = g.attributes.uv;
      for (let i = 0; i < t.count; i++) t.setXY(i, t.getX(i) + 0.5, t.getY(i) + 0.5);
    } else g.deleteAttribute('uv');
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
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * 공포 상세형. 주두는 윗면이 넓은 나팔, 살미는 끝이 쇠서(소 혓바닥)처럼 앞으로 내밀며 들리는 곡선 윤곽,
 * 끝에는 단마다 연꽃잎 판이나 연봉(연꽃 봉오리)을 붙인다. 첨차는 양끝을 둥글게, 소로는 베벨 상자라는 뜻.
 * 부재가 만나는 자리는 정점 밝기(color)를 낮춰 관통한 블록처럼 안 보이게 한다. +z 가 바깥, 좌표 규칙은 단순형과 같다
 */
export function gongpoDetailGeo(tiers = 4) {
  const parts = [];
  const put = (g, fn, m) => { if (m) g.applyMatrix4(m); parts.push(aoPaint(prep(g), fn)); };
  // 주두: 아래 굽 → 잘록한 목 → 윗면이 넓게 퍼지는 나팔
  const jd = new THREE.LatheGeometry([[0, 0], [0.25, 0], [0.27, 0.05], [0.22, 0.09], [0.2, 0.14], [0.26, 0.18], [0.37, 0.23], [0.45, 0.28], [0.47, 0.3], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y)), 8);
  jd.rotateY(Math.PI / 8);
  put(jd, (x, y) => 0.82 + 0.18 * sstep(0.02, 0.16, y));
  for (let t = 0; t < tiers; t++) {
    const y = 0.3 + t * 0.42, L = 0.9 + 0.62 * t, half = 0.4 + 0.1 * t;
    // 살미: 옆모습(z,y) 윤곽을 그려 x 방향으로 민다. 끝이 쇠서처럼 아래로 볼록하게 내밀며 위로 들린다
    const sm = new THREE.Shape();
    sm.moveTo(-0.4, 0); sm.lineTo(L - 0.8, 0);
    sm.quadraticCurveTo(L - 0.3, 0, L - 0.02, 0.05);
    sm.quadraticCurveTo(L + 0.22, 0.08, L + 0.24, 0.27);
    sm.quadraticCurveTo(L + 0.24, 0.36, L + 0.12, 0.37);
    sm.quadraticCurveTo(L + 0.0, 0.36, L - 0.06, 0.3);
    sm.lineTo(L - 0.12, 0.2); sm.lineTo(L - 0.3, 0.2); sm.lineTo(-0.4, 0.2); sm.closePath();
    const g1 = extrudeShape(sm, 0.17, 0.02, 4);
    g1.applyMatrix4(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
    // 뿌리는 주두 속이라 어둡고, 첨차 밑(윗변 가까이)도 어둡게
    put(g1, (x, yy, z) => {
      const joint = sstep(L - 0.4, L - 0.3, z) * (1 - sstep(L - 0.12, L - 0.04, z)) * sstep(y + 0.1, y + 0.2, yy);
      return (0.86 + 0.14 * sstep(0.2, 0.75, z)) * (1 - 0.22 * joint);
    }, mx(0, y, 0));
    // 첨차: 위쪽은 평평하고 양끝 아래 모서리를 둥글게 깎는다
    const mk = (hf) => {
      const s = new THREE.Shape();
      s.moveTo(-hf + 0.13, 0); s.lineTo(hf - 0.13, 0);
      s.quadraticCurveTo(hf, 0, hf, 0.12); s.lineTo(hf, 0.2); s.lineTo(-hf, 0.2); s.lineTo(-hf, 0.12);
      s.quadraticCurveTo(-hf, 0, -hf + 0.13, 0);
      return extrudeShape(s, 0.16, 0.02, 4);
    };
    const chaAo = (x, yy) => (0.78 + 0.22 * sstep(y + 0.2, y + 0.33, yy)) * (0.9 + 0.1 * sstep(0.1, 0.3, Math.abs(half - Math.abs(x))));
    put(mk(half), chaAo, mx(0, y + 0.2, L - 0.18));
    put(mk(half - 0.1), chaAo, mx(0, y + 0.2, 0.12));
    // 접합 띠: 살미가 첨차 밑을 지나는 앞뒤에 얇게 두른 마감 고리라는 뜻 (관통한 블록처럼 안 보이게)
    for (const dz of [-0.3, -0.05]) put(new THREE.BoxGeometry(0.25, 0.27, 0.035), 1, mx(0, y + 0.1, L + dz));
    // 소로: 첨차 끝 위에 앉는 작은 받침 (아래 모서리는 접합부라 어둡다)
    for (const s of [-1, 1]) put(bevelGeo(0.28, 0.2, 0.28, 0.035), (x, yy) => 0.76 + 0.24 * sstep(y + 0.4, y + 0.54, yy), mx(s * (half - 0.14), y + 0.5, L - 0.18));
    if (t % 2 === 0) {
      // 연꽃잎 판: 쇠서 코 앞면에 붙는 뾰족한 잎 윤곽
      const pt = new THREE.Shape();
      pt.moveTo(0, 0); pt.quadraticCurveTo(0.13, 0.02, 0.11, 0.12); pt.quadraticCurveTo(0.09, 0.2, 0, 0.26);
      pt.quadraticCurveTo(-0.09, 0.2, -0.11, 0.12); pt.quadraticCurveTo(-0.13, 0.02, 0, 0);
      put(extrudeShape(pt, 0.05, 0.01), 1, mx(0, y + 0.15, L + 0.18));
    } else {
      // 연봉: 앞으로 뻗는 연꽃 봉오리
      const bud = new THREE.LatheGeometry([[0, 0], [0.05, 0], [0.085, 0.04], [0.09, 0.09], [0.06, 0.15], [0, 0.22]].map(([x, yy]) => new THREE.Vector2(x, yy)), 8);
      bud.rotateX(Math.PI / 2);
      put(bud, 1, mx(0, y + 0.22, L + 0.12));
    }
  }
  const topY = 0.3 + tiers * 0.42;
  put(bevelGeo(0.5, 0.2, 0.5, 0.03), (x, yy) => 0.8 + 0.2 * sstep(topY, topY + 0.14, yy), mx(0, topY + 0.1, 0.9 + 0.62 * (tiers - 1) - 0.18));
  const m = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return m;
}

// ---------- 서수·난간·품계석 ----------
const ptsOf = (a) => a.map(([x, y]) => new THREE.Vector2(x, y));

/** 두 점 사이를 잇는 가는 원뿔대(휜 뿔 같은 걸 마디로 이어 만든다는 뜻) */
const taper = (a, b, r0, r1, seg = 6) => {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va), len = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, len, seg);
  g.applyMatrix4(new THREE.Matrix4().compose(va.clone().add(vb).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)));
  return g;
};

/**
 * 서수(해치) 상세형: 옆모습 압출 한 장이 아니라 부위마다 곡면 덩어리(타원체)를 쌓는다는 뜻.
 * 몸통·가슴·어깨·엉덩이·앞다리가 둥글게 이어지고, 머리는 두개골·이마·눈두덩·볼·주둥이·콧방울·윗입술·아래턱을 따로 부풀린다.
 * 눈(눈알+눈꺼풀 띠)·콧구멍·이빨·뿔 한 쌍·귀·곡선 갈기·말린 꼬리를 각각 돌출시킨다. +z 가 앞, 웅크려 앉은 자세
 */
export function seosuDetailGeo() {
  const parts = [];
  const put = (g, m) => { if (m) g.applyMatrix4(m); parts.push(prep(g)); };
  // 덩어리: 단위 구를 늘려 쓴다. blob(위치, 반지름 xyz, 회전 xyz)
  const blob = (x, y, z, rx, ry, rz, ax = 0, ay = 0, az = 0, seg = 10) =>
    put(new THREE.SphereGeometry(1, seg, Math.max(5, Math.round(seg * 0.7))), mx(x, y, z, ax, ay, az, rx, ry, rz));
  // 점 목록을 따라 굵기가 줄어드는 마디 이음(목·뿔·꼬리·갈기)
  const chain = (path, r0, r1, seg = 8) => {
    for (let i = 0; i < path.length - 1; i++) {
      const f0 = i / (path.length - 1), f1 = (i + 1) / (path.length - 1);
      put(taper(path[i], path[i + 1], r0 + (r1 - r0) * f0, r0 + (r1 - r0) * f1, seg));
    }
  };
  // 몸통: 길쭉한 몸 · 둥근 가슴 · 어깨 · 접힌 뒷다리 허벅지가 서로 겹쳐 이어진다
  blob(0, 0.26, -0.1, 0.15, 0.17, 0.3, -0.15);
  blob(0, 0.33, 0.13, 0.15, 0.18, 0.15);
  for (const sx of [-1, 1]) {
    blob(sx * 0.13, 0.2, -0.2, 0.11, 0.15, 0.19);
    blob(sx * 0.12, 0.3, 0.12, 0.09, 0.14, 0.11);
    chain([[sx * 0.11, 0.27, 0.14], [sx * 0.1, 0.1, 0.23]], 0.062, 0.046);                   // 곧게 뻗은 앞다리
    blob(sx * 0.1, 0.085, 0.265, 0.062, 0.034, 0.085);                                      // 발등
    for (const dx of [-0.032, 0, 0.032]) blob(sx * 0.1 + dx, 0.08, 0.335, 0.02, 0.018, 0.026, 0, 0, 0, 6);   // 발가락
  }
  // 목: 가슴에서 머리까지 굵기가 줄며 앞으로 휜다
  chain([[0, 0.34, 0.12], [0, 0.5, 0.17], [0, 0.62, 0.22]], 0.12, 0.12);
  // 머리: 해치는 머리가 크다. 목 위 한 점을 기준으로 머리 덩어리 전체를 1.3 배 키운다는 뜻
  const hs = 1.3, hp = (x, y, z) => [x * hs, 0.6 + (y - 0.6) * hs, 0.2 + (z - 0.2) * hs];
  const hb = (x, y, z, rx, ry, rz, ax = 0, ay = 0, az = 0, seg = 10) => blob(...hp(x, y, z), rx * hs, ry * hs, rz * hs, ax, ay, az, seg);
  const hput = (g, x, y, z, ax = 0, ay = 0, az = 0) => put(g, mx(...hp(x, y, z), ax, ay, az, hs));
  // 두개골 · 이마 · 볼 · 주둥이 · 콧방울 · 윗입술 · 아래턱
  hb(0, 0.69, 0.25, 0.125, 0.115, 0.14, -0.1);
  hb(0, 0.765, 0.29, 0.1, 0.06, 0.08);
  hb(0, 0.635, 0.41, 0.08, 0.065, 0.1, 0.1);
  hb(0, 0.65, 0.5, 0.058, 0.045, 0.042);
  hb(0, 0.585, 0.425, 0.07, 0.02, 0.1);
  hb(0, 0.52, 0.385, 0.066, 0.04, 0.085, 0.1);
  hb(0, 0.5, 0.445, 0.04, 0.04, 0.04);
  for (const sx of [-1, 1]) {
    hb(sx * 0.1, 0.63, 0.32, 0.06, 0.07, 0.085);                                            // 볼
    hb(sx * 0.085, 0.7, 0.345, 0.05, 0.04, 0.05);                                           // 눈두덩
    hb(sx * 0.088, 0.7, 0.358, 0.03, 0.03, 0.03, 0, 0, 0, 8);                               // 눈알
    hput(new THREE.TorusGeometry(0.036, 0.011, 5, 10), sx * 0.086, 0.7, 0.356, 0, sx * 0.9, 0);   // 눈꺼풀 띠
    hb(sx * 0.07, 0.737, 0.34, 0.036, 0.016, 0.07, 0, sx * 0.25, sx * 0.25);                // 눈썹 뼈
    hput(new THREE.TorusGeometry(0.015, 0.006, 4, 8), sx * 0.03, 0.655, 0.538, 0.3, 0, 0);  // 콧구멍 테두리
    hb(sx * 0.115, 0.77, 0.17, 0.03, 0.06, 0.035, 0.2, 0, sx * 0.5);                        // 귀
    hput(new THREE.ConeGeometry(0.012, 0.045, 6), sx * 0.06, 0.55, 0.45, Math.PI);          // 송곳니
    const hornPath = [[sx * 0.05, 0.78, 0.24], [sx * 0.075, 0.87, 0.21], [sx * 0.1, 0.93, 0.15], [sx * 0.115, 0.95, 0.07]].map((q) => hp(...q));
    chain(hornPath, 0.035 * hs, 0.012 * hs, 6);                                             // 뿔(한 쌍, 뒤로 휨)
  }
  for (const dx of [-0.055, -0.022, 0.022, 0.055]) hput(new THREE.ConeGeometry(0.009, 0.032, 6), dx, 0.565, 0.505 - Math.abs(dx) * 0.5, Math.PI);   // 앞니
  // 갈기: 목 뒤~등 선을 따라 끝이 뒤로 말리는 돌기가 이어진다
  const spine = [[0.1, 0.82], [0.07, 0.66], [0.05, 0.52], [-0.02, 0.45], [-0.12, 0.44], [-0.24, 0.41], [-0.32, 0.35]];
  for (let i = 0; i < spine.length - 1; i++) {
    const [az, ay] = spine[i], [bz, by] = spine[i + 1];
    const tl = Math.hypot(bz - az, by - ay), tz = (bz - az) / tl, ty = (by - ay) / tl, nz = -ty, ny = tz;
    const cz = (az + bz) / 2, cy = (ay + by) / 2;
    chain([[0, ay, az], [0, cy + ny * 0.09, cz + nz * 0.09], [0, cy + ny * 0.13 - ty * 0.04, cz + nz * 0.13 - tz * 0.04]], 0.04, 0.008, 6);
  }
  // 꼬리: 엉덩이 뒤에서 위로 말려 올라간다
  chain([[0, 0.2, -0.3], [0, 0.22, -0.46], [0, 0.34, -0.52], [0, 0.48, -0.46]], 0.06, 0.03);
  blob(0, 0.5, -0.44, 0.045, 0.05, 0.05);
  const lotus = new THREE.LatheGeometry(ptsOf([[0, -0.14], [0.25, -0.14], [0.29, -0.11], [0.31, -0.07], [0.29, -0.03], [0.23, 0.0], [0.22, 0.02], [0.25, 0.04], [0.26, 0.055], [0.0, 0.065]]), 16);
  put(lotus);
  const m = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return m;
}

/** 서수 단순형: 멀리서 덩어리로 읽히는 정도만 (삼각형 아끼기) */
export function seosuFarGeo() {
  const parts = [];
  const put = (g, m) => { g.applyMatrix4(m); parts.push(prep(g)); };
  // 상자 대신 낮은 분할 타원체: 몸통·가슴·머리·주둥이와 뿔 한 쌍. 30m 밖에서도 앉은 짐승 실루엣으로 읽히게 한다는 뜻
  const blob = (x, y, z, rx, ry, rz, ax = 0) => put(new THREE.SphereGeometry(1, 7, 5), mx(x, y, z, ax, 0, 0, rx, ry, rz));
  blob(0, 0.26, -0.1, 0.17, 0.18, 0.3, -0.15);
  blob(0, 0.33, 0.13, 0.16, 0.2, 0.16);
  blob(0, 0.7, 0.28, 0.17, 0.16, 0.18);
  blob(0, 0.62, 0.45, 0.1, 0.09, 0.11);
  for (const sx of [-1, 1]) {
    put(new THREE.ConeGeometry(0.035, 0.26, 5), mx(sx * 0.09, 0.98, 0.17, -0.35, 0, -sx * 0.35));
    blob(sx * 0.1, 0.12, 0.24, 0.06, 0.12, 0.06);
  }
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

/**
 * 품계석 표지판: 가는 바깥 틀 네 줄과 한 뼘 들어간 안쪽 면으로 나눈다는 뜻 (instanced 로 따로 색을 주려고 둘로 돌려준다).
 * 로컬 원점은 판 가운데, +z 가 앞, 틀 앞면이 0.0225 이고 안쪽 면은 거기서 1cm 들어가 있다
 */
export function pumgyeTabGeos() {
  const W = 0.3, H = 0.4, f = 0.035, T = 0.045;
  const bar = (w, h, x, y) => { const g = bevelGeo(w, h, T, 0.01); g.applyMatrix4(mx(x, y, 0)); return prep(g); };
  const frame = mergeGeometries([bar(W, f, 0, H / 2 - f / 2), bar(W, f, 0, -H / 2 + f / 2), bar(f, H - 2 * f, -W / 2 + f / 2, 0), bar(f, H - 2 * f, W / 2 - f / 2, 0)], false);
  const fg = bevelGeo(W - 2 * f + 0.01, H - 2 * f + 0.01, 0.035, 0.008);
  fg.applyMatrix4(mx(0, 0, -0.005));
  return { frame, face: prep(fg) };
}

/**
 * 봉황 양각 판: 위에서 본 날개 편 새 윤곽을 납작하게 민 것이라는 뜻. 머리(볏)가 +y, 꼬리깃 셋이 -y 쪽이고
 * 날개는 깃 끝 네 갈래로 뒤로 젖힌다. 한쪽 윤곽을 그려 좌우로 맞춰 합친다. 눕히면 머리가 -z 를 본다
 */
export function bonghwangGeo() {
  // 오른쪽 반쪽: 부리 끝에서 시작해 머리 볏 → 목 → 날개 깃 끝 → 몸통 → 꼬리깃 순서
  const H = [[0.04, 0.5], [0.1, 0.53], [0.058, 0.46], [0.14, 0.45], [0.065, 0.405], [0.05, 0.3], [0.11, 0.22],
    [0.3, 0.31], [0.5, 0.37], [0.7, 0.3], [0.75, 0.17], [0.62, 0.2], [0.7, 0.03], [0.55, 0.08], [0.6, -0.12], [0.45, -0.04], [0.46, -0.2],
    [0.3, -0.07], [0.16, -0.08], [0.15, -0.22], [0.22, -0.34], [0.37, -0.45], [0.26, -0.42], [0.2, -0.54], [0.1, -0.4], [0.06, -0.58]];
  const s = new THREE.Shape();
  s.moveTo(0, 0.58);
  for (const [x, y] of H) s.lineTo(x, y);
  s.lineTo(0, -0.62);
  for (let i = H.length - 1; i >= 0; i--) s.lineTo(-H[i][0], H[i][1]);
  s.closePath();
  const g = extrudeShape(s, 0.04, 0.012);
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

/**
 * 행각 열린 칸 안쪽 상세형: 마루 널(다섯 장), 뒷벽 하방·인방, 가로 보와 앞뒤로 걸린 보 한 줄이라는 뜻.
 * 면 로컬 좌표(u 는 면을 따라, z 는 바깥). zBack 은 뒷벽 앞면, zFront 는 마루 앞끝이다
 */
export function corridorInnerGeo(bays, { yb, yBeam, zBack, zFront }) {
  const list = [];
  const P = (w, h, d, x, y, z, hex, b = 0.015) => {
    const g = bevelGeo(w, h, d, b);
    g.applyMatrix4(mx(x, y + h / 2, z));
    list.push(colorize(prep(g), hex));
  };
  const dz = zFront - zBack, cz = (zFront + zBack) / 2;
  for (const { u, bw } of bays) {
    const n = 5, pw = (bw - 0.2) / n;
    for (let k = 0; k < n; k++) P(pw - 0.014, 0.16, dz, u - (bw - 0.2) / 2 + (k + 0.5) * pw, yb - 0.16, cz, k % 2 ? 0x7a5438 : 0x82593b, 0.01);
    P(bw - 0.1, 0.5, 0.1, u, yb, zBack + 0.05, 0x4a2f20);
    P(bw - 0.1, 0.16, 0.1, u, yb + 1.5, zBack + 0.05, 0x5b3a27);
    P(bw - 0.16, 0.34, 0.32, u, yBeam, cz, 0x6a2a1f);
    P(0.26, 0.3, dz - 0.1, u, yBeam - 0.04, cz, 0x7a3326);
  }
  const m = mergeGeometries(list, false);
  list.forEach((q) => q.dispose());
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
