// 야경 프레임워크 (R31). 밤에 장면이 칠흑이 되지 않게 하고, 여러 색의 광원을 싸게 수백 개 놓는 도구라는 뜻.
// 세 갈래로 나뉜다.
//  1) 순수 함수 ambientFloor·nightAmount: 달이 없어도 남는 최소 환경광(하늘 산란 + 도시 불빛). lighting.js 가 불러 쓴다.
//  2) createNight: 명소가 선언한 광원 목록을 받아 "발광 몸체 + 빌보드 번짐 + 바닥 빛 웅덩이" 로 쌓고, 진짜 라이트는 소수만 둔다.
//  3) heightSampler: 먼 불빛을 지형 위에 앉힐 땅 높이 조회.
// 시계·난수는 안 쓴다(R20 R29). 깜빡임은 atmosphere 의 starPhase(시뮬레이션 위상)만 읽는다는 뜻.
import * as THREE from 'three/webgpu';
import {
  float, vec3, vec4, attribute, length, max, min, exp, smoothstep, sin, fract, dot,
  positionGeometry, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, vertexColor, instanceIndex,
} from 'three/tsl';
import { KINDS, lightColor, kelvinToSrgb } from '../library/lighting/night-kinds.js';
import { cheongsaLanternGeo, lanternBearerGeo, BEARER_HAND } from '../library/structure/lantern-cheongsa.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const srgbToLinear = (c) => new THREE.Color().setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace);

// ---------- 1. 최소 환경광 (순수) ----------

/** 밤 정도 0..1. 해가 지평선 1.5도 위에서 켜지기 시작해 6도 아래서 다 찬다는 뜻 */
export const nightAmount = (sunAlt) => smooth(1.5, -6, sunAlt);

/**
 * 달이 없어도 남는 최소 환경광. 하늘 산란(푸른 회색)과 도시 불빛(주황 섞임)이라는 뜻.
 * 해 고도·달빛 세기·날씨에 따라 이어서 변하고, 해가 지평선 위면 전부 0 이라서 낮 화면은 안 바뀐다.
 * 비·눈 오는 밤엔 구름이 도시 불빛을 되비춰 더 번지고 주황이 짙어진다(scatter).
 * 돌려주는 값: { need 0..1, intensity, sky: sRGB[3], ground: sRGB[3] }
 */
export function ambientFloor(p) {
  const k = nightAmount(p.sunAlt ?? 90);
  if (k <= 0) return { need: 0, intensity: 0, sky: [0, 0, 0], ground: [0, 0, 0] };
  const moonShare = clamp((p.moonLight ?? 0) / 0.3, 0, 1);   // 달이 밝으면 이미 밝으니 바닥을 덜 깐다는 뜻
  const need = k * (1 - 0.7 * moonShare);
  const wet = clamp(Math.max(p.rain ?? 0, p.snow ?? 0, (p.snowCover ?? 0) * 0.6, (p.overcast ?? 0) * 0.5), 0, 1);
  const scatter = 1 + 0.5 * wet;
  const city = 0.2 + 0.28 * wet;   // 도시 불빛의 주황이 하늘색에 섞이는 몫
  const sky = [0.3 + 0.32 * city, 0.38 + 0.12 * city, 0.58 - 0.2 * city];
  const ground = [0.9, 0.5, 0.26];
  return { need, intensity: 0.6 * need * scatter, sky, ground, groundGain: 0.34 };
}

/** 반구 라이트에 최소 환경광을 더한다. 본래 값과 세기대로 섞어서 색이 튀지 않는다는 뜻 */
export function applyAmbientFloor(p, hemi) {
  const f = ambientFloor(p);
  if (f.need <= 0) return f;
  const base = hemi.intensity;
  const total = base + f.intensity;
  const sky = srgbToLinear(f.sky), ground = srgbToLinear(f.ground);
  const mixTo = (c, add, gain) => {
    const w = (f.intensity * gain) / (base + f.intensity * gain);
    c.lerp(add, w);
  };
  mixTo(hemi.color, sky, 1);
  mixTo(hemi.groundColor, ground, f.groundGain);
  hemi.intensity = total;
  return f;
}

// ---------- 2. 땅 높이 조회 ----------

