// 한옥·성곽·돌 같은 건축물에 같이 쓰는 재질과 지오메트리 도구 모음
import * as THREE from 'three/webgpu';
import {
  color, float, vec2, vec3, mix, min, max, step, sin, dot, smoothstep, fwidth, texture,
  positionWorld, positionLocal, normalLocal,
} from 'three/tsl';
import { planarUV, hash11, hash21, vnoise, tri, groundDist, farness, stripe } from './shaders.js';
import { clamp } from '../core/math.js';
import { createNoise } from '../core/noise.js';

const abs = Math.abs;

/**
 * 화강암 재질. 월드 좌표로 어긋난 줄의 판석을 깔고, 판석마다 톤 4단계를 해시로 섞는다는 뜻.
 * 판석 가장자리는 어둡게(베벨), 판석마다 살짝 기울어진 음영, 바닥 가까이는 이끼·때, 위쪽은 빛바램.
 * seam 이 0 이면 판석 없이 흙바닥으로 그린다는 뜻
 */
export function stoneMaterial(textures, { base = 0x8d8a82, tile = 60, seam = 0.45, rough = 0.95, cells = 1, slab = null } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const tex = texture(textures.noise);
  const { uv, up } = planarUV();
  const side = float(1).sub(up);
  const A = tex.sample(uv.div(tile));                         // 큰 얼룩(r) · 중간 얼룩(g)
  const B = tex.sample(uv.div(0.9));                          // 잔 알갱이(b)
  const baseC = color(base);

  // 흙바닥은 판석 없이 얼룩과 자갈 알갱이만 쓴다는 뜻
  if (seam <= 0) {
    const speck = smoothstep(0.66, 0.8, B.g);
    const dirt = baseC.mul(mix(float(0.78), float(1.18), A.r)).mul(B.b.sub(0.5).mul(0.5).add(1));
    m.colorNode = mix(dirt, dirt.mul(1.35), speck.mul(0.5));
    return m;
  }

  // 길이·줄 높이는 tile 크기에서 뽑는다. 마당은 크게, 작은 돌은 잘게라는 뜻
  const [len, rowH] = slab ?? [tile * 0.032, tile * 0.0185];
  const wu = uv.x.add(A.g.sub(0.5).mul(len * 0.2));
  const wv = uv.y.add(A.r.sub(0.5).mul(rowH * 0.1));
  // 세로로 긴 구역마다 줄 높이와 시작점을 달리해서 줄이 어긋난 판석 배치를 만든다는 뜻 (벽면은 단 높이에 맞춰 고정)
  const Ls = len * 2.8;
  const scF = wu.div(Ls);
  const sc = scF.floor();
  const H = mix(hash11(sc.add(9.9)).mul(0.6).add(0.75).mul(rowH), float(rowH), side);
  // 구역마다 줄이 살짝 기울어 판석이 정확한 직사각형이 되지 않게 한다는 뜻 (바닥 면만)
  const skew = hash11(sc.add(1.7)).sub(0.5).mul(0.3).mul(up);
  const rr = wv.add(hash11(sc.add(3.3)).mul(H).mul(up)).add(scF.fract().mul(Ls).mul(skew)).div(H);
  const row = rr.floor();
  const fv = rr.fract();
  const L = hash11(row.add(sc.mul(7.3))).mul(0.8).add(0.62).mul(len);   // 줄마다 판석 길이가 다르다는 뜻
  const cu = wu.add(hash11(row.add(41.7).add(sc)).mul(37)).div(L);
  const fu = cu.fract();
  const id = vec2(cu.floor().add(sc.mul(53)), row.add(sc.mul(29)));
  const h1 = hash21(id), h2 = hash21(id.add(vec2(5.3, 1.7))), h3 = hash21(id.add(vec2(9.1, 4.9)));

  // 같은 돌을 4가지 톤으로 나눠 판석마다 섞는다는 뜻
  const pal = h1.mul(4).floor().div(3);
  const slabTone = pal.mul(0.46).add(0.76).add(h2.sub(0.5).mul(0.08));
  const tint = mix(vec3(0.95, 0.985, 1.03), vec3(1.04, 1.0, 0.95), h3);

  const fsc = scF.fract();
  const d = min(min(min(fu, float(1).sub(fu)).mul(L), min(fv, float(1).sub(fv)).mul(H)), min(fsc, float(1).sub(fsc)).mul(Ls));
  const aa = fwidth(uv.x).add(fwidth(uv.y));
  const far = smoothstep(0.1, 0.45, aa);
  const near = float(1).sub(far);
  const seamW = h3.mul(0.022).add(0.012);                  // 틈이 넓은 곳 좁은 곳이 섞인다는 뜻
  const seamLine = float(1).sub(smoothstep(seamW, max(aa.mul(0.7), float(0.012)).add(seamW), d));
  const bevel = float(1).sub(smoothstep(0, 0.13, d));

  const gd = groundDist(positionWorld.y);
  const streak = smoothstep(0.52, 0.78, tex.sample(vec2(uv.x.div(5.5), uv.y.div(36))).g);

  let tone = baseC.mul(tint).mul(slabTone);
  tone = tone.mul(mix(float(0.88), float(1.12), A.r)).mul(B.b.sub(0.5).mul(0.38).add(1));
  tone = mix(tone, tone.mul(vec3(0.78, 0.74, 0.68)), smoothstep(0.55, 0.8, A.g).mul(0.35));
  // 판석 한 장이 살짝 기울어 한쪽이 밝고 반대쪽이 어두운 느낌이라는 뜻
  const tilt = fu.sub(0.5).mul(h2.sub(0.5)).add(fv.sub(0.5).mul(h3.sub(0.5))).mul(0.55);
  tone = tone.mul(float(1).add(tilt.mul(near).mul(mix(float(0.7), float(1.2), up))));
  tone = tone.mul(float(1).sub(bevel.mul(0.14).mul(near)));

  // 비 흐른 줄 · 바닥 가까이 가짜 AO · 이끼 · 위쪽 빛바램
  tone = tone.mul(float(1).sub(side.mul(streak).mul(0.17)));
  tone = tone.mul(mix(float(1), mix(float(0.7), float(1.0), smoothstep(0, 0.4, gd)), side));
  const moss = side.mul(float(1).sub(smoothstep(0, 0.75, gd))).mul(smoothstep(0.36, 0.68, A.g.add(B.g.mul(0.35))));
  tone = mix(tone, tone.mul(0.55).add(color(0x4d5a30).mul(0.3)), moss.mul(0.6));
  tone = tone.add(side.mul(smoothstep(0.8, 3.5, gd)).mul(0.022));
  tone = mix(tone, vec3(dot(tone, vec3(0.3, 0.55, 0.15))), 0.4);   // 화강암은 노랗기보다 회색에 가깝다는 뜻

  // 이음매는 어두운 흙색, 군데군데 이끼가 낀다는 뜻
  const seamCol = mix(baseC.mul(0.46), color(0x3f4a2a), smoothstep(0.5, 0.75, A.g).mul(0.5));
  const seamAmt = seamLine.mul(Math.min(seam + 0.2, 0.72));
  tone = mix(tone, seamCol, seamAmt.mul(near));
  tone = tone.mul(float(1).sub(far.mul(0.07)));   // 멀리선 줄을 풀고 평균 어둡기만 남긴다는 뜻

  m.colorNode = tone;
  m.roughnessNode = float(rough).sub(h2.mul(0.1));
  return m;
}

