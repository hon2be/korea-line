// 한옥·성곽·돌 같은 건축물에 같이 쓰는 재질과 지오메트리 도구 모음
import * as THREE from 'three/webgpu';
import {
  color, float, mix, step, sin, fract, smoothstep, texture, positionWorld, positionLocal, normalWorld, normalLocal,
} from 'three/tsl';
import { clamp } from '../core/math.js';

const abs = Math.abs;

/** 면이 바라보는 방향에 따라 위/옆 투영을 골라 돌이 늘어나지 않게 하는 uv 라는 뜻 */
function triplanarUV(tile) {
  const up = step(0.6, normalWorld.y.abs());
  const sideX = step(normalWorld.z.abs(), normalWorld.x.abs());
  const side = mix(positionWorld.xy, positionWorld.zy, sideX);
  return mix(side, positionWorld.xz, up).div(tile);
}

/** 화강암 재질. 큰 얼룩 + 잔 알갱이 + 셀 경계를 어둡게 해서 박석 이음매처럼 보이게 한다는 뜻 */
export function stoneMaterial(textures, { base = 0x8d8a82, tile = 60, seam = 0.45, rough = 0.95, cells = 1 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0 });
  const tex = texture(textures.noise);
  const n = tex.sample(triplanarUV(tile));
  const c = tex.sample(triplanarUV(tile).mul(cells));
  const shade = n.g.mul(0.55).add(n.b.mul(0.45));
  const tone = mix(color(base).mul(0.76), color(base).mul(1.14), shade);
  const edge = smoothstep(0.52, 0.86, c.a);
  m.colorNode = tone.mul(float(1).sub(edge.mul(seam)));
  return m;
}

/** 단색 재질. 거칠기만 다르게 쓴다는 뜻 */
export function paint(hex, rough = 0.8, metalness = 0) {
  return new THREE.MeshStandardNodeMaterial({ color: hex, roughness: rough, metalness });
}

/** 기와 재질. 골이 경사 방향으로 흐르도록 면 법선에 따라 줄 방향을 바꾼다는 뜻 */
export function tileMaterial(textures, { base = 0x34373c, rough = 0.62 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: rough, metalness: 0.02 });
  const tex = texture(textures.noise);
  const grain = tex.sample(positionWorld.xz.div(24)).g;
  const alongZ = step(normalLocal.z.abs(), normalLocal.x.abs());
  const phase = mix(positionLocal.x, positionLocal.z, alongZ).mul(5.2);
  const ridge = step(0.62, fract(phase));
  const tone = color(base).mul(grain.mul(0.5).add(0.78));
  m.colorNode = mix(tone, tone.mul(1.55), ridge.mul(0.7));
  return m;
}

/** 다포 단청 띠. 초록·붉은 줄무늬가 촘촘하게 반복되는 어두운 띠라는 뜻 */
export function dancheongBand(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.7, metalness: 0 });
  const along = positionWorld.x.add(positionWorld.z).mul(4.6);
  const cols = step(0.5, fract(along));
  const rows = step(0.5, fract(positionWorld.y.mul(2.7)));
  const dark = color(0x1c3d3a), green = color(0x2c8a6c), red = color(0xa8352a), blue = color(0x244c82);
  const a = mix(dark, green, cols);
  const b = mix(red, blue, cols);
  m.colorNode = mix(a, b, rows).mul(0.9);
  return m;
}

/** 꽃살창. 초록 바탕에 격자 살이 보이는 문짝이라는 뜻 */
export function latticePanel(hex = 0x2d7d63) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.75, metalness: 0 });
  const u = positionWorld.x.add(positionWorld.z).mul(3.6);
  const v = positionWorld.y.mul(3.6);
  const bars = step(0.2, fract(u)).mul(step(0.2, fract(v)));
  m.colorNode = mix(color(0x16392e), color(hex), bars);
  return m;
}

/** 처마 밑 서까래. 붉고 푸른 막대가 번갈아 나오는 면이라는 뜻 */
export function rafterUnderside() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8, metalness: 0, side: THREE.DoubleSide });
  const s = sin(positionWorld.x.add(positionWorld.z).mul(16)).mul(0.5).add(0.5);
  m.colorNode = mix(color(0x2a5f52), color(0xa23a2c), step(0.5, s)).mul(0.62);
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
    rimIdx.push(a, a + 1, b, b, a + 1, b + 1);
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
