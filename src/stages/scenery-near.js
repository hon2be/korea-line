// 근경: 카메라 가까이에서만 보이는 미세 디테일. 박석 위 균열·이끼·물때·낙엽 얼룩과 틈에서 올라온 풀 포기.
// 전부 거리 smoothstep 으로 서서히 사라져서, 멀리서는 잔무늬가 반짝이지 않고 큰 얼룩만 남는다는 뜻
import * as THREE from 'three/webgpu';
import {
  float, vec2, color, mix, smoothstep, step, abs, max, texture, length, positionWorld, cameraPosition,
  screenCoordinate, fract, sin, dot, uv,
} from 'three/tsl';
import { Rng } from '../core/rng.js';

/** 박석 마당 위에 얹는 반투명 겹. 돌 재질은 건드리지 않고 그 위에 낡은 흔적만 얹는다는 뜻 */
function yardWearMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false });
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  const tex = texture(textures.noise);
  const p = positionWorld;
  const xz = vec2(p.x, p.z);
  const dist = length(p.sub(cameraPosition));

  const g64 = tex.sample(xz.div(64)).g;
  const g16 = tex.sample(xz.div(16).add(vec2(0.37, 0.11))).g;
  const mask = tex.sample(xz.div(256).add(vec2(0.5, 0.2))).r;
  const broad = tex.sample(xz.div(128)).r;
  const medium = tex.sample(xz.div(32)).g;
  const fine = tex.sample(xz.div(2)).b;
  const cell = tex.sample(xz.div(8)).a;

  // 균열: 노이즈 등고선의 가는 선. 구역 마스크로 드문드문만 남긴다는 뜻
  const contour = abs(g64.sub(0.5));
  const crackW = float(0.006).add(fine.mul(0.004));
  const crack = float(1).sub(smoothstep(crackW, crackW.mul(2.4), contour)).mul(smoothstep(0.42, 0.62, mask));
  const crackFade = float(1).sub(smoothstep(14, 50, dist));

  // 틈 이끼: 등고선 가까이 폭이 넓은 띠를 짙은 이끼색으로 칠한다는 뜻
  const contour2 = abs(g16.sub(0.5));
  const joint = float(1).sub(smoothstep(0.012, 0.05, contour2)).mul(smoothstep(0.38, 0.6, medium.add(fine.mul(0.25))));
  const mossFade = float(1).sub(smoothstep(10, 55, dist));

  // 물때 줄무늬와 큰 얼룩: 멀리서도 보이는 낮은 주파수 변주라는 뜻
  const stainStreak = smoothstep(0.52, 0.82, tex.sample(vec2(p.x.div(9), p.z.div(70))).g);
  const stain = max(stainStreak.mul(0.5), smoothstep(0.55, 0.85, broad).mul(0.42));
  const stainFade = float(1).sub(smoothstep(60, 260, dist));

  // 낙엽 몇 장: 셀 노이즈에서 작은 점만 남긴다는 뜻
  const leaf = float(1).sub(smoothstep(0.03, 0.09, tex.sample(xz.div(4).add(vec2(0.2, 0.7))).a)).mul(step(0.62, medium.add(broad.mul(0.2))));
  const leafFade = float(1).sub(smoothstep(8, 30, dist));

  // 행각 앞 배수로: 동서 행각 발치를 따라 난 좁은 홈이라는 뜻 ('추정' 위치)
  const gutterD = abs(abs(p.x).sub(54.6));
  const gutter = float(1).sub(smoothstep(0.18, 0.3, gutterD)).mul(step(-12, p.z)).mul(step(p.z, 98));
  const gutterFade = float(1).sub(smoothstep(40, 140, dist));

  const mossCol = mix(color(0x3f4b26), color(0x5d6b34), fine);
  const crackCol = color(0x1d1a16);
  const stainCol = color(0x2e2b26);
  const leafCol = mix(color(0x6b4524), color(0x8a6430), fine);

  let rgb = stainCol;
  let a = stain.mul(stainFade).mul(0.28);
  const put = (col, amt) => { rgb = mix(rgb, col, amt.div(max(a.add(amt), 0.0001))); a = a.add(amt.mul(float(1).sub(a))); };
  put(mossCol, joint.mul(mossFade).mul(0.5));
  put(crackCol, crack.mul(crackFade).mul(0.62));
  put(crackCol, gutter.mul(gutterFade).mul(0.7));
  put(mossCol, gutter.mul(mossFade).mul(0.3));
  put(leafCol, leaf.mul(leafFade).mul(0.85));

  m.colorNode = rgb;
  m.opacityNode = a.saturate();
  return m;
}