/**
 * 단색 칠. 기둥·벽 같은 데 쓰는 재질인데, 나뭇결 줄·바랜 얼룩·바닥 때·비 흐른 줄을 얹어 평면색을 벗긴다는 뜻.
 * 거의 검은 색은 그대로 둔다 (건물 속 어둠이 뜨면 안 되니까)
 */
export function paint(hex, rough = 0.8, metalness = 0) {
  const base = new THREE.Color(hex);
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness });
  if (base.r + base.g + base.b < 0.16) { m.color = base; return m; }
  const x = positionWorld.x, y = positionWorld.y, z = positionWorld.z;
  const across = x.add(z.mul(1.3));
  const grain = vnoise(vec2(across.mul(5.5), y.mul(0.35)));            // 세로 결이라는 뜻
  const fine = vnoise(vec2(across.mul(24), y.mul(1.6)));
  const patch = vnoise(vec2(x.add(z).mul(0.37), y.mul(0.5)));
  const drip = smoothstep(0.55, 0.8, vnoise(vec2(across.mul(3.1), y.mul(0.09))));
  const gd = groundDist(y);
  // 붉은 칠 같은 진한 색만 나뭇결이 세고, 회벽 같은 연한 색은 결을 죽인다는 뜻
  const wood = Math.min(1, Math.max(0, (Math.max(base.r, base.g, base.b) - Math.min(base.r, base.g, base.b) - 0.15) / 0.3));
  let tone = color(hex).mul(mix(float(0.86), float(1.1), patch)).mul(mix(float(1 - 0.03 - wood * 0.07), float(1.03 + wood * 0.05), grain)).mul(fine.sub(0.5).mul(0.05 + wood * 0.1).add(1));
  const gray = dot(tone, vec3(0.3, 0.55, 0.15));
  tone = mix(tone, vec3(gray), 0.16);                                      // 오래돼 바랜 색이라는 뜻
  tone = mix(tone, tone.mul(vec3(0.72, 0.68, 0.64)), drip.mul(0.5));
  tone = tone.mul(mix(float(0.66), float(1.0), smoothstep(0, 0.45, gd)));                // 바닥 가까이 때 탄 자리
  tone = tone.add(smoothstep(0.6, 2.6, gd).mul(0.02)).mul(1 - wood * 0.1);   // 진한 칠은 오래돼 한 톤 가라앉는다는 뜻
  m.colorNode = tone;
  return m;
}

