// 광장 포장벽돌 레시피. N서울타워 정상 광장 바닥의 질감을 구워 낸다는 뜻
// 근거: build-log/research/02-materials.md §5 (로드뷰 확인: 직사각 포장벽돌 약 20x10cm, 회갈색·적갈색·진회색 패턴 깔기, 줄무늬 띠) 와
//   refs/roadview/02-nseoul-plaza-A-pan000.png · pan180.png 를 눈으로 본 것.
//  - 깔기: 80cm 정방 구역마다 벽돌 방향이 번갈아 가로·세로로 바뀌는 바구니짜기(basket weave). 로드뷰에서 밝은 구역과 어두운 구역이 바둑판처럼 보인 것을 옮긴 것이라 정확한 깔기 모양은 추정
//   (확인한 것은 직사각 벽돌과 구역별 톤 차이까지다)
//  - 실치수(벽돌 20x10cm)는 조사 표에서 '약'이고 미확인이라 줄눈 폭 6mm · 두께·높이차는 추정
//  - 띠: 로드뷰의 줄무늬 띠(밝은 회색 띠 + 양옆 어두운 선)를 세로로 긴 한 줄짜리 그림으로 따로 구웠다. 폭 약 1.4m 는 눈대중이라 추정
// 높이값은 전부 미터 단위로 쓴다는 뜻
import { fbm, gnoise, n01, hashf } from '../lib/noise.mjs';
import { hex, mix, mixRGB, smoothstep, clamp, makeField, cavityAO } from '../lib/field.mjs';
import { pack } from '../lib/pack.mjs';

const GRAY_BROWN = hex('#908a82');   // 회갈색 (추정, 로드뷰 색을 눈으로 어림)
const LIGHT_GRAY = hex('#a6a49f');
const RED_BROWN = hex('#80655a');    // 적갈색
const DARK_GRAY = hex('#6c6d70');    // 진회색
const JOINT = hex('#4a4640');        // 줄눈 모래·흙
const BAND_LIGHT = hex('#a8a7a3');   // 띠 벽돌
const BAND_DARK = hex('#4a4c50');    // 띠 가장자리 선

const lerp3 = (cols, w) => cols.reduce((acc, c, i) => [acc[0] + c[0] * w[i], acc[1] + c[1] * w[i], acc[2] + c[2] * w[i]], [0, 0, 0]);

/** 벽돌 한 장 안의 표면: 거칠기 알갱이, 모서리 닳음, 잔 흠집이라는 뜻. d 는 벽돌 가장자리까지 거리(m) */
function brickSurface(u, v, d, seed, ppm) {
  const grainN = Math.min(0.5 * ppm, 160);
  const fine = gnoise(u * grainN, v * grainN, grainN | 0, grainN | 0, seed + 4);
  const mid = fbm(u, v, 16, 16, seed + 5, 3);
  const roll = smoothstep(0.003, 0.014, d);                       // 가장자리가 닳아 둥글게 내려가는 폭
  const chip = smoothstep(0.62, 0.78, gnoise(u * 48, v * 48, 48, 48, seed + 6)) * (1 - roll) * 0.8;   // 모서리 깨짐
  return { fine, mid, roll, chip };
}

/**
 * 바구니짜기 포장벽돌 3.2m 정방. 구역 80cm, 구역 안은 벽돌 20x10cm (구역마다 가로·세로 번갈아).
 * 이음새 없이 이어붙이는 용도라서 구역 수가 4x4 로 짝수라서 가장자리에서 바둑판이 맞는다는 뜻. 텍셀 밀도 320px/m
 */