/**
 * 돌 가장자리 이음새: 박석 마당·행각 기단이 바깥 풀밭과 만나는 줄을 따라 깔린 자갈·흙띠라는 뜻.
 * 돌 발치는 짙고 자갈이 많고 바깥으로 갈수록 흙에 섞여 풀밭으로 풀어진다. uv.y 는 돌 가장자리 0 에서 바깥 끝 1
 */
function seamMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  const tex = texture(textures.noise);
  const p = positionWorld;
  const xz = vec2(p.x, p.z);
  const dist = length(p.sub(cameraPosition));
  const out = uv().y;
  const coarse = tex.sample(xz.div(9)).g;
  const pebble = tex.sample(xz.div(0.9)).b;
  const grit = tex.sample(xz.div(2.6).add(vec2(0.3, 0.6))).a;
  // 가장자리는 들쭉날쭉하게 풀려야 해서 노이즈로 폭을 흔든다는 뜻
  const reach = float(1).sub(out).add(coarse.sub(0.5).mul(0.7));
  const body = smoothstep(0.08, 0.5, reach);
  // 자갈 알갱이: 작은 점만 밝고 어둡게 갈린다는 뜻 (가까울 때만)
  const near = float(1).sub(smoothstep(12, 60, dist));
  const stone = smoothstep(0.55, 0.7, pebble).mul(near);
  const base = mix(color(0x4a4036), color(0x6a5d4c), grit);
  let rgb = mix(base, color(0x8c8578), stone.mul(0.8));
  rgb = mix(rgb, color(0x3b4624), smoothstep(0.55, 0.9, out).mul(0.45));       // 바깥쪽은 풀 기운
  m.colorNode = rgb;
  m.opacityNode = body.mul(0.85).saturate();
  return m;
}

/** 길쭉한 띠 하나: (x0,z0)→(x1,z1) 줄에서 바깥 방향(nx,nz)으로 폭 w 만큼 펼친다는 뜻 */
function seamStrip(x0, z0, x1, z1, nx, nz, w) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const pos = [x0, 0, z0, x1, 0, z1, x0 + nx * w, 0, z0 + nz * w, x1 + nx * w, 0, z1 + nz * w];
  const uvs = [0, 0, len, 0, 0, 1, len, 1];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  const flip = (nx * (z1 - z0) - nz * (x1 - x0)) > 0;       // 위에서 봤을 때 앞면이 하늘을 보게 감는다는 뜻
  if (flip) geo.setIndex([0, 1, 2, 1, 3, 2]);
  geo.computeVertexNormals();
  return geo;
}

