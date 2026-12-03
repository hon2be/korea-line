// 청회색 기와 레시피. 암키와 한 장 + 수키와 한 줄을 한 쌍으로 묶은 '트림' 텍스처라는 뜻
// 근거: build-log/research/01-materials.md 5절(지붕). 표기는 조사 파일과 같다
//  - 색: 회청~먹색 평기와 #3f4040, 사진 #3a3630~#4a4d4f, 밝은 면은 청회색 (사진). 색값은 추정
//  - 풍화·그을음으로 흑색 얼룩, 이끼는 골(암키와 쪽)에 먼저 낀다 (사진 + 일반론, 이끼 위치는 추정)
//  - 기와 한 장 폭 약 20cm 안팎은 추정이고, 이 레시피는 roof-tiles.js 코드의 수치(한 쌍 폭 0.34m · 줄 길이 0.28m)에 맞췄다
// 한 쌍 단면: 수키와 마루(u=0) → 수키와 옆구리 → 암키와 골(u=0.5) → 반대쪽 수키와 옆구리 → 다음 마루(u=1)
import { fbm, gnoise, n01, hashf, voronoi } from '../lib/noise.mjs';
import { hex, mixRGB, smoothstep, clamp, makeField, cavityAO } from '../lib/field.mjs';
import { pack } from '../lib/pack.mjs';

const TILE = hex('#3f4040');       // 기와 기본색 (추정)
const BLUE = hex('#4d5558');       // 햇빛 바랜 청회색 쪽
const SOOT = hex('#1f1e1d');       // 그을음
const MOSS = hex('#4a5232');       // 이끼
const LICHEN = hex('#8a8f84');     // 마루의 하얀 지의류
const DUST = hex('#6d7274');       // 마루에 앉은 먼지

// 한 쌍 단면의 길이 배분 (코드 수치: 수키와 반지름 0.092, 높이 1.3배, 암키와 골 폭 0.34-2*0.092)
const ARC = 0.501;                 // 한 쌍 단면 둘레 (m), 수키와 마루에서 다음 마루까지
const SU_END = 0.335;              // 수키와 옆구리가 끝나는 u (마루에서 옆구리 바닥까지)
const SU_H = 0.12, SU_R = 0.092, CD = 0.034;

/** 한 쌍 높이 단면 (m). du 는 가까운 마루까지의 u 거리 0~0.5 */
function profileHeight(du) {
  if (du < SU_END) {
    const th = (du / SU_END) * (Math.PI / 2);
    return CD + SU_H * Math.cos(th);
  }
  const xi = (du - SU_END) / (0.5 - SU_END);
  return CD * (1 - xi) * (1 - xi);
}

