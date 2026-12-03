// 중경 나무: 소나무·느티나무·회화나무를 InstancedMesh 로 심는다는 뜻.
// 거리에 따라 모델을 세 단계로 갈아 끼운다: 가까움(몸통 홈·휜 가지·솔잎 돌기), 중간(몸통+잎덩이 몇 개), 먼 것(덩어리 두세 개)
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec4, mix, smoothstep, step, texture, length, positionWorld, cameraPosition,
  attribute, uv, floor, fract, sin, cos, atan, dot, vec3, vertexColor, hash as nodeHash,
} from 'three/tsl';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Rng } from '../core/rng.js';
import { createNoise } from '../core/noise.js';

const color = (hex) => new THREE.Color(hex);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

/**
 * 울퉁불퉁한 잎덩이 하나. 납작하게 눌러 소나무 층, 둥글게 두어 활엽수 가지 뭉치로 쓴다는 뜻.
 * spike 가 크면 꼭짓점을 들쭉날쭉 빼서 솔잎 뭉치 가장자리처럼 삐죽하게 만든다
 */
function clump({ x, y, z, rx, ry, rz, tone, seed, detail = 1, bump = 0.22, spike = 0 }) {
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
const KIND = { bark: 0, blob: 1, leaf: 2, needle: 3 };

/** 지오메트리 전체에 종류 값과 빈 uv 를 박는다는 뜻. 병합하려면 속성 목록이 같아야 해서 다 달아 둔다 */
function tagKind(geo, kind) {
  const n = geo.getAttribute('position').count;
  geo.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1));
  if (!geo.getAttribute('uv')) geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return geo;
}

/**
 * 잎 카드 한 묶음: 구 껍질 위에 얇은 사각 카드를 바깥으로 비스듬히 흩뿌린다는 뜻.
 * 모양은 재질이 알파로 오려 낸다(활엽은 잎 알갱이, 솔은 솔잎 별무늬). 빛은 덩어리 바깥 방향 법선으로 받아 부드럽게 둥글어 보인다.
 * 입력은 중심·반경·개수·크기·시드뿐이라 나중에 라이브러리로 옮기기 쉽다
 */
function leafCards({ x, y, z, rx, ry, rz, count, size, tone, seed, needle = false }) {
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
function tube({ pts, r0, r1, radial, rings, tone, tone2 = null, flare = 0, groove = 0, seed = 1 }) {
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

const merge = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)), false);

/** 소나무: 아래는 회갈색 갈라진 껍질, 위는 붉은 갈색. 가지 끝마다 납작한 잎 뭉치가 구름처럼 얹힌다는 뜻 */
function pineModel(seed, lod) {
  const rng = new Rng(seed);
  const barkLow = color(0x58524b), barkHigh = color(0x6c5c4d), needle = color(0x3d6048);
  const parts = [];
  const H = rng.range(10, 13);
  const bend = rng.range(-1.6, 1.6);
  const pts = [0, 1, 2, 3, 4].map((k) => V(Math.sin(k * 0.9 + seed) * 0.35 + bend * (k / 4) ** 2, (k / 4) * H, Math.cos(k * 0.8) * 0.3));
  const spec = [{ radial: 4, rings: 2 }, { radial: 6, rings: 5 }, { radial: 12, rings: 12 }][lod];
  parts.push(tube({ pts, r0: 0.4, r1: 0.1, ...spec, tone: barkLow, tone2: barkHigh, flare: lod === 2 ? 0.9 : lod === 1 ? 0.4 : 0, groove: lod === 2 ? 0.28 : 0, seed }));
  const tufts = [3, 5, 9][lod];
  for (let k = 0; k < tufts; k++) {
    const t = lod === 2 ? 0.5 + (k / (tufts - 1)) * 0.5 : 0.55 + (k / Math.max(1, tufts - 1)) * 0.45;
    const i = Math.min(3, Math.floor(t * 4));
    const base = pts[i].clone().lerp(pts[i + 1], (t * 4) % 1);
    const a = rng.range(0, Math.PI * 2);
    const off = (1.2 + (1 - t) * 6.5) * rng.range(0.5, 1.1);
    const w = rng.range(1.5, 2.5) * (1.1 - t * 0.35);
    const tip = V(base.x + Math.cos(a) * off, base.y + rng.range(-0.2, 0.9), base.z + Math.sin(a) * off);
    const tone = needle.clone().multiplyScalar(rng.range(0.82, 1.22));
    // 가깝거나 중간 나무는 속 덩어리를 작게 두고 솔잎 부채 카드를 바깥으로 펼친다는 뜻
    const core = lod >= 1 ? 0.3 : 1;
    parts.push(clump({
      x: tip.x, y: tip.y, z: tip.z, rx: w * 1.35 * core, ry: w * 0.62 * core, rz: w * 1.35 * core,
      tone: lod >= 1 ? tone.clone().multiplyScalar(0.55) : tone, seed: seed * 7 + k,
      detail: 0, bump: [0.3, 0.3, 0.3][lod], spike: lod === 2 ? 0.2 : 0,
    }));
    if (lod >= 1) parts.push(leafCards({ x: tip.x, y: tip.y, z: tip.z, rx: w * 1.35, ry: w * 0.62, rz: w * 1.35, count: lod === 2 ? 56 : 20, size: w * (lod === 2 ? 0.56 : 0.8), tone, seed: seed * 13 + k, needle: true }));
    // 가까운 나무만 가지를 휜 곡선으로 뻗는다는 뜻
    if (lod === 2 && k > 1) {
      const mid = V(base.x + (tip.x - base.x) * 0.5, base.y + (tip.y - base.y) * 0.5 - 0.35, base.z + (tip.z - base.z) * 0.5);
      parts.push(tube({ pts: [base, mid, V(tip.x * 0.97, tip.y - 0.4, tip.z * 0.97)], r0: 0.16, r1: 0.05, radial: 5, rings: 3, tone: barkHigh, groove: 0.2, seed: seed + k }));
    }
  }
  return merge(parts);
}