/** 이음새 따라 놓는 작은 돌: 깨진 이십면체를 눌러 만든 자갈·돌덩이라는 뜻 */
function pebbleGeometry() {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const p = geo.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = 0.75 + 0.35 * Math.abs(Math.sin(i * 12.9898 + p.getX(i) * 78.233));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.62, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  for (let i = 0; i < p.count; i++) { const lit = 0.8 + 0.3 * (p.getY(i) + 0.6); col[i * 3] = lit; col[i * 3 + 1] = lit; col[i * 3 + 2] = lit * 0.96; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/**
 * 이음새 자리 목록: 행각 기단 바깥(x=±64.7)·마당 북남 가장자리·행각 끝 마당 모서리라는 뜻.
 * [시작 x, 시작 z, 끝 x, 끝 z, 바깥 방향 x, 바깥 방향 z] 줄이라는 뜻
 */
const SEAMS = [
  [65, -13.2, 65, 99.2, 1, 0], [-65, -13.2, -65, 99.2, -1, 0],      // 행각 기단 바깥
  [60, 99.2, 60, 130, 1, 0], [-60, 99.2, -60, 130, -1, 0],           // 문 앞 마당 옆
  [60, -20, 60, -13.2, 1, 0], [-60, -20, -60, -13.2, -1, 0],         // 북쪽 마당 옆
  [-60, -20, 60, -20, 0, -1], [-60, 130, 60, 130, 0, 1],             // 마당 북·남 끝
];

/** 틈에서 올라온 풀 포기 모양: 얇은 삼각 잎 여섯 장을 십자로 세운 것이라는 뜻 */
function tuftGeometry() {
  const pos = [], col = [], idx = [];
  const rng = new Rng(5);
  const blades = 7;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + rng.range(-0.3, 0.3);
    const r = rng.range(0.02, 0.07), h = rng.range(0.14, 0.34), w = rng.range(0.012, 0.022);
    const lean = rng.range(0.05, 0.16);
    const cx = Math.cos(a), cz = Math.sin(a);
    const base = pos.length / 3;
    const px = -cz * w, pz = cx * w;
    pos.push(cx * r - px, 0, cz * r - pz, cx * r + px, 0, cz * r + pz, cx * (r + lean) , h, cz * (r + lean));
    for (const t of [0.55, 1, 1]) col.push(t * 0.8, t * 0.95, t * 0.6);
    idx.push(base, base + 1, base + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function tuftMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0, vertexColors: true, side: THREE.DoubleSide });
  const p = positionWorld;
  const dist = length(p.sub(cameraPosition));
  // 먼 포기는 화면 점무늬로 솎아 사라지게 한다는 뜻 (알파 디더)
  const keep = float(1).sub(smoothstep(30, 90, dist));
  const dither = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
  m.opacityNode = keep.sub(dither.mul(0.95)).add(0.5);
  m.alphaTest = 0.5;
  m.colorNode = color(0x7f8a4a);
  return m;
}

/**
 * 풀 포기 자리: 어도·월대·품계석·행각 발치처럼 돌이 만나는 틈마다 심는다는 뜻.
 * 좌표는 근정전 장면 배치에서 가져온 대략값
 */
function tuftSpots() {
  const rng = new Rng(77);
  const spots = [];
  const line = (x0, z0, x1, z1, n, spread, y = 0) => {
    for (let i = 0; i < n; i++) {
      const t = rng.next();
      spots.push([x0 + (x1 - x0) * t + rng.range(-spread, spread), y, z0 + (z1 - z0) * t + rng.range(-spread, spread), rng.range(0.7, 1.5)]);
    }
  };
  line(3.45, 9, 3.45, 71, 90, 0.3);          // 어도 양옆
  line(-3.45, 9, -3.45, 71, 90, 0.3);
  line(-55, -12, -55, 98, 160, 0.5);         // 행각 발치
  line(55, -12, 55, 98, 160, 0.5);
  line(-33.6, -16, -33.6, 39.5, 50, 0.3);    // 월대 발치
  line(33.6, -16, 33.6, 39.5, 50, 0.3);
  line(-33, 39.6, 33, 39.6, 70, 0.3);
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) line(s * 10, 49 + i * 4, s * 10, 49 + i * 4, 3, 0.55);   // 품계석 둘레
  line(-60, 118, 60, 118, 90, 0.8);          // 근정문 앞마당 가장자리
  for (let i = 0; i < 520; i++) spots.push([rng.range(-54, 54), 0, rng.range(-14, 96), rng.range(0.5, 1.1)]);   // 마당 군데군데
  // 이음새 바깥 쪽: 돌 발치에 풀이 짙게 올라오고 바깥으로 성겨진다는 뜻
  for (const [x0, z0, x1, z1, nx, nz] of SEAMS) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    for (let i = 0; i < Math.round(len * 1.6); i++) {
      const t = rng.next(), off = Math.pow(rng.next(), 1.6) * 3 + 0.12;
      spots.push([x0 + (x1 - x0) * t + nx * off, 0, z0 + (z1 - z0) * t + nz * off, rng.range(0.9, 1.9)]);
    }
  }
  return spots.filter(([x, , z]) => !(Math.abs(x) < 3.2 && z > 8.5 && z < 71.5));
}

