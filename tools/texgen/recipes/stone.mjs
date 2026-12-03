// 화강암 박석 레시피. 근정전 조정 바닥(박석)과 월대 돌의 질감을 구워 낸다는 뜻
// 근거: build-log/research/01-materials.md 7절(박석) · 6절(월대 석재). 표기: 확인·1차는 조사 파일, 나머지는 '추정'
//  - 색: 박석 #a89f92 (조사 표의 추정값), 사진 샘플 #a9a097~#c7b5a0 (사진)
//  - 알갱이: 중조립 화강암, 담홍 장석과 검은 흑운모 점 (1차 논문 S18). 점 크기는 추정
//  - 풍화: 검은 변색 약 20% · 갈색(산화철) 약 11% · 생물 피복 약 14% (1차 논문 S18, 면적비를 얼룩 덮임 비율로 옮긴 건 추정)
//  - 박석 크기 0.6~1.5m 불규칙 다각형, 줄눈 가늘고 어두움 (사진). 두께·높이차는 미확인이라 높이값은 추정
// 높이값은 전부 미터 단위로 쓴다는 뜻 (노멀 기울기를 실제 길이로 구하려고)
import { fbm, gnoise, n01, hashf, voronoi } from '../lib/noise.mjs';
import { hex, mix, mixRGB, smoothstep, clamp, makeField, cavityAO } from '../lib/field.mjs';
import { pack } from '../lib/pack.mjs';

const BASE = hex('#a89f92');      // 박석 기본색 (추정)
const WARM = hex('#b7a58e');      // 따뜻한 돌 (사진 #c7b5a0 쪽)
const COOL = hex('#9b9b97');      // 서늘한 회색 돌
const FLECK = hex('#cdb3a3');     // 담홍 장석 알갱이
const BIOTITE = hex('#3f3b37');   // 흑운모 검은 점
const BROWN = [1.0, 0.82, 0.66];  // 산화철 변색을 곱해 주는 색
const SOIL = hex('#4f493c');      // 줄눈에 낀 흙
const MOSS = hex('#4a5a2f');      // 줄눈 이끼
const LICHEN = hex('#8c9380');    // 회녹색 지의류

/** 격자 칸 수는 '1미터에 몇 칸' 으로 정하고 정수로 올린다는 뜻 (이어붙이려면 정수여야 해서) */
const cells = (perMeter, sizeM) => Math.max(3, Math.round(perMeter * sizeM));

/**
 * 돌 표면 한 점의 값을 낸다. 위치(u,v)와 그림 한 변 길이(sizeM)로 크기를 맞춘다는 뜻.
 * 돌마다 달라지는 값(톤 · 높이)은 호출한 쪽에서 곱하고 더한다
 */
function grainAt(u, v, sizeM, seed, ppm) {
  // 알갱이는 실제로는 5mm 급이라, 그림이 촘촘할수록(ppm 큼) 더 잘게 그린다는 뜻 (그림 해상도의 약 1/3 까지)
  const gf = Math.min(0.3 * ppm, 160), gm = Math.min(0.12 * ppm, 70), gp = Math.min(0.2 * ppm, 100);
  const macro = fbm(u, v, cells(0.5, sizeM), cells(0.5, sizeM), seed + 1, 3);         // 2m 급 큰 얼룩
  const mid = fbm(u, v, cells(2.5, sizeM), cells(2.5, sizeM), seed + 2, 3);           // 40cm 급 얼룩
  const bump = fbm(u, v, cells(10, sizeM), cells(10, sizeM), seed + 3, 4, 0.55);      // 10cm 급 정다듬 요철
  const fine = gnoise(u * cells(gf * 1.2, sizeM), v * cells(gf * 1.2, sizeM), cells(gf * 1.2, sizeM), cells(gf * 1.2, sizeM), seed + 4);   // 알갱이 요철
  const fl = gnoise(u * cells(gf, sizeM), v * cells(gf, sizeM), cells(gf, sizeM), cells(gf, sizeM), seed + 5);
  const bi = gnoise(u * cells(gf * 1.2, sizeM), v * cells(gf * 1.2, sizeM), cells(gf * 1.2, sizeM), cells(gf * 1.2, sizeM), seed + 6);
  // 변색 얼룩은 가장자리가 뭉개지지 않게 옥타브를 높이고, 잔 노이즈로 한 번 더 깨 준다는 뜻
  const breakup = n01(fbm(u, v, cells(6, sizeM), cells(6, sizeM), seed + 12, 3));
  const dark = smoothstep(0.04, 0.34, fbm(u, v, cells(0.6, sizeM), cells(0.6, sizeM), seed + 7, 6, 0.55)) * (0.55 + 0.7 * breakup);
  const brown = smoothstep(0.2, 0.42, fbm(u, v, cells(0.7, sizeM), cells(0.7, sizeM), seed + 8, 6, 0.55)) * (0.5 + 0.8 * breakup);
  const lich = smoothstep(0.2, 0.36, fbm(u, v, cells(1.1, sizeM), cells(1.1, sizeM), seed + 9, 4)) *
    smoothstep(0.0, 0.45, gnoise(u * cells(22, sizeM), v * cells(22, sizeM), cells(22, sizeM), cells(22, sizeM), seed + 10)) * (0.5 + 0.8 * breakup);
  // 잔 구멍(박락·기공): 지름 1~3cm 정도로 군데군데 파인다는 뜻 (추정)
  const pit = smoothstep(0.5, 0.64, gnoise(u * cells(gp, sizeM), v * cells(gp, sizeM), cells(gp, sizeM), cells(gp, sizeM), seed + 13)) *
    smoothstep(0.1, 0.4, fbm(u, v, cells(1.5, sizeM), cells(1.5, sizeM), seed + 14, 2));
  return {
    macro, mid,
    // 높이: 정다듬 요철 1.2mm, 알갱이 0.5mm (추정). 장석 알갱이는 살짝 솟는다
    height: bump * 0.0016 + fine * 0.0007 + smoothstep(0.38, 0.62, fl) * 0.0003 - pit * 0.0018,
    bump, fine, pit,
    fleck: smoothstep(0.3, 0.6, fl), biotite: smoothstep(0.4, 0.64, bi),
    dark, brown, lich,
  };
}

