// 한옥·성곽·돌 같은 건축물에 같이 쓰는 재질과 지오메트리 도구 모음
import * as THREE from 'three/webgpu';
import {
  color, float, vec2, vec3, mix, min, max, step, sin, dot, smoothstep, fwidth, length, texture,
  positionWorld, positionLocal, normalLocal, normalWorld, atan, cos, vertexColor, cameraPosition,
  uv as meshUV, normalMap,
} from 'three/tsl';
import {
  planarUV, hash11, hash21, vnoise, tri, groundDist, farness, stripe, bayLane, diamondBars, woodPaintNode, bumpNormal,
} from './shaders.js';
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
  const wu = uv.x.add(A.g.sub(0.5).mul(len * 0.2).mul(up));          // 벽면은 이음새가 곧게 서야 해서 바닥 면만 흔든다는 뜻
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
  // 8m 부터 줄눈 폭과 모서리 어둡기를 줄여 40m 밖에서는 평균색에 가깝게 한다는 뜻 (거리별 선명도 차)
  const camDist = length(positionWorld.sub(cameraPosition));
  const distK = float(1).sub(smoothstep(8, 40, camDist).mul(0.9));
  const seamW = h3.mul(0.022).add(0.012);                  // 틈이 넓은 곳 좁은 곳이 섞인다는 뜻
  const seamLine = float(1).sub(smoothstep(seamW, max(aa.mul(0.7), float(0.012)).add(seamW), d));
  const bevel = float(1).sub(smoothstep(0, 0.13, d));

  const gd = groundDist(positionWorld.y);
  const streak = smoothstep(0.52, 0.78, tex.sample(vec2(uv.x.div(5.5), uv.y.div(36))).g);

  let tone = baseC.mul(tint).mul(slabTone);
  const grainFade = float(1).sub(smoothstep(30, 90, length(positionWorld.sub(cameraPosition))));   // 멀리서 알갱이가 반짝이지 않게 푼다는 뜻
  tone = tone.mul(mix(float(0.88), float(1.12), A.r)).mul(B.b.sub(0.5).mul(0.38).mul(grainFade).add(1));
  tone = mix(tone, tone.mul(vec3(0.78, 0.74, 0.68)), smoothstep(0.55, 0.8, A.g).mul(0.35));
  // 판석 한 장이 살짝 기울어 한쪽이 밝고 반대쪽이 어두운 느낌이라는 뜻
  const tilt = fu.sub(0.5).mul(h2.sub(0.5)).add(fv.sub(0.5).mul(h3.sub(0.5))).mul(0.55);
  tone = tone.mul(float(1).add(tilt.mul(near).mul(mix(float(0.7), float(1.2), up))));
  tone = tone.mul(float(1).sub(bevel.mul(0.14).mul(near).mul(distK)));

  // 화강암 알갱이: 장석은 분홍빛, 흑운모는 까만 점으로 군데군데 박힌다는 뜻
  tone = tone.mul(mix(vec3(1.0, 0.97, 0.96), vec3(1.03, 1.0, 0.97), B.g));
  tone = tone.mul(float(1).sub(smoothstep(0.64, 0.74, B.b).mul(0.12)));
  // 풍화 변색: 검은 때(약 20%)와 철분 갈색(약 11%) 얼룩이 큰 덩어리로 앉는다는 뜻 (조사 수치)
  tone = mix(tone, tone.mul(vec3(0.68, 0.66, 0.64)), smoothstep(0.58, 0.78, A.r).mul(0.5));
  tone = mix(tone, tone.mul(vec3(1.0, 0.82, 0.66)), smoothstep(0.7, 0.86, A.g.mul(0.6).add(B.g.mul(0.4))).mul(0.4));

  // 비 흐른 줄 · 바닥 가까이 가짜 AO · 이끼 · 위쪽 빛바램
  tone = tone.mul(float(1).sub(side.mul(streak).mul(0.17)));
  tone = tone.mul(mix(float(1), mix(float(0.7), float(1.0), smoothstep(0, 0.4, gd)), side));
  const moss = side.mul(float(1).sub(smoothstep(0, 0.75, gd))).mul(smoothstep(0.36, 0.68, A.g.add(B.g.mul(0.35))));
  tone = mix(tone, tone.mul(0.55).add(color(0x4d5a30).mul(0.3)), moss.mul(0.6));
  tone = tone.add(side.mul(smoothstep(0.8, 3.5, gd)).mul(0.022));
  tone = mix(tone, vec3(dot(tone, vec3(0.3, 0.55, 0.15))), 0.5);   // 화강암은 노랗기보다 회색에 가깝다는 뜻 (노을에 분홍으로 덜 쏠리게 0.4 에서 올렸다)

  // 이음매는 어두운 흙색, 군데군데 이끼가 낀다는 뜻
  // 가까이서는 이음새 틈에 이끼·풀색이 짙게 차고, 28m 밖에서는 사라진다는 뜻 (근경 요청)
  const mossNear = float(1).sub(smoothstep(6, 28, camDist)).mul(up);
  const seamCol = mix(mix(baseC.mul(0.46), color(0x3f4a2a), smoothstep(0.5, 0.75, A.g).mul(0.5)), color(0x4d5a30), mossNear.mul(mix(float(0.45), float(0.9), A.g)));
  const seamAmt = seamLine.mul(Math.min(seam + 0.2, 0.72));
  tone = mix(tone, seamCol, seamAmt.mul(near).mul(distK));
  tone = tone.mul(float(1).sub(far.mul(0.07)));   // 멀리선 줄을 풀고 평균 어둡기만 남긴다는 뜻

  m.colorNode = tone;
  m.roughnessNode = float(rough).sub(h2.mul(0.1));
  // 판석마다 높이가 조금씩 다르고 한쪽으로 기울며, 이음새는 움푹 들어간다는 뜻 (멀면 요철을 푼다)
  const slope = fu.sub(0.5).mul(L).mul(h2.sub(0.5)).add(fv.sub(0.5).mul(H).mul(h3.sub(0.5))).mul(0.03);   // 판석 한 장이 약 1도 안쪽으로 기울어 빛을 달리 받는다는 뜻
  const relief = h2.sub(0.5).mul(0.03).mul(up).add(slope.mul(mix(float(0.5), float(1), up))).sub(seamLine.mul(0.03)).add(B.b.sub(0.5).mul(0.003).mul(grainFade));
  m.normalNode = bumpNormal(relief.mul(near));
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
  // 수키와는 볼록, 암키와 끝은 아랫줄 위에 살짝 얹힌다는 뜻 (골이 가까울 때만)
  const tileRelief = hump.mul(onRidge).mul(0.03).add(smoothstep(0.7, 1.0, fv).mul(0.02)).mul(pat).mul(float(1).sub(rim));
  m.normalNode = bumpNormal(tileRelief);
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
  // 흰 줄·붉은 점 줄·마름모 꽃이 칠 두께만큼 도드라진다는 뜻
  const farB = float(1).sub(smoothstep(0.08, 0.3, fwidth(ly)));
  m.normalNode = bumpNormal(beads.mul(0.002).add(float(1).sub(smoothstep(0.96, 1.0, loz)).mul(0.003)).add(chev.mul(0.0012)).mul(float(1).sub(flat)).mul(farB));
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
  m.normalNode = bumpNormal(lat.mul(0.012).add(max(frame, railMid).mul(0.006)));   // 살이 바탕 위로 솟는다는 뜻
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
  m.normalNode = bumpNormal(body.mul(round).mul(0.04).mul(float(1).sub(far)));   // 둥근 서까래가 불룩하다는 뜻
  return m;
}