export function nearDetail({ textures }) {
  const g = new THREE.Group();
  g.name = 'near-detail';
  const wear = new THREE.Mesh(new THREE.PlaneGeometry(120, 150), yardWearMaterial(textures));
  wear.rotation.x = -Math.PI / 2;
  wear.position.set(0, 0.018, 55);
  wear.receiveShadow = true;
  wear.renderOrder = 2;
  g.add(wear);

  // 이음새 자갈띠와 작은 돌. 지면(-0.05)보다 조금 위에 얹는다는 뜻
  const seamMat = seamMaterial(textures);
  for (const [x0, z0, x1, z1, nx, nz] of SEAMS) {
    const strip = new THREE.Mesh(seamStrip(x0, z0, x1, z1, nx, nz, 3.2), seamMat);
    strip.position.y = 0.012;
    strip.receiveShadow = true;
    strip.renderOrder = 2;
    g.add(strip);
  }
  const rocks = [];
  const rr = new Rng(91);
  for (const [x0, z0, x1, z1, nx, nz] of SEAMS) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    for (let i = 0; i < Math.round(len * 0.7); i++) {
      const t = rr.next(), off = Math.pow(rr.next(), 1.4) * 2.8 + 0.2;
      rocks.push([x0 + (x1 - x0) * t + nx * off, z0 + (z1 - z0) * t + nz * off, rr.range(0.06, 0.34) * (rr.next() < 0.1 ? 2.2 : 1)]);
    }
  }
  const rockMesh = new THREE.InstancedMesh(pebbleGeometry(), new THREE.MeshStandardNodeMaterial({ roughness: 1, vertexColors: true, color: 0x8c8578 }), rocks.length);
  {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3();
    const col = new THREE.Color();
    rocks.forEach(([x, z, sc], i) => {
      q.setFromEuler(new THREE.Euler(rr.range(-0.3, 0.3), rr.range(0, Math.PI * 2), rr.range(-0.3, 0.3)));
      pv.set(x, 0.02 + sc * 0.2, z);
      sv.set(sc * rr.range(0.9, 1.5), sc * rr.range(0.7, 1), sc * rr.range(0.9, 1.4));
      m4.compose(pv, q, sv);
      rockMesh.setMatrixAt(i, m4);
      col.setHSL(rr.range(0.06, 0.1), rr.range(0.05, 0.14), rr.range(0.38, 0.62));
      rockMesh.setColorAt(i, col);
    });
  }
  rockMesh.instanceMatrix.needsUpdate = true;
  rockMesh.receiveShadow = true;
  rockMesh.frustumCulled = false;
  rockMesh.name = 'seam-rocks';
  g.add(rockMesh);

  const spots = tuftSpots();
  const inst = new THREE.InstancedMesh(tuftGeometry(), tuftMaterial(), spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3();
  const rng = new Rng(78);
  const c = new THREE.Color();
  spots.forEach(([x, y, z, sc], i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rng.range(0, Math.PI * 2));
    pos.set(x, y + 0.01, z);
    s.set(sc, sc * rng.range(0.8, 1.3), sc);
    m4.compose(pos, q, s);
    inst.setMatrixAt(i, m4);
    // 푸른 풀과 마른 풀을 섞는다는 뜻
    c.setHSL(rng.range(0.16, 0.26), rng.range(0.3, 0.5), rng.range(0.34, 0.5));
    inst.setColorAt(i, c);
  });
  inst.instanceMatrix.needsUpdate = true;
  inst.castShadow = false;
  inst.receiveShadow = false;
  inst.frustumCulled = false;
  inst.name = 'grass-tufts';
  g.add(inst);
  return g;
}
