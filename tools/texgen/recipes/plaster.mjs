// 회벽 레시피. 행각·담 외벽의 회반죽 면(흙손 자국·실금·박락·빗물 줄)이라는 뜻
// 근거: build-log/research/01-materials.md 7절(행각: 외벽 하부 석축 + 위 회벽, 마름모 창). 표기는 조사 파일과 같다
//  - 회벽의 구체적인 색·결은 조사 파일에 수치가 없다(미확인). 색 #d8d1bf 는 기존 코드(kit.js plasterWall)의 값을 그대로 가져온 추정
//  - 흙손 자국·실금·박락·빗물 줄은 일반적인 회반죽 풍화 모양을 상상해서 그린 것이라 모양과 위치는 전부 추정
// 그림 한 변 = 월드 2m (512px/m) 로 이음새 없이 이어붙인다는 뜻
import { fbm, gnoise, n01, hashf, mulberry32, voronoi } from '../lib/noise.mjs';
import { hex, mix, mixRGB, smoothstep, clamp, makeField, cavityAO } from '../lib/field.mjs';
import { pack } from '../lib/pack.mjs';

const BASE = hex('#d8d1bf');
const WARM = hex('#d2c3a8');       // 황토 기가 도는 쪽
const SOIL = hex('#a68e70');       // 박락 자리에 드러난 흙벽 (추정)
const CRACK = hex('#4f463b');
const STAIN = hex('#8c8576');      // 빗물 줄 때
const MOLD = hex('#6c7160');       // 곰팡이 점

/**
 * 흙손 자국을 높이장·톤장에 뿌린다는 뜻. 길쭉한 타원 하나가 흙손이 한 번 쓸고 간 자리이고, 가장자리에 능선이 선다.
 * 화면 끝을 넘어가면 반대편으로 이어서 그린다 (이어붙이기)
 */
function trowelStrokes(w, h, ppm, seed, hgt, tone) {
  const rand = mulberry32(seed);
  const n = 620;
  for (let k = 0; k < n; k++) {
    const cx = rand() * w, cy = rand() * h;
    const len = (0.16 + 0.3 * rand()) * ppm, wid = (0.035 + 0.05 * rand()) * ppm;
    // 가로로 쓸어 문지르는 방향이 많고, 가끔 비스듬하다는 뜻
    const ang = (rand() - 0.5) * (rand() < 0.75 ? 0.9 : 3.0);
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const amp = (rand() - 0.5) * 2;                      // 올라온 자국과 눌린 자국이 섞인다
    const rad = Math.ceil(Math.max(len, wid) * 1.2);
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const a = (dx * ca + dy * sa) / len, b = (-dx * sa + dy * ca) / wid;
        const q = a * a + b * b;
        if (q > 1) continue;
        const f = (1 - q) * (1 - q);
        const edge = Math.sqrt(q);                         // 가장자리에서 1, 가운데에서 0
        const px = (((Math.round(cx) + dx) % w) + w) % w, py = (((Math.round(cy) + dy) % h) + h) % h;
        hgt[py * w + px] += amp * f * 0.00045 * (0.4 + edge);
        tone[py * w + px] += amp * f * 0.022;
      }
    }
  }
}

