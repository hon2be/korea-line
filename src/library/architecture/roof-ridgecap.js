// 마루 적새 부품: 블렌더가 빚은 한 마디(길이 0.32m: 착고 · 양성바름 세 단 · 덮개 기와, tools/blender/ridgecap.py)를
// 마루 곡선을 따라 휘어 이어 붙인다는 뜻. 블렌더의 곡선 모디파이어(굽힘)와 같은 일을 JS 로 한다.
// 모델이 안 읽혔으면 null 을 돌려주고, 부르는 쪽(roof-ridge.js)이 옛 단면 스윕으로 돌아간다
import * as THREE from 'three/webgpu';

export const CAP_L = 0.32;                       // 한 마디 길이(m). 블렌더 스크립트의 L 과 같아야 한다는 뜻
export const RIDGECAP_LOD = { mid: 10, far: 40 }; // 묶음 가운데 기준 거리. 상세 → 옛 촘촘 스윕 → 옛 듬성 스윕이라는 뜻
export const RIDGECAP_CHUNK = 16;                // 한 묶음 마디 수 (약 5m)

/** 읽힌 모델 { dark, white } 를 돌려준다는 뜻. 없으면 null */
export function ridgeCapModel(textures) {
  const m = textures?.models?.ridgecap?.detail;
  return m && m.dark && m.white ? m : null;
}

const hash1 = (i, seed) => { let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(seed + 7, 0x85ebca6b); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

/** 제어점을 부드럽게 지나는 경로를 일정 간격(m)으로 촘촘히 뽑아 표로 만든다는 뜻. 접선 · 옆 · 위 틀도 함께 */
function table(points, step = 0.02) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  curve.arcLengthDivisions = Math.max(200, points.length * 20);
  const len = curve.getLength();
  const n = Math.max(2, Math.ceil(len / step));
  const P = [], T = [], S = [], W = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    P.push(curve.getPointAt(u));
    T.push(curve.getTangentAt(u));
  }
  for (let i = 0; i <= n; i++) {
    const s = new THREE.Vector3().crossVectors(up, T[i]);
    if (s.lengthSq() < 1e-6) s.set(1, 0, 0);
    s.normalize();
    S.push(s);
    W.push(new THREE.Vector3().crossVectors(T[i], s).normalize());
  }
  return { P, T, S, W, n, len };
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** 표에서 길이 s(m) 위치의 점 · 접선 · 옆 · 위를 선형으로 읽는다는 뜻. out 에 담아 돌려준다 */
function at(tb, s, out) {
  const f = Math.min(Math.max(s / tb.len, 0), 1) * tb.n;
  const i = Math.min(tb.n - 1, Math.floor(f)), k = f - i;
  out.p.copy(tb.P[i]).lerp(tb.P[i + 1], k);
  out.t.copy(tb.T[i]).lerp(tb.T[i + 1], k).normalize();
  out.s.copy(tb.S[i]).lerp(tb.S[i + 1], k).normalize();
  out.w.copy(tb.W[i]).lerp(tb.W[i + 1], k).normalize();
}

/** 마디 하나를 경로(길이 s0 에서 시작, 길이 방향으로 stretch 배)에 맞춰 굽혀 attr 배열 뒤에 쓴다는 뜻 */
function bendInto(geo, tb, s0, stretch, scaleFn, tint, dst, vOff, center) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, col = geo.attributes.color;
  const fr = { p: new THREE.Vector3(), t: new THREE.Vector3(), s: new THREE.Vector3(), w: new THREE.Vector3() };
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const s = s0 + z * stretch;
    at(tb, s, fr);
    const f = scaleFn(Math.min(Math.max(s / tb.len, 0), 1));
    const o = (vOff + i) * 3;
    dst.pos[o] = fr.p.x + (fr.s.x * x + fr.w.x * y) * f - center.x;
    dst.pos[o + 1] = fr.p.y + (fr.s.y * x + fr.w.y * y) * f - center.y;
    dst.pos[o + 2] = fr.p.z + (fr.s.z * x + fr.w.z * y) * f - center.z;
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    _a.set(fr.s.x * nx + fr.w.x * ny + fr.t.x * nz, fr.s.y * nx + fr.w.y * ny + fr.t.y * nz, fr.s.z * nx + fr.w.z * ny + fr.t.z * nz).normalize();
    dst.nor[o] = _a.x; dst.nor[o + 1] = _a.y; dst.nor[o + 2] = _a.z;
    dst.col[o] = col.getX(i) * tint; dst.col[o + 1] = col.getY(i) * tint; dst.col[o + 2] = col.getZ(i) * tint;
  }
}