/**
 * 메시들의 삼각형을 위에서 본 칸(cell m)에 나눠 담고 (x, z) 의 땅 높이를 돌려준다는 뜻.
 * 월드 행렬이 단위행렬이라고 가정한다(먼 지형이 그렇다). 모르는 자리는 fallback
 */
export function heightSampler(meshes, { cell = 200, fallback = 0 } = {}) {
  const tris = [];
  const grid = new Map();
  const key = (i, j) => i * 100003 + j;
  for (const m of meshes) {
    const pos = m.geometry.getAttribute('position'), idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t < n; t += 3) {
      const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
      const tri = [pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b), pos.getX(c), pos.getY(c), pos.getZ(c)];
      const id = tris.push(tri) - 1;
      const x0 = Math.min(tri[0], tri[3], tri[6]), x1 = Math.max(tri[0], tri[3], tri[6]);
      const z0 = Math.min(tri[2], tri[5], tri[8]), z1 = Math.max(tri[2], tri[5], tri[8]);
      for (let i = Math.floor(x0 / cell); i <= Math.floor(x1 / cell); i++) {
        for (let j = Math.floor(z0 / cell); j <= Math.floor(z1 / cell); j++) {
          const k = key(i, j);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(id);
        }
      }
    }
  }
  return (x, z) => {
    let best = null;
    for (const id of grid.get(key(Math.floor(x / cell), Math.floor(z / cell))) ?? []) {
      const t = tris[id];
      const d = (t[5] - t[8]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[2] - t[8]);
      if (Math.abs(d) < 1e-9) continue;
      const l1 = ((t[5] - t[8]) * (x - t[6]) + (t[6] - t[3]) * (z - t[8])) / d;
      const l2 = ((t[8] - t[2]) * (x - t[6]) + (t[0] - t[6]) * (z - t[8])) / d;
      const l3 = 1 - l1 - l2;
      if (l1 < 0 || l2 < 0 || l3 < 0) continue;
      const y = l1 * t[1] + l2 * t[4] + l3 * t[7];
      if (best === null || y > best) best = y;
    }
    return best ?? fallback;
  };
}

// ---------- 3. 장면에 붙이는 야경 ----------

const MIN_ANGLE = 0.0032;   // 먼 불빛도 화면에서 이 각(rad, 약 3픽셀)보다 작아지지 않는다는 뜻
const GLOW_GAIN = 1.8;

/** 몸체(발광 부품)가 따로 있는 종류: 점 목록(발 밑 위치·방향)에서 몸체 행렬과 불빛 자리를 만든다는 뜻 */
const BODIES = {
  lanternCheongsa: {
    make(points) {
      const bearers = [], lanterns = [], lamps = [];
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
      for (const p of points) {
        const yaw = p.yaw ?? 0;
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
        bearers.push(m.clone().compose(v.set(p.x, p.y, p.z), q, s));
        const hand = new THREE.Vector3(BEARER_HAND.x, BEARER_HAND.y, BEARER_HAND.z).applyQuaternion(q).add(new THREE.Vector3(p.x, p.y, p.z));
        lanterns.push(m.clone().compose(hand, q, s));
        lamps.push({ x: hand.x, y: hand.y - BEARER_HAND.drop, z: hand.z, seed: p.seed, groundY: p.y });
      }
      return { bearers, lanterns, lamps };
    },
  },
};