/**
 * 기와 재질. 암키와 한 장 한 장 톤이 다르고, 수키와 골이 경사 방향으로 흐르며, 가로줄이 겹쳐 보인다는 뜻.
 * 처마 끝 두께 면에는 둥근 막새를 한 줄 박고, 군데군데 이끼가 낀다
 */
export function tileMaterial(textures, { base = 0x34373c, rough = 0.62 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0.02, side: THREE.DoubleSide });
  const tex = texture(textures.noise);
  const alongZ = step(normalLocal.z.abs(), normalLocal.x.abs());
  const across = mix(positionLocal.x, positionLocal.z, alongZ);
  const down = mix(positionLocal.z, positionLocal.x, alongZ);
  const A = tex.sample(positionWorld.xz.div(30));
  const B = tex.sample(vec2(across, down).div(1.1));
  const rim = float(1).sub(smoothstep(0.35, 0.65, normalLocal.y.abs()));

  const cu = across.div(0.2);
  const fu = cu.fract();
  const rv = down.div(0.34);
  const fv = rv.fract();
  const id = vec2(cu.floor(), rv.floor());
  const h = hash21(id), h2 = hash21(id.add(vec2(7.7, 2.3)));
  const pat = float(1).sub(farness(cu, 0.25, 0.6));      // 멀어지면 무늬를 풀어 지글거림을 막는다는 뜻

  // 장마다 3톤, 가끔 새로 얹은 밝은 기와가 섞인다는 뜻
  const tileTone = h.mul(3).floor().div(2).mul(0.3).add(0.8).add(step(0.965, h2).mul(0.55));
  let tone = color(base).mul(mix(float(1), tileTone, pat.mul(0.9).add(0.1))).mul(mix(float(0.84), float(1.14), A.r)).mul(B.b.sub(0.5).mul(0.3).add(1));
  // 수키와는 둥글게 볼록해서 가운데가 밝고 가장자리가 어둡다는 뜻
  const hump = sin(fu.div(0.34).clamp(0, 1).mul(3.14159));
  const onRidge = float(1).sub(smoothstep(0.32, 0.38, fu));
  tone = tone.mul(mix(float(1).sub(pat.mul(0.22)), float(0.9).add(hump.mul(0.5)), onRidge));
  // 기와 한 줄이 아랫줄에 겹치는 가로 그림자선이라는 뜻
  tone = tone.mul(float(1).sub(float(1).sub(smoothstep(0, 0.14, fv)).mul(0.26).mul(pat)));
  tone = tone.mul(float(1).add(smoothstep(0.8, 1.0, fv).mul(0.1).mul(pat)));
  // 이끼·묵은 때: 골(암키와 쪽)에 먼저 낀다는 뜻
  const moss = smoothstep(0.52, 0.74, A.g.add(B.g.mul(0.25))).mul(float(1).sub(onRidge).mul(0.5).add(0.5));
  tone = mix(tone, tone.mul(0.5).add(color(0x4a5232).mul(0.34)), moss.mul(0.55));
  tone = mix(tone, tone.mul(vec3(1.14, 1.15, 1.12)), smoothstep(0.7, 0.85, A.b).mul(0.4));

  // 처마 끝 면: 어두운 바탕에 둥근 막새를 한 줄 박는다는 뜻
  const dx = fu.sub(0.17).mul(0.2);
  const dy = positionLocal.y.add(0.25).div(0.5).fract().sub(0.5).mul(0.5);
  const disc = float(1).sub(smoothstep(0.07, 0.085, dx.mul(dx).add(dy.mul(dy)).sqrt()));
  const eave = mix(color(base).mul(0.62), color(0x84857e).mul(mix(float(0.8), float(1.05), h)), disc);
  m.colorNode = mix(tone, eave, rim);
  m.roughnessNode = mix(float(rough), float(1), rim);                 // 처마 끝 면에 햇빛이 번쩍이지 않게 거칠게 둔다는 뜻
  return m;
}

