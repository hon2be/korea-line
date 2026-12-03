// 그림 한 장을 실수 배열로 다루는 도구 모음. 높이장 → 노멀·AO 변환, 흐리기, 색 섞기, 8비트 변환이라는 뜻
// 색은 전부 sRGB 값(0~1)으로 섞는다 (알베도 PNG 가 sRGB 라서 눈으로 보는 톤 그대로 다루려는 것)

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** '#a89f92' 나 0xa89f92 를 [r,g,b] (0~1) 로 바꾼다는 뜻 */
export function hex(c) {
  const n = typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c;
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const mixRGB = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** 가로 w · 세로 h 실수 한 겹이라는 뜻 */
export const makeField = (w, h) => new Float32Array(w * h);

/** 픽셀마다 fn(u, v, x, y) 값을 채운다는 뜻. u·v 는 픽셀 가운데 기준 0~1 */
export function fill(w, h, fn, out = makeField(w, h)) {
  for (let y = 0; y < h; y++) {
    const v = (y + 0.5) / h;
    for (let x = 0; x < w; x++) out[y * w + x] = fn((x + 0.5) / w, v, x, y);
  }
  return out;
}

/** 이어지는(감싸는) 상자 흐리기, 반경 r 픽셀이라는 뜻. wx·wy 가 false 면 그 방향은 가장자리를 복사한다 */
export function boxBlur(src, w, h, r, wx = true, wy = true) {
  const tmp = makeField(w, h), out = makeField(w, h);
  const idx = (i, n, wrapIt) => (wrapIt ? ((i % n) + n) % n : i < 0 ? 0 : i >= n ? n - 1 : i);
  const k = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[y * w + idx(i, w, wx)];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = s / k;
      s += src[y * w + idx(x + r + 1, w, wx)] - src[y * w + idx(x - r, w, wx)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += tmp[idx(i, h, wy) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / k;
      s += tmp[idx(y + r + 1, h, wy) * w + x] - tmp[idx(y - r, h, wy) * w + x];
    }
  }
  return out;
}

/** 상자 흐리기를 세 번 겹쳐 가우시안에 가깝게 만든다는 뜻 */
export function blur(src, w, h, r, wx = true, wy = true) {
  let f = src;
  for (let i = 0; i < 3; i++) f = boxBlur(f, w, h, Math.max(1, Math.round(r / 1.7)), wx, wy);
  return f;
}

/**
 * 높이장 → 탄젠트 공간 노멀맵 (OpenGL 규칙, 초록 = 위쪽 v+). three 0.187 의 노멀맵 노드가 이 규칙을 기대한다는 뜻.
 * hscale 은 '높이 1.0 이 몇 픽셀 길이와 같은가'라서 클수록 요철이 세진다. 그림 아래쪽이 v- 라서 ny 는 +dh/d행이다
 */
export function normalFromHeight(hf, w, h, hscale, wx = true, wy = true) {
  const out = new Uint8Array(w * h * 3);
  const at = (x, y) => {
    x = wx ? ((x % w) + w) % w : clamp(x, 0, w - 1);
    y = wy ? ((y % h) + h) % h : clamp(y, 0, h - 1);
    return hf[y * w + x];
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // 소벨 3x3 로 기울기를 구해 한 픽셀 간격 기준으로 맞춘다는 뜻
      const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8;
      const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8;
      let nx = -dx * hscale, ny = dy * hscale, nz = 1;
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx /= l; ny /= l; nz /= l;
      const o = (y * w + x) * 3;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
  }
  return out;
}

/** 높이장에서 오목한 곳(주변 평균보다 낮은 곳)을 어둡게 하는 곡률 기반 AO. 1 = 밝음, 0 = 어두움이라는 뜻 */
export function cavityAO(hf, w, h, radius, strength, wx = true, wy = true) {
  const bl = blur(hf, w, h, radius, wx, wy);
  const out = makeField(w, h);
  for (let i = 0; i < out.length; i++) out[i] = clamp(1 - Math.max(0, bl[i] - hf[i]) * strength);
  return out;
}

/** 실수장 → 8비트 회색 (값 0~1) */
export function toGray8(f) {
  const out = new Uint8Array(f.length);
  for (let i = 0; i < f.length; i++) out[i] = Math.round(clamp(f[i]) * 255);
  return out;
}

/** 실수 RGB 세 장 → 8비트 RGB. 반올림 전에 아주 약한 결정론 디더(해시)를 더해 단계 띠를 줄인다는 뜻 */
export function toRGB8(r, g, b) {
  const n = r.length, out = new Uint8Array(n * 3);
  for (let i = 0; i < n; i++) {
    // 정수 해시로 -0.5~0.5 픽셀 값 이하의 흔들림을 만든다 (같은 입력이면 같은 결과)
    const d = ((Math.imul(i, 0x9e3779b1) >>> 24) / 255 - 0.5) * 0.8;
    out[i * 3] = clamp(Math.round(clamp(r[i]) * 255 + d), 0, 255);
    out[i * 3 + 1] = clamp(Math.round(clamp(g[i]) * 255 + d), 0, 255);
    out[i * 3 + 2] = clamp(Math.round(clamp(b[i]) * 255 + d), 0, 255);
  }
  return out;
}

/** 8비트 텍스처를 가로세로 2배로 이어 붙인다는 뜻 (타일 이음새 확인용). channels 는 1·3 */
export function tile2x2(pix, w, h, channels) {
  const W = w * 2, out = new Uint8Array(W * h * 2 * channels);
  for (let y = 0; y < h * 2; y++) {
    for (let x = 0; x < W; x++) {
      const s = ((y % h) * w + (x % w)) * channels;
      for (let c = 0; c < channels; c++) out[(y * W + x) * channels + c] = pix[s + c];
    }
  }
  return { w: W, h: h * 2, pix: out };
}

/** 가로세로 절반으로 줄인다 (2x2 평균). 미리보기 용량을 줄이는 용도라는 뜻 */
export function half(pix, w, h, channels) {
  const W = w >> 1, H = h >> 1, out = new Uint8Array(W * H * channels);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      for (let c = 0; c < channels; c++) {
        const s = (a, b) => pix[((y * 2 + b) * w + x * 2 + a) * channels + c];
        out[(y * W + x) * channels + c] = (s(0, 0) + s(1, 0) + s(0, 1) + s(1, 1) + 2) >> 2;
      }
    }
  }
  return { w: W, h: H, pix: out };
}
