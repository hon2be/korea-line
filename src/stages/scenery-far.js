// 원경: 북악산·인왕산·북한산·낙산·남산 능선과 지평선을 가리는 숲 구릉 띠.
// 산마다 거리·높이·바위 비율을 달리하고, 멀수록 대기색을 더 섞어 흐리고 푸르스름하게 만든다는 뜻
import * as THREE from 'three/webgpu';
import {
  float, vec4, mix, smoothstep, exp, length, normalize, texture, vertexColor,
  positionWorld, cameraPosition, output, vec2,
} from 'three/tsl';
import { createNoise } from '../core/noise.js';
import { mulberry32 } from '../core/rng.js';
import { hazeLink } from '../render/haze-link.js';

const SMOOTH = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const PINE = new THREE.Color(0x2c4a37);     // 소나무 숲은 어두운 청록이라는 뜻
const OAK = new THREE.Color(0x586a3b);      // 참나무·활엽수는 누런 올리브라는 뜻
const AUTUMN = new THREE.Color(0x77603a);   // 단풍 든 자리는 갈색이라는 뜻
const GRANITE = new THREE.Color(0x948f85);  // 화강암은 밝은 회색이라는 뜻
/** 산 색 한 벌. 명소가 안 주면 위 기본색(여름 숲)이라는 뜻 */
export const FOREST_PALETTE = { pine: PINE, oak: OAK, autumn: AUTUMN, granite: GRANITE };

/**
 * 격자 지형 하나를 만든다. sample(i,j) 는 [x,z,높이] 를 돌려준다는 뜻.
 * 높이와 경사로 바위를 정하고, 숲 자리만 꼭대기를 들쭉날쭉하게 깎아 소나무 톱니 실루엣을 낸다
 */
export function terrain({ nx, nz, wrap = false, sample, relief, rock, seed, tooth, material, maxSlope = 1.0, palette = FOREST_PALETTE }) {
  const cols = wrap ? nx : nx + 1;
  const count = cols * (nz + 1);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const rel = new Float32Array(count);
  const { fbm } = createNoise(seed);
  const rand = mulberry32(seed + 5);
  let k = 0;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i < cols; i++) {
      const [x, z, h] = sample(i, j);
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
      rel[k / 3] = relief > 0 ? h / relief : 0;
      k += 3;
    }
  }
  const idx = [];
  const at = (i, j) => j * cols + (wrap ? ((i % cols) + cols) % cols : i);
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < (wrap ? cols : cols - 1); i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
      // 위에서 봤을 때 시계 반대로 감겨야 앞면이 하늘을 본다는 뜻. 예전엔 거꾸로라 산 안쪽 뒷면이 보였다
      idx.push(a, b, c, b, d, c);
    }
  }
  // 이웃 칸과의 높이 차가 경사 상한을 넘으면 서로 끌어당겨 접힌 면·리본 조각을 없앤다는 뜻
  const relax = (a, b) => {
    const dx = pos[a * 3] - pos[b * 3], dz = pos[a * 3 + 2] - pos[b * 3 + 2];
    const lim = maxSlope * Math.hypot(dx, dz);
    const dh = pos[b * 3 + 1] - pos[a * 3 + 1];
    if (Math.abs(dh) > lim) {
      const fix = (Math.abs(dh) - lim) * 0.5 * Math.sign(dh);
      pos[a * 3 + 1] += fix; pos[b * 3 + 1] -= fix;
    }
  };
  for (let pass = 0; pass < 6; pass++) {
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i < (wrap ? cols : cols - 1); i++) relax(at(i, j), at(i + 1, j));
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < cols; i++) relax(at(i, j), at(i, j + 1));
  }
  for (let v = 0; v < count; v++) { pos[v * 3 + 1] = Math.max(-2, pos[v * 3 + 1]); rel[v] = relief > 0 ? Math.max(0, pos[v * 3 + 1]) / relief : 0; }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const nor = geo.getAttribute('normal');
  const tmp = new THREE.Color();
  const forestAt = new Float32Array(count);
  for (let v = 0; v < count; v++) {
    const x = pos[v * 3], z = pos[v * 3 + 2];
    const slope = 1 - nor.getY(v);
    const patch = fbm(x * 0.0045 + 3, z * 0.0045 - 7, 3);
    const grain = fbm(x * 0.05, z * 0.05, 2);
    // 높은 곳과 가파른 곳일수록 바위가 드러난다는 뜻
    const rockAmt = rock * Math.min(1, SMOOTH(0.86, 1.12, rel[v] + patch * 0.28 + grain * 0.08) * 0.8 + SMOOTH(0.3, 0.6, slope + grain * 0.05) * 0.6);
    tmp.copy(palette.pine).lerp(palette.oak, SMOOTH(-0.15, 0.3, patch));
    tmp.lerp(palette.autumn, SMOOTH(0.1, 0.5, fbm(x * 0.012 - 9, z * 0.012 + 4, 2)) * 0.3);
    const speck = 0.8 + rand() * 0.4;
    tmp.multiplyScalar(speck);
    tmp.lerp(palette.granite, rockAmt);
    col[v * 3] = tmp.r; col[v * 3 + 1] = tmp.g; col[v * 3 + 2] = tmp.b;
    forestAt[v] = 1 - rockAmt;
  }
  // 숲 자리는 나무 한 그루 크기로 높이를 들쭉날쭉하게 한다는 뜻
  if (tooth > 0) {
    for (let v = 0; v < count; v++) {
      const x = pos[v * 3], z = pos[v * 3 + 2];
      const h = (fbm(x * 0.11, z * 0.11, 2) * 0.6 + (rand() - 0.5) * 0.9) * tooth * forestAt[v];
      pos[v * 3 + 1] += h * Math.min(1, pos[v * 3 + 1] / 6);
      if (wrap) pos[v * 3 + 1] = Math.max(pos[v * 3 + 1], 0.4);
    }
    geo.getAttribute('position').needsUpdate = true;
    geo.computeVertexNormals();
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  const m = new THREE.Mesh(geo, material);
  m.castShadow = false;
  m.receiveShadow = false;
  m.frustumCulled = false;
  return m;
}