/**
 * 단청 띠. 칸(6m)마다 가운데에 마름모 꽃, 위아래로 적·청 줄과 흰 점 줄이 반복되는 어두운 띠라는 뜻.
 * 정면은 6m, 측면은 4.2m 칸으로 근정전 칸살이에 맞춘다
 */
export function dancheongBand(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
  const onZ = step(positionLocal.x.abs(), positionLocal.z.abs());    // 정면·뒷면이면 1 (x 로 진행)
  const lane = mix(positionLocal.z, positionLocal.x, onZ);
  const period = mix(float(4.2), float(6), onZ);
  const f = lane.div(period).add(0.5).fract().sub(0.5);               // 칸 가운데가 0 이라는 뜻
  const xm = f.mul(period);
  const ly = positionLocal.y;
  const dy = ly.abs();
  const aa = fwidth(ly).mul(1.2).add(0.002);
  const flat = step(0.7, normalLocal.y.abs());                        // 위·아래 면은 그냥 어둡게

  const green = color(0x2f8a6a), greenHi = color(0x66b896), red = color(0xa8352a), blue = color(0x244c82);
  const white = color(0xd9d4c2), dark = color(0x16302b);

  // 가운데 녹색 바탕: 지그재그 연꽃 잎 줄 + 칸 가운데 마름모
  const zz = tri(xm.mul(2.2));
  const chev = float(1).sub(smoothstep(0.1, 0.16, dy.mul(2.2).sub(zz.mul(0.6)).abs()));
  let col = mix(green, greenHi, chev.mul(0.8));
  const loz = xm.abs().div(0.95).add(dy.div(0.27));
  col = mix(col, red, float(1).sub(smoothstep(0.96, 1.0, loz)));
  col = mix(col, white, float(1).sub(smoothstep(0.58, 0.62, loz)));
  col = mix(col, blue, float(1).sub(smoothstep(0.28, 0.32, loz)));
  // 칸 끝(기둥 위)은 세로 줄무늬 머리초라는 뜻
  const endZone = smoothstep(period.mul(0.5).sub(0.42), period.mul(0.5).sub(0.4), xm.abs()).mul(step(dy, float(0.29)));
  const endCol = mix(mix(red, white, step(0.5, tri(xm.abs().mul(5)))), blue, step(0.78, tri(xm.abs().mul(2.5))));
  col = mix(col, endCol, endZone);
  // 위아래 줄: 흰 선, 붉은 줄(흰 점), 푸른 줄, 바깥 어두운 가장자리
  col = mix(col, white, stripe(dy, 0.3, 0.36, aa));
  const beads = step(0.5, tri(xm.mul(3.4)));
  col = mix(col, mix(red, white, beads.mul(0.9)), stripe(dy, 0.36, 0.54, aa));
  col = mix(col, white, stripe(dy, 0.54, 0.6, aa));
  col = mix(col, mix(blue, green, step(0.5, tri(xm.mul(2)))), step(0.6, dy));
  col = mix(col, dark, smoothstep(0.78, 0.86, dy));

  const wear = vnoise(vec2(positionWorld.x.add(positionWorld.z).mul(0.8), positionWorld.y.mul(2.2)));
  col = col.mul(mix(float(0.74), float(1.08), wear));
  const gray = dot(col, vec3(0.3, 0.55, 0.15));
  col = mix(col, vec3(gray), 0.14);
  m.colorNode = mix(col, dark.mul(0.9), flat).mul(0.9);
  return m;
}