/** 활엽수: 굵은 줄기가 갈라지고 작은 잎덩이 여럿이 둥글게 모여 꽃양배추 같은 수관을 이룬다는 뜻 */
function broadleafModel(seed, lod, { spread, trunkH, tone, blobs }, smooth = true) {
  const rng = new Rng(seed);
  const bark = color(0x625b53);
  const parts = [];
  const lean = rng.range(-0.5, 0.5);
  const fork = V(lean, trunkH, 0);
  const spec = [{ radial: 4, rings: 2 }, { radial: 6, rings: 3 }, { radial: 12, rings: 8 }][lod];
  parts.push(tube({ pts: [V(0, 0, 0), V(lean * 0.3, trunkH * 0.5, 0.15), fork], r0: 0.62, r1: 0.45, ...spec, tone: bark, flare: lod === 2 ? 1.0 : lod === 1 ? 0.35 : 0, groove: lod === 2 ? 0.3 : 0, seed }));
  if (lod === 2) {
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rng.range(0, 1);
      const tip = V(Math.cos(a) * spread * 0.42, trunkH + spread * rng.range(0.4, 0.6), Math.sin(a) * spread * 0.42);
      const mid = V(fork.x + (tip.x - fork.x) * 0.45, fork.y + (tip.y - fork.y) * 0.25, fork.z + (tip.z - fork.z) * 0.45);
      parts.push(tube({ pts: [fork, mid, tip], r0: 0.3, r1: 0.1, radial: 6, rings: 4, tone: bark, groove: 0.2, seed: seed + k }));
    }
  }
  const count = [Math.max(3, Math.round(blobs / 4)), Math.round(blobs * 0.55), Math.round(blobs * 1.7)][lod];
  const radiusScale = [1.6, 1.15, 0.72][lod];
  for (let k = 0; k < count; k++) {
    const a = rng.range(0, Math.PI * 2);
    // 가장자리일수록 낮고 가운데일수록 높은 둥근 지붕 모양으로 자리를 잡는다는 뜻
    const ring = Math.sqrt(rng.next()) * spread * 0.55;
    const dome = Math.sqrt(Math.max(0, 1 - (ring / (spread * 0.62)) ** 2));
    const h = trunkH + spread * (0.32 + 0.62 * dome) + rng.range(-0.5, 0.5);
    const r = spread * rng.range(0.19, 0.3) * radiusScale;
    const blobTone = tone.clone().multiplyScalar(rng.range(0.8, 1.2)).offsetHSL(rng.range(-0.02, 0.02), 0, 0);
    const cx = Math.cos(a) * ring + lean, cz = Math.sin(a) * ring;
    // 가깝거나 중간 나무는 속 덩어리를 작게 두고 잎 카드로 윤곽을 풀어 준다는 뜻
    const core = lod === 2 ? 0.32 : lod === 1 ? 0.4 : 1;
    parts.push(clump({
      x: cx, y: h, z: cz, rx: r * core, ry: r * 0.8 * core, rz: r * core,
      tone: lod >= 1 ? blobTone.clone().multiplyScalar(0.45) : blobTone, seed: seed * 11 + k, detail: lod === 0 && smooth ? 1 : 0, bump: [0.25, 0.3, 0.3][lod],     // 잎 카드 속 덩어리는 그늘진 안쪽처럼 어둡게 둔다는 뜻
    }));
    if (lod >= 1) parts.push(leafCards({ x: cx, y: h, z: cz, rx: r, ry: r * 0.8, rz: r, count: lod === 2 ? 32 : 16, size: r * (lod === 2 ? 0.5 : 0.62), tone: blobTone, seed: seed * 17 + k }));
  }
  return merge(parts);
}