/**
 * 멀리 있는 산에 쓰는 재질: 정점색에 나무 한 그루·숲 덩어리 무늬를 곱하되 거리에 따라 잔무늬를 지운다는 뜻.
 * haze 는 이 산이 기본 안개 위에 더 섞을 공기색 비율이라는 뜻
 */
export function farMaterial(textures, { haze }) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const tex = texture(textures.noise);
  const p = positionWorld;
  const uv = vec2(p.x.add(p.y.mul(0.28)), p.z);
  const dist = length(p.sub(cameraPosition));
  // 나무 한 그루 크기 무늬(128m 타일 24칸 = 약 5m)는 가까울 때만, 숲 덩어리 무늬는 더 멀리까지라는 뜻
  const crown = tex.sample(uv.div(128)).a;
  const stand = tex.sample(uv.div(512)).g;
  const big = tex.sample(uv.div(1024)).r;
  const nearAmt = float(1).sub(smoothstep(500, 2400, dist));
  const midAmt = float(1).sub(smoothstep(2500, 7500, dist));
  let shade = mix(float(1), mix(float(0.62), float(1.22), float(1).sub(smoothstep(0.05, 0.62, crown))), nearAmt);
  shade = shade.mul(mix(float(1), mix(float(0.82), float(1.18), stand), midAmt));
  shade = shade.mul(mix(float(0.94), float(1.08), big));
  m.colorNode = vertexColor().mul(shade);
  m.roughnessNode = float(1);
  // 안개가 입힌 뒤에 한 번 더 대기색을 섞는다는 뜻. 멀수록 대비와 채도가 빠진다
  const rd = normalize(p.sub(cameraPosition));
  const extra = float(haze).mul(float(1).sub(exp(dist.div(-1100)))).saturate();
  m.outputNode = vec4(mix(output.rgb, hazeLink.hazeColor(rd), extra), output.a);
  return m;
}

// 방위 az(도): 북 0, 동 90. 근정전 월대에서 본 방향·거리는 지도 눈대중이라 '추정'이라는 뜻
const MASSIFS = [
  // 북악산 342m. 근정전 바로 뒤 북쪽. 정상부 화강암 바위가 드러난다
  {
    az: 2, dist: 1500, width: 2300, depth: 1100, relief: 285, seed: 31, rock: 0.65, haze: 0.1, tooth: 5,
    peaks: [[0.02, 0.1, 1.0], [-0.26, 0.14, 0.7], [0.3, 0.17, 0.74], [-0.1, 0.09, 0.86], [0.12, 0.09, 0.9]],
  },
  // 인왕산 338m. 서쪽. 화강암 암릉이 길게 드러난다
  {
    az: 286, dist: 2250, width: 2000, depth: 1000, relief: 280, seed: 47, rock: 0.85, haze: 0.26, tooth: 5,
    peaks: [[-0.06, 0.1, 1.0], [0.24, 0.12, 0.72], [-0.3, 0.1, 0.62], [0.04, 0.08, 0.9]],
  },
  // 북한산 837m. 북악산 뒤로 솟는 화강암 봉우리들 (백운대·인수봉·만경대·보현봉)
  {
    az: 338, dist: 7600, width: 6400, depth: 2400, relief: 760, seed: 59, rock: 1.0, haze: 0.5, tooth: 8,
    peaks: [[0.0, 0.06, 1.0], [-0.09, 0.04, 0.93], [0.07, 0.045, 0.92], [0.3, 0.06, 0.74], [-0.3, 0.12, 0.6], [0.5, 0.18, 0.5], [-0.55, 0.2, 0.55]],
  },
  // 낙산 125m. 동쪽의 낮은 산
  {
    az: 98, dist: 3400, width: 1700, depth: 800, relief: 75, seed: 61, rock: 0.1, haze: 0.38, tooth: 5,
    peaks: [[0.0, 0.2, 1.0], [0.3, 0.18, 0.7], [-0.3, 0.14, 0.6]],
  },
  // 남산 262m. 남쪽 멀리 길게 누운 산
  {
    az: 176, dist: 4600, width: 3000, depth: 1500, relief: 205, seed: 73, rock: 0.15, haze: 0.45, tooth: 6,
    peaks: [[0.0, 0.18, 1.0], [-0.3, 0.16, 0.7], [0.33, 0.14, 0.6]],
  },
];