function buildPlaster({ width: w, height: h, seed }) {
  const S = 2, ppm = w / S;
  const r = makeField(w, h), g = makeField(w, h), b = makeField(w, h), hf = makeField(w, h), ro = makeField(w, h), ao = makeField(w, h);
  const strokeH = makeField(w, h), strokeT = makeField(w, h);
  trowelStrokes(w, h, ppm, seed + 1, strokeH, strokeT);
  const vo = {}, vo2 = {};
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, i = y * w + x;
      const mottle = fbm(u, v, 3, 3, seed + 2, 5, 0.55);                 // 큰 얼룩
      const mid = fbm(u, v, 12, 12, seed + 3, 3);
      const sand = gnoise(u * 300, v * 300, 300, 300, seed + 4);         // 모래알
      const sand2 = gnoise(u * 130, v * 130, 130, 130, seed + 5);

      // 실금 두 겹: 굵은 그물(칸 0.5m)은 일부 구간만, 가는 그물(칸 0.22m)은 더 드물게 보인다는 뜻
      const jag = (f) => [u + f * gnoise(u * 60, v * 60, 60, 60, seed + 6), v + f * gnoise(u * 60, v * 60, 60, 60, seed + 7)];
      const [ju, jv] = jag(0.004);
      const [wu, wv] = [ju + 0.03 * fbm(u, v, 3, 3, seed + 8, 3), jv + 0.03 * fbm(u, v, 3, 3, seed + 9, 3)];
      voronoi(wu, wv, 4, 4, seed + 10, 1.0, vo);
      voronoi(ju + 0.02 * fbm(u, v, 4, 4, seed + 11, 3), jv + 0.02 * fbm(u, v, 4, 4, seed + 12, 3), 9, 9, seed + 13, 1.0, vo2);
      const wid1 = 0.0024 + 0.0016 * n01(gnoise(u * 8, v * 8, 8, 8, seed + 14));       // 폭 1.5~2.5 mm 쯤 (칸 단위로 환산)
      const mask1 = smoothstep(0.52, 0.66, n01(fbm(u, v, 5, 5, seed + 15, 3)));
      const mask2 = smoothstep(0.62, 0.74, n01(fbm(u, v, 7, 7, seed + 16, 3)));
      const crack1 = (1 - smoothstep(wid1, wid1 * 2.6, vo.edge)) * mask1;
      const crack2 = (1 - smoothstep(0.0013, 0.0035, vo2.edge)) * mask2 * 0.8;
      const crack = Math.max(crack1, crack2);

      // 박락: 회반죽이 떨어져 흙이 드러난 몇 군데 (가장자리는 울퉁불퉁)
      const spN = fbm(u, v, 4, 4, seed + 17, 4, 0.6) + 0.18 * fbm(u, v, 24, 24, seed + 18, 3);
      const spall = smoothstep(0.405, 0.445, spN);
      const spallEdge = smoothstep(0.355, 0.405, spN) * (1 - spall);        // 박락 둘레의 들뜬 테두리

      // 빗물 줄: 위에서 아래로 흐른 때
      const rainN = gnoise(u * 34, v * 2, 34, 2, seed + 19) * 0.6 + gnoise(u * 72, v * 4, 72, 4, seed + 20) * 0.4;
      const rain = smoothstep(0.12, 0.5, rainN) * (0.4 + 0.6 * n01(mottle));
      // 곰팡이 점
      const mold = smoothstep(0.62, 0.72, gnoise(u * 90, v * 90, 90, 90, seed + 21)) * smoothstep(0.1, 0.5, mottle);

      let col = mixRGB(BASE, WARM, smoothstep(-0.3, 0.4, mid) * 0.5);
      const k = 1 + mottle * 0.07 + mid * 0.03 + sand * 0.035 + sand2 * 0.03 + strokeT[i];
      col = [col[0] * k, col[1] * k, col[2] * k];
      col = mixRGB(col, STAIN, rain * 0.28);
      col = mixRGB(col, MOLD, mold * 0.35);
      col = mixRGB(col, SOIL, spall * 0.92);
      col = col.map((c) => c * (1 - spallEdge * 0.06));
      col = mixRGB(col, CRACK, crack * 0.62);
      r[i] = col[0]; g[i] = col[1]; b[i] = col[2];

      // 높이(m): 흙손 자국, 모래알 0.25mm, 큰 일렁임 1.2mm, 실금 -1.6mm, 박락 -3mm (테두리는 약간 솟음)
      hf[i] = strokeH[i] + sand * 0.00025 + sand2 * 0.0002 + mottle * 0.0012 - crack * 0.0016 - spall * 0.003 + spallEdge * 0.0008 + (spall * (sand2 * 0.0008));
      ro[i] = clamp(0.92 + sand * 0.03 + rain * 0.03 + spall * 0.06 - mold * 0.03);
      ao[i] = clamp(1 - crack * 0.5 - spallEdge * 0.2 - spall * 0.15);
    }
  }
  const cav = cavityAO(hf, w, h, 7, 120);
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i] * (0.6 + 0.4 * cav[i]));
  return pack({ w, h, r, g, b, height: hf, ppm, bump: 3, rough: ro, ao });
}

export const textures = [
  {
    id: 'plaster-wall', category: 'plaster', width: 1024, height: 1024, seed: 4101, tiling: true, texelDensity: '512 px/m',
    uv: '그림 한 변 = 월드 2m, 사방으로 이어진다. 담·행각 벽면은 (면을 따라 길이 m)/2 가 u, (높이 m)/2 가 v. 빗물 줄이 세로로 흐르니 이미지 위쪽이 벽 위쪽이 되게 붙일 것. 밑동 흙탕·바닥 습기는 이 텍스처에 안 구웠고 재질에서 높이로 따로 얹는다',
  },
];
textures[0].build = buildPlaster;