// ===================== 2차: 부재마다 실제 재료에 맞춘 재질 =====================
// 근거는 build-log/research/01-materials.md. '추정'이라고 적은 색은 안료 이름에서 짐작한 값이라는 뜻

/** 담홍 화강암 세 톤 (석조물 87.4%가 담홍색 화강암이라는 조사 기준, 색값은 추정) */
export const GRANITE = { light: 0xb9aa98, mid: 0xa89c8e, dark: 0x8c8378 };

/**
 * 기둥 재질. 붉은 주칠 아래로 세로 연륜·옹이·마른 갈라짐이 비치고, 위쪽은 바래고 밑동은 때가 탄다는 뜻.
 * 수종은 전나무·소나무가 섞여서 한 가지로 단정하지 않는다 (그래서 기둥마다 결이 다르게 흘러간다).
 * 주색 0x9b3f2c 는 석간주 기준 추정값. 둥근 기둥 법선으로 둘레 각도를 구해서 결이 정확히 세로로 선다
 */
export function woodColumn(textures, { hex = 0x9b3f2c, rough = 0.7, floors } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const theta = atan(normalLocal.z, normalLocal.x);
  const across = theta.mul(0.4);                                            // 둘레를 따라간 길이(m) 정도
  // 기둥 중심은 표면 위치에서 반지름만큼 되돌아간 곳. 연속 노이즈로 기둥마다 시작점을 달리한다는 뜻
  const cx = positionLocal.x.sub(normalLocal.x.mul(0.37)), cz = positionLocal.z.sub(normalLocal.z.mul(0.37));
  const off = vnoise(vec2(cx, cz).mul(3.7)).mul(57);
  const y = positionWorld.y;
  const { tone: wood, ringLine, height } = woodPaintNode(across, y, off, hex);
  const gd = groundDist(y, floors);
  let tone = wood;
  tone = tone.mul(mix(float(0.8), float(1), smoothstep(0, 0.9, gd)));             // 밑동 때
  tone = mix(tone, tone.mul(vec3(1.12, 1.05, 1.0)).add(0.015), smoothstep(1.2, 4.2, gd).mul(0.35));   // 위쪽 빛바램
  const gray = dot(tone, vec3(0.3, 0.55, 0.15));
  tone = mix(tone, vec3(gray), 0.1);
  m.colorNode = tone;
  m.roughnessNode = float(rough).add(ringLine.mul(0.06));
  m.normalNode = bumpNormal(height);                                        // 결·갈라짐이 아주 얕게 파인다는 뜻
  return m;
}

/**
 * 기둥 재질(텍스처판). 구워 둔 주칠 나무 그림(assets/textures/wood)을 기둥 uv 로 입힌다는 뜻.
 * u 는 둘레, v 는 높이라서 옹이·갈라짐이 기둥마다 정해진 자리에 앉는다. 밑동 때와 위쪽 빛바램도 그림에 구워져 있다.
 * 지오메트리 uv 를 그대로 쓰는 재질이라고 Batch 에 알려 둔다 (userData.uvMode)
 */
export function woodColumnTextured(textures, { rough = 1, normalScale = 1, tone = [1, 1, 1] } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const A = textures.assets.column;
  const uvn = meshUV();
  m.colorNode = texture(A.albedo, uvn).rgb.mul(vec3(...tone));
  m.roughnessNode = texture(A.roughness, uvn).g;
  m.normalNode = normalMap(texture(A.normal, uvn), vec2(normalScale));
  m.aoNode = texture(A.ao, uvn).r;
  m.userData.uvMode = 'own';
  return m;
}

// ===================== 텍스처판 돌·회벽 (구워 둔 그림을 uv 로 입힌다는 뜻) =====================
const LUMA = vec3(0.3, 0.55, 0.15);
const grayMix = (c, k) => mix(c, vec3(dot(c, LUMA)), k);
// 마당 박석은 월드 8m 한 장이라는 뜻. 마당 평면 uv 와 근경 판석이 같은 자리를 같은 그림으로 읽게 하려고 한곳에 둔다
const yardUV = () => vec2(positionWorld.x.div(8), positionWorld.z.div(-8));

/**
 * 마당 박석 그림을 두 번 읽어 8m 반복을 깬다는 뜻. 한 번은 그대로, 한 번은 0.8배로 줄여 옮겨 읽고,
 * 큰 얼룩 노이즈(약 30m 덩어리)의 경계에서 갈라 쓴다. 두 번째 읽기는 회전하지 않아 법선 방향이 어긋나지 않는다
 */
function yardReader(textures, q) {
  const mask = smoothstep(0.42, 0.58, texture(textures.noise).sample(positionWorld.xz.div(128)).r);
  const q2 = q.mul(0.8).add(vec2(0.31, 0.57));
  return (tex) => mix(texture(tex, q), texture(tex, q2), mask);
}

/** 마당 박석 색. 큰 얼룩으로 밝기를 흔들고 채도를 조금 뺀다는 뜻 */
function bakseokAlbedo(textures, uvn) {
  const A = texture(textures.noise).sample(positionWorld.xz.div(64));
  const c = yardReader(textures, uvn)(textures.assets.bakseok.albedo).rgb.mul(mix(float(0.9), float(1.08), A.r));
  return grayMix(c, 0.18);
}