/**
 * 잎 카드 알파: 칸마다 기울어진 타원 잎 하나씩 놓고, 카드 가장자리로 갈수록 빈 칸을 늘린다는 뜻.
 * 칸 격자가 티 나지 않게 서로 어긋난 두 겹을 겹친다
 */
function leafAlpha(q, k = 1) {
  const layer = (grid, shift, salt) => {
    const g = q.mul(grid).add(shift);
    const id = floor(g), f = fract(g).sub(0.5);
    const h = nodeHash(id.x.add(id.y.mul(37.7)).add(salt));
    const h2 = nodeHash(id.x.mul(1.9).add(id.y.mul(11.3)).add(salt + 5));
    const ang = h.mul(6.2832);
    const c = cos(ang), s = sin(ang);
    const d = f.sub(vec2(h2.sub(0.5), nodeHash(h.mul(91.7)).sub(0.5)).mul(0.4));
    const lx = d.x.mul(c).add(d.y.mul(s)), ly = d.y.mul(c).sub(d.x.mul(s));
    const inside = float(1).sub(lx.div(0.56).pow(2).add(ly.div(0.27).pow(2)));
    return { inside, h2 };
  };
  const a = layer(8 * k, vec2(0, 0), 3), b = layer(6 * k, vec2(0.37, 0.61), 17);
  const rim = float(1).sub(length(q.sub(0.5)).mul(2));          // 가운데 1, 가장자리 0
  const keep = (h2) => step(h2, rim.mul(1.5).add(0.25));        // 가장자리 칸은 일부러 비운다
  const cover = a.inside.mul(keep(a.h2)).max(b.inside.mul(keep(b.h2)).mul(0.9));
  return smoothstep(0.0, 0.4, cover);                            // 가장자리를 넓게 풀어 알파투커버리지가 도트 대신 그라데이션이 되게 한다는 뜻
}

/** 솔잎 뭉치 알파: 가운데서 사방으로 뻗는 가는 가닥이 길이도 굵기도 제각각인 별 모양이라는 뜻 */
function needleAlpha(q) {
  const p = q.sub(0.5);
  const r = length(p).mul(2);
  const t = atan(p.y, p.x).div(6.2832).add(0.5).mul(30);
  const id = floor(t);
  const strand = nodeHash(id.add(7.3)).mul(0.5).add(0.5);         // 가닥마다 길이가 다르다는 뜻
  const lane = fract(t.add(nodeHash(id.add(2.1)).mul(0.5))).sub(0.5).abs().mul(2);
  const width = float(0.9).sub(r.mul(0.55));
  return smoothstep(width, width.sub(0.3), lane).mul(smoothstep(strand, strand.sub(0.12), r)).mul(smoothstep(0.05, 0.16, r));
}

/**
 * 나무 재질: 정점색 위에 잎 알갱이·수피 세로 결을 얹고, 멀수록 지워 평균색만 남긴다는 뜻.
 * 잎·솔잎 카드는 uv 로 알파를 오려 낸다. 가장자리는 MSAA 알파투커버리지, 그림자는 마스크로 오린다
 */
function treeMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const tex = texture(textures.noise);
  const p = positionWorld;
  const dist = length(p.sub(cameraPosition));
  const leaf = tex.sample(vec2(p.x.add(p.y.mul(0.6)), p.z.add(p.y.mul(0.4))).div(8)).b;
  const lump = tex.sample(vec2(p.x.add(p.y.mul(0.5)), p.z).div(32)).a;
  const near = float(1).sub(smoothstep(40, 220, dist));
  const mid = float(1).sub(smoothstep(160, 700, dist));
  const kind = attribute('kind', 'float');
  const isBark = step(kind, 0.5);
  const isLeaf = step(1.5, kind).mul(step(kind, 2.5));
  const isNeedle = step(2.5, kind);
  // 수피: 둘레 방향으로 빠르고 위아래로 느리게 변하는 무늬를 두 방향에서 읽어 세로 결을 낸다는 뜻
  const grain1 = tex.sample(vec2(p.x.add(p.z), p.y.mul(0.07)).div(2.4)).r;
  const grain2 = tex.sample(vec2(p.x.sub(p.z), p.y.mul(0.07)).div(1.9)).g;
  const bark = mix(float(0.62), float(1.3), smoothstep(0.3, 0.7, grain1.add(grain2).mul(0.5)));
  const barkNear = mix(float(1), bark, float(1).sub(smoothstep(30, 120, dist)));
  const foliage = mix(float(1), mix(float(0.74), float(1.22), leaf), near);
  const tone = mix(foliage, barkNear, isBark).mul(mix(float(1), mix(float(0.86), float(1.14), lump), mid));
  // 정점색은 직접 읽는다는 뜻. 수피만 채도를 빼고 푸른 쪽으로 눌러서, 주황빛 저녁 햇빛을 받아도 갈회색으로 읽히게 한다는 뜻
  const vc = vertexColor().rgb;
  const luma = dot(vc, vec3(0.299, 0.587, 0.114));
  const barkRgb = mix(vc, vec3(luma, luma, luma), 0.8).mul(vec3(0.88, 1.0, 0.98));
  // 멀어질수록 잎 색을 숲 초록 쪽으로 당긴다는 뜻 (저녁빛에 주황 덩어리로 뜨는 걸 막는다)
  const leafRgb = vc.mul(mix(vec3(1, 1, 1), vec3(0.8, 1.05, 0.9), smoothstep(150, 420, dist)));
  const base = mix(leafRgb, barkRgb, isBark);
  m.colorNode = vec4(base.mul(tone), 1);

  // 멀리서는 잎 무늬가 한 픽셀보다 작아 도트로 지글거리니, 거리에 따라 잎을 키운 무늬로 바꾸고 더 멀면 잎무리 원판에 섞는다는 뜻
  const q = uv();
  const disk = smoothstep(1.0, 0.5, length(q.sub(0.5)).mul(2));
  const coarse = leafAlpha(q, 0.5);
  const leafy = mix(leafAlpha(q, 1), coarse, smoothstep(40, 110, dist));
  const leafFar = mix(leafy, disk.mul(float(0.5).add(coarse.mul(0.5))), smoothstep(150, 330, dist));
  const needleFar = mix(needleAlpha(q), disk, smoothstep(90, 260, dist).mul(0.7));
  const cardAlpha = mix(float(1), leafFar, isLeaf);
  const alpha = mix(cardAlpha, needleFar, isNeedle);
  m.opacityNode = alpha;
  m.alphaTest = 0.4;
  m.alphaToCoverage = true;
  m.maskShadowNode = alpha.greaterThan(0.4);
  m.shadowSide = THREE.DoubleSide;     // 카드는 한 면뿐이라 그림자는 양면으로 그린다는 뜻
  return m;
}

/**
 * 후보 자리를 뿌린다. 나무마다 필요한 간격을 제각각으로 줘서 줄 선 듯한 규칙성을 깬다는 뜻.
 * 자리는 칸 안에서 한 번 더 흔든다
 */
