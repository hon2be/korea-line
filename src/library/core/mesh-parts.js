// 나무 부품이 같이 쓰는 지오메트리 도구: 잎덩이·잎 카드·휜 줄기·병합과 정점 종류표.
// 시드 난수(Rng)와 노이즈만 쓰고 시계·Math.random 은 안 쓴다는 뜻 (R26 결정론)
import * as THREE from 'three/webgpu';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng.js';
import { createNoise } from '../../core/noise.js';

export const color = (hex) => new THREE.Color(hex);
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * 울퉁불퉁한 잎덩이 하나. 납작하게 눌러 소나무 층, 둥글게 두어 활엽수 가지 뭉치로 쓴다는 뜻.
 * spike 가 크면 꼭짓점을 들쭉날쭉 빼서 솔잎 뭉치 가장자리처럼 삐죽하게 만든다
 */
export function clump({ x, y, z, rx, ry, rz, tone, seed, detail = 1, bump = 0.22, spike = 0 }) {
  const { fbm } = createNoise(seed);
  const geo = mergeVertices(new THREE.IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'));
  const p = geo.getAttribute('position');
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    let n = 1 + bump * fbm(vx * 2.1 + seed, vy * 2.1 + vz * 2.1, 2);
    if (spike) n *= 1 + spike * (hash(i, seed) > 0.5 ? 1 : -0.4);
    p.setXYZ(i, vx * n * rx, vy * n * ry, vz * n * rz);
    // 아래쪽과 안쪽은 그늘이 져서 어둡고 윗면은 밝다는 뜻
    const lit = 0.62 + 0.5 * (vy * 0.5 + 0.5);
    c.copy(tone).multiplyScalar(lit * (0.92 + 0.16 * fbm(vx * 4 + 3, vz * 4 + vy * 3, 2)));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.translate(x, y, z);
  geo.computeVertexNormals();
  return tagKind(geo, KIND.blob);
}

// 정점 종류표: 재질이 이걸 보고 수피 결·잎 알파를 갈라 그린다는 뜻
export const KIND = { bark: 0, blob: 1, leaf: 2, needle: 3 };

/** 지오메트리 전체에 종류 값과 빈 uv 를 박는다는 뜻. 병합하려면 속성 목록이 같아야 해서 다 달아 둔다 */
export function tagKind(geo, kind) {
  const n = geo.getAttribute('position').count;
  geo.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
  if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geo;
}

/**
 * 잎 카드 한 묶음: 구 껍질 위에 얇은 사각 카드를 바깥으로 비스듬히 흩뿌린다는 뜻.
 * 모양은 재질이 알파로 오려 낸다(활엽은 잎 알갱이, 솔은 솔잎 별무늬). 빛은 덩어리 바깥 방향 법선으로 받아 부드럽게 둥글어 보인다.
 * 입력은 중심·반경·개수·크기·시드뿐이다
 */
export function leafCards({ x, y, z, rx, ry, rz, count, size, tone, seed, needle = false }) {
  const rng = new Rng(seed);
  const pos = [], nor = [], col = [], uvs = [];
  const up = V(0, 1, 0);
  const c = new THREE.Color();
  const push = (p, n, shade, u, v) => {
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); uvs.push(u, v);
    c.copy(tone).multiplyScalar(shade);
    col.push(c.r, c.g, c.b);
  };
  let made = 0, guard = 0;
  while (made < count && guard++ < count * 8) {
    const a = rng.range(0, Math.PI * 2);
    // 타원체 안팎에 흩뿌린다는 뜻
    const cy = rng.range(-1, 1);
    const rr = Math.sqrt(1 - cy * cy);
    const d = V(Math.cos(a) * rr, cy, Math.sin(a) * rr);
    const k = needle ? rng.range(0.6, 1.12) : rng.range(0.72, 1.22);   // 속까지 채워 넣어 속 덩어리가 안 비치게 한다는 뜻
    const centre = V(x + d.x * rx * k, y + d.y * ry * k, z + d.z * rz * k);
    const n = d.clone().add(V(rng.range(-0.3, 0.3), rng.range(-0.2, 0.3), rng.range(-0.3, 0.3))).normalize();
    let axU = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? V(1, 0, 0) : up).normalize();
    let axV = new THREE.Vector3().crossVectors(n, axU).normalize();
    const roll = rng.range(0, Math.PI * 2), cr = Math.cos(roll), sr = Math.sin(roll);
    const u2 = axU.clone().multiplyScalar(cr).addScaledVector(axV, sr);
    axV = axV.clone().multiplyScalar(cr).addScaledVector(axU, -sr);
    axU = u2;
    const shade = (0.7 + 0.55 * (cy * 0.5 + 0.5)) * rng.range(0.86, 1.14);
    const shadeN = needle ? V(d.x * 0.6, d.y * 0.6 + 0.6, d.z * 0.6).normalize() : d;
    const sz = size * rng.range(0.75, 1.3);
    const corner = (su, sv) => centre.clone().addScaledVector(axU, su * sz).addScaledVector(axV, sv * sz);
    const q = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
    // 앞면이 바깥을 보는 한 면만 만든다는 뜻. 삼각형 수가 절반이고, 안쪽에서 올려다볼 때만 뒷면이 사라진다
    for (const i of [0, 1, 2, 0, 2, 3]) push(q[i], shadeN, shade, uv[i][0], uv[i][1]);
    made++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return tagKind(geo, needle ? KIND.needle : KIND.leaf);
}

/**
 * 휘어 올라가는 줄기·가지. 점들을 부드러운 곡선으로 잇고 아래는 퍼지게(뿌리 굵기), 둘레는 홈이 파이게 만든다는 뜻.
 * flare 는 뿌리 쪽 굵기 퍼짐 배율, groove 는 수피 세로 홈 깊이
 */
export function tube({ pts, r0, r1, radial, rings, tone, tone2 = null, flare = 0, groove = 0, seed = 1 }) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const len = curve.getLength();
  const frames = curve.computeFrenetFrames(rings, false);
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const center = curve.getPointAt(t);
    const N = frames.normals[i], B = frames.binormals[i];
    const knot = 0.94 + 0.12 * hash(i, seed);
    const base = (r0 + (r1 - r0) * t) * (1 + flare * Math.exp((-t * len) / 0.8)) * knot;
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const inner = groove && j % 2 === 1 ? 1 - groove * (0.6 + 0.4 * hash(j, i + seed)) : 1;
      const r = base * inner;
      pos.push(center.x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r, center.y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r, center.z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r);
      c.copy(tone);
      if (tone2) c.lerp(tone2, t);
      // 홈 골짜기도 새까맣게 눌리지 않게 0.7 배까지만 어둡게 둔다는 뜻
      c.multiplyScalar((groove && j % 2 === 1 ? 0.7 : 1) * (0.9 + 0.2 * hash(i, j + seed)));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j, b = i * radial + ((j + 1) % radial), cc = a + radial, d = b + radial;
      idx.push(a, cc, b, b, cc, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  if (groove) {
    // 홈이 있는 줄기는 면마다 법선을 따로 줘서 홈의 골이 빛에 또렷이 갈리게 한다는 뜻
    const flat = geo.toNonIndexed();
    flat.computeVertexNormals();
    return tagKind(flat, KIND.bark);
  }
  geo.computeVertexNormals();
  return tagKind(geo, KIND.bark);
}

export const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);