export function createNight({ atmosphere }) {
  const u = atmosphere.uniforms;
  const root = new THREE.Group();    // 낮엔 통째로 숨긴다는 뜻
  root.name = 'night';
  const lightsRoot = new THREE.Group();   // 진짜 라이트는 늘 켜 둔다. 켜고 끄면 모든 재질 셰이더가 다시 구워져 끊긴다는 뜻
  lightsRoot.name = 'night-lights';
  const spots = [];

  // 불이 켜진 정도. lamps(0 낮 → 1 밤)가 해 지는 무렵부터 서서히 오른다는 뜻
  const amount = smoothstep(0.12, 0.85, u.lamps);
  // 비·눈 오는 밤엔 번짐이 더 퍼진다는 뜻(overcast 가 구름층 두께)
  const spread = float(1).add(u.overcast.mul(0.6));
  const phase = u.starPhase;
  // 깜빡임 배율. JS 의 flickerAt 과 같은 식이다
  const flicker = (spec, seed) => (spec
    ? float(1).add(float(spec.amp).mul(sin(phase.mul(spec.k).add(seed.mul(6.2831853))).mul(0.62).add(sin(phase.mul(spec.k * 2 + 1).add(seed.mul(17.3))).mul(0.38))))
    : float(1));

  const quad = new THREE.PlaneGeometry(2, 2);

  /** 빌보드 번짐 재질: 카메라를 향한 사각형을 점마다 그리고 방사형으로 녹인다는 뜻 */
  function glowMaterial(kind) {
    const A = attribute('gA', 'vec4'), B = attribute('gB', 'vec4');
    const c = A.xyz;
    const dist = length(cameraPosition.sub(c));
    const size = max(A.w, dist.mul(MIN_ANGLE));
    const view = cameraViewMatrix.mul(vec4(c, 1)).xyz.add(vec3(positionGeometry.xy.mul(size), 0));
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    m.vertexNode = cameraProjectionMatrix.mul(vec4(view, 1));
    const q = positionGeometry.xy;
    const r2 = dot(q, q);
    const edge = float(1).sub(min(float(1), length(q))).pow(2);   // 사각형 가장자리에서 0 으로 녹는다는 뜻
    const shape = exp(r2.mul(-18)).mul(0.8).add(exp(r2.mul(-5)).mul(0.28)).mul(edge);
    const dim = min(float(1), A.w.div(size));   // 최소 각 크기로 키운 만큼 어둡게 해서 에너지를 지킨다는 뜻
    const far = kind.far ? exp(dist.mul(-1 / 9000)) : float(1);
    const level = amount.mul(GLOW_GAIN * kind.glow.strength).mul(flicker(kind.flicker, B.w)).mul(dim).mul(far).mul(spread);
    m.colorNode = vec4(B.xyz.mul(level), shape);
    return m;
  }

  /** 바닥 빛 웅덩이 재질: 땅에 누운 사각형에 방사형 빛을 더한다는 뜻 */
  function poolMaterial(kind) {
    const A = attribute('gA', 'vec4'), B = attribute('gB', 'vec4');
    const q = positionGeometry.xy;
    const world = vec3(A.x.add(q.x.mul(A.w)), A.y.add(0.045), A.z.add(q.y.mul(A.w)));
    // 누운 사각형은 감는 방향이 뒤집혀 보이니 양면으로 그린다는 뜻
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    m.vertexNode = cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(world, 1)));
    m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4;
    const r = length(q);
    const shape = exp(r.mul(r).mul(-5)).mul(smoothstep(1.0, 0.45, r));
    m.colorNode = vec4(B.xyz.mul(amount.mul(kind.pool.strength).mul(flicker(kind.flicker, B.w)).mul(spread.mul(0.5).add(0.5))), shape);
    return m;
  }

  function instancedQuad(material, rows, name) {
    const geo = quad.clone();
    const a = new Float32Array(rows.length * 4), b = new Float32Array(rows.length * 4);
    rows.forEach((r, i) => { a.set(r.a, i * 4); b.set(r.b, i * 4); });
    geo.setAttribute('gA', new THREE.InstancedBufferAttribute(a, 4));
    geo.setAttribute('gB', new THREE.InstancedBufferAttribute(b, 4));
    const mesh = new THREE.InstancedMesh(geo, material, rows.length);
    mesh.frustumCulled = false;
    mesh.castShadow = false; mesh.receiveShadow = false;
    mesh.renderOrder = 10;
    mesh.name = name;
    return mesh;
  }

  /** 발광 몸체 재질: 정점색에 켜진 정도를 곱해 HDR 로 내보낸다. 블룸이 밝은 속을 집는다는 뜻 */
  function bodyMaterial(kind) {
    const seed = fract(sin(float(instanceIndex).mul(12.9898)).mul(43758.5453));
    const m = new THREE.MeshBasicNodeMaterial();
    m.colorNode = vertexColor().mul(float(0.04).add(amount.mul(2.4).mul(flicker(kind.flicker, seed))));
    return m;
  }

  const counts = { glow: 0, pools: 0, bodies: 0 };

  return {
    root,
    lights: lightsRoot,
    uniforms: { amount },
    counts,

    /**
     * 선언 목록을 읽어 불빛을 만든다. 항목: { kind, points: [{x,y,z,s?,seed?,yaw?}], kelvin?, color?, spots?, pool?, glow? }.
     * kind 는 night-kinds.js 의 종류표 id 라는 뜻. 같은 종류는 한 덩어리(드로우콜 하나)로 모은다.
     */
    addLights(list, ctx = {}) {
      const byKind = new Map();
      for (const item of list) {
        const kind = KINDS[item.kind];
        if (!kind) throw new Error(`야경 광원 종류를 모름: ${item.kind}`);
        const rgb = srgbToLinear(lightColor(item));
        const bucket = byKind.get(`${item.kind}|${rgb.getHexString()}`) ?? { kind, id: item.kind, glow: [], pool: [], bodies: [] };
        byKind.set(`${item.kind}|${rgb.getHexString()}`, bucket);
        let pts = typeof item.points === 'function' ? item.points(ctx) : (item.points ?? []);
        const body = kind.body ? BODIES[item.kind] : null;
        if (body) {
          const made = body.make(pts);
          bucket.bodies.push(made);
          pts = made.lamps;
        }
        const strength = item.strength ?? 1;
        pts.forEach((p, i) => {
          const seed = p.seed ?? ((i * 0.6180339) % 1);
          const sz = (p.s ?? 1);
          if (item.glow !== false && kind.glow) bucket.glow.push({ a: [p.x, p.y, p.z, kind.glow.radius * sz], b: [rgb.r * strength, rgb.g * strength, rgb.b * strength, seed] });
          if (item.pool !== false && kind.pool && !p.noPool) bucket.pool.push({ a: [p.x, p.groundY ?? 0, p.z, kind.pool.radius * sz], b: [rgb.r * strength, rgb.g * strength, rgb.b * strength, seed] });
        });
        for (const sp of item.spots ?? []) this.addSpot({ ...sp, kelvin: sp.kelvin ?? item.kelvin ?? kind.kelvin, color: item.color });
      }
      for (const b of byKind.values()) {
        if (b.glow.length) { root.add(instancedQuad(glowMaterial(b.kind), b.glow, `glow-${b.id}`)); counts.glow += b.glow.length; }
        if (b.pool.length) { root.add(instancedQuad(poolMaterial(b.kind), b.pool, `pool-${b.id}`)); counts.pools += b.pool.length; }
        if (b.bodies.length) {
          const lanterns = b.bodies.flatMap((x) => x.lanterns), bearers = b.bodies.flatMap((x) => x.bearers);
          const lm = new THREE.InstancedMesh(cheongsaLanternGeo(), bodyMaterial(b.kind), lanterns.length);
          lanterns.forEach((mx, i) => lm.setMatrixAt(i, mx));
          const bm = new THREE.InstancedMesh(lanternBearerGeo(), new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, vertexColors: true }), bearers.length);
          bearers.forEach((mx, i) => bm.setMatrixAt(i, mx));
          for (const mm of [lm, bm]) { mm.frustumCulled = false; mm.castShadow = false; mm.receiveShadow = false; root.add(mm); }
          counts.bodies += lanterns.length;
        }
      }
    },

    /** 진짜 동적 라이트(소수). { position:[x,y,z], target:[x,y,z], intensity(cd), angle(rad), penumbra, distance, kelvin|color } */
    addSpot(o) {
      const rgb = srgbToLinear(o.color ?? kelvinToSrgb(o.kelvin ?? 3000));
      const light = new THREE.SpotLight(rgb, 0, o.distance ?? 0, o.angle ?? 0.9, o.penumbra ?? 0.8, o.decay ?? 2);
      light.position.set(...o.position);
      light.target.position.set(...o.target);
      light.castShadow = false;
      lightsRoot.add(light, light.target);
      spots.push({ light, base: o.intensity });
    },

    /** 매 프레임: 낮엔 몸체·번짐을 통째로 숨기고, 밤엔 진짜 라이트 세기를 켜진 정도에 맞춘다는 뜻 */
    update() {
      const a = smooth(0.12, 0.85, u.lamps.value);
      root.visible = a > 0.003;
      for (const s of spots) s.light.intensity = s.base * a;
    },
    get spotCount() { return spots.length; },
  };
}