/**
 * 마당 박석 한 면의 색·거칠기·법선·AO 를 읽는다는 뜻. 줄눈과 돌 색은 128px/m 그림에서, 2m 안쪽에서는 돌 한 장 그림(853px/m)의
 * 가운데 알갱이를 거울로 이어 한 번 더 겹친다(근경 디테일). q 는 마당 uv(8m 한 장), 미터 좌표는 q×8 이라는 뜻
 */
function yardSurface(textures, q, normalScale) {
  const Y = textures.assets.bakseok, T = textures.assets.bakseokSlab;
  const read = yardReader(textures, q);
  const near = float(1).sub(smoothstep(14, 40, length(positionWorld.sub(cameraPosition))));
  const mir = (x) => float(1).sub(x.mul(0.5).fract().mul(2).sub(1).abs());   // 2m 주기로 오가는 거울 반복이라는 뜻
  const qm = q.mul(8);
  const uvc = vec2(mir(qm.x), mir(qm.y)).mul(0.8).add(0.1);
  const grain = texture(T.albedo, uvc).rgb.sub(texture(T.albedo, uvc).level(float(6)).rgb);   // 큰 얼룩을 뺀 잔 알갱이만
  const nb = read(Y.normal).rgb.mul(2).sub(1), nd = texture(T.normal, uvc).rgb.mul(2).sub(1);
  const enc = vec3(nb.xy.add(nd.xy.mul(near.mul(0.7))), nb.z).normalize().mul(0.5).add(0.5);
  return {
    color: bakseokAlbedo(textures, q).add(grain.mul(near).mul(0.8)),
    rough: read(Y.roughness).g,
    normal: normalMap(enc, vec2(normalScale)),
    ao: read(Y.ao).r,
  };
}

/**
 * 조정 마당 박석(텍스처판). 지오메트리 uv 가 월드 (x/8, -z/8) 라는 약속으로 만든 평면에 쓴다는 뜻.
 * 근경 돌 상자(pave)를 걷어낸 뒤로 18~36m 근경까지 이 평면 하나가 맡는다
 */
