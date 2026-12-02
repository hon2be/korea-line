// 강체 물리(Rapier) 월드. 60Hz 고정 걸음으로 풀고, 화면에는 앞뒤 두 걸음 사이를 보간해서 보여 준다는 뜻
// WASM 이 JS 번들에 들어 있는 compat 판이라서 GitHub Pages 상대경로에서도 그냥 돈다.
import * as THREE from 'three/webgpu';

const STEP = 1 / 60;
const MAX_STEPS = 4;      // 한 프레임에 이 이상 밀리면 따라잡지 않고 버린다는 뜻 (죽음의 나선 방지)

// Rapier 는 크기가 커서 물리를 켤 때만 따로 내려받는다는 뜻 (physics=0 이면 아예 안 받음)
let RAPIER = null;
let ready = null;
const loadRapier = () => (ready ??= import('@dimforge/rapier3d-compat').then(async (m) => {
  RAPIER = m.default;
  await RAPIER.init();
  return RAPIER;
}));

export async function createPhysics({ gravity = -9.81 } = {}) {
  await loadRapier();

  let world = null;
  let acc = 0;
  const props = new Set();
  const hooks = [];
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  const yRot = (angle) => ({ x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) });

  /** 장면을 바꿀 때마다 월드를 통째로 새로 만든다는 뜻 */
  function reset() {
    world?.free();
    world = new RAPIER.World({ x: 0, y: gravity, z: 0 });
    world.timestep = STEP;
    props.clear();
    hooks.length = 0;
    acc = 0;
    queriesDirty = true;
  }
  let queriesDirty = true;

  // ---------- 정적 충돌체 ----------
  function addStaticBox({ x = 0, y = 0, z = 0, hx, hy, hz, angle = 0, friction = 0.8 }) {
    const desc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(yRot(angle)).setFriction(friction);
    queriesDirty = true;
    return world.createCollider(desc);
  }

  /** 바닥 높이장. heights 는 [행(z) × 열(x)] 순서로 놓인 (nz*nx) 배열이라는 뜻 */
  function addHeightfield({ nx, nz, heights, sizeX, sizeZ, x = 0, y = 0, z = 0, angle = 0, friction = 0.9 }) {
    const col = new Float32Array(nx * nz);   // Rapier 는 열 우선이라 한 번 뒤집어 준다는 뜻
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) col[i * nz + j] = heights[j * nx + i];
    const desc = RAPIER.ColliderDesc.heightfield(nz - 1, nx - 1, col, { x: sizeX, y: 1, z: sizeZ })
      .setTranslation(x, y, z).setRotation(yRot(angle)).setFriction(friction);
    queriesDirty = true;
    return world.createCollider(desc);
  }

  // ---------- 동적 소품 ----------
  /**
   * 모양은 공 · 상자 · 원기둥 중에서 고른다는 뜻 (shape 값은 ball, box, cylinder)
   * mesh 를 넘기면 매 프레임 물리 위치를 따라가게(보간) 한다는 뜻
   */
  function addProp({
    shape = 'ball', radius = 0.3, half = [0.2, 0.2, 0.2], halfHeight = 0.1,
    position, rotation = null, velocity = null, density = 1, restitution = 0.2, friction = 0.7,
    linearDamping = 0.02, angularDamping = 0.2, mesh = null, ccd = false, userData = null,
  }) {
    const rbDesc = RAPIER.RigidBodyDesc.dynamic().setTranslation(position.x, position.y, position.z)
      .setLinearDamping(linearDamping).setAngularDamping(angularDamping).setCcdEnabled(ccd);
    if (rotation) rbDesc.setRotation(rotation);
    const body = world.createRigidBody(rbDesc);
    if (velocity) body.setLinvel(velocity, true);
    const cd = shape === 'box' ? RAPIER.ColliderDesc.cuboid(half[0], half[1], half[2])
      : shape === 'cylinder' ? RAPIER.ColliderDesc.cylinder(halfHeight, radius)
        : RAPIER.ColliderDesc.ball(radius);
    world.createCollider(cd.setDensity(density).setRestitution(restitution).setFriction(friction), body);

    const t = body.translation(), r = body.rotation();
    const prop = {
      body, mesh, userData, shape, radius, half, alive: true,
      prevP: new THREE.Vector3(t.x, t.y, t.z), currP: new THREE.Vector3(t.x, t.y, t.z),
      prevQ: new THREE.Quaternion(r.x, r.y, r.z, r.w), currQ: new THREE.Quaternion(r.x, r.y, r.z, r.w),
    };
    props.add(prop);
    if (mesh) { mesh.position.copy(prop.currP); mesh.quaternion.copy(prop.currQ); }
    return prop;
  }

  function removeProp(prop) {
    if (!prop.alive) return;
    prop.alive = false;
    props.delete(prop);
    world.removeRigidBody(prop.body);
  }

  /** 고정 걸음마다 물리가 풀리기 직전에 불리는 손잡이 (부력 같은 힘을 줄 때) 라는 뜻 */
  function onBeforeStep(fn) { hooks.push(fn); return () => { const k = hooks.indexOf(fn); if (k >= 0) hooks.splice(k, 1); }; }

  function snapshot() {
    for (const p of props) {
      p.prevP.copy(p.currP); p.prevQ.copy(p.currQ);
    }
  }
  function readBack() {
    for (const p of props) {
      const t = p.body.translation(), r = p.body.rotation();
      p.currP.set(t.x, t.y, t.z); p.currQ.set(r.x, r.y, r.z, r.w);
    }
  }

  /** 프레임마다 한 번. 쌓인 시간만큼 고정 걸음을 밟고, 메시는 걸음 사이를 보간한다는 뜻 */
  function step(dt) {
    acc += Math.min(dt, 0.1);
    let n = 0;
    while (acc >= STEP && n < MAX_STEPS) {
      snapshot();
      for (const fn of hooks) fn(STEP);
      world.step();
      readBack();
      acc -= STEP; n++;
    }
    if (n === MAX_STEPS) acc = 0;
    if (n > 0) queriesDirty = false;
    const alpha = acc / STEP;
    for (const p of props) {
      if (!p.mesh) continue;
      p.mesh.position.lerpVectors(p.prevP, p.currP, alpha);
      p.mesh.quaternion.copy(qa.copy(p.prevQ).slerp(qb.copy(p.currQ), alpha));
    }
    return n;
  }

  // ---------- 카메라 밀어내기 ----------
  /**
   * 반지름 radius 공이 정적 충돌체를 파고들면 표면 밖으로 밀어낸다는 뜻. position 을 직접 고치고 밀렸으면 true
   * (가장 가까운 면 하나씩 세 번까지 풀어서 모서리에서도 버틴다)
   */
  const probe = { x: 0, y: 0, z: 0 };
  function pushOut(position, radius = 0.45) {
    if (queriesDirty) { world.step(); queriesDirty = false; }   // 질의용 구조는 한 걸음 돈 뒤에야 생긴다는 뜻
    let moved = false;
    for (let k = 0; k < 3; k++) {
      probe.x = position.x; probe.y = position.y; probe.z = position.z;
      const hit = world.projectPoint(probe, false, RAPIER.QueryFilterFlags.EXCLUDE_DYNAMIC);
      if (!hit) break;
      const dx = position.x - hit.point.x, dy = position.y - hit.point.y, dz = position.z - hit.point.z;
      const dist = Math.hypot(dx, dy, dz);
      if (hit.isInside) {
        // 안에 들어와 있으면 가장 가까운 표면 쪽으로 빼내고 반지름만큼 더 민다는 뜻 (속이 빈 모양으로 투영해야 표면 점이 나온다)
        const nx = hit.point.x - position.x, ny = hit.point.y - position.y, nz = hit.point.z - position.z;
        const l = Math.hypot(nx, ny, nz) || 1;
        position.set(hit.point.x + (nx / l) * radius, hit.point.y + (ny / l) * radius, hit.point.z + (nz / l) * radius);
        moved = true;
      } else if (dist < radius) {
        const s = radius / (dist || 1);
        position.set(hit.point.x + dx * s, hit.point.y + dy * s, hit.point.z + dz * s);
        moved = true;
      } else break;
    }
    return moved;
  }

  reset();
  return {
    RAPIER, STEP,
    get world() { return world; },
    get propCount() { return props.size; },
    get props() { return props; },
    reset, step, addStaticBox, addHeightfield, addProp, removeProp, onBeforeStep, pushOut,
  };
}
