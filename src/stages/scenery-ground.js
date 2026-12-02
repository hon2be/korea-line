// 조정 바깥 땅: 흙·마른 풀·푸른 풀밭이 얼룩덜룩 섞이고 흙길이 가로지른다는 뜻.
// 잔 알갱이는 카메라 가까이에서만 보이고, 멀수록 지워서 반짝이지 않게 한다
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, color, mix, smoothstep, step, abs, texture, length, positionWorld, cameraPosition,
} from 'three/tsl';

export function outerGroundMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const tex = texture(textures.noise);
  const p = positionWorld;
  const xz = vec2(p.x, p.z);
  const dist = length(p.sub(cameraPosition));

  const big = tex.sample(xz.div(1024)).r;          // 수백 m 짜리 풀밭·맨땅 구역
  const mid = tex.sample(xz.div(128)).g;           // 수십 m 짜리 얼룩
  const fine = tex.sample(xz.div(8)).b;            // 몇 m 짜리 풀 덤불
  const grain = tex.sample(xz.div(1.5)).b;         // 한 뼘 알갱이
  const pebble = tex.sample(xz.div(4)).a;          // 자갈 알갱이

  const dirt = color(0x7b6b56), packed = color(0x8d8070), dry = color(0x8b8450), green = color(0x586d3b), forestFloor = color(0x44532f);
  const turf = mix(dry, green, smoothstep(0.38, 0.66, mid.mul(0.7).add(big.mul(0.3))));
  const wild = smoothstep(0.42, 0.62, big.mul(0.65).add(mid.mul(0.35)));
  let tone = mix(dirt, turf, wild);
  // 풀밭 안의 풀 덤불: 가까이서는 짙고 옅은 덩어리가 보인다는 뜻
  const tuft = mix(float(0.78), float(1.2), fine);
  const nearAmt = float(1).sub(smoothstep(30, 140, dist));
  tone = tone.mul(mix(float(1), tuft, nearAmt.mul(wild.mul(0.8).add(0.2))));
  // 바로 발밑에서만 보이는 알갱이와 자갈
  const veryNear = float(1).sub(smoothstep(6, 45, dist));
  tone = tone.mul(mix(float(1), mix(float(0.84), float(1.16), grain), veryNear));
  tone = tone.mul(mix(float(1), mix(float(0.9), float(1.1), pebble), veryNear.mul(float(1).sub(wild))));

  // 길: 어도 축을 따라 남쪽으로 뻗는 큰길과 동서로 가로지르는 골목이라는 뜻 (다져진 흙)
  const axis = smoothstep(11, 8.5, abs(p.x)).mul(step(122, p.z));
  const lane = smoothstep(7, 5.2, abs(p.z.sub(158))).mul(step(70, abs(p.x)));
  const side = smoothstep(7, 5.2, abs(abs(p.x).sub(96))).mul(step(-20, p.z)).mul(step(p.z, 150));
  const road = axis.max(lane).max(side);
  const rut = smoothstep(0.35, 0.6, tex.sample(vec2(p.x.mul(0.35), p.z.mul(0.02))).g);
  const roadTone = packed.mul(mix(float(0.92), float(1.1), mid)).mul(mix(float(1), float(0.9), rut.mul(road)));
  tone = mix(tone, roadTone, road.mul(0.92));

  // 숲 바닥 쪽으로: 멀수록 숲 구릉 띠와 같은 어두운 초록빛으로 이어진다는 뜻
  tone = mix(tone, forestFloor, smoothstep(260, 1000, dist).mul(0.65));
  m.colorNode = tone;
  return m;
}

export function outerGround({ textures }) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), outerGroundMaterial(textures));
  g.rotation.x = -Math.PI / 2;
  g.position.y = -0.05;
  g.receiveShadow = true;
  g.name = 'outer-ground';
  return g;
}
