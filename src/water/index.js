// 재사용 물 API. 명소 쪽에서는 createWater(...) 한 번만 부르면 된다는 뜻
// 쓰는 법은 README 의 '물과 물리' 절에 있다. 돌려주는 것: group(물+바닥) · update · splash · setFlow · sample · dispose
import * as THREE from 'three/webgpu';
import { resolveConfig, bake } from './shapes.js';
import { createSim, MAX_SPLASH } from './sim.js';
import { createSurface } from './surface.js';
import { clamp } from '../core/math.js';

const READBACK_EVERY = 3;   // 프레임: CPU 가 물높이를 읽어 오는 간격 (뜨는 것들용)

export function createWater({
  renderer, atmosphere, textures, physics = null,
  kind = 'pond', x = 0, y = 0, z = 0, angle = 0,
  bed = true,                 // 바닥 메시(와 충돌체)를 같이 만든다는 뜻
  apron = null,               // { size, material } 이면 물그릇 둘레를 평평한 땅으로 덮는다는 뜻
  ...overrides
}) {
  const cfg = resolveConfig(kind, overrides);
  const { nx, nz, dx, sizeX, sizeZ } = cfg;
  const baked = bake(cfg);
  const sim = createSim({ cfg, stat: baked.stat });
  const origin = new THREE.Vector3(x, y, z);
  const surface = createSurface({ cfg, sim, atmosphere, textures, angle, origin });

  const group = new THREE.Group();
  group.name = `water-${kind}`;
  group.position.set(x, y, z);
  group.rotation.y = angle;
  group.add(surface.mesh);

  const cosA = Math.cos(angle), sinA = Math.sin(angle);
  const toLocal = (wx, wz) => {
    const ax = wx - x, az = wz - z;
    return [ax * cosA - az * sinA, ax * sinA + az * cosA];
  };
  const toWorld = (lx, lz) => [x + lx * cosA + lz * sinA, z - lx * sinA + lz * cosA];

  // ---------- 바닥과 둘레 땅 ----------
  const disposables = [];
  if (bed) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(nx * nz * 3);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        // 가장자리 줄은 반 칸 더 밀어 사각형 끝까지 닿게 한다는 뜻 (둘레 땅과 틈이 안 생긴다)
        pos[k * 3] = i === 0 ? -sizeX / 2 : i === nx - 1 ? sizeX / 2 : (i + 0.5) * dx - sizeX / 2;
        pos[k * 3 + 1] = baked.bed[k];
        pos[k * 3 + 2] = j === 0 ? -sizeZ / 2 : j === nz - 1 ? sizeZ / 2 : (j + 0.5) * dx - sizeZ / 2;
      }
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let q = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
        idx.set([a, c, b, b, c, d], q); q += 6;
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(baked.color, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
    const bedMesh = new THREE.Mesh(geo, mat);
    bedMesh.name = 'water-bed';
    bedMesh.receiveShadow = true;
    group.add(bedMesh);
    disposables.push(geo, mat);
    if (physics) {
      physics.addHeightfield({
        nx, nz, heights: baked.bed, sizeX: (nx - 1) * dx, sizeZ: (nz - 1) * dx, x, y, z, angle,
      });
    }
  }

  // 바다는 먼바다 쪽 끝 너머로 물이 지평선까지 이어지게 평평한 물을 한 장 더 깐다는 뜻
  let skirt = null;
  if (kind === 'sea') {
    const far = 7000;
    const geo = new THREE.PlaneGeometry(far * 2, far, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const flat = createSurface({ cfg, sim, atmosphere, textures, angle, origin, flat: true });
    skirt = flat.mesh;
    skirt.geometry.dispose();
    skirt.geometry = geo;
    skirt.position.set(0, 0, -sizeZ / 2 + dx * 0.5 - far / 2);
    skirt.name = 'water-skirt';
    group.add(skirt);
    disposables.push(geo, flat.material);
  }

  if (apron) {
    const A = apron.size ?? 4500, hx = sizeX / 2, hz = sizeZ / 2;
    // 바다는 먼 쪽이 물(평평한 물 한 장)이라서, 옆 땅도 해변 쪽에서만 시작한다는 뜻
    const zFar = kind === 'sea' ? -hz : -A;
    const strips = [
      [-(A + hx) / 2, (A + zFar) / 2, A - hx, A - zFar],    // 왼쪽
      [(A + hx) / 2, (A + zFar) / 2, A - hx, A - zFar],     // 오른쪽
      [0, (A + hz) / 2, sizeX, A - hz],                     // 가까운 쪽
    ];
    if (kind !== 'sea') strips.push([0, -(A + hz) / 2, sizeX, A - hz]);
    for (const [cx, cz, w, h] of strips) {
      const geo = new THREE.PlaneGeometry(w, h);
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, apron.material);
      m.position.set(cx, 0, cz);
      m.receiveShadow = true;
      m.name = 'water-apron';
      group.add(m);
      disposables.push(geo);
      if (physics) {
        const [wx, wz] = toWorld(cx, cz);
        physics.addStaticBox({ x: wx, y: y - 1, z: wz, hx: w / 2, hy: 1, hz: h / 2, angle });
      }
    }
  }

  // ---------- 바깥에서 부르는 힘 ----------
  const queue = [];
  const emitters = [];
  const flowLocal = { x: cfg.flow[0], z: cfg.flow[1] };
  let time = 0;
  let frame = 0;

  function splash(wx, wz, radius = 0.5, strength = 0.1) {
    const [lx, lz] = toLocal(wx, wz);
    const gx = (lx + sizeX / 2) / dx - 0.5, gz = (lz + sizeZ / 2) / dx - 0.5;
    if (gx < 0 || gz < 0 || gx > nx - 1 || gz > nz - 1) return false;
    // 칸보다 작은 반지름은 격자에 안 잡혀서 2.4칸으로 올려 둔다는 뜻
    queue.push(new THREE.Vector4(gx, gz, Math.max(radius / dx, 2.4), -strength));
    if (queue.length > 48) queue.shift();
    return true;
  }

  /** 월드 좌표 속도 (vx, vz) m/s. 물그릇에 구워 둔 흐름 모양에 곱해 쓴다는 뜻 */
  function setFlow(vx, vz) {
    flowLocal.x = vx * cosA - vz * sinA;
    flowLocal.z = vx * sinA + vz * cosA;
    sim.u.flow.value.set(flowLocal.x, flowLocal.z);
  }
  setFlow(cfg.flow[0] * cosA + cfg.flow[1] * sinA, -cfg.flow[0] * sinA + cfg.flow[1] * cosA);   // 기본 흐름은 물 몸 기준이라는 뜻

  /** 바위처럼 흐름 속에 박힌 것이 일으키는 꼬리 물결. 계속 작은 물방울을 떨어뜨린다는 뜻 */
  function addEmitter({ x: ex, z: ez, radius = 0.5, strength = 0.03, hz = 5 }) {
    emitters.push({ x: ex, z: ez, radius, strength, hz, t: Math.random() });
  }
  // 강의 바위마다 꼬리 물결을 단다는 뜻
  if (kind === 'river') {
    for (const r of cfg.rocks ?? []) {
      const [wx, wz] = toWorld(r.x - r.r * 0.9, r.z);
      addEmitter({ x: wx, z: wz, radius: 0.55, strength: 0.05, hz: 4.5 });
    }
  }

  // ---------- CPU 가 읽는 값 ----------
  const reader = { wanted: false, busy: false, data: null };
  const bil = (arr, stride, off, gx, gz) => {
    const px = clamp(gx, 0, nx - 1), pz = clamp(gz, 0, nz - 1);
    const x0 = Math.floor(px), z0 = Math.floor(pz), x1 = Math.min(x0 + 1, nx - 1), z1 = Math.min(z0 + 1, nz - 1);
    const fx = px - x0, fz = pz - z0;
    const a = arr[(z0 * nx + x0) * stride + off], b = arr[(z0 * nx + x1) * stride + off];
    const c = arr[(z1 * nx + x0) * stride + off], d = arr[(z1 * nx + x1) * stride + off];
    return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
  };
  const out = { h: 0, depth: 0, vx: 0, vz: 0, slopeX: 0, slopeZ: 0, wet: false };

  /** 월드 (x, z) 의 물 상태. 같은 객체를 재사용하니 바로 읽어 쓰라는 뜻 */
  function sample(wx, wz) {
    reader.wanted = true;
    const [lx, lz] = toLocal(wx, wz);
    const gx = (lx + sizeX / 2) / dx - 0.5, gz = (lz + sizeZ / 2) / dx - 0.5;
    const D = bil(baked.stat, 4, 0, gx, gz);
    const P = bil(baked.stat, 4, 1, gx, gz), Ps = bil(baked.stat, 4, 2, gx, gz);
    const inside = gx >= 0 && gz >= 0 && gx <= nx - 1 && gz <= nz - 1;
    out.wet = inside && D > 0.06;
    out.depth = D * cfg.depth;
    const fx = flowLocal.x * P, fz = flowLocal.z * P + flowLocal.x * Ps;
    out.vx = fx * cosA + fz * sinA;
    out.vz = -fx * sinA + fz * cosA;
    out.h = 0; out.slopeX = 0; out.slopeZ = 0;
    if (reader.data && inside) {
      const d = reader.data;
      out.h = bil(d, 4, 0, gx, gz);
      const sx = (bil(d, 4, 0, gx + 1, gz) - bil(d, 4, 0, gx - 1, gz)) / (2 * dx);
      const sz = (bil(d, 4, 0, gx, gz + 1) - bil(d, 4, 0, gx, gz - 1)) / (2 * dx);
      out.slopeX = sx * cosA + sz * sinA;
      out.slopeZ = -sx * sinA + sz * cosA;
    }
    return out;
  }

  /** 월드 좌표 y (표면 기준 높이 + 물높이) */
  const surfaceY = () => y;

  // 물 위 아무 곳이나 (깊이가 넉넉한 곳) 하나 고른다는 뜻
  // upstream 이면 흐름 거슬러 올라간 쪽, near 를 주면 { x, z, r } 근처에서 고른다
  function randomPoint(rng, { upstream = false, minDepth = 0.3, near = null } = {}) {
    const nearL = near ? toLocal(near.x, near.z) : null;
    for (let k = 0; k < 80; k++) {
      let lx = rng.range(-sizeX * 0.45, sizeX * 0.45), lz = rng.range(-sizeZ * 0.45, sizeZ * 0.45);
      if (nearL) {
        lx = nearL[0] + rng.range(-near.r, near.r);
        lz = nearL[1] + rng.range(-near.r, near.r);
        if (upstream) lx = nearL[0] + (flowLocal.x >= 0 ? -1 : 1) * rng.range(near.r * 0.5, near.r * 1.1);
      } else if (upstream) {
        lx = flowLocal.x >= 0 ? rng.range(-sizeX * 0.42, -sizeX * 0.3) : rng.range(sizeX * 0.3, sizeX * 0.42);
      }
      const gx = (lx + sizeX / 2) / dx - 0.5, gz = (lz + sizeZ / 2) / dx - 0.5;
      if (gx > 0 && gz > 0 && gx < nx - 1 && gz < nz - 1 && bil(baked.stat, 4, 0, gx, gz) >= minDepth) return toWorld(lx, lz);
    }
    return toWorld(0, 0);
  }

  /** 읽어 오기를 켜지 않고 구워 둔 깊이(m)만 본다는 뜻. 소품 배치 때 쓴다 */
  function depthAt(wx, wz) {
    const [lx, lz] = toLocal(wx, wz);
    return bil(baked.stat, 4, 0, (lx + sizeX / 2) / dx - 0.5, (lz + sizeZ / 2) / dx - 0.5) * cfg.depth;
  }

  let pendingRead = false;
  function update(dt) {
    const step = Math.min(dt, 1 / 30);
    time += step;
    frame++;
    for (const e of emitters) {
      e.t += step * e.hz;
      while (e.t >= 1) { e.t -= 1; splash(e.x, e.z, e.radius, e.strength * (0.7 + Math.random() * 0.6)); }
    }
    for (let k = 0; k < MAX_SPLASH; k++) {
      const s = queue.shift();
      if (s) sim.splash[k].value.copy(s); else sim.splash[k].value.set(0, 0, 1, 0);
    }
    sim.u.dt.value = step;
    sim.u.time.value = time;
    sim.step(renderer);

    if (reader.wanted && !pendingRead && frame % READBACK_EVERY === 0) {
      pendingRead = true;
      renderer.getArrayBufferAsync(sim.current.value).then((buf) => {
        reader.data = new Float32Array(buf);
        pendingRead = false;
      }).catch(() => { pendingRead = false; });
    }
  }

  function dispose() {
    sim.dispose();
    surface.material.dispose();
    for (const d of disposables) d.dispose?.();
    surface.mesh.geometry.dispose();
  }

  return {
    group, kind, cfg, sim, surface,
    update, splash, setFlow, addEmitter, sample, depthAt, randomPoint, surfaceY, dispose,
    toLocal, toWorld,
    /** 이 점이 물그릇 사각형 안인지 */
    contains(wx, wz) { const [lx, lz] = toLocal(wx, wz); return Math.abs(lx) < sizeX / 2 && Math.abs(lz) < sizeZ / 2; },
  };
}