/** 돌 한 장의 알베도 색을 낸다. cellTone 은 돌마다 다른 밝기(0.88~1.1), warm 은 따뜻한 쪽 비율이라는 뜻 */
function graniteColor(gr, cellTone, warm) {
  let c = mixRGB(mixRGB(BASE, COOL, 0.5 - warm * 0.5), WARM, warm * 0.5);
  const k = cellTone * (0.93 + 0.14 * gr.macro) * (0.96 + 0.08 * gr.mid) * (1 + gr.bump * 0.07 + gr.fine * 0.06) * (1 - gr.pit * 0.3);
  c = [c[0] * k, c[1] * k, c[2] * k];
  c = mixRGB(c, FLECK, gr.fleck * 0.28);                              // 장석 알갱이
  const bk = gr.biotite * 0.55;                                       // 흑운모 점
  c = mixRGB(c, BIOTITE, bk * 0.7);
  c = mixRGB(c, [c[0] * 0.66, c[1] * 0.66, c[2] * 0.66], gr.dark * 0.3);          // 검은 변색 (면적 약 20%, 반복 완화로 세기를 낮췄다)
  c = mixRGB(c, [c[0] * BROWN[0], c[1] * BROWN[1], c[2] * BROWN[2]], gr.brown * 0.28);   // 갈색 변색 (약 11%)
  c = mixRGB(c, LICHEN, gr.lich * 0.34);                              // 생물 피복 (약 14%)
  return c;
}

/**
 * 직사각 판석을 줄 어긋나게 쌓은 박석 한 판(8m x 8m, 줄 6 · 줄당 5장). 이음새 없이 이어붙이는 용도: 조정 바닥, 월대 위 바닥.
 * 그림 한 변 = 8m 로 가정해서 텍셀 밀도는 128px/m 다.
 */
