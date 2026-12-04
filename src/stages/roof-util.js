// 지붕 모듈이 같이 쓰는 도구. 정점 색을 얹는 메시 모으개, 곡선 스윕, 둥근 단면, 행렬 채우기라는 뜻
import * as THREE from 'three/webgpu';

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sgn = (x) => (x < 0 ? -1 : 1);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// 결정론 난수: 같은 숫자를 넣으면 늘 같은 값이 나온다는 뜻 (기와 색 변주가 새로고침마다 바뀌면 안 되니까)
export function hash2(a, b = 0, c = 0) {
  let h = Math.imul(a | 0, 0x85ebca6b) ^ Math.imul(b | 0, 0xc2b2ae35) ^ Math.imul(c | 0, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** 부드러운 2차원 값 노이즈(0~1). 정수 격자 해시를 smoothstep 으로 잇는다는 뜻 (블록 경계 없이 색이 서서히 변하게) */
export function vnoise2(x, y, seed = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed), c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
  return (a + (b - a) * ux) * (1 - uy) + (c + (d - c) * ux) * uy;
}

const _c = new THREE.Color();
export const rgb = (hex) => { _c.set(hex); return [_c.r, _c.g, _c.b]; };

/** 정점 색이 있는 삼각형 모음이라는 뜻. 합쳐서 한 지오메트리로 뽑는다 */
export class Mesh3 {
  constructor() { this.pos = []; this.col = []; this.idx = []; this.uv = []; this.hasUV = false; }
  get count() { return this.pos.length / 3; }
  // uv 는 고르게 주고 싶은 정점만 넘긴다는 뜻 (안 주면 0,0 이고 하나라도 주면 지오메트리에 uv 가 붙는다)
  v(x, y, z, c = [1, 1, 1], k = 1, uv = null) {
    this.pos.push(x, y, z);
    this.col.push(c[0] * k, c[1] * k, c[2] * k);
    if (uv) { this.uv.push(uv[0], uv[1]); this.hasUV = true; } else this.uv.push(0, 0);
    return this.count - 1;
  }
  tri(a, b, c) { this.idx.push(a, b, c); }
  quad(a, b, c, d) { this.idx.push(a, b, c, b, d, c); }
  toGeometry() {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (this.hasUV) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    g.computeVertexNormals();
    return g;
  }
  /** 다른 지오메트리를 행렬로 옮겨 이 메시에 붙인다는 뜻 (정점 색은 mul 로 곱한다) */
  addGeo(geo, matrix, tint = [1, 1, 1]) {
    const p = geo.attributes.position, c = geo.attributes.color, uv = geo.attributes.uv;
    const base = this.count, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      const cc = c ? [c.getX(i), c.getY(i), c.getZ(i)] : [1, 1, 1];
      this.v(v.x, v.y, v.z, [cc[0] * tint[0], cc[1] * tint[1], cc[2] * tint[2]], 1, uv ? [uv.getX(i), uv.getY(i)] : null);
    }
    const ix = geo.index;
    if (ix) for (let i = 0; i < ix.count; i++) this.idx.push(base + ix.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
  }
}

/** 모서리를 둥글린 직사각형 단면(반시계). cx 가운데, y0 아래, w·h 크기, r 둥글림, n 모서리당 조각 수라는 뜻 */
export function rrect(cx, y0, w, h, r, n = 3) {
  const pts = [];
  const hw = w / 2;
  r = Math.min(r, hw, h / 2);
  const corner = (ox, oy, a0) => {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI / 2);
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
  };
  corner(cx + hw - r, y0 + r, -Math.PI / 2);        // 오른쪽 아래
  corner(cx + hw - r, y0 + h - r, 0);               // 오른쪽 위
  corner(cx - hw + r, y0 + h - r, Math.PI / 2);     // 왼쪽 위
  corner(cx - hw + r, y0 + r, Math.PI);             // 왼쪽 아래
  return pts;
}

/** 위가 둥근 반원 단면(수키와를 엎어 놓은 모양). 바닥 y0, 반지름 r, 납작함 flat */
export function dome(cx, y0, r, n = 8, flat = 1) {
  const pts = [[cx + r, y0]];
  for (let i = 1; i < n; i++) {
    const a = (i / n) * Math.PI;
    pts.push([cx + Math.cos(a) * r, y0 + Math.sin(a) * r * flat]);
  }
  pts.push([cx - r, y0]);
  return pts;
}

const _up = new THREE.Vector3(0, 1, 0);
const _t = new THREE.Vector3(), _s = new THREE.Vector3(), _w = new THREE.Vector3();

/**
 * 곡선(path)을 따라 단면(profile)을 쓸어 관을 만든다는 뜻. 단면은 (옆, 위) 좌표이고 반시계로 돈다.
 * color 는 [r,g,b] 하나이거나 (점 번호, 길이비율) → [r,g,b] 함수. scale 이 있으면 길이비율에 따라 단면을 키우고 줄인다
 */
