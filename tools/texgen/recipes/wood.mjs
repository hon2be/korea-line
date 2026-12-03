// 목재 기둥 레시피. 근정전 기둥·창방처럼 붉은 석간주 칠 아래로 세로 결이 비치는 질감이라는 뜻
// 근거: build-log/research/01-materials.md 1절(기둥). 표기는 조사 파일과 같다
//  - 주색 #9b3f2c 는 석간주 안료 기준 추정, 사진 햇빛면 #a85d45~#ad6149 · 그늘 #6a3226 (사진)
//  - 표면은 매끈한 도막이고 가까이서는 세로 미세 결과 건조 갈라짐이 보일 수 있다 (추정)
//  - 광택 낮음(반무광, 거칠기 0.7) · 하단은 비·먼지로 약간 어둡고 위는 빛이 바램 (추정)
//  - 수종은 전나무·소나무 혼용이라 결 무늬를 한 수종으로 단정하지 않았다 (1차 논문)
// 사진으로 확인되지 않은 것: 갈라짐 개수·위치, 옹이 크기, 칠이 벗겨진 자리 (전부 추정이라 모양은 내 상상)
import { fbm, gnoise, n01, hashf } from '../lib/noise.mjs';
import { hex, mixRGB, smoothstep, clamp, makeField, cavityAO } from '../lib/field.mjs';
import { pack } from '../lib/pack.mjs';

const PAINT = hex('#72392f');     // 석간주 주색. 안료색 #9b3f2c 는 렌더에서 주황으로 떠서 한 톤 눌렀다는 뜻 (추정)
const BARE = hex('#b8825a');      // 칠이 닳아 비치는 맨 나무색 (추정)
const CRACK = hex('#2a120d');     // 갈라진 틈 속
const DIRT = hex('#3a2a22');      // 밑동 흙때

/**
 * 기둥 한 개의 겉면. u = 둘레 0~1 (양끝이 이어진다), v = 위(0)에서 아래(1).
 * 둘레 2.32m(반지름 0.37m), 높이 4.84m 로 가정해 1024 x 2048 → 약 440px/m 라서 가로세로 밀도가 4% 안쪽으로 같다
 */