export function bakseokYardMaterial(textures, { normalScale = 1 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const f = yardSurface(textures, meshUV(), normalScale);
  m.colorNode = f.color; m.roughnessNode = f.rough; m.normalNode = f.normal; m.aoNode = f.ao;
  m.userData.uvMode = 'own';
  return m;
}

/**
 * 어도 돌(텍스처판). 마당 박석 그림을 미터 uv(/8)로 읽어 같은 줄눈 계열로 맞춘다는 뜻 (옛 절차 재질은 사각 깍두기로 보였다).
 * uv 는 Batch 가 써 준다(userData.uvMode)
 */
export function bakseokBlockMaterial(textures, { tint = [1, 1, 1], normalScale = 1 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const f = yardSurface(textures, meshUV(), normalScale);
  m.colorNode = f.color.mul(vec3(...tint)); m.roughnessNode = f.rough; m.normalNode = f.normal; m.aoNode = f.ao;
  m.userData.uvMode = 'metric';
  m.userData.uvScale = 1 / 8;
  return m;
}

/**
 * 근경 박석 한 장(텍스처판). 돌 하나가 그림 한 장(uv 0~1)이라는 뜻.
 * 멀어질수록 마당 박석과 같은 색으로 풀려서(18~36m) 판석 구역이 사각 패치로 안 보이게 한다
 */
export function bakseokSlabMaterial(textures, { normalScale = 1 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const S = textures.assets.bakseokSlab, Y = textures.assets.bakseok;
  const q = meshUV();
  const k = smoothstep(18, 36, length(positionWorld.sub(cameraPosition)));
  const tile = grayMix(texture(S.albedo, q).rgb, 0.18);
  m.colorNode = mix(tile, bakseokAlbedo(textures, yardUV()), k);
  m.roughnessNode = mix(texture(S.roughness, q).g, yardReader(textures, yardUV())(Y.roughness).g, k);
  m.normalNode = normalMap(texture(S.normal, q), vec2(normalScale).mul(float(1).sub(k)));
  m.aoNode = mix(texture(S.ao, q).r, float(1), k);
  m.userData.uvMode = 'own';
  return m;
}

/**
 * 월대·계단·난간 돌(텍스처판). 돌 한 장 그림의 가운데 부분만 거울로 이어 붙여 줄눈 없는 화강암 면을 낸다는 뜻.
 * uv 는 Batch 가 미터로 써 주고(userData.uvMode), tint 로 담홍·회색 톤을 나눈다
 */
export function graniteTextured(textures, { tint = [1, 1, 1], normalScale = 0.4 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const T = textures.assets.bakseokSlab;
  const q = meshUV();
  const mir = (x) => float(1).sub(x.mul(0.5).fract().mul(2).sub(1).abs());   // 2m 주기로 오가는 거울 반복이라는 뜻
  const c = mir(q.x).mul(0.8).add(0.1), d = mir(q.y).mul(0.8).add(0.1);
  const uvc = vec2(c, d);
  const A = texture(textures.noise).sample(positionWorld.xz.add(positionWorld.y.mul(0.7)).div(32));
  const gd = groundDist(positionWorld.y);
  const side = float(1).sub(step(0.6, normalWorld.y.abs()));
  // 큰 얼룩은 거울로 이으면 나비 무늬 격자가 되니 그림에서 빼고(아주 흐린 밉 단계를 뺀다), 잔 알갱이만 남긴 뒤
  // 월드 노이즈로 얼룩을 다시 얹는다는 뜻 (얼룩이 반복되지 않는다)
  const grain = texture(T.albedo, uvc).rgb.sub(texture(T.albedo, uvc).level(float(6)).rgb).mul(0.9).add(vec3(0.562, 0.527, 0.478));
  const stain = smoothstep(0.58, 0.8, texture(textures.noise).sample(positionWorld.xz.add(positionWorld.y.mul(1.3)).div(8)).g);
  // 노을에 분홍으로 쏠리지 않게 채도를 더 빼고 붉은 성분을 조금 눌렀다는 뜻
  let tone = grayMix(grain, 0.5).mul(vec3(0.93, 1.0, 1.04)).mul(vec3(...tint)).mul(float(1).sub(stain.mul(0.16))).mul(mix(float(0.88), float(1.06), A.g));
  tone = tone.mul(mix(float(1), mix(float(0.7), float(1), smoothstep(0, 0.4, gd)), side));   // 바닥 가까운 옆면은 때가 탄다는 뜻
  m.colorNode = tone;
  m.roughnessNode = texture(T.roughness, uvc).g;
  m.normalNode = normalMap(texture(T.normal, uvc), vec2(normalScale));
  m.aoNode = texture(T.ao, uvc).r;
  m.userData.uvMode = 'metric';
  m.userData.uvScale = 1;
  return m;
}

/**
 * 회벽(텍스처판). 2m 한 장 그림을 면을 따라 이어 붙이고, 밑동 흙탕만 재질에서 높이로 얹는다는 뜻.
 * uv 는 Batch 가 미터/2 로 써 준다
 */
export function plasterWallTextured(textures, { tint = [1, 1, 1], normalScale = 1 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const P = textures.assets.plaster;
  const q = meshUV();
  // 같은 그림을 크기·위치를 달리해 한 번 더 읽고 큰 얼룩 노이즈로 섞어서 2m 격자 반복을 깬다는 뜻 (칸 경계가 안 생긴다)
  const q2 = q.mul(0.61).add(vec2(0.37, 0.71));
  const mask = smoothstep(0.35, 0.65, texture(textures.noise).sample(vec2(positionWorld.x.add(positionWorld.z), positionWorld.y).div(4)).g);
  const read = (tex) => mix(texture(tex, q), texture(tex, q2), mask);
  const gd = groundDist(positionWorld.y);
  const side = float(1).sub(step(0.6, normalWorld.y.abs()));
  let tone = read(P.albedo).rgb.mul(vec3(0.97, 1.0, 1.02)).mul(vec3(...tint));   // 노을에 분홍으로 쏠리지 않게 붉은 성분을 조금 눌렀다는 뜻
  tone = mix(tone, tone.mul(vec3(0.62, 0.56, 0.46)), float(1).sub(smoothstep(0, 0.6, gd)).mul(side).mul(0.7));   // 밑동 흙탕
  m.colorNode = tone;
  m.roughnessNode = read(P.roughness).g;
  m.normalNode = normalMap(read(P.normal), vec2(normalScale));
  m.aoNode = read(P.ao).r;
  m.userData.uvMode = 'metric';
  m.userData.uvScale = 0.5;
  return m;
}

/**
 * 가로 부재(평방·하방·인방·문틀·도리)용 붉은 나무 재질. 결이 부재 길이 방향으로 흐른다는 뜻.
 * 면 법선이 x 쪽이면 z 를, z 쪽이면 x 를 길이 방향으로 잡는다
 */
export function woodBeam(textures, { hex = 0x72392f, rough = 0.72, floors } = {}) {   // 기본 hex 는 기둥 텍스처 평균 sRGB(110,56,46)에 맞춘 값이라는 뜻
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const top = step(0.7, normalLocal.y.abs());
  const alongV = mix(positionLocal.x, positionLocal.z, step(normalLocal.z.abs(), normalLocal.x.abs()));
  const along = mix(alongV, positionLocal.x, top);
  const across = mix(positionLocal.y, positionLocal.z, top);
  const off = vnoise(vec2(positionLocal.x, positionLocal.z).mul(0.21)).mul(57);
  const { tone: wood, ringLine, height } = woodPaintNode(across.mul(1.6), along.mul(1), off, hex);
  const gd = groundDist(positionWorld.y, floors);
  let tone = wood.mul(mix(float(0.82), float(1), smoothstep(0, 0.6, gd)));
  const gray = dot(tone, vec3(0.3, 0.55, 0.15));
  tone = mix(tone, vec3(gray), 0.1);
  m.colorNode = tone;
  m.roughnessNode = float(rough).add(ringLine.mul(0.05));
  m.normalNode = bumpNormal(height);
  return m;
}

/**
 * 창방·평방 모로단청. 기둥 쪽 양끝에 연꽃 머리초(꽃잎 바림 + 반원 고리 + 흰 긋기), 가운데에는 마름모 꽃과 긋기 줄이라는 뜻.
 * colX·colZ 는 그 층 기둥 줄 좌표(건물 로컬), y0·h 는 부재 아랫면 높이와 두께.
 * kind 가 changbang 이면 뇌록 계열 녹색 바탕, pyeongbang 이면 청록 바탕에 줄무늬만. 금모로는 근거가 없어서 쓰지 않는다.
 * 칠이 올라온 가장자리(흰 긋기)는 법선 요철로 살짝 도드라진다
 */
export function dancheongMoro(textures, { colX, colZ, y0, h, kind = 'changbang', head = 1.15 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.68, metalness: 0 });
  const { lane, left, right } = bayLane(colX, colZ);
  const dc = min(lane.sub(left), right.sub(lane));                          // 가까운 기둥까지 거리
  const mid = lane.sub(left.add(right).mul(0.5));                           // 칸 가운데에서 떨어진 거리
  const yc = positionLocal.y.sub(y0).div(h).sub(0.5).mul(2);                // 부재 높이 -1~1
  const ym = yc.mul(h * 0.5);                                               // 높이 방향 미터
  const aa = fwidth(lane).mul(1.5).add(0.003);
  const far = smoothstep(0.08, 0.3, fwidth(lane));
  const near = float(1).sub(far);
  const field = kind === 'changbang' ? color(0x6a9a7a) : color(0x4f7f84);
  const red = color(0xa8362a), blue = color(0x244c82), yellow = color(0xd8b04a), white = color(0xe8e2d0), ink = color(0x2f3a35);
  const pink = color(0xe0a090), skyBlue = color(0x7396c4), cream = color(0xf0d890), paleGreen = color(0xa4d0b4);
  const hasHead = kind === 'changbang' ? 1 : 0;                              // 평방은 머리초 없이 줄무늬만이라는 뜻
  const R = 0.5 * h * 0.92;                                                  // 연꽃 반지름 (부재 높이에 맞춘다는 뜻)

  // 연꽃: 기둥선을 중심으로 꽃잎이 부채처럼 퍼진다. 꽃잎 바깥은 붉고 안쪽으로 갈수록 흰 바림이라는 뜻
  const ang = atan(ym, dc.add(0.0001));
  const rad = length(vec2(dc, ym));
  const petal = float(0.62).add(cos(ang.mul(8)).abs().mul(0.38));           // 꽃잎 8장의 윤곽
  const inFlower = float(1).sub(smoothstep(0.0, 0.012, rad.sub(petal.mul(R))));
  const gradient = smoothstep(0.1, 0.95, rad.div(petal.mul(R)));            // 0 안쪽 · 1 가장자리
  let flower = mix(white, red, gradient);
  flower = mix(flower, yellow, float(1).sub(smoothstep(0.1, 0.16, rad.div(R))));      // 꽃술
  const petalEdge = float(1).sub(smoothstep(0.0, 0.02, petal.mul(R).sub(rad).abs()));   // 꽃잎 둘레 긋기

  // 반원 고리: 꽃 바깥으로 청·백·황·녹 고리가 퍼진다. 고리마다 짙은색에서 연한색으로 바림이라는 뜻
  const dd = dc.add(yc.mul(yc).mul(0.18));
  const ringW = (head - R) / 5;
  const kk = dd.sub(R + 0.03).div(ringW);
  const ki = kk.floor(), kf = kk.fract();
  const deep = [blue, red, yellow, blue, red], light = [skyBlue, pink, cream, skyBlue, pink];
  let ring = field;
  deep.forEach((c, i) => {
    const sel = step(float(i), ki).mul(float(1).sub(step(float(i + 1), ki)));
    ring = mix(ring, mix(c, light[i], smoothstep(0.1, 0.9, kf)), sel);
  });
  const ringEdge = float(1).sub(smoothstep(0.012, 0.03, min(kf, float(1).sub(kf)).mul(ringW)));   // 고리 사이 흰 긋기
  ring = mix(ring, white, ringEdge.mul(step(0.0, kk)).mul(float(1).sub(step(5.0, kk))));
  const inHead = step(R + 0.03, dd).mul(float(1).sub(step(float(head), dd)));

  let col = field;
  col = mix(col, ring, inHead.mul(hasHead));
  col = mix(col, flower, inFlower.mul(hasHead));
  col = mix(col, white, petalEdge.mul(inFlower).mul(0.75).mul(hasHead));

  // 칸 가운데: 마름모 꽃(적·백·청 바림)과 양쪽 긋기 줄
  const outsideHead = hasHead ? step(float(head), dd) : float(1);
  const dia = mid.abs().div(0.42).add(ym.abs().div(R * 0.95));
  let center = mix(blue, skyBlue, smoothstep(0.0, 0.5, dia));
  center = mix(center, white, step(0.52, dia).mul(float(1).sub(step(0.62, dia))));
  center = mix(center, red, step(0.62, dia));
  col = mix(col, center, float(1).sub(smoothstep(0.96, 1.0, dia)).mul(outsideHead));
  const l1 = float(1).sub(smoothstep(0.05, 0.1, yc.abs().sub(0.66).abs()));
  const l2 = float(1).sub(smoothstep(0.03, 0.08, yc.abs().sub(0.84).abs()));
  const lineMask = outsideHead.mul(smoothstep(0.96, 1.04, dia));
  col = mix(col, white, l1.mul(lineMask).mul(0.9));
  col = mix(col, ink, l2.mul(lineMask).mul(0.85));
  if (kind === 'pyeongbang') col = mix(col, ink, smoothstep(0.3, 0.4, yc.abs()).mul(float(1).sub(smoothstep(0.45, 0.55, yc.abs()))).mul(0.4));

  // 위·아래 면은 먹빛, 세월 변화(채도 -15% 쯤, 밑 먼지)
  col = mix(col, ink, step(0.7, normalLocal.y.abs()));
  const wear = vnoise(vec2(lane.mul(1.3), positionLocal.y.mul(3)));
  col = col.mul(mix(float(0.8), float(1.08), wear)).mul(mix(float(0.84), float(1), smoothstep(-1, -0.2, yc)));
  col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))), float(0.15).add(far.mul(0.2)));
  m.colorNode = col;
  // 흰 긋기와 꽃잎 둘레는 칠이 올라와 도드라지고, 바림 면은 약간 볼록하다는 뜻 (가까울 때만)
  const raised = petalEdge.mul(inFlower).mul(0.004).add(ringEdge.mul(inHead).mul(0.0035)).add(inFlower.mul(0.0018)).mul(hasHead)
    .add(l1.mul(lineMask).mul(0.003)).sub(l2.mul(lineMask).mul(0.0025));   // 흰 긋기는 솟고 먹선은 파인다는 뜻 (머리초 사이 선도 같이)
  m.normalNode = bumpNormal(raised.mul(near));
  return m;
}

