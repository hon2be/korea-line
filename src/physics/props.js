// 물과 강체가 만나는 곳. 떨어지는 돌은 물에 닿는 순간 물결을 만들고, 낙엽·꽃잎은 물높이와 흐름을 읽어 떠서 흘러간다는 뜻
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.js';
import { clamp } from '../core/math.js';

const G = 9.81;
const LEAF_COLORS = {
  pond: [0xf0b6c4, 0xf6d4dc, 0xe79bb0, 0xfbe7ea],       // 연꽃잎·꽃잎
  river: [0xd9822b, 0xc8541f, 0xe3b53c, 0x9a5a2a],      // 단풍·낙엽
  sea: [0xe8e2d0],
};

export function createWaterProps({ physics, water, root, seed = 5, leaves = null, focus = null }) {
  const rng = new Rng(seed);
  const kind = water.kind;
  const group = new THREE.Group();
  group.name = 'water-props';
  root.add(group);

  const leafCount = leaves ?? (kind === 'river' ? 20 : kind === 'pond' ? 14 : 0);
  const stoneScale = kind === 'sea' ? 2.6 : 1;

  // ---------- 낙엽·꽃잎 ----------
  const leafGeo = new THREE.CircleGeometry(1, 10);
  leafGeo.rotateX(-Math.PI / 2);
  leafGeo.scale(0.27, 1, 0.18);
  const leafMats = (LEAF_COLORS[kind] ?? LEAF_COLORS.river).map((c) => new THREE.MeshStandardNodeMaterial({ color: c, roughness: 0.7, metalness: 0, side: THREE.DoubleSide }));
  const leafList = [];
  // 카메라가 보는 명소 가운데 근처에서 낙엽이 시작하게 한다는 뜻 (먼 곳에 흩어지면 화면에 안 잡힌다)
  const nearFocus = (r) => (focus?.center ? { x: focus.center.x, z: focus.center.z, r } : null);

  const respawnLeaf = (leaf, atUpstream) => {
    const [x, z] = water.randomPoint(rng, { upstream: atUpstream, minDepth: 0.35, near: nearFocus(kind === 'river' ? 55 : 30) });
    const b = leaf.prop.body;
    b.setTranslation({ x, y: water.surfaceY() + 0.08, z }, true);
    b.setRotation({ x: 0, y: Math.sin(rng.range(0, 3.14)), z: 0, w: Math.cos(rng.range(0, 3.14)) }, true);
    b.setLinvel({ x: 0, y: 0, z: 0 }, true);
    b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    leaf.prop.prevP.set(x, water.surfaceY() + 0.08, z); leaf.prop.currP.copy(leaf.prop.prevP);
    leaf.dry = 0;
  };

  for (let i = 0; i < leafCount; i++) {
    const mesh = new THREE.Mesh(leafGeo, leafMats[i % leafMats.length]);
    mesh.castShadow = false;
    group.add(mesh);
    const [x, z] = water.randomPoint(rng, { minDepth: 0.4, near: nearFocus(kind === 'river' ? 55 : 30) });
    const ang = rng.range(0, Math.PI * 2);
    const prop = physics.addProp({
      shape: 'box', half: [0.27, 0.014, 0.18], position: new THREE.Vector3(x, water.surfaceY() + 0.1, z),
      rotation: { x: 0, y: Math.sin(ang / 2), z: 0, w: Math.cos(ang / 2) },
      density: 160, restitution: 0.05, friction: 0.6, linearDamping: 0.1, angularDamping: 2.5, mesh,
    });
    leafList.push({ prop, mesh, dry: 0, phase: rng.range(0, 6.28) });
  }

  // ---------- 돌 ----------
  const stoneMat = new THREE.MeshStandardNodeMaterial({ color: 0x8a867c, roughness: 0.9, metalness: 0, flatShading: true });
  const stones = [];
  const lump = (geo, r) => {   // 매끈한 공이 아니라 돌처럼 울퉁불퉁하게 만든다는 뜻
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.16 * Math.sin(i * 12.9898) * Math.cos(i * 4.1414);
      p.setXYZ(i, p.getX(i) * r * k, p.getY(i) * r * k * 0.85, p.getZ(i) * r * k);
    }
    geo.computeVertexNormals();
    return geo;
  };

  function dropStone(wx, wz, { radius = 0.3, height = 7 } = {}) {
    const r = radius * stoneScale;
    if (stones.length >= 12) removeStone(stones[0]);
    const mesh = new THREE.Mesh(lump(new THREE.IcosahedronGeometry(1, 1), r), stoneMat);
    mesh.castShadow = true;
    group.add(mesh);
    const prop = physics.addProp({
      shape: 'ball', radius: r * 0.92, position: new THREE.Vector3(wx, water.surfaceY() + height, wz),
      velocity: { x: rng.range(-0.6, 0.6), y: 0, z: rng.range(-0.6, 0.6) },
      density: 2400, restitution: 0.15, friction: 0.8, linearDamping: 0.02, angularDamping: 0.4, mesh, ccd: true,
    });
    const stone = { prop, mesh, r, age: 0, inWater: false, geo: mesh.geometry };
    stones.push(stone);
    return stone;
  }
  function removeStone(s) {
    physics.removeProp(s.prop);
    group.remove(s.mesh);
    s.geo.dispose();
    stones.splice(stones.indexOf(s), 1);
  }

  /** 카메라가 보는 근처 물 위 아무 데나 돌을 하나 떨어뜨린다는 뜻 */
  function drop() {
    const c = focus?.center;
    for (let k = 0; k < 40; k++) {
      const [x, z] = water.randomPoint(rng, { minDepth: 0.5 });
      if (c && Math.hypot(x - c.x, z - c.z) > (kind === 'sea' ? 160 : 60) && k < 39) continue;
      return dropStone(x, z, { radius: rng.range(0.22, 0.38) });
    }
    return null;
  }

  // ---------- 고정 걸음마다: 부력·끌림·물보라 ----------
  const up = new THREE.Vector3(), nrm = new THREE.Vector3(), torque = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const offBeforeStep = physics.onBeforeStep((dt) => {
    for (const leaf of leafList) {
      const b = leaf.prop.body, p = b.translation(), v = b.linvel();
      const s = water.sample(p.x, p.z);
      const surf = water.surfaceY() + s.h;
      const sub = s.wet ? clamp((surf - p.y + 0.015) / 0.05, 0, 1) : 0;
      if (sub > 0) {
        const m = b.mass();
        // 뜨는 힘은 가라앉은 만큼. 위아래 속도를 눌러 둥둥 뜨게 한다는 뜻
        const lift = m * G * (1.2 * sub) - m * v.y * 7 * sub;
        // 흐름과 물결 기울기(미끄러짐), 아주 약한 바람에 실려 간다는 뜻
        const drag = 3.2 * sub;
        const wob = Math.sin(performance.now() * 0.0004 + leaf.phase) * 0.02;
        const fx = m * drag * (s.vx + wob - v.x) - m * G * 0.9 * s.slopeX * sub;
        const fz = m * drag * (s.vz + 0.015 - v.z) - m * G * 0.9 * s.slopeZ * sub;
        b.applyImpulse({ x: fx * dt, y: lift * dt, z: fz * dt }, true);
        // 몸을 물 표면 기울기에 맞춘다는 뜻
        const r = b.rotation();
        quat.set(r.x, r.y, r.z, r.w);
        up.set(0, 1, 0).applyQuaternion(quat);
        nrm.set(-s.slopeX * 1.5, 1, -s.slopeZ * 1.5).normalize();
        torque.crossVectors(up, nrm).multiplyScalar(m * 0.5 * sub * dt);
        b.applyTorqueImpulse({ x: torque.x, y: torque.y, z: torque.z }, true);
        leaf.dry = 0;
      } else {
        leaf.dry += dt;
      }
    }

    for (const st of stones) {
      const b = st.prop.body, p = b.translation(), v = b.linvel();
      const s = water.sample(p.x, p.z);
      const surf = water.surfaceY() + s.h;
      const depthBelow = surf - (p.y - st.r * 0.9);        // 돌 밑바닥이 수면 아래로 얼마나 잠겼나
      const inWater = s.wet && p.y - st.r < surf;
      if (inWater && !st.inWater) {
        // 수면을 뚫는 순간 속도에 비례해서 물결을 만든다는 뜻
        const speed = Math.hypot(v.x, v.y, v.z);
        if (speed > 1) water.splash(p.x, p.z, st.r * 1.4, clamp(0.05 + 0.02 * speed * (st.r / stoneScale / 0.3), 0.05, 0.3 * stoneScale * 0.6));
      }
      st.inWater = inWater;
      if (inWater) {
        const m = b.mass();
        const sub = clamp(depthBelow / (st.r * 1.8), 0, 1);
        // 돌은 물보다 무거워서 가라앉되, 부력과 끌림으로 느리게 가라앉는다는 뜻
        b.applyImpulse({ x: -v.x * m * 3.2 * dt * sub, y: (m * G * 0.42 * sub - v.y * m * 3.8 * sub) * dt, z: -v.z * m * 3.2 * dt * sub }, true);
      }
    }
  });

  let dropTimer = 2.5;
  function update(dt, { director = false } = {}) {
    for (const leaf of leafList) {
      const p = leaf.prop.currP;
      const gone = leaf.dry > 2.5 || p.y < water.surfaceY() - 3 || !water.contains(p.x, p.z);
      if (gone) respawnLeaf(leaf, true);
    }
    for (let i = stones.length - 1; i >= 0; i--) {
      stones[i].age += dt;
      if (stones[i].age > 14) removeStone(stones[i]);
    }
    if (director) {
      dropTimer -= dt;
      if (dropTimer <= 0) { drop(); dropTimer = rng.range(3.2, 5.5); }
    }
  }

  function dispose() {
    offBeforeStep();
    for (const s of [...stones]) removeStone(s);
    leafGeo.dispose();
    leafMats.forEach((m) => m.dispose());
    stoneMat.dispose();
    root.remove(group);
  }

  return { update, drop, dropStone, dispose, group, stones, leaves: leafList };
}