function buildBakseok({ width: w, height: h, seed }) {
  const S = 8, ppm = w / S;
  const r = makeField(w, h), g = makeField(w, h), b = makeField(w, h), hf = makeField(w, h), ro = makeField(w, h), ao = makeField(w, h);
  const vo = {};
  // 줄을 어긋나게 쌓은 직사각 판석 배치: 줄 높이와 판 길이를 난수로 정하되 합이 정확히 8m 라 이어붙는다는 뜻
  // (감사 03: 폴리곤 마당과 근경 직사각 판석의 무늬 종류가 달랐고, 로드뷰 박석도 직사각에 가깝다)
  const norm = (arr, total) => { const sum = arr.reduce((a, c) => a + c, 0); return arr.map((v) => (v * total) / sum); };
  const rowH = norm(Array.from({ length: 6 }, (_, j) => 0.7 + 0.9 * hashf(j, 91, seed)), S);
  const rowY = rowH.reduce((acc, hh) => { acc.push(acc[acc.length - 1] + hh); return acc; }, [0]);
  const rows = rowH.map((hh, j) => {
    const widths = norm(Array.from({ length: 5 }, (_, k) => 0.7 + 1.5 * hashf(j * 7 + k, 92, seed)), S);
    return { widths, cum: widths.reduce((acc, ww) => { acc.push(acc[acc.length - 1] + ww); return acc; }, [0]), off: hashf(j, 93, seed) * S };
  });
  const NC = 5;                                   // 줄 6 x 5장, 평균 1.3 x 1.6m
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, i = y * w + x;
      // 셀 경계가 곧게 안 보이게 좌표를 살짝 흔든다는 뜻 (이어붙기 위해 주기 노이즈만 쓴다)
      const wu = u + 0.016 * fbm(u, v, 4, 4, seed + 21, 5, 0.55), wv = v + 0.016 * fbm(u, v, 4, 4, seed + 22, 5, 0.55);
      const Y = ((wv % 1) + 1) % 1 * S;
      let rj = rowH.length - 1;
      for (let j = 0; j < rowH.length; j++) if (Y < rowY[j + 1]) { rj = j; break; }
      const R = rows[rj];
      const X = ((((wu % 1) + 1) % 1 * S + R.off) % S);
      let ck = R.widths.length - 1;
      for (let k = 0; k < R.widths.length; k++) if (X < R.cum[k + 1]) { ck = k; break; }
      const edgeM = Math.min(X - R.cum[ck], R.cum[ck + 1] - X, Y - rowY[rj], rowY[rj + 1] - Y);
      const cu = S / NC;
      vo.rx = ((R.cum[ck] + R.cum[ck + 1]) / 2 - X) / cu; vo.ry = ((rowY[rj] + rowY[rj + 1]) / 2 - Y) / cu;
      vo.ix = ck + rj * 5; vo.iy = rj;
      const gap = 0.012 + 0.024 * Math.pow(n01(fbm(u, v, 12, 12, seed + 23, 3)), 1.6);                 // 줄눈 폭 1~2.5cm, 군데군데 넓다
      const half = gap / 2;
      const joint = 1 - smoothstep(half - 0.002, half + 0.004, edgeM);
      const roll = smoothstep(half, half + 0.04, edgeM);                                 // 돌 가장자리가 닳아 둥글게 내려가는 폭
      const c1 = hashf(vo.ix, vo.iy, seed + 11), c2 = hashf(vo.ix, vo.iy, seed + 12), c3 = hashf(vo.ix, vo.iy, seed + 13);
      const tone = 0.94 + 0.12 * c1;   // 돌마다 밝기 차를 줄인다는 뜻 (8m 한 장이 반복돼 보이는 걸 줄이려고. 얼룩은 재질이 월드 노이즈로 얹는다)
      const warm = c2;
      const gr = grainAt(u, v, S, seed, ppm);
      let col = graniteColor(gr, tone, warm);
      // 돌 가장자리는 때가 끼어 어둡고, 줄눈에는 흙과 이끼가 낀다는 뜻
      const grime = (1 - roll) * 0.12;
      col = [col[0] * (1 - grime), col[1] * (1 - grime), col[2] * (1 - grime)];
      const mossAmt = smoothstep(0.52, 0.78, n01(fbm(u, v, 20, 20, seed + 24, 3)));
      const jointCol = mixRGB(SOIL, MOSS, mossAmt * 0.75);
      const moss2 = (1 - smoothstep(0, 0.07, edgeM)) * mossAmt * 0.45 * (1 - joint);   // 이끼가 돌 쪽으로 번진 자리
      col = mixRGB(col, MOSS, moss2);
      col = mixRGB(col, jointCol, joint * 0.78);
      r[i] = col[0]; g[i] = col[1]; b[i] = col[2];
      // 높이: 돌마다 높이차 ±4mm, 한쪽으로 살짝 기운 면, 가장자리 롤오프 10mm, 줄눈 바닥은 깊이 12mm
      const tilt = (vo.rx * (c2 - 0.5) + vo.ry * (c3 - 0.5)) * 0.006;
      const slab = (c3 - 0.5) * 0.008 + tilt + gr.height - (1 - roll) * (1 - roll) * 0.010;
      hf[i] = mix(slab, -0.012, joint);
      ro[i] = clamp(mix(0.84 - gr.fleck * 0.08 + gr.bump * 0.06 - gr.macro * 0.05 + gr.dark * 0.05 - (1 - roll) * 0.1, 1.0, joint) + gr.lich * 0.07);
      ao[i] = clamp(mix(0.45 + 0.55 * smoothstep(0, 0.09, edgeM), 0.18, joint));
    }
  }
  const cav = cavityAO(hf, w, h, 5, 90);
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i] * (0.5 + 0.5 * cav[i]));
  return pack({ w, h, r, g, b, height: hf, ppm, bump: 2.2, rough: ro, ao });
}