export function sweep(m, path, profile, color = [1, 1, 1], { caps = true, scale = null, up = _up, roll = null, uv = false } = {}) {
  const n = path.length, K = profile.length;
  const rings = [];
  let acc = 0;
  const lens = [0];
  for (let i = 1; i < n; i++) { acc += path[i].distanceTo(path[i - 1]); lens.push(acc); }
  for (let i = 0; i < n; i++) {
    _t.copy(path[Math.min(n - 1, i + 1)]).sub(path[Math.max(0, i - 1)]).normalize();
    _s.crossVectors(up, _t);
    if (_s.lengthSq() < 1e-6) _s.set(1, 0, 0);
    _s.normalize();
    _w.crossVectors(_t, _s).normalize();
    if (roll) { // 단면을 길이 방향 축으로 돌린다는 뜻
      const r = roll(i, lens[i] / (acc || 1));
      const cs = Math.cos(r), sn = Math.sin(r);
      const sx = _s.clone().multiplyScalar(cs).addScaledVector(_w, sn);
      const wx = _w.clone().multiplyScalar(cs).addScaledVector(_s, -sn);
      _s.copy(sx); _w.copy(wx);
    }
    const f = scale ? scale(i, lens[i] / (acc || 1)) : 1;
    const ring = [];
    for (let k = 0; k < K; k++) {
      const [px, py] = profile[k];
      const c = typeof color === 'function' ? color(i, lens[i] / (acc || 1), k) : color;
      ring.push(m.v(
        path[i].x + (_s.x * px + _w.x * py) * f,
        path[i].y + (_s.y * px + _w.y * py) * f,
        path[i].z + (_s.z * px + _w.z * py) * f, c, 1, uv ? [k / K, lens[i]] : null));   // uv.y 는 길이 방향 미터라는 뜻
    }
    rings.push(ring);
  }
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < K; k++) {
      const k2 = (k + 1) % K;
      m.tri(rings[i][k], rings[i][k2], rings[i + 1][k]);
      m.tri(rings[i][k2], rings[i + 1][k2], rings[i + 1][k]);
    }
  }
  if (caps) {
    for (const [ri, flip] of [[0, true], [n - 1, false]]) {
      const ring = rings[ri];
      // 캡은 단면 점을 새로 복제해서 평평한 법선을 받게 한다는 뜻
      const ids = ring.map((_, k) => m.v(m.pos[ring[k] * 3], m.pos[ring[k] * 3 + 1], m.pos[ring[k] * 3 + 2], [m.col[ring[k] * 3], m.col[ring[k] * 3 + 1], m.col[ring[k] * 3 + 2]]));
      let cx = 0, cy = 0, cz = 0;
      ring.forEach((id) => { cx += m.pos[id * 3]; cy += m.pos[id * 3 + 1]; cz += m.pos[id * 3 + 2]; });
      const c = m.v(cx / K, cy / K, cz / K, [m.col[ring[0] * 3], m.col[ring[0] * 3 + 1], m.col[ring[0] * 3 + 2]]);
      for (let k = 0; k < K; k++) {
        const k2 = (k + 1) % K;
        if (flip) m.tri(c, ids[k2], ids[k]); else m.tri(c, ids[k], ids[k2]);
      }
    }
  }
}

/** 기저 벡터 세 개와 위치로 Float32Array 의 i 번째 행렬 자리를 채운다는 뜻 (인스턴스 수만 개를 빨리 쌓으려고) */
export function setBasis(arr, i, X, Y, Z, p, sx = 1, sy = 1, sz = 1) {
  const o = i * 16;
  arr[o] = X.x * sx; arr[o + 1] = X.y * sx; arr[o + 2] = X.z * sx; arr[o + 3] = 0;
  arr[o + 4] = Y.x * sy; arr[o + 5] = Y.y * sy; arr[o + 6] = Y.z * sy; arr[o + 7] = 0;
  arr[o + 8] = Z.x * sz; arr[o + 9] = Z.y * sz; arr[o + 10] = Z.z * sz; arr[o + 11] = 0;
  arr[o + 12] = p.x; arr[o + 13] = p.y; arr[o + 14] = p.z; arr[o + 15] = 1;
}

/** 위(Y)와 앞(Z) 방향으로 X 를 구해 오른손 좌표계로 맞춘다는 뜻. Z 는 Y 에 수직으로 눌러 준다 */
export function frameFromUpFwd(up, fwd, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3()) {
  Y.copy(up).normalize();
  Z.copy(fwd).addScaledVector(Y, -fwd.dot(Y)).normalize();
  X.crossVectors(Y, Z).normalize();
  return { X, Y, Z };
}

/**
 * 인스턴스 목록을 격자 칸(chunk 미터)으로 묶어 칸마다 LOD 를 만든다는 뜻.
 * items: { mat(Float32Array 16), col([r,g,b]), x, y, z } 목록, levels: [{ geo, dist }] (dist 부터 그 지오메트리, 끝에서 hideAt 이면 숨김)
 * 한 칸의 모든 단계가 같은 행렬·색 버퍼를 같이 쓴다는 뜻 (levels 항목에 mat 이 있으면 그 단계만 다른 재질을 쓴다)
 */
