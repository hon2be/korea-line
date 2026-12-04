// 포장벽돌 바닥 재질: 직사각 벽돌 바구니짜기(paver-brick) 위에 줄무늬 띠(paver-brick-band)와 곡선 금속 띠를 얹는다는 뜻.
// 바닥(y=0 평면)을 월드 (x, z) 로 투영한다. 메시 uv 는 노멀 접선 방향을 잡는 데만 쓰니 u = x, v = -z 가 되게 눕힌 바닥에 쓴다는 뜻.
// 3.2m 한 장이 반복되면 눈에 띄니까 3.2m 마다 거울 반복 + 장마다 밝기를 살짝 달리하고, 큰 얼룩은 월드 노이즈로 얹는다.
// library 규칙(R26): stages import 금지, 명소 이름·좌표를 박지 않고 인자로 받는다
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, mix, smoothstep, step, floor, fract, abs, mod, texture, normalMap, length, positionWorld, cameraPosition, hash as nodeHash,
} from 'three/tsl';

/**
 * textures.assets.paver · paverBand(구운 PNG)와 textures.noise 를 읽는다.
 * bands: 띠 간격·폭(m)과 첫 띠 중심 x. 띠는 남북(z)으로 뻗는다. 안 주면 띠 없음.
 * curve: 광장 곡선 띠(타원)라는 뜻 { cx, cz, ax, az, q(타원 안쪽 정도 0..1), halfWidth(m) }. 안 주면 없음
 */
export function pavementBrick(textures, { tile = 3.2, bands = { period: 15, width: 1.6, offset: 0 }, curve = null, normalScale = 0.9, tint = [1, 1, 1] } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  const P = textures.assets.paver, B = textures.assets.paverBand;
  const noise = texture(textures.noise);
  const p = positionWorld.xz;
  const dist = length(positionWorld.sub(cameraPosition));

  // 거울 반복: 3.2m 마다 접어서 이음새 없이 이어붙인다는 뜻. 접힌 칸이면 flip 이 1
  const fold = (s) => { const t = fract(s.mul(0.5)).mul(2); return { v: float(1).sub(abs(t.sub(1))), flip: step(1, t) }; };
  const fu = fold(p.x.div(tile)), fv = fold(p.y.negate().div(tile));
  const uvM = vec2(fu.v, fv.v);

  // 띠: 가장 가까운 띠 중심까지 x 거리. 띠 그림은 폭 1.6m 라서 u = cx/1.6 + 0.5
  let inBand = float(0), uvB = vec2(0, 0);
  if (bands) {
    const cx = mod(p.x.sub(bands.offset).add(bands.period / 2), bands.period).sub(bands.period / 2);
    inBand = step(abs(cx), 0.8);
    uvB = vec2(cx.div(1.6).add(0.5), p.y.negate().div(tile));
  }

  // 멀수록 가장 거친 밉맵(평균색)으로 녹여서 벽돌 줄눈이 지글거리지 않게 한다는 뜻
  const farK = smoothstep(45, 190, dist);
  const aM = mix(texture(P.albedo, uvM).rgb, texture(P.albedo, uvM).level(float(7)).rgb, farK);
  const aB = mix(texture(B.albedo, uvB).rgb, texture(B.albedo, uvB).level(float(7)).rgb, farK);
  let col = mix(aM, aB.mul(0.88), inBand);

  // 장(3.2m)마다 밝기·색조를 살짝 달리하고, 큰 얼룩과 쓸림은 월드 노이즈로 얹는다는 뜻
  const tid = floor(p.div(tile));
  const tileTone = float(0.95).add(nodeHash(tid.x.mul(7.3).add(tid.y.mul(13.1))).mul(0.1));
  const macro = noise.sample(p.div(41)).g, scuff = noise.sample(p.div(5.3)).b;
  col = col.mul(tileTone).mul(mix(float(0.9), float(1.1), macro)).mul(mix(float(0.95), float(1.05), scuff)).mul(vec3(...tint));

  let rough = mix(texture(P.roughness, uvM).r, texture(B.roughness, uvB).r, inBand);
  let ao = mix(texture(P.ao, uvM).r, texture(B.ao, uvB).r, inBand);
  ao = mix(ao, float(0.8), farK);

  // 노멀: 거울로 접힌 칸은 접선 성분을 뒤집는다. 멀면 약하게(줄눈 지글거림 방지)
  const nm = texture(P.normal, uvM);
  const nmB = texture(B.normal, uvB);
  const nx = mix(nm.r, float(1).sub(nm.r), fu.flip), ny = mix(nm.g, float(1).sub(nm.g), fv.flip);
  const nmix = vec3(mix(nx, nmB.r, inBand), mix(ny, nmB.g, inBand), mix(nm.b, nmB.b, inBand));
  m.normalNode = normalMap(nmix, vec2(float(normalScale).mul(float(1).sub(smoothstep(25, 90, dist)))));

  // 곡선 금속 띠(광장 타원): 가는 어두운 선이라는 뜻
  if (curve) {
    const q = length(vec2(p.x.sub(curve.cx).div(curve.ax), p.y.sub(curve.cz).div(curve.az)));
    const dm = abs(q.sub(curve.q)).mul(Math.min(curve.ax, curve.az));
    const strip = float(1).sub(smoothstep(curve.halfWidth * 0.7, curve.halfWidth, dm));
    col = mix(col, vec3(0.1, 0.1, 0.11), strip.mul(0.9));
    rough = mix(rough, float(0.45), strip);
  }

  m.colorNode = col;
  m.roughnessNode = rough;
  m.aoNode = ao;
  return m;
}