/**
 * 공포 단청. 공포 한 덩어리(로컬 좌표: +z 가 바깥, y 는 바닥 기준)에 층별 색을 입힌다는 뜻.
 * 살미 옆면은 벽 쪽 먹빛에서 끝으로 갈수록 적·청·녹(층마다 돌아가며) 바림, 옆면에 주황 앙서선과 흰 점 줄, 아래쪽 먹선.
 * 살미·첨차 끝면은 층색 바탕에 흰 점. 색 배열 순서는 조사에서 미확인이라 층마다 적-청-녹을 돌린 것은 추정이다.
 * 홈과 줄은 법선 요철로 살짝 패이고 솟고, 멀면 평균색으로 풀린다.
 * 인자는 gongpoGeo 의 층 높이·팔 길이와 맞춘다 (기본값이 현재 값)
 */
export function dancheongGongpo(textures, { tiers = 4, y0 = 0.3, tierH = 0.42, reach0 = 0.9, reachStep = 0.62, half0 = 0.4, halfStep = 0.1 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.74, metalness: 0 });
  const x = positionLocal.x, y = positionLocal.y, z = positionLocal.z;
  const t = y.sub(y0).div(tierH).floor().clamp(0, tiers - 1);                 // 몇 층째인지
  const hr = y.sub(y0).div(tierH).sub(t);                                      // 층 안 높이 0~1
  const reach = t.mul(reachStep).add(reach0);
  const half = t.mul(halfStep).add(half0);
  const red = color(0xa8362a), blue = color(0x244c82), green = color(0x2d8a74);
  const white = color(0xe8e2d0), orange = color(0xc9532f), ink = color(0x131a18), base = color(0x253c36);
  const k3 = t.mod(3);
  const tint = mix(mix(red, blue, step(1, k3)), green, step(2, k3));

  const side = step(0.7, normalLocal.x.abs());
  const front = step(0.7, normalLocal.z);
  const flat = step(0.7, normalLocal.y.abs());
  const far = smoothstep(0.06, 0.25, fwidth(y).add(fwidth(z)));
  const aa = fwidth(y).add(fwidth(z)).mul(0.8).add(0.003);

  // 옆면: 바림 + 앙서선 + 흰 점 줄 + 아래 먹선
  const grad = smoothstep(0.15, 1.0, z.div(reach));
  let sideC = mix(base, tint.mul(0.85), grad.mul(0.75));
  const ang = float(1).sub(smoothstep(0.03, 0.03 + 0.03, hr.sub(float(0.38).add(sin(z.mul(3.2)).mul(0.07))).abs().add(aa)));
  const dotRow = float(1).sub(smoothstep(0.03, 0.06, hr.sub(0.66).abs())).mul(step(0.5, tri(z.mul(7))));
  const inkRow = float(1).sub(smoothstep(0.05, 0.1, hr));
  sideC = mix(sideC, orange, ang.mul(0.85));
  sideC = mix(sideC, white, dotRow.mul(0.9));
  sideC = mix(sideC, ink, inkRow.mul(0.7));

  // 끝면: 살미 끝(가운데)은 층색 바탕에 흰 점, 첨차 끝(양옆)은 어두운 바탕에 흰 점
  const tipMask = step(x.abs(), float(0.16));
  const dTip = length(vec2(x.div(0.045), hr.sub(0.5).mul(tierH).div(0.045)));   // 흰 점은 층 높이 비율이 아니라 미터 원이라는 뜻 (3cm 쯤)
  const dEnd = length(vec2(x.abs().sub(half.sub(0.1)).div(0.03), hr.sub(0.55).mul(tierH).div(0.03)));
  let frontC = mix(mix(base, tint.mul(0.55), 0.45), tint.mul(0.9), tipMask);
  frontC = mix(frontC, white, float(1).sub(smoothstep(0.55, 0.75, dTip)).mul(tipMask));
  frontC = mix(frontC, white, float(1).sub(smoothstep(0.6, 0.8, dEnd)).mul(float(1).sub(tipMask)).mul(step(half.sub(0.2), x.abs())));

  let col = mix(sideC, frontC, front);
  col = mix(col, base.mul(0.8), flat);
  const wear = vnoise(vec2(x.add(z).mul(2.1), y.mul(2.6)));
  col = col.mul(mix(float(0.82), float(1.08), wear));
  col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))), 0.14);
  col = mix(col, base.mul(0.6).add(tint.mul(0.16)), far.mul(0.6));             // 멀면 평균색
  m.colorNode = col;
  // 먹선은 홈, 앙서선·흰 점은 칠이 올라와 도드라진다는 뜻
  const raised = ang.mul(0.002).add(dotRow.mul(0.003)).sub(inkRow.mul(0.003)).mul(side).add(float(1).sub(smoothstep(0.55, 0.75, dTip)).mul(tipMask).mul(front).mul(0.003));
  m.normalNode = bumpNormal(raised.mul(float(1).sub(far)));
  return m;
}