function scatter({ seed, count, inner, outer, density, keepOut, spacing, centerBias = 0 }) {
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

/**
 * 조정 바깥 숲과 행각 뒤 나무. keepOut 은 건물·마당 자리라는 뜻.
 * 원점에서 112m 안은 상세 모델(그림자 O), 320m 까지는 중간 모델(그림자 X), 그 밖은 단순 모델이다
 */
export function buildTrees({ textures, keepOut }) {
  const group = new THREE.Group();
  group.name = 'trees';
  const material = treeMaterial(textures);
  const { fbm } = createNoise(404);
  const kindNoise = createNoise(909).fbm;

  // 숲은 덩어리로 자란다는 뜻: 큰 노이즈로 빽빽한 곳과 빈 풀밭을 가른다
  const grove = (x, z) => 0.5 + 0.5 * fbm(x * 0.006 + 20, z * 0.006 - 5, 3);
  const soft = (lo, hi, x) => { const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
  const nearDensity = (x, z) => {
    const d = Math.hypot(x, z);
    const stand = soft(0.5, 0.64, grove(x, z)) * 0.95 + 0.05;
    return stand * Math.min(1, 0.25 + d / 200) * (z < -20 ? 1.2 : 1);
  };
  const farDensity = (x, z) => soft(0.4, 0.58, grove(x, z)) * 0.95 + 0.05;

  const nearPts = scatter({ seed: 11, count: 380, inner: 75, outer: 320, density: nearDensity, keepOut, spacing: 6.2, centerBias: 0.1 });
  const farPts = scatter({ seed: 17, count: 1500, inner: 320, outer: 1100, density: farDensity, keepOut, spacing: 12 });

  // 화면 가장자리를 잡아 주는 큰 소나무: 행각 바깥에서 마당 쪽으로 가지를 뻗는 자리라는 뜻
  const anchors = [[-84, 58], [88, 44], [-96, -8], [96, 96]];
  for (const [ax, az] of anchors) {
    for (let i = nearPts.length - 1; i >= 0; i--) if (Math.hypot(nearPts[i][0] - ax, nearPts[i][1] - az) < 9) nearPts.splice(i, 1);
    nearPts.push([ax, az, -1]);
  }

  const kinds = [
    { name: 'pine', make: (s, l) => pineModel(s, l), tint: [0x2d4a3a, 0x365540, 0x2a4437] },
    { name: 'zelkova', make: (s, l, sm) => broadleafModel(s, l, { spread: 14, trunkH: 4.5, blobs: 18, tone: color(0x4b6a38) }, sm), tint: [0x4b6a38, 0x53703a, 0x446434, 0x58693a, 0x4b6a38] },
    { name: 'sophora', make: (s, l, sm) => broadleafModel(s, l, { spread: 10, trunkH: 3.8, blobs: 14, tone: color(0x3b5a34) }, sm), tint: [0x3b5a34, 0x436236, 0x486738] },
  ];
  // 종류는 난수와 숲 구역 노이즈를 섞어 정한다는 뜻. 소나무 숲·활엽수 숲이 덩어리로 갈린다
  const kindOf = (p) => {
    if (p[2] < 0) return 0;
    const t = 0.55 * p[2] + 0.45 * (0.5 + kindNoise(p[0] * 0.012 + 3, p[1] * 0.012 - 8, 2));
    return t < 0.46 ? 0 : t < 0.74 ? 1 : 2;
  };

  // 원점 둘레를 부채꼴로 나눠 메시를 따로 만든다는 뜻. 그래야 화면·그림자 단 밖의 나무를 통째로 건너뛰어 삼각형이 준다
  const SECTORS = 8;
  const sectorOf = (x, z) => Math.min(SECTORS - 1, Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * SECTORS));
  const build = (pts, lod, shadow, smooth = true, label = null) => {
    const variants = lod === 0 ? 1 : 2;
    kinds.forEach((k, ki) => {
      const mine = pts.filter((p) => kindOf(p) === ki);
      for (let v = 0; v < variants; v++) {
        const list = mine.filter((_, i) => i % variants === v);
        if (!list.length) continue;
        const geo = k.make(31 + v * 17 + ki * 5, lod, smooth);     // 지오메트리는 부채꼴끼리 나눠 쓴다는 뜻
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
        const rng = new Rng(900 + v + lod * 7 + ki);
        const c = new THREE.Color();
        const slots = list.map((p) => {
          const sc = rng.range(0.6, 1.5) * (lod ? 1 : rng.range(0.9, 1.5));
          q.setFromEuler(new THREE.Euler(rng.range(-0.07, 0.07), rng.range(0, Math.PI * 2), rng.range(-0.07, 0.07), 'YXZ'));
          pos.set(p[0], 0, p[1]);
          s.set(sc * rng.range(0.85, 1.2), sc * rng.range(0.85, 1.25), sc * rng.range(0.85, 1.2));
          m4.compose(pos, q, s);
          // 정점색에 곱해지는 값이라 1 근처로 두고, 나무마다 톤만 달라지게 한다는 뜻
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
          inst.name = `${label ?? ['far', 'mid', 'near'][lod]}-${k.name}-${v}-s${sec}`;
          group.add(inst);
        }
      }
    });
  };
  const close = nearPts.filter((p) => Math.hypot(p[0], p[1]) < 112);
  const middle = nearPts.filter((p) => Math.hypot(p[0], p[1]) >= 112);
  build(close, 2, true);
  build(middle, 1, false);
  // 320~600m 는 둥글게 다듬은 덩어리, 그 밖은 가장 단순한 덩어리라는 뜻
  build(farPts.filter((p) => Math.hypot(p[0], p[1]) < 600), 0, false, true);
  build(farPts.filter((p) => Math.hypot(p[0], p[1]) >= 600), 0, false, false, 'far2');
  group.userData.count = nearPts.length + farPts.length;
  return group;
}