function buildColumn({ width: w, height: h, seed }) {
  const CIRC = 2.32, HEIGHT = 4.84, ppm = w / CIRC;
  const r = makeField(w, h), g = makeField(w, h), b = makeField(w, h), hf = makeField(w, h), ro = makeField(w, h), ao = makeField(w, h);

  // 옹이: 둘레 위치(u), 높이 위치(v), 가로·세로 반지름(m) — 위치는 해시로 흩뿌린 추정값
  const knots = Array.from({ length: 3 }, (_, k) => ({
    u: hashf(k, 1, seed), v: 0.12 + 0.76 * hashf(k, 2, seed),
    ru: 0.02 + 0.015 * hashf(k, 3, seed), rv: 0.04 + 0.03 * hashf(k, 4, seed),
  }));
  // 갈라짐: 축 방향으로 길게 난 가는 금. 시작·끝 높이와 폭, 구불거림은 해시로
  const cracks = Array.from({ length: 6 }, (_, k) => {
    const len = 0.05 + 0.14 * hashf(k, 6, seed);
    const v0 = 0.05 + (0.9 - len) * hashf(k, 7, seed);
    return { u: hashf(k, 5, seed), v0, v1: v0 + len, wid: 0.0007 + 0.0009 * hashf(k, 8, seed), s: 40 + k * 13 };
  });
  const wrapDu = (a) => { const d = a - Math.floor(a + 0.5); return d; };   // -0.5~0.5 로 접은 둘레 차이

  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h, t = 1 - v;                       // t: 밑동 0 → 기둥머리 1
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, i = y * w + x;

      // 결 줄: 둘레 방향으로 줄이 세로로 흐르고, 높이에 따라 천천히 구불거린다는 뜻
      let phase = u * 38 + 3.4 * fbm(u, v, 4, 1, seed + 1, 3) + 1.1 * fbm(u, v, 11, 2, seed + 2, 3);
      // 옹이 주변에서는 결이 옹이를 휘감아 돈다 (위상을 가우시안으로 밀어 준다는 뜻)
      let knotCore = 0, knotRing = 0;
      for (const k of knots) {
        const du = wrapDu(u - k.u) * CIRC, dv = (v - k.v) * HEIGHT;
        const q = (du * du) / (k.ru * k.ru) + (dv * dv) / (k.rv * k.rv);
        const infl = Math.exp(-q / 6);
        phase += infl * 0.5 * Math.sign(du || 1) * Math.min(1, Math.abs(du) / (k.ru * 2));
        if (q < 4) {
          knotCore = Math.max(knotCore, 1 - smoothstep(0.3, 1.0, q));
          knotRing = Math.max(knotRing, (1 - smoothstep(0, 4, q)) * (0.5 + 0.5 * Math.cos(Math.sqrt(q) * 7)));
        }
      }
      const fiberA = gnoise(u * 420, v * 7, 420, 7, seed + 3);            // 가는 세로 섬유
      const fiberB = gnoise(u * 130, v * 3, 130, 3, seed + 4);
      const fiberN = gnoise(u * 700, v * 12, 700, 12, seed + 8);       // 더 가는 섬유 한 겹
      const tri = Math.abs((phase - Math.floor(phase)) - 0.5) * 2;        // 삼각파 0~1
      const ring = smoothstep(0.82, 0.99, tri) * (0.55 + 0.45 * n01(fiberN));                           // 진한 연륜 선
      const ringSoft = smoothstep(0.3, 0.85, tri);                        // 넓은 결 띠
      const macro = fbm(u, v, 2, 3, seed + 5, 3);                         // 칠 두께의 큰 얼룩

      // 칠이 얇아져 맨 나무가 비치는 자리: 위쪽(햇빛)과 기둥 둘레 몇 군데
      const wearN = n01(fbm(u, v, 9, 2, seed + 6, 5, 0.6));
      const wear = smoothstep(0.6, 0.78, wearN + (t - 0.5) * 0.2) * (0.3 + 0.7 * n01(fiberA));

      // 갈라짐
      let crack = 0;
      for (const c of cracks) {
        if (v < c.v0 || v > c.v1) continue;
        const along = (v - c.v0) / (c.v1 - c.v0);
        const meander = 0.0016 * gnoise(v * 90, c.s, 0, 0, seed + 7) / CIRC * 4;
        const du = Math.abs(wrapDu(u - c.u - meander)) * CIRC;
        const wid = c.wid * Math.pow(Math.sin(Math.PI * along), 0.6);
        if (du < wid) crack = Math.max(crack, 1 - du / wid);
      }

      // 색: 석간주 바탕에 결 선과 섬유, 갈라짐·옹이를 어둡게
      let col = PAINT.slice();
      const toneK = 1 + macro * 0.09 + fiberA * 0.04 + fiberB * 0.025 + fiberN * 0.025;
      col = [col[0] * toneK, col[1] * toneK, col[2] * toneK];
      col = [col[0] * (1 - 0.02 * ringSoft - 0.035 * ring), col[1] * (1 - 0.03 * ringSoft - 0.045 * ring), col[2] * (1 - 0.03 * ringSoft - 0.045 * ring)];
      col = mixRGB(col, BARE, wear * 0.14);
      // 위쪽 빛바램: 채도가 빠지고 살짝 밝아진다는 뜻
      const fade = smoothstep(0.45, 1.0, t) * 0.35;
      const gray = col[0] * 0.3 + col[1] * 0.55 + col[2] * 0.15;
      col = mixRGB(col, [gray * 1.1, gray * 0.95, gray * 0.88], fade * 0.35);
      // 밑동 흙때, 기둥머리 바로 아래는 창방 그림자로 살짝 어둡게
      const foot = (1 - smoothstep(0, 0.1, t)) * (0.5 + 0.5 * n01(fiberB));
      col = mixRGB(col, DIRT, foot * 0.55);
      col = col.map((c) => c * (1 - 0.18 * smoothstep(0.95, 1.0, t)));
      col = mixRGB(col, [col[0] * 0.45, col[1] * 0.4, col[2] * 0.4], knotCore * 0.14 + knotRing * 0.06);
      col = mixRGB(col, CRACK, crack * 0.7);
      r[i] = col[0]; g[i] = col[1]; b[i] = col[2];

      // 높이(m): 연륜 홈 0.35mm, 섬유 0.2mm, 맨 나무 쪽이 더 파임, 옹이는 솟음, 갈라짐은 1.8mm 깊이
      hf[i] = -ring * 0.00012 - ringSoft * 0.00004 + fiberA * 0.0001 + fiberB * 0.00008 - wear * 0.0001
        + knotRing * 0.00018 + knotCore * 0.00012 - crack * 0.0012;
      ro[i] = clamp(0.68 + ring * 0.05 + wear * 0.1 + fade * 0.1 + (fiberA * 0.04) + crack * 0.25 + foot * 0.1);
      ao[i] = clamp(1 - crack * 0.75 - knotCore * 0.2 - (1 - smoothstep(0, 0.035, t)) * 0.3);
    }
  }
  const cav = cavityAO(hf, w, h, 3, 160, true, false);
  for (let i = 0; i < ao.length; i++) ao[i] = clamp(ao[i] * (0.55 + 0.45 * cav[i]));
  return pack({ w, h, r, g, b, height: hf, ppm, bump: 4, rough: ro, ao, wx: true, wy: false });
}

export const textures = [
  {
    id: 'wood-column', category: 'wood', width: 1024, height: 2048, seed: 2101, tiling: false, wrapU: true, texelDensity: '441 px/m (둘레) · 423 px/m (높이)',
    uv: '기둥 한 개 = UV 0~1. u = 둘레 0~1 (u=0 과 1 이 이어져 이음새 없음), v = 높이. 이미지 위쪽이 기둥머리(v=1), 아래쪽이 밑동(v=0). 둘레 2.32m(반지름 0.37m) x 높이 4.84m 가정, 4% 이내 비율. 같은 텍스처를 기둥마다 u 에 오프셋을 줘서 변주',
  },
];
textures[0].build = buildColumn;