function buildPaver({ width: w, height: h, seed }) {
  const S = 3.2, ppm = w / S;
  const r = makeField(w, h), g = makeField(w, h), b = makeField(w, h), hf = makeField(w, h), ro = makeField(w, h), ao = makeField(w, h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h, ym = v * S;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, xm = u * S, i = y * w + x;
      const pi = Math.floor(xm / 0.8), pj = Math.floor(ym / 0.8);
      const par = (pi + pj) & 1;
      const lx = xm - pi * 0.8, ly = ym - pj * 0.8;
      // 구역 안 벽돌 칸: 짝수 구역은 가로 20x10, 홀수 구역은 세로 10x20
      const bw = par ? 0.1 : 0.2, bh = par ? 0.2 : 0.1;
      const bi = Math.floor(lx / bw), bj = Math.floor(ly / bh);
      const fx = lx - bi * bw, fy = ly - bj * bh;
      const d = Math.min(fx, bw - fx, fy, bh - fy);
      const bid = (pi * 4 + pj) * 64 + bi * 8 + bj;
      const h1 = hashf(bid, 1, seed), h2 = hashf(bid, 2, seed), h3 = hashf(bid, 3, seed);
      const pdom = hashf(pi, pj, seed + 9);                          // 구역이 어떤 색 쪽으로 쏠리는가
      // 짝수 구역은 밝은 쪽(회갈색·연회색), 홀수 구역은 어두운 쪽(진회색·회갈색)이고 어디나 적갈색이 조금 섞인다는 뜻
      let wt = par ? [0.55, 0.3, 0.1, 0.05] : [0.35, 0.0, 0.1, 0.55];   // 회갈색 · 연회색 · 적갈색 · 진회색
      if (pdom < 0.3) wt = par ? [0.7, 0.25, 0.05, 0] : [0.2, 0, 0.05, 0.75];
      const cols = [GRAY_BROWN, LIGHT_GRAY, RED_BROWN, DARK_GRAY];
      // 벽돌 한 장은 한 색 쪽으로 정하고(누적 확률), 이웃 색을 조금 섞는다는 뜻
      let acc = 0, pick = 3;
      for (let k = 0; k < 4; k++) { acc += wt[k]; if (h1 < acc) { pick = k; break; } }
      let base = mixRGB(cols[pick], lerp3(cols, wt), 0.35);
      const tone = 0.94 + 0.12 * h2;
      const sf = brickSurface(u, v, d, seed, ppm);
      const macro = fbm(u, v, 3, 3, seed + 7, 3);                    // 큰 얼룩(닳음·그을음)
      let k = tone * (0.95 + 0.06 * macro) * (0.97 + 0.05 * sf.mid) * (1 + sf.fine * 0.05) * (1 - sf.chip * 0.15);
      base = [base[0] * k, base[1] * k, base[2] * k];
      // 가장자리는 때가 끼어 살짝 어둡다는 뜻
      base = mixRGB(base, [base[0] * 0.78, base[1] * 0.78, base[2] * 0.78], (1 - sf.roll) * 0.5);
      const joint = 1 - smoothstep(0.0022, 0.0042, d);                // 줄눈 폭 약 6mm
      const sand = n01(gnoise(u * 128, v * 128, 128, 128, seed + 8));
      const jc = mixRGB(JOINT, [0.4, 0.37, 0.32], sand * 0.5);
      const col = mixRGB(base, jc, joint);
      r[i] = col[0]; g[i] = col[1]; b[i] = col[2];
      // 높이: 벽돌마다 ±1mm, 가장자리 롤오프 2mm, 줄눈 바닥은 깊이 4mm (추정)
      const top = (h3 - 0.5) * 0.002 + sf.fine * 0.0004 + sf.mid * 0.0004 - (1 - sf.roll) * (1 - sf.roll) * 0.002 - sf.chip * 0.0012;
      hf[i] = mix(top, -0.004, joint);
      ro[i] = clamp(mix(0.82 + sf.fine * 0.05 + (1 - sf.roll) * 0.05, 0.96, joint));
      ao[i] = clamp(mix(0.6 + 0.4 * smoothstep(0, 0.014, d), 0.22, joint));
    }
  }
  const cav = cavityAO(hf, w, h, 3, 120);
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i] * (0.55 + 0.45 * cav[i]));
  return pack({ w, h, r, g, b, height: hf, ppm, bump: 2.0, rough: ro, ao });
}

/**
 * 띠 한 줄: 폭 1.6m(u, 안 이어짐) x 길이 3.2m(v, 이어짐). 벽돌 10x20cm 가 띠 방향(v)으로 길게 어긋나 쌓이고
 * 가장자리 한 줄씩은 진회색, 안쪽은 밝은 회색이다. 월드에서 띠 방향이 남북(z)이 되게 붙인다는 뜻
 */
