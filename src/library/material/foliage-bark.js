// 나무 재질: 정점 종류(kind)·uv 를 읽어 수피 세로 결과 잎·솔잎 카드 알파를 갈라 그린다는 뜻.
// 노이즈 텍스처는 호출한 쪽이 { noise } 로 넘긴다
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec4, mix, smoothstep, step, texture, length, positionWorld, cameraPosition,
  attribute, uv, floor, fract, sin, cos, atan, dot, vec3, vertexColor, hash as nodeHash,
} from 'three/tsl';

/**
 * 잎 카드 알파: 칸마다 기울어진 타원 잎 하나씩 놓고, 카드 가장자리로 갈수록 빈 칸을 늘린다는 뜻.
 * 칸 격자가 티 나지 않게 서로 어긋난 두 겹을 겹친다
 */
export function leafAlpha(q, k = 1) {
  const layer = (grid, shift, salt) => {
    const g = q.mul(grid).add(shift);
    const id = floor(g), f = fract(g).sub(0.5);
    const h = nodeHash(id.x.add(id.y.mul(37.7)).add(salt));
    const h2 = nodeHash(id.x.mul(1.9).add(id.y.mul(11.3)).add(salt + 5));
    const ang = h.mul(6.2832);
    const c = cos(ang), s = sin(ang);
    const d = f.sub(vec2(h2.sub(0.5), nodeHash(h.mul(91.7)).sub(0.5)).mul(0.4));
    const lx = d.x.mul(c).add(d.y.mul(s)), ly = d.y.mul(c).sub(d.x.mul(s));
    const inside = float(1).sub(lx.div(0.56).pow(2).add(ly.div(0.27).pow(2)));
    return { inside, h2 };
  };
  const a = layer(8 * k, vec2(0, 0), 3), b = layer(6 * k, vec2(0.37, 0.61), 17);
  const rim = float(1).sub(length(q.sub(0.5)).mul(2));          // 가운데 1, 가장자리 0
  const keep = (h2) => step(h2, rim.mul(1.5).add(0.25));        // 가장자리 칸은 일부러 비운다
  const cover = a.inside.mul(keep(a.h2)).max(b.inside.mul(keep(b.h2)).mul(0.9));
  return smoothstep(0.0, 0.4, cover);                            // 가장자리를 넓게 풀어 알파투커버리지가 도트 대신 그라데이션이 되게 한다는 뜻
}

/** 솔잎 뭉치 알파: 가운데서 사방으로 뻗는 가는 가닥이 길이도 굵기도 제각각인 별 모양이라는 뜻 */
export function needleAlpha(q) {
  const p = q.sub(0.5);
  const r = length(p).mul(2);
  const t = atan(p.y, p.x).div(6.2832).add(0.5).mul(30);
  const id = floor(t);
  const strand = nodeHash(id.add(7.3)).mul(0.5).add(0.5);         // 가닥마다 길이가 다르다는 뜻
  const lane = fract(t.add(nodeHash(id.add(2.1)).mul(0.5))).sub(0.5).abs().mul(2);
  const width = float(0.9).sub(r.mul(0.55));
  return smoothstep(width, width.sub(0.3), lane).mul(smoothstep(strand, strand.sub(0.12), r)).mul(smoothstep(0.05, 0.16, r));
}

/**
 * 나무 재질: 정점색 위에 잎 알갱이·수피 세로 결을 얹고, 멀수록 지워 평균색만 남긴다는 뜻.
 * 잎·솔잎 카드는 uv 로 알파를 오려 낸다. 가장자리는 MSAA 알파투커버리지, 그림자는 마스크로 오린다
 */
export function treeMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, metalness: 0 });
  const tex = texture(textures.noise);
  const p = positionWorld;
  const dist = length(p.sub(cameraPosition));
  const leaf = tex.sample(vec2(p.x.add(p.y.mul(0.6)), p.z.add(p.y.mul(0.4))).div(8)).b;
  const lump = tex.sample(vec2(p.x.add(p.y.mul(0.5)), p.z).div(32)).a;
  const near = float(1).sub(smoothstep(40, 220, dist));
  const mid = float(1).sub(smoothstep(160, 700, dist));
  const kind = attribute('kind', 'float');
  const isBark = step(kind, 0.5);
  const isLeaf = step(1.5, kind).mul(step(kind, 2.5));
  const isNeedle = step(2.5, kind);
  // 수피: 둘레 방향으로 빠르고 위아래로 느리게 변하는 무늬를 두 방향에서 읽어 세로 결을 낸다는 뜻
  const grain1 = tex.sample(vec2(p.x.add(p.z), p.y.mul(0.07)).div(2.4)).r;
  const grain2 = tex.sample(vec2(p.x.sub(p.z), p.y.mul(0.07)).div(1.9)).g;
  const bark = mix(float(0.62), float(1.3), smoothstep(0.3, 0.7, grain1.add(grain2).mul(0.5)));
  const barkNear = mix(float(1), bark, float(1).sub(smoothstep(30, 120, dist)));
  const foliage = mix(float(1), mix(float(0.74), float(1.22), leaf), near);
  const tone = mix(foliage, barkNear, isBark).mul(mix(float(1), mix(float(0.86), float(1.14), lump), mid));
  // 정점색은 직접 읽는다는 뜻. 수피만 채도를 빼고 푸른 쪽으로 눌러서, 주황빛 저녁 햇빛을 받아도 갈회색으로 읽히게 한다는 뜻
  const vc = vertexColor().rgb;
  const luma = dot(vc, vec3(0.299, 0.587, 0.114));
  const barkRgb = mix(vc, vec3(luma, luma, luma), 0.8).mul(vec3(0.88, 1.0, 0.98));
  // 멀어질수록 잎 색을 숲 초록 쪽으로 당긴다는 뜻 (저녁빛에 주황 덩어리로 뜨는 걸 막는다)
  const leafRgb = vc.mul(mix(vec3(1, 1, 1), vec3(0.8, 1.05, 0.9), smoothstep(150, 420, dist)));
  const base = mix(leafRgb, barkRgb, isBark);
  m.colorNode = vec4(base.mul(tone), 1);

  // 멀리서는 잎 무늬가 한 픽셀보다 작아 도트로 지글거리니, 거리에 따라 잎을 키운 무늬로 바꾸고 더 멀면 잎무리 원판에 섞는다는 뜻
  const q = uv();
  const disk = smoothstep(1.0, 0.5, length(q.sub(0.5)).mul(2));
  const coarse = leafAlpha(q, 0.5);
  const leafy = mix(leafAlpha(q, 1), coarse, smoothstep(40, 110, dist));
  const leafFar = mix(leafy, disk.mul(float(0.5).add(coarse.mul(0.5))), smoothstep(150, 330, dist));
  const needleFar = mix(needleAlpha(q), disk, smoothstep(90, 260, dist).mul(0.7));
  const cardAlpha = mix(float(1), leafFar, isLeaf);
  const alpha = mix(cardAlpha, needleFar, isNeedle);
  m.opacityNode = alpha;
  m.alphaTest = 0.4;
  m.alphaToCoverage = true;
  m.maskShadowNode = alpha.greaterThan(0.4);
  m.shadowSide = THREE.DoubleSide;     // 카드는 한 면뿐이라 그림자는 양면으로 그린다는 뜻
  return m;
}