function buildTile({ width: w, height: h, seed }) {
  const ppm = w / ARC;
  const r = makeField(w, h), g = makeField(w, h), b = makeField(w, h), hf = makeField(w, h), ro = makeField(w, h), ao = makeField(w, h);
  const vo = {};
  for (let y = 0; y < h; y++) {
    // 이미지 위쪽이 처마 끝(v=1), 아래쪽이 용마루 쪽(v=0)이라는 뜻
    const v = 1 - (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, i = y * w + x;
      const du = Math.min(u, 1 - u);                           // 가까운 수키와 마루까지 거리
      const onSu = du < SU_END;
      const xi = onSu ? 0 : (du - SU_END) / (0.5 - SU_END);    // 골 안 위치: 0 가장자리, 1 한가운데
      const th = onSu ? (du / SU_END) * (Math.PI / 2) : 0;

      // 세로(경사 방향) 단면: 위쪽(v 작음)은 윗기와에 덮여 낮고 어둡고, 처마 끝(v→1)은 얇은 판 모서리라는 뜻
      const covered = 1 - smoothstep(0.0, 0.22, v);
      const lip = smoothstep(0.955, 0.99, v);
      let hm = profileHeight(du) + 0.03 * v - covered * 0.012 - lip * 0.018;
      // 수키와 줄도 한 마디(한 줄 길이)마다 끝이 굵어져 단이 진다는 뜻
      if (onSu) hm -= covered * 0.012 * Math.cos(th);

      // 얼룩: 큰 덩어리 · 중간 덩어리 · 세로로 흐른 줄 (한 쌍 안에서 이어지도록 모두 주기 노이즈)
      const mottle = fbm(u, v, 3, 2, seed + 1, 6, 0.6);
      const patch = fbm(u, v, 5, 4, seed + 2, 4, 0.55);
      const streak = gnoise(u * 29, v * 2, 29, 2, seed + 3);                       // 경사 방향으로 길게 흐른 그을음
      const grain = gnoise(u * 300, v * 170, 300, 170, seed + 4);                  // 흙 알갱이
      const pit = smoothstep(0.55, 0.7, gnoise(u * 160, v * 90, 160, 90, seed + 5));   // 잔 기공

      let col = mixRGB(TILE, BLUE, smoothstep(-0.25, 0.45, mottle) * 0.75);
      // 구울 때 불길이 닿은 정도가 네모진 덩어리로 다르다는 뜻 (가마 얼룩, 추정)
      const kiln = smoothstep(0.42, 0.5, n01(gnoise(u * 5, v * 3, 5, 3, seed + 9))) - 0.5;
      const kk = 1 + mottle * 0.2 + patch * 0.13 + grain * 0.08 - pit * 0.28 + kiln * 0.14;
      col = [col[0] * kk, col[1] * kk, col[2] * kk];
      // 그을음: 마루와 윗부분 줄을 따라 검게 흐른다
      const soot = smoothstep(0.1, 0.6, streak + patch * 0.4) * (0.35 + 0.65 * (onSu ? 1 - du / SU_END : 0.4));
      col = mixRGB(col, SOOT, soot * 0.5);
      // 수키와 밑동과 암키와가 만나는 골은 좁고 깊은 그림자 줄이라는 뜻
      const groove = 1 - smoothstep(0.0, 0.011, Math.abs(du - SU_END));
      col = col.map((c) => c * (1 - groove * 0.55));
      // 가는 갈라짐: 굽다가 생긴 실금이 일부 구간에만 보인다는 뜻 (추정)
      voronoi(u + 0.006 * gnoise(u * 90, v * 50, 90, 50, seed + 42), v + 0.006 * gnoise(u * 90, v * 50, 90, 50, seed + 43), 8, 5, seed + 40, 1.0, vo);
      const hair = (1 - smoothstep(0.003, 0.011, vo.edge)) * smoothstep(0.6, 0.74, n01(gnoise(u * 6, v * 4, 6, 4, seed + 41)));
      col = col.map((c) => c * (1 - hair * 0.32));
      // 마루(수키와 꼭대기) 쪽은 햇빛에 바래고 먼지가 앉아 밝아지고 가끔 하얀 지의류가 붙는다는 뜻
      const crest = onSu ? 1 - smoothstep(0.0, 0.5, du / SU_END) : 0;
      col = mixRGB(col, DUST, crest * smoothstep(-0.1, 0.5, patch) * 0.3);
      const lich = smoothstep(0.58, 0.72, gnoise(u * 38, v * 22, 38, 22, seed + 6)) * crest * (0.4 + 0.6 * n01(patch));
      col = mixRGB(col, LICHEN, lich * 0.55);
      // 이끼: 골 안쪽 아랫부분(물이 고이는 곳)에 앉는다는 뜻 (추정)
      const mossN = smoothstep(0.05, 0.4, fbm(u, v, 4, 3, seed + 7, 4, 0.55));
      const moss = mossN * (onSu ? 0.12 : 0.4 + 0.6 * smoothstep(0, 0.5, xi)) * (0.5 + 0.5 * covered + 0.4 * (1 - v));
      col = mixRGB(col, MOSS, clamp(moss) * 0.7);
      // 윗기와에 덮인 부분은 그늘이라 전체가 어둡다는 뜻 (AO 와 별개로 알베도에도 조금)
      col = col.map((c) => c * (1 - covered * 0.2));
      // 처마 끝 모서리 두께 면은 구운 속살이 비쳐 약간 밝고 푸른 회색
      col = mixRGB(col, BLUE, lip * 0.45);
      r[i] = col[0]; g[i] = col[1]; b[i] = col[2];

      // 높이: 거시 단면 + 잔 요철(0.25mm)과 기공(0.4mm). 노멀에 거시 굴곡이 같이 들어간다
      hf[i] = hm - hair * 0.0006 - groove * 0.003 + grain * 0.00025 - pit * 0.0004 + (fbm(u, v, 20, 12, seed + 8, 3) * 0.0006);
      ro[i] = clamp(0.64 - crest * 0.08 + soot * 0.08 + moss * 0.25 + lich * 0.2 + grain * 0.04 + pit * 0.1);
      // AO: 윗기와 밑, 수키와와 골이 만나는 구석, 골 가장자리
      const corner = onSu ? 0 : 1 - smoothstep(0.0, 0.3, xi);
      ao[i] = clamp((1 - covered * 0.6) * (1 - corner * 0.45) * (onSu ? 0.75 + 0.25 * crest : 1) * (1 - lip * 0.1));
    }
  }
  const cav = cavityAO(hf, w, h, 6, 25);
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i] * (0.6 + 0.4 * cav[i]));
  return pack({ w, h, r, g, b, height: hf, ppm, bump: 1, rough: ro, ao });
}

export const textures = [
  {
    id: 'roof-tile-gray', category: 'roof', width: 1024, height: 576, seed: 3101, tiling: true, texelDensity: '2044 px/m (둘레) · 2057 px/m (경사 방향)',
    uv: '암·수키와 한 쌍 = UV 0~1 (가로 1024 x 세로 576). u = 수키와 마루(u=0·1)에서 옆구리 · 암키와 골(u=0.5) · 반대쪽 옆구리를 지나 다음 마루까지 단면 호 길이(약 0.50m) 를 0~1 로, v = 용마루 쪽(0)에서 처마 끝(1)까지 한 줄 길이 0.28m. 이미지 위쪽이 처마 끝. 사방으로 이어지는 타일이라 곡면 바탕 면에 평면 투영해 써도 된다. 노멀에는 수키와 볼록·암키와 골·줄 겹침 단차 같은 거시 굴곡이 들어 있으니 실제 기와 지오메트리에 쓸 때는 normalScale 을 낮출 것',
  },
];
textures[0].build = buildTile;