/**
 * 꽃살창. 문짝 한 짝(1.3m)마다 초록 테두리, 위쪽은 마름모 살, 아래쪽은 막힌 판자라는 뜻.
 * 칸 가운데를 기준으로 짝 나누는 선이 나온다
 */
export function latticePanel(hex = 0x2d7d63) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 });
  const onX = step(normalLocal.x.abs(), normalLocal.z.abs());          // 정면·뒷면이면 1 (x 로 진행)
  const lane = mix(positionLocal.z, positionLocal.x, onX);
  const ly = positionLocal.y;
  const leafW = 1.3;
  const fl = lane.div(leafW).fract();                                  // 짝 안의 가로 위치 0~1
  const edgeD = min(fl, float(1).sub(fl)).mul(leafW);                  // 짝 가장자리까지 거리(m)
  const aa = fwidth(lane).add(fwidth(ly)).mul(0.8).add(0.003);
  const far = smoothstep(0.09, 0.22, aa);

  // 빗살: 45도 두 방향 살이 만나는 마름모 격자라는 뜻
  const sp = 0.17;
  const a = lane.add(ly).div(sp), b = lane.sub(ly).div(sp);
  const ta = a.fract().sub(0.5).abs(), tb = b.fract().sub(0.5).abs();
  const w = aa.div(sp);
  const lineA = smoothstep(float(0.38).sub(w), float(0.38).add(w), ta);
  const lineB = smoothstep(float(0.38).sub(w), float(0.38).add(w), tb);
  const lat = max(lineA, lineB).mul(float(1).sub(far)).add(far.mul(0.55));
  const knot = lineA.mul(lineB);                                       // 살이 만나는 점은 살짝 더 밝다는 뜻

  const frame = float(1).sub(smoothstep(0.1, aa.mul(0.7).add(0.104), edgeD));
  const lowPlank = step(ly, float(-1.35));
  const railMid = stripe(ly, -1.42, -1.3, aa);                         // 판자와 살 사이 가로대

  const bg = color(0x14352b), g = color(hex);
  const wearV = vnoise(vec2(lane.mul(3.3), ly.mul(0.6)));
  const leafTone = mix(float(0.8), float(1.1), hash11(lane.div(leafW).floor().add(5.5)));
  let col = mix(bg, g.mul(mix(float(0.86), float(1.1), wearV)), lat);
  col = col.add(knot.mul(0.07));
  col = mix(col, g.mul(0.82), lowPlank);                               // 아래 판자
  col = mix(col, g.mul(0.65), max(frame, railMid));
  col = col.mul(leafTone);
  m.colorNode = col;
  return m;
}