/**
 * 장혀·도리 같은 긴 가로판 단청. 정점색 바탕 위에 가는 주황 긋기와 흰 점 줄이 길이 방향으로 지나간다는 뜻.
 * 정점색 없이도 쓸 수 있게 기본 바탕은 어두운 청록이다 (줄은 월드 높이 기준이라 판마다 위상이 다를 수 있다)
 */
export function dancheongBoard(textures, { rough = 0.76 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const lane = mix(positionLocal.z, positionLocal.x, step(normalLocal.x.abs(), normalLocal.z.abs()));
  const y = positionWorld.y;
  const face = step(0.7, normalLocal.x.abs().add(normalLocal.z.abs()).mul(0.99));
  const f = y.mul(5).fract();
  const far = smoothstep(0.06, 0.25, fwidth(y));
  const line = float(1).sub(smoothstep(0.05, 0.1, f.sub(0.3).abs()));
  const dots = float(1).sub(smoothstep(0.06, 0.12, f.sub(0.7).abs())).mul(step(0.5, tri(lane.mul(4))));
  const inkL = float(1).sub(smoothstep(0.04, 0.08, f));
  const wear = vnoise(vec2(lane.mul(0.9), y.mul(3)));
  let col = vertexColor().mul(mix(float(0.8), float(1.08), wear));
  col = mix(col, color(0xc9532f), line.mul(face).mul(0.8).mul(float(1).sub(far)));
  col = mix(col, color(0xe8e2d0), dots.mul(face).mul(0.85).mul(float(1).sub(far)));
  col = mix(col, color(0x131a18), inkL.mul(face).mul(0.6).mul(float(1).sub(far)));
  m.colorNode = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))), 0.12);
  m.normalNode = bumpNormal(line.mul(0.002).add(dots.mul(0.003)).sub(inkL.mul(0.003)).mul(face).mul(float(1).sub(far)));
  return m;
}

/**
 * 정면 창호 한 칸. 위는 교창(마름모 빗살 + 창호지), 아래는 4분합 문(격자 살 + 창호지)과 청판 3단이라는 뜻.
 * 문짝 경계마다 쇠 장식이 있다. 문 경계가 칸마다 맞게 colX·colZ 를 받는다.
 * y0·h 는 창호 영역의 바닥 높이와 높이 (건물 로컬). 살 이름(빗살·꽃살)은 미확인이라 단순한 마름모 격자로 둔다
 */