export function massif(textures, c) {
  const nx = Math.min(900, Math.round(c.width / (c.cell ?? 6))), nz = 40;   // cell 은 가로 칸 크기(m). 안 주면 6m
  const { fbm, ridged } = createNoise(c.seed);
  const dir = new THREE.Vector2(Math.sin((c.az * Math.PI) / 180), -Math.cos((c.az * Math.PI) / 180));
  const side = new THREE.Vector2(-dir.y, dir.x);
  const sample = (i, j) => {
    const u = i / nx - 0.5, v = j / nz;
    let env = 0.22 + 0.2 * fbm(u * 2.4 + 5, 1.5, 3);
    for (const [at, w, h] of c.peaks) env = Math.max(env, h * Math.exp(-((u - at) ** 2) / (2 * w * w)) * (0.9 + 0.14 * ridged(u * 4 + at * 20, 0.7)));
    // 앞쪽은 낮은 기슭에서 시작해 능선이 서고 뒤로 내려간다는 뜻
    const depthShape = SMOOTH(0.0, 0.42, v) * (1 - 0.65 * SMOOTH(0.55, 1.0, v));
    const edge = SMOOTH(0.5, 0.36, Math.abs(u));
    const crag = 0.86 + 0.22 * ridged(u * 5 + 3, v * 3 + 1);
    const lump = 0.92 + 0.16 * fbm(u * 10, v * 6 + 2, 3);
    const h = c.relief * env * depthShape * edge * crag * lump;
    const d = c.dist - c.depth / 2 + v * c.depth;
    const along = u * c.width;
    return [dir.x * d + side.x * along, dir.y * d + side.y * along, Math.max(0, h) - 2];
  };
  return terrain({ nx, nz, sample, relief: c.relief, rock: c.rock, seed: c.seed, tooth: c.tooth, material: farMaterial(textures, { haze: c.haze }), maxSlope: 0.95, palette: c.palette });
}

/** 지평선을 가리는 숲 구릉 띠. 원을 그리며 둘러 가장 가까운 띠는 낮고 바깥 띠는 높다는 뜻 */
export function hillBelt(textures, { r0, r1, relief, seed, haze, tooth, steps, rings }) {
  const { fbm } = createNoise(seed);
  const sample = (i, j) => {
    const a = (i / steps) * Math.PI * 2;
    const t = j / rings;
    const r = r0 + (r1 - r0) * t;
    const ca = Math.cos(a), sa = Math.sin(a);
    // 원 둘레를 따라 이어지게 하려고 원 위의 좌표로 노이즈를 읽는다는 뜻
    const n = 0.5 + 0.5 * fbm(ca * 2.2 + 11, sa * 2.2 + t * 4.5, 4);
    const m = 0.5 + 0.5 * fbm(ca * 9 - 3, sa * 9 + t * 11, 3);
    const rise = SMOOTH(0, 0.35, t);
    const h = relief * rise * (0.25 + 0.75 * n) * (0.65 + 0.5 * m);
    return [sa * r, -ca * r, h + 0.1];
  };
  return terrain({ nx: steps, nz: rings, wrap: true, sample, relief, rock: 0.05, seed, tooth, material: farMaterial(textures, { haze }), maxSlope: 0.5 });
}

export function farScenery({ textures }) {
  const g = new THREE.Group();
  g.name = 'far-scenery';
  for (const c of MASSIFS) g.add(massif(textures, c));
  g.add(hillBelt(textures, { r0: 420, r1: 1000, relief: 34, seed: 81, haze: 0.2, tooth: 4.5, steps: 1200, rings: 10 }));
  g.add(hillBelt(textures, { r0: 1000, r1: 3600, relief: 85, seed: 83, haze: 0.4, tooth: 6, steps: 900, rings: 12 }));
  return g;
}