function buildBand({ width: w, height: h, seed }) {
  const SU = 1.6, SV = 3.2, ppm = w / SU;
  const r = makeField(w, h), g = makeField(w, h), b = makeField(w, h), hf = makeField(w, h), ro = makeField(w, h), ao = makeField(w, h);
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h, ym = v * SV;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, xm = u * SU, i = y * w + x;
      const ci = Math.floor(xm / 0.1);
      const off = (ci & 1) ? 0.1 : 0;                                 // 한 줄씩 반 장 어긋남
      const yy = ym + off;
      const ri = Math.floor(yy / 0.2) % 16;
      const fx = xm - ci * 0.1, fy = yy - Math.floor(yy / 0.2) * 0.2;
      const d = Math.min(fx, 0.1 - fx, fy, 0.2 - fy);
      const edge = ci === 0 || ci === 15;
      const h1 = hashf(ci, ri, seed), h2 = hashf(ci, ri, seed + 1);
      const sf = brickSurface(u, v, d, seed + 50, ppm);
      let base = edge ? BAND_DARK : BAND_LIGHT;
      const k = (0.92 + 0.16 * h1) * (0.96 + 0.05 * sf.mid) * (1 + sf.fine * 0.05) * (1 - sf.chip * 0.15);
      base = [base[0] * k, base[1] * k, base[2] * k];
      base = mixRGB(base, [base[0] * 0.8, base[1] * 0.8, base[2] * 0.8], (1 - sf.roll) * 0.45);
      const joint = 1 - smoothstep(0.0022, 0.0042, d);
      const jc = mixRGB(JOINT, [0.42, 0.4, 0.37], n01(gnoise(u * 96, v * 192, 96, 192, seed + 8)) * 0.5);
      const col = mixRGB(base, jc, joint);
      r[i] = col[0]; g[i] = col[1]; b[i] = col[2];
      const top = (h2 - 0.5) * 0.002 + sf.fine * 0.0004 - (1 - sf.roll) * (1 - sf.roll) * 0.002 - sf.chip * 0.0012;
      hf[i] = mix(top, -0.004, joint);
      ro[i] = clamp(mix(0.8 + sf.fine * 0.05 + (1 - sf.roll) * 0.05, 0.96, joint));
      ao[i] = clamp(mix(0.6 + 0.4 * smoothstep(0, 0.014, d), 0.22, joint));
    }
  }
  const cav = cavityAO(hf, w, h, 3, 120, false, true);
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i] * (0.55 + 0.45 * cav[i]));
  return pack({ w, h, r, g, b, height: hf, ppm, bump: 2.0, rough: ro, ao, wx: false, wy: true });
}

export const textures = [
  {
    id: 'paver-brick', category: 'paving', width: 1024, height: 1024, seed: 5101, tiling: true, texelDensity: '320 px/m',
    uv: '그림 한 변 = 월드 3.2m, 사방으로 이어진다. 바닥 면은 u = x/3.2, v = -z/3.2 (CircleGeometry 를 눕힌 바닥의 메시 uv 와 같은 방향이라야 노멀 접선이 맞다). 80cm 구역마다 20x10cm 벽돌이 가로·세로로 번갈아 깔린 바구니짜기라서 그림 안 구역이 4x4 다. 반복이 보이니 재질에서 3.2m 마다 거울 반복과 월드 노이즈 얼룩을 곱한다',
  },
  {
    id: 'paver-brick-band', category: 'paving', width: 512, height: 1024, seed: 5102, tiling: true, texelDensity: '320 px/m',
    uv: '그림 가로 = 띠 폭 1.6m(안 이어짐, 가운데 1.4m 밝은 회색 벽돌 + 양쪽 진회색 한 줄), 세로 = 길이 3.2m(이어짐). 띠가 월드 남북(z)으로 뻗게 u = (x - 띠 중심)/1.6 + 0.5, v = -z/3.2. 벽돌은 10x20cm 가 길이 방향으로 어긋나 쌓였다',
  },
];
textures[0].build = buildPaver;
textures[1].build = buildBand;