export function changhoPanel(textures, { colX, colZ, y0, h, hex = 0x5f9275, margin = 0.43 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 });
  const { lane, left, right } = bayLane(colX, colZ);
  const inner = right.sub(left).sub(margin * 2);
  const lu = lane.sub(left).sub(margin).div(inner).mul(4);                   // 문짝 4개 단위 좌표
  const lf = lu.fract();
  const leafEdge = min(lf, float(1).sub(lf)).mul(inner.div(4));              // 문짝 가장자리까지 거리(m)
  const rel = positionLocal.y.sub(y0).div(h);
  const yy = positionLocal.y;
  const aa = fwidth(lane).add(fwidth(yy)).mul(0.8).add(0.003);
  const far = smoothstep(0.07, 0.2, aa);

  const frameC = color(hex).mul(0.82), barC = color(0x6a8a6f), paper = color(0xefe6cf);
  const fib = vnoise(vec2(lane.mul(40), yy.mul(40)));
  const paperC = paper.mul(0.5).mul(fib.mul(0.08).add(0.96));

  // 문 살: 마름모 격자. 교창은 조금 더 성기게
  const inTransom = step(0.7, rel);
  const sp = mix(float(0.15), float(0.2), inTransom);
  const { bars, knot } = diamondBars(lane.add(yy).div(sp), lane.sub(yy).div(sp), float(0.11), aa.div(sp));
  const latt = bars.mul(float(1).sub(far)).add(far.mul(0.5));
  let col = mix(paperC, barC, latt);
  col = mix(col, color(0xdad0b4).mul(0.6), knot.mul(0.35).mul(float(1).sub(far)));   // 살이 만나는 점 쪽이 밝다는 뜻

  // 청판 3단: 아래쪽 막힌 판자. 단마다 안으로 들어간 판이라는 뜻
  const plankTop = 0.22;
  const inPlank = float(1).sub(step(plankTop, rel));
  const t3 = rel.div(plankTop).mul(3);
  const tf = t3.fract();
  const tierEdge = min(tf, float(1).sub(tf)).mul(h * plankTop / 3);
  const inset = smoothstep(0.03, 0.05, min(tierEdge, leafEdge));
  const plank = color(hex).mul(mix(float(0.7), float(0.95), inset));
  col = mix(col, plank, inPlank);

  // 문틀: 문짝 가장자리와 가로대(영역 경계)
  const fw = 0.06;
  const rail = max(
    float(1).sub(smoothstep(fw, fw + 0.01, rel.sub(plankTop).abs().mul(h))),
    max(float(1).sub(smoothstep(fw, fw + 0.01, rel.sub(0.7).abs().mul(h))), float(1).sub(smoothstep(fw, fw + 0.01, float(1).sub(rel).mul(h)))),
  );
  const side = float(1).sub(smoothstep(fw * 0.8, fw * 0.8 + 0.01, leafEdge));
  col = mix(col, frameC, max(rail, side).mul(step(-0.001, lu)).mul(step(lu, float(4.001))));
  // 문과 문 사이 쇠 장식(걸쇠·경첩)이라는 뜻: 안쪽 경계 세 곳에 낮은 높이 세 군데
  const joint = step(0.2, lu).mul(step(lu, float(3.8))).mul(float(1).sub(smoothstep(0.03, 0.04, leafEdge)));
  const nail = float(1).sub(smoothstep(0.06, 0.07, rel.sub(0.34).abs().mul(h)))
    .add(float(1).sub(smoothstep(0.06, 0.07, rel.sub(0.5).abs().mul(h))))
    .add(float(1).sub(smoothstep(0.06, 0.07, rel.sub(0.64).abs().mul(h))));
  col = mix(col, color(0x2a2622), joint.mul(min(nail, float(1))));

  // 칸 바깥(기둥 쪽 여백)은 틀 색으로 덮는다는 뜻
  const outside = float(1).sub(step(0, lu).mul(step(lu, float(4))));
  col = mix(col, frameC, outside);
  const gd = groundDist(positionWorld.y);
  col = col.mul(mix(float(0.82), float(1), smoothstep(0, 0.8, gd)));
  col = mix(col, vec3(dot(col, vec3(0.3, 0.55, 0.15))), 0.12);
  m.colorNode = col;
  // 창호지는 안쪽 빛이 비쳐 그늘에서도 완전히 죽지 않는다는 뜻
  m.emissiveNode = paper.mul(float(1).sub(latt).mul(float(1).sub(inPlank)).mul(float(1).sub(outside)).mul(0.07));
  m.normalNode = bumpNormal(latt.mul(float(1).sub(inPlank)).mul(0.012).add(max(rail, side).mul(0.01)).sub(inPlank.mul(float(1).sub(inset)).mul(0.012)));   // 살·틀은 솟고 청판 가장자리는 파인다는 뜻
  return m;
}

/**
 * 어칸 열린 문짝의 안쪽 창호지. 흰 종이에 가는 문살이 가로세로로 비치고 아래는 녹색 청판이라는 뜻.
 * y0·h 는 문짝 바닥 높이와 높이 (건물 로컬)
 */