/**
 * 돌 한 장짜리(약 1.2m 정방) 박석. 가장자리에 줄눈이 있고 안은 줄눈 없는 거친 면이라는 뜻.
 * 이어붙이는 용이 아니라 돌 한 장마다 UV 0~1 을 펴 쓰는 용도: 가까이 가서 보는 근경 박석, 월대 우석 윗면.
 * 그림 한 변 = 1.2m 라서 텍셀 밀도 853px/m (영웅 근경용, 일반 바닥은 위의 128px/m 판)
 */
function buildSlab({ width: w, height: h, seed }) {
  const S = 1.2, ppm = w / S;
  const r = makeField(w, h), g = makeField(w, h), b = makeField(w, h), hf = makeField(w, h), ro = makeField(w, h), ao = makeField(w, h);
  // 네 변을 살짝 기울이고 모서리는 부드러운 최솟값으로 둥글려서 완전한 직사각형이 안 되게 한다는 뜻
  const tilts = [0, 1, 2, 3].map((k) => (hashf(k, 3, seed) - 0.5) * 0.09);
  const smin = (a, bb, k) => { const hh = clamp(0.5 + 0.5 * (bb - a) / k); return mix(bb, a, hh) - k * hh * (1 - hh); };
  const cellTone = 0.97, warm = 0.55;
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, i = y * w + x;
      const wob = 0.014 * fbm(u, v, 5, 5, seed + 31, 3);                              // 가장자리 출렁임 ±1.4cm
      const dL = (u + tilts[0] * (v - 0.5)) * S, dR = (1 - u + tilts[1] * (v - 0.5)) * S;
      const dT = (v + tilts[2] * (u - 0.5)) * S, dB = (1 - v + tilts[3] * (u - 0.5)) * S;
      const edgeM = smin(smin(dL, dR, 0.06), smin(dT, dB, 0.06), 0.06) + wob - 0.012;
      const gap = 0.013;
      const half = gap / 2;
      const joint = 1 - smoothstep(half - 0.002, half + 0.004, edgeM);
      const roll = smoothstep(half, half + 0.06, edgeM);
      const gr = grainAt(u, v, S, seed, ppm);
      let col = graniteColor(gr, cellTone, warm);
      col = mixRGB(col, [col[0] * 0.78, col[1] * 0.78, col[2] * 0.78], (1 - roll) * 0.35);
      const mossAmt = smoothstep(0.5, 0.78, n01(fbm(u, v, 9, 9, seed + 33, 3)));
      col = mixRGB(col, MOSS, (1 - smoothstep(0, 0.06, edgeM)) * mossAmt * 0.5 * (1 - joint));
      col = mixRGB(col, mixRGB(SOIL, MOSS, mossAmt * 0.7), joint * 0.92);
      r[i] = col[0]; g[i] = col[1]; b[i] = col[2];
      // 한쪽이 살짝 올라간 면이라는 뜻 (약 1도 기울기, 추정)
      const slope = ((u - 0.5) * 0.35 + (v - 0.5) * -0.2) * 0.02;
      hf[i] = mix(gr.height + slope - (1 - roll) * (1 - roll) * 0.010, -0.022, joint);
      ro[i] = clamp(mix(0.88 - gr.fleck * 0.05 - (1 - roll) * 0.08, 1.0, joint) + gr.lich * 0.05);
      ao[i] = clamp(mix(0.6 + 0.4 * smoothstep(0, 0.04, edgeM), 0.18, joint));
    }
  }
  const cav = cavityAO(hf, w, h, 20, 90, false, false);
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i] * (0.5 + 0.5 * cav[i]));
  return pack({ w, h, r, g, b, height: hf, ppm, bump: 2.2, rough: ro, ao, wx: false, wy: false });
}

export const textures = [
  {
    id: 'granite-bakseok', category: 'stone', width: 1024, height: 1024, seed: 1101, tiling: true, texelDensity: '128 px/m',
    uv: '그림 한 변 = 월드 8m. 바닥 면은 월드 (x, z)/8 로 평면 투영하거나 지오메트리 UV 를 미터/8 로 둔다. 줄을 어긋나게 쌓은 직사각 판석(줄 6, 평균 1.3 x 1.6m)과 줄눈이 들어 있어 조정 바닥용',
  },
  {
    id: 'granite-bakseok-tile', category: 'stone', width: 1024, height: 1024, seed: 1102, tiling: false, texelDensity: '853 px/m',
    uv: '그림 한 변 = 돌 한 장 약 1.2m (추정). 돌 한 장마다 UV 0~1 을 펴서 쓰고(박석 한 장 · 월대 모서리 우석 윗면), 가장자리의 줄눈은 이웃 돌과 맞닿는 자리다. 이어붙이는 용도가 아님',
  },
];
textures[0].build = buildBakseok;
textures[1].build = buildSlab;