/**
 * 처마 밑 서까래. 둥근 서까래가 처마 끝 쪽으로 나란히 뻗고, 사이는 어두운 틈이라는 뜻.
 * 서까래마다 녹색·적색 톤이 번갈아 나온다 (모서리는 사선으로 반쯤 나눠 근사)
 */
export function rafterUnderside() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const nearSide = step(positionLocal.z.abs(), positionLocal.x.abs().mul(0.75));
  const lane = mix(positionLocal.x, positionLocal.z, nearSide).mul(2.4);
  const f = lane.fract();
  const id = lane.floor();
  const body = smoothstep(0.1, 0.22, f).mul(float(1).sub(smoothstep(0.78, 0.9, f)));
  const round = sin(f.clamp(0, 1).mul(3.14159));                      // 둥근 단면이라 가운데가 밝다는 뜻
  const far = farness(lane, 0.3, 0.7);
  const h = hash11(id.add(2.2));
  const rafterCol = mix(mix(color(0x23463d), color(0x2c5a4c), step(0.5, h)), color(0x7d3329), step(0.82, h));
  let col = mix(color(0x0e1112), rafterCol.mul(round.mul(0.45).add(0.65)), body.mul(float(1).sub(far)).add(far.mul(0.45)));
  col = col.mul(mix(float(0.7), float(1.1), vnoise(positionWorld.xz.mul(0.7))));
  m.colorNode = col.mul(0.8);
  return m;
}

/**
 * 팔작지붕 비슷한 모양을 높이장으로 만든다는 뜻. 처마는 완만하게, 용마루 쪽은 가파르게(오목),
 * 모서리 처마는 위로 치켜올린다(앙곡).
 * 반환: 윗면·밑면·처마 두께 면 세 덩어리
 */
export function roofGeometry({ hx, hz, rise, gx = 1.9, curve = 1.45, lift = 1.3, thickness = 0.5, nx = 96, nz = 56 }) {
  const cornerLift = (x, z, dz, dxs) => {
    const cx = clamp((abs(x) / hx - 0.6) / 0.4, 0, 1);
    const cz = clamp((abs(z) / hz - 0.62) / 0.38, 0, 1);
    const nearFront = 1 - clamp(dz / 0.35, 0, 1);
    const nearSide = 1 - clamp(dxs / 0.35, 0, 1);
    return lift * Math.min(1, nearFront * cx * cx + nearSide * cz * cz);
  };
  const frame = (x, z) => {
    const dz = (hz - abs(z)) / hz;
    const dxs = ((hx - abs(x)) / hz) * gx;
    return { dz, dxs, t: clamp(Math.min(dz, dxs), 0, 1) };
  };
  const topAt = (x, z) => {
    const f = frame(x, z);
    return rise * Math.pow(f.t, curve) + cornerLift(x, z, f.dz, f.dxs);
  };
  const underAt = (x, z) => {
    const f = frame(x, z);
    return -thickness + cornerLift(x, z, f.dz, f.dxs) * 0.9;
  };

  const grid = (heightAt, flip) => {
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
    let k = 0;
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = -hx + (2 * hx * i) / nx, z = -hz + (2 * hz * j) / nz;
        pos[k++] = x; pos[k++] = heightAt(x, z); pos[k++] = z;
      }
    }
    const idx = [];
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  // 둘레를 한 바퀴 돌면서 윗면과 밑면을 이어 처마 두께 면을 만든다는 뜻
  const ring = [];
  for (let i = 0; i < nx; i++) ring.push([-hx + (2 * hx * i) / nx, -hz]);
  for (let j = 0; j < nz; j++) ring.push([hx, -hz + (2 * hz * j) / nz]);
  for (let i = nx; i > 0; i--) ring.push([-hx + (2 * hx * i) / nx, hz]);
  for (let j = nz; j > 0; j--) ring.push([-hx, -hz + (2 * hz * j) / nz]);
  const rimPos = [], rimIdx = [];
  ring.forEach(([x, z]) => {
    rimPos.push(x, topAt(x, z), z, x, underAt(x, z), z);
  });
  for (let i = 0; i < ring.length; i++) {
    const a = i * 2, b = ((i + 1) % ring.length) * 2;
    // 바깥을 보는 방향으로 감아야 컬링돼도 처마 두께 면이 보인다는 뜻 (예전엔 안쪽을 봐서 구멍이었다)
    rimIdx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const rim = new THREE.BufferGeometry();
  rim.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3));
  rim.setIndex(rimIdx);
  rim.computeVertexNormals();

  return { top: grid(topAt, false), under: grid(underAt, true), rim, topAt };
}