export function windowPaper(textures, { y0, h, hex = 0x5f9275 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const lane = mix(positionLocal.z, positionLocal.x, step(normalLocal.x.abs(), normalLocal.z.abs()));
  const yy = positionLocal.y;
  const rel = yy.sub(y0).div(h);
  const aa = fwidth(lane).add(fwidth(yy)).mul(0.8).add(0.002);
  const sp = 0.22;
  const gridU = smoothstep(float(0.5).sub(0.04), float(0.5).sub(0.04).add(aa.div(sp)), lane.div(sp).fract().sub(0.5).abs());
  const gridV = smoothstep(float(0.5).sub(0.04), float(0.5).sub(0.04).add(aa.div(sp)), yy.div(sp).fract().sub(0.5).abs());
  const bars = max(gridU, gridV).mul(float(1).sub(smoothstep(0.08, 0.2, aa)));
  const fib = vnoise(vec2(lane.mul(50), yy.mul(50)));
  const paper = color(0xf3edd9).mul(fib.mul(0.06).add(0.97));
  let col = mix(paper, color(0x9a8a6c), bars.mul(0.55));
  col = mix(col, color(hex).mul(mix(float(0.75), float(0.95), step(0.5, tri(rel.mul(15))))), float(1).sub(step(0.2, rel)));
  m.colorNode = col;
  m.emissiveNode = color(0xf3edd9).mul(0.1);
  m.normalNode = bumpNormal(bars.mul(0.004).add(fib.sub(0.5).mul(0.0008)));   // 문살이 종이 위로 솟고 섬유가 보인다는 뜻
  return m;
}

/**
 * 회벽(행각 외벽·뒷벽). 흙손 얼룩, 가는 갈라짐, 비 흐른 줄, 밑동 흙탕이 있는 회반죽 면이라는 뜻
 */
export function plasterWall(textures, { hex = 0xd8d1bf, rough = 0.95 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const tex = texture(textures.noise);
  const { uv, up } = planarUV();
  const side = float(1).sub(up);
  const A = tex.sample(uv.div(3.4));                                          // 큰 얼룩과 갈라짐 자리
  const C = tex.sample(vec2(uv.x.div(4.5), uv.y.div(30)));                    // 세로로 흐른 줄
  const B = tex.sample(uv.div(0.7));                                          // 흙손 자국
  const gd = groundDist(positionWorld.y);
  let tone = color(hex).mul(mix(float(0.88), float(1.06), A.r)).mul(B.b.sub(0.5).mul(0.16).add(1));
  tone = tone.mul(float(1).sub(smoothstep(0.55, 0.8, A.g).mul(0.12)));
  // 회반죽이 마르며 갈라진 가는 금: 셀 경계를 따라 일부 구간에만 보인다는 뜻
  const crack = smoothstep(0.78, 0.9, A.a).mul(smoothstep(0.52, 0.66, A.r));
  tone = tone.mul(float(1).sub(crack.mul(0.3)));
  tone = tone.mul(float(1).sub(side.mul(smoothstep(0.52, 0.78, C.g)).mul(0.16)));
  tone = mix(tone, tone.mul(vec3(0.62, 0.56, 0.46)), float(1).sub(smoothstep(0, 0.6, gd)).mul(side).mul(0.7));   // 밑동 흙탕
  tone = tone.add(side.mul(smoothstep(1.0, 4.0, gd)).mul(0.02));
  m.colorNode = tone;
  // 흙손 자국, 회반죽이 마르며 갈라진 금, 크게 일렁이는 면, 밑동 습기 얼룩이 요철이 된다는 뜻
  const damp = float(1).sub(smoothstep(0, 0.6, gd)).mul(side);
  m.normalNode = bumpNormal(A.r.sub(0.5).mul(0.012).add(B.b.sub(0.5).mul(0.004)).sub(crack.mul(0.004)).add(damp.mul(B.g.sub(0.5)).mul(0.004)));
  return m;
}

/**
 * 양성바름(마루에 바른 흰 회반죽). 먼지 앉은 흰색에 흙손 결, 밑으로 흐른 그을음 줄이 있다는 뜻.
 * 흰색 #dedacb 에서 먼지 #b9b2a2 사이를 오간다 (색값은 추정)
 */
export function yangseong(textures, { hex = 0xdedacb } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.92, metalness: 0 });
  const tex = texture(textures.noise);
  const { uv, up } = planarUV();
  const A = tex.sample(uv.div(5));
  const B = tex.sample(uv.div(0.5));
  const C = tex.sample(vec2(uv.x.div(3), uv.y.div(18)));
  let tone = mix(color(hex), color(0xb9b2a2), smoothstep(0.4, 0.8, A.g).mul(0.7));
  tone = tone.mul(B.b.sub(0.5).mul(0.2).add(1));
  tone = tone.mul(float(1).sub(float(1).sub(up).mul(smoothstep(0.55, 0.8, C.g)).mul(0.22)));   // 옆면에 흐른 그을음
  tone = mix(tone, tone.mul(vec3(0.5, 0.5, 0.5)), smoothstep(0.78, 0.9, A.r).mul(0.4));          // 군데군데 검게 탄 얼룩
  m.colorNode = tone;
  m.normalNode = bumpNormal(A.r.sub(0.5).mul(0.01).add(B.b.sub(0.5).mul(0.005)).sub(smoothstep(0.55, 0.8, C.g).mul(0.002)));   // 흙손 결과 마루 곡면이라는 뜻
  return m;
}

/**
 * 회색 대리암(품계석). 담회색 바탕에 부드러운 구름무늬와 가는 결이 흐르고, 모서리는 닳아 밝다는 뜻.
 * 정1품 한 점만 담황색 백운석질이라 base 를 0xd8cba0 로 주면 된다 (조사 기준)
 */
export function marbleStone(textures, { base = 0xaeb0aa, tile = 3.5, rough = 0.55 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const tex = texture(textures.noise);
  const { uv } = planarUV();
  const A = tex.sample(uv.div(tile));
  const B = tex.sample(uv.div(0.6));
  const warp = A.r.sub(0.5).mul(0.35);
  const vein = float(1).sub(smoothstep(0.0, 0.035, A.g.add(warp).sub(0.5).abs()));
  let tone = color(base).mul(mix(float(0.88), float(1.1), A.r)).mul(B.b.sub(0.5).mul(0.1).add(1));
  tone = mix(tone, tone.mul(vec3(0.62, 0.64, 0.66)), vein.mul(0.6));
  tone = tone.mul(float(1).sub(smoothstep(0.62, 0.8, A.b).mul(0.12)));
  const gd = groundDist(positionWorld.y);
  tone = tone.mul(mix(float(0.8), float(1), smoothstep(0, 0.5, gd)));
  m.colorNode = tone;
  m.roughnessNode = float(rough).add(vein.mul(0.1));
  m.normalNode = bumpNormal(B.b.sub(0.5).mul(0.003).sub(vein.mul(0.002)));
  return m;
}

/**
 * 정점색 재질에 세월을 입힌다는 뜻 (공포·서까래처럼 부품마다 색을 따로 준 것용).
 * 위를 보는 면은 먼지로 밝고, 아래 보는 면은 어둡고, 전체에 얼룩이 있다
 */
export function vcolWeathered(textures, { rough = 0.78, double = false } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0, vertexColors: false, side: double ? THREE.DoubleSide : THREE.FrontSide });
  const tex = texture(textures.noise);
  const n = tex.sample(positionWorld.xz.add(positionWorld.y.mul(0.7)).div(7));
  const f = tex.sample(vec2(positionWorld.x.add(positionWorld.z), positionWorld.y).div(0.8));
  let tone = vertexColor().mul(mix(float(0.82), float(1.08), n.g)).mul(f.b.sub(0.5).mul(0.2).add(1));
  tone = tone.mul(float(1).add(normalWorld.y.mul(0.1)));
  tone = mix(tone, vec3(dot(tone, vec3(0.3, 0.55, 0.15))), 0.14);   // 채도가 15% 쯤 빠진다는 뜻
  m.colorNode = tone;
  m.normalNode = bumpNormal(f.b.sub(0.5).mul(0.004).add(n.g.sub(0.5).mul(0.006)));   // 나뭇결 홈과 완만한 굴곡이라는 뜻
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
    // 현판 글씨 같은 캔버스 텍스처는 장면마다 새로 만드니 같이 비운다는 뜻 (구운 PNG·노이즈는 모두가 같이 써서 남겨 둔다)
    const drop = (x) => { if (x?.map?.isCanvasTexture) x.map.dispose(); x?.dispose?.(); };
    if (Array.isArray(mat)) mat.forEach(drop); else drop(mat);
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