export function chunkedLod(items, levels, material, { chunk = 12, hideAt = null, cast = false, receive = true } = {}) {
  const group = new THREE.Group();
  const cells = new Map();
  for (const it of items) {
    const key = `${Math.floor(it.x / chunk)}|${Math.floor(it.z / chunk)}`;   // 높이는 가르지 않는다는 뜻 (지붕 로컬 y 가 0 을 걸쳐 칸이 둘로 쪼개지던 것을 막는다)
    let c = cells.get(key);
    if (!c) { c = { list: [], sum: new THREE.Vector3() }; cells.set(key, c); }
    c.list.push(it); c.sum.x += it.x; c.sum.y += it.y; c.sum.z += it.z;
  }
  for (const c of cells.values()) {
    const n = c.list.length;
    const cx = c.sum.x / n, cy = c.sum.y / n, cz = c.sum.z / n;
    const mats = new Float32Array(n * 16), cols = new Float32Array(n * 3);
    c.list.forEach((it, i) => {
      mats.set(it.mat, i * 16);
      mats[i * 16 + 12] -= cx; mats[i * 16 + 13] -= cy; mats[i * 16 + 14] -= cz;
      cols[i * 3] = it.col[0]; cols[i * 3 + 1] = it.col[1]; cols[i * 3 + 2] = it.col[2];
    });
    const mk = (geo, mat = material) => {
      const im = new THREE.InstancedMesh(geo, mat, n);
      im.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
      im.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
      im.count = n; im.castShadow = cast; im.receiveShadow = receive;
      return im;
    };
    const lod = new THREE.LOD();
    lod.position.set(cx, cy, cz);
    levels.forEach((l, i) => lod.addLevel(mk(l.geo, l.mat), l.dist, i ? 0.08 : 0));   // 경계에서 깜빡이지 않게 거리의 8% 만큼 여유를 둔다는 뜻
    if (hideAt != null) lod.addLevel(new THREE.Object3D(), hideAt, 0.08);
    group.add(lod);
  }
  group.userData.cells = cells.size;
  group.userData.count = items.length;
  return group;
}

/**
 * 2단 LOD: 가까운 큰 칸(coarse m)은 잘게 나눈 칸(fine m)마다 상세 LOD 를 켜고, 멀면 큰 칸 하나가 단순 지오메트리 한 번에 그린다는 뜻.
 * 잘게 나눈 칸이 많으면 멀리서도 그리기 호출이 칸 수만큼 나와서(블렌더 상세 모델을 쓰려고 칸을 줄이니 호출이 4배로 늘었다) 먼 곳은 한 덩어리로 묶는다.
 * fine 은 coarse 의 약수여야 칸 경계가 어긋나지 않는다. nearLevels 는 chunkedLod 의 levels 와 같다
 */
export function tieredLod(items, nearLevels, farGeo, material, { coarse = 40, fine = 8, farDist = 50, cast = false } = {}) {
  const group = new THREE.Group();
  const cells = new Map();
  for (const it of items) {
    const key = `${Math.floor(it.x / coarse)}|${Math.floor(it.z / coarse)}`;
    let c = cells.get(key);
    if (!c) { c = { list: [], sum: new THREE.Vector3() }; cells.set(key, c); }
    c.list.push(it); c.sum.x += it.x; c.sum.y += it.y; c.sum.z += it.z;
  }
  for (const c of cells.values()) {
    const n = c.list.length;
    const cx = c.sum.x / n, cy = c.sum.y / n, cz = c.sum.z / n;
    const near = chunkedLod(c.list, nearLevels, material, { chunk: fine, cast });
    const mats = new Float32Array(n * 16), cols = new Float32Array(n * 3);
    c.list.forEach((it, i) => {
      mats.set(it.mat, i * 16);
      mats[i * 16 + 12] -= cx; mats[i * 16 + 13] -= cy; mats[i * 16 + 14] -= cz;
      cols[i * 3] = it.col[0]; cols[i * 3 + 1] = it.col[1]; cols[i * 3 + 2] = it.col[2];
    });
    const far = new THREE.InstancedMesh(farGeo, material, n);
    far.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16);
    far.instanceColor = new THREE.InstancedBufferAttribute(cols, 3);
    far.count = n; far.castShadow = cast; far.receiveShadow = true;
    // 가까운 쪽 묶음은 자기 좌표를 큰 칸 원점 기준으로 다시 잡을 필요 없이 그대로 두고, 큰 칸 가운데에서 거리만 잰다는 뜻
    const lod = new THREE.LOD();
    lod.position.set(cx, cy, cz);
    near.position.set(-cx, -cy, -cz);   // 가까운 묶음은 월드 좌표로 만들어졌으니 LOD 원점만큼 되돌려 놓는다는 뜻
    const holder = new THREE.Group();
    holder.add(near);
    lod.addLevel(holder, 0);
    lod.addLevel(far, farDist, 0.08);
    group.add(lod);
  }
  group.userData.cells = cells.size;
  group.userData.count = items.length;
  return group;
}