/** 그림자를 드리우고 받는 메시를 만드는 도우미라는 뜻 */
export function mesh(geometry, material, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.castShadow = cast;
  m.receiveShadow = receive;
  return m;
}

export function box(w, h, d, material, x = 0, y = 0, z = 0, opts) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), material, opts);
  m.position.set(x, y + h / 2, z);   // y 는 바닥 기준이라는 뜻
  return m;
}

/** 장면에서 뺄 때 지오메트리와 재질을 비워 메모리를 돌려준다는 뜻 */
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose?.();
    const mat = o.material;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose?.()); else mat?.dispose?.();
  });
}

/** 소리 없이 멀리 서 있는 산. 낮은 곳은 숲 초록, 높은 곳은 바위 빛으로 칠한다는 뜻 */
export function mountain({ x, z, w, d, h, seed, textures, rock = false }) {
  const nx = 120, nz = 70;
  const { fbm, ridged } = createNoise(seed);
  const pos = new Float32Array((nx + 1) * (nz + 1) * 3);
  const col = new Float32Array((nx + 1) * (nz + 1) * 3);
  const idx = [];
  const forest = new THREE.Color(0x3f5236), stoneC = new THREE.Color(rock ? 0x8e897e : 0x6f6a5e), tmp = new THREE.Color();
  let k = 0;
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const u = i / nx - 0.5, v = j / nz;
      const shape = Math.max(0, 1 - Math.pow(Math.abs(u) * 2, 1.7)) * Math.pow(Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.5), 1.4) * (1 - 0.5 * v);
      // 큰 덩어리(fbm)에 뾰족한 능선(ridged)을 섞어 한국 산 같은 암릉을 낸다는 뜻
      const n = Math.min(1.1, Math.max(0.35, 0.75 + 0.9 * fbm(u * 3.2 + 10, v * 2.6)));
      const crag = ridged(u * 7, v * 5 + 4);
      const y = h * shape * n * (0.72 + 0.42 * crag);
      pos[k] = u * w; pos[k + 1] = y; pos[k + 2] = -v * d + d / 2;
      const rockMix = Math.min(1, Math.max(0, (y / h - (rock ? 0.18 : 0.45)) / 0.3));
      tmp.copy(forest).lerp(stoneC, rockMix);
      col[k] = tmp.r; col[k + 1] = tmp.g; col[k + 2] = tmp.b;
      k += 3;
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d2 = c + 1;
      idx.push(a, b, c, b, d2, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  const m = mesh(geo, mat, { cast: false });
  m.position.set(x, -2, z);
  return m;
}
