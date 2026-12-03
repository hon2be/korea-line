// 눈으로 확인하려는 미리보기 이미지를 만든다는 뜻. 결과는 refs/probe/texgen-* 에만 쓴다 (git 에 안 올라가는 자리)
import { encodePNG } from './png.mjs';
import { tile2x2, half } from './field.mjs';

const gray3 = (g) => { const o = new Uint8Array(g.length * 3); for (let i = 0; i < g.length; i++) o[i * 3] = o[i * 3 + 1] = o[i * 3 + 2] = g[i]; return o; };

/**
 * 알베도에 노멀·AO 를 곱해 빛을 비춰 본 그림이라는 뜻. 빛은 그림 왼쪽 위에서 비스듬히 온다.
 * 요철이 볼록하게 보이는지 오목하게 보이는지로 노멀 방향(초록 채널)이 맞는지 확인한다
 */
export function litPreview(maps, w, h, channels = 3) {
  const L = [-0.55, 0.55, 0.63];
  const ll = Math.hypot(...L);
  const out = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const nx = maps.normal[i * 3] / 127.5 - 1, ny = maps.normal[i * 3 + 1] / 127.5 - 1, nz = maps.normal[i * 3 + 2] / 127.5 - 1;
    const lam = Math.max(0, (nx * L[0] + ny * L[1] + nz * L[2]) / ll);
    const ao = maps.ao[i] / 255;
    const k = (0.22 + 0.95 * lam) * (0.35 + 0.65 * ao);
    for (let c = 0; c < 3; c++) {
      // 알베도(sRGB)를 선형으로 풀어 곱하고 다시 sRGB 로 올린다는 뜻
      const lin = Math.pow(maps.albedo[i * 3 + c] / 255, 2.2) * k;
      out[i * 3 + c] = Math.min(255, Math.round(Math.pow(Math.min(1, lin), 1 / 2.2) * 255));
    }
  }
  return out;
}

/** 네 장(알베도·노멀·거칠기·AO)을 2x2 로 붙인 한 장 (절반 크기). */
export function contactSheet(maps, w, h) {
  const a = half(maps.albedo, w, h, 3), n = half(maps.normal, w, h, 3);
  const r = half(gray3(maps.roughness), w, h, 3), o = half(gray3(maps.ao), w, h, 3);
  const W = a.w * 2, H = a.h * 2, pix = new Uint8Array(W * H * 3);
  const put = (img, ox, oy) => {
    for (let y = 0; y < img.h; y++) pix.set(img.pix.subarray(y * img.w * 3, (y + 1) * img.w * 3), ((oy + y) * W + ox) * 3);
  };
  put(a, 0, 0); put(n, a.w, 0); put(r, 0, a.h); put(o, a.w, a.h);
  return encodePNG(W, H, 3, pix);
}

/** 이어붙이기 확인: 알베도를 2x2 로 이은 그림 (너무 크면 절반으로 줄인다) */
export function tiledPreview(albedo, w, h) {
  let t = tile2x2(albedo, w, h, 3);
  if (t.w > 2048) t = half(t.pix, t.w, t.h, 3);
  return encodePNG(t.w, t.h, 3, t.pix);
}

/** 빛 비춘 그림을 2x2 로 이은 것 (타일이면). 노멀 이음새까지 같이 본다는 뜻 */
export function litTiled(maps, w, h, tiling) {
  const lit = litPreview(maps, w, h);
  let t = tiling ? tile2x2(lit, w, h, 3) : { w, h, pix: lit };
  if (t.w > 2048) t = half(t.pix, t.w, t.h, 3);
  return encodePNG(t.w, t.h, 3, t.pix);
}

/** 빛 비춘 그림을 옆으로 두 장 이은 그림 (가로 방향 이음새 확인). 가운데 세로선 자리가 이음새라는 뜻. 용량 때문에 절반 크기 */
export function useamPreview(maps, w, h) {
  const lit = litPreview(maps, w, h);
  const W = w * 2, out = new Uint8Array(W * h * 3);
  for (let y = 0; y < h; y++) {
    const row = lit.subarray(y * w * 3, (y + 1) * w * 3);
    out.set(row, y * W * 3);
    out.set(row, (y * W + w) * 3);
  }
  const t = half(out, W, h, 3);
  return encodePNG(t.w, t.h, 3, t.pix);
}