/**
 * 마루 경로(points: 곡면 위로 올린 Vector3 목록)에 적새를 이어 붙여 묶음 목록으로 돌려준다는 뜻.
 *  - sc 단면 배율(용마루 1.25 · 추녀마루 0.72), taper(길이비율 0~1)->추가 배율(끝이 가늘어짐)
 *  - 각 묶음: { s0, s1, center, dark, white } (지오메트리는 center 기준 좌표) 와 옛 스윕 두 벌이 같은 구간을 그릴 수 있게 sample(sA, sB, step)
 */
export function ridgeCapChunks(model, points, { sc = 1, taper = null, seed = 1, mods = RIDGECAP_CHUNK } = {}) {
  const tb = table(points);
  const nMod = Math.max(1, Math.round(tb.len / CAP_L));
  const stretch = tb.len / (nMod * CAP_L);            // 마디가 경로를 딱 채우게 아주 조금 늘이거나 줄인다는 뜻
  const scaleFn = (t) => sc * (taper ? taper(t) : 1);
  const vD = model.dark.attributes.position.count, vW = model.white.attributes.position.count;
  const chunks = [];
  const fr = { p: new THREE.Vector3(), t: new THREE.Vector3(), s: new THREE.Vector3(), w: new THREE.Vector3() };
  for (let c0 = 0; c0 < nMod; c0 += mods) {
    const nm = Math.min(mods, nMod - c0);
    const s0 = c0 * CAP_L * stretch, s1 = (c0 + nm) * CAP_L * stretch;
    at(tb, (s0 + s1) / 2, fr);
    const center = fr.p.clone();
    const mk = (geo, vCount, tintFn) => {
      const dst = { pos: new Float32Array(nm * vCount * 3), nor: new Float32Array(nm * vCount * 3), col: new Float32Array(nm * vCount * 3) };
      const idx = geo.index, iCount = idx.count;
      const I = new Uint32Array(nm * iCount);
      for (let m = 0; m < nm; m++) {
        bendInto(geo, tb, (c0 + m) * CAP_L * stretch, stretch, scaleFn, tintFn(c0 + m), dst, m * vCount, center);
        for (let j = 0; j < iCount; j++) I[m * iCount + j] = idx.getX(j) + m * vCount;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(dst.pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(dst.nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(dst.col, 3));
      g.setIndex(new THREE.BufferAttribute(I, 1));
      return g;
    };
    chunks.push({
      s0, s1, center,
      dark: mk(model.dark, vD, (i) => 0.82 + 0.34 * hash1(i, seed)),     // 기와 장마다 톤이 조금씩 다르다는 뜻
      white: mk(model.white, vW, (i) => 0.95 + 0.08 * hash1(i, seed + 5)),
    });
  }
  /** 길이 sA~sB 구간을 step 간격 점으로 뽑는다는 뜻 (옛 스윕이 같은 구간을 이어 그리게) */
  const sample = (sA, sB, step) => {
    const n = Math.max(2, Math.ceil((sB - sA) / step));
    const out = [];
    for (let i = 0; i <= n; i++) { at(tb, sA + ((sB - sA) * i) / n, fr); out.push(fr.p.clone()); }
    return out;
  };
  return { len: tb.len, nMod, chunks, sample };
}
