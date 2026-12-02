// 샷 목록. 명소가 알려 주는 focus(중심·크기·정면·디테일 자리)만 보고 구도를 잡는다는 뜻
// 모든 샷은 create(focus, rng) → rig 이고, rig.update(t, k, out) 이 카메라 위치·시선·화각을 채운다.
// t 는 지난 초, k 는 0..1 진행률이라는 뜻
import * as THREE from 'three/webgpu';
import { clamp, lerp, smootherstep } from '../core/math.js';

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();

/** 정면 벡터를 위에서 본 각도(도)만큼 돌린 방향이라는 뜻 */
const around = (front, deg, out = new THREE.Vector3()) => out.copy(front).applyAxisAngle(UP, (deg * Math.PI) / 180);

/** 땅이나 월대 아래로 카메라가 파고들지 않게 막는다는 뜻 */
const keepAbove = (f, p) => {
  const floor = (f.groundAt ? f.groundAt(p.x, p.z) : 0) + (f.clearance ?? 0.9);
  if (p.y < floor) p.y = floor;
  return p;
};

export const SHOTS = {
  // 전경. 낮게 깔려서 건물 전체를 천천히 밀고 들어간다는 뜻
  hero: {
    label: '전경', min: 8, max: 10,
    create(f, rng) {
      const a0 = rng.range(-26, -14), a1 = a0 + rng.range(7, 12);
      const d0 = f.size * 1.28, d1 = d0 * 0.84;
      const h0 = 2.6, h1 = 4.4;
      return {
        fov: 38,
        update(t, k, out) {
          const e = smootherstep(0, 1, k);
          around(f.front, lerp(a0, a1, e), out.position).multiplyScalar(lerp(d0, d1, e)).add(f.center);
          out.position.y = lerp(h0, h1, e);
          keepAbove(f, out.position);
          out.target.copy(f.center).add(tmp.set(0, -3.2, 0));
          out.fov = 38;
        },
        look: { yaw: 0.35, pitch: 0.2 },
      };
    },
  },

  // 눈높이 걸음. 어도를 따라 건물 쪽으로 걸어 들어가는 시선이라는 뜻
  walk: {
    label: '걸어 들어가기', min: 8, max: 10,
    create(f) {
      const from = f.walk.from, to = f.walk.to;
      return {
        fov: 46,
        update(t, k, out) {
          const e = k;
          out.position.lerpVectors(from, to, e * 0.62);
          // 걸음 흔들림은 사람이 걷는 박자(약 1.8Hz)에 맞춰 위아래·좌우로 작게 준다는 뜻
          out.position.y += Math.sin(t * Math.PI * 3.6) * 0.022;
          out.position.x += Math.sin(t * Math.PI * 1.8) * 0.035;
          out.target.copy(f.walk.look);
          out.target.y = lerp(f.walk.look.y, f.walk.look.y + 2.4, smootherstep(0, 1, k));
          out.fov = 46;
        },
        look: { yaw: 0.5, pitch: 0.25 },
      };
    },
  },

  // 올려다보기. 땅에 붙어서 지붕 처마를 올려다본다는 뜻
  low: {
    label: '앙각', min: 6, max: 8,
    create(f, rng) {
      const side = rng.chance(0.5) ? 1 : -1;
      const a0 = side * rng.range(26, 34), a1 = side * rng.range(14, 20);
      const d0 = f.size * 0.86, d1 = d0 * 0.82;
      return {
        fov: 34,
        update(t, k, out) {
          const e = smootherstep(0, 1, k);
          around(f.front, lerp(a0, a1, e), out.position).multiplyScalar(lerp(d0, d1, e)).add(f.center);
          out.position.y = lerp(0.9, 1.5, e);
          keepAbove(f, out.position);
          out.target.set(f.center.x, lerp(f.center.y - 1, f.center.y + 3.2, e), f.center.z);
          out.fov = lerp(34, 29, e);
        },
        look: { yaw: 0.3, pitch: 0.2 },
      };
    },
  },

  // 드론. 건물을 가운데 두고 비스듬히 휘돌아 올라간다는 뜻
  drone: {
    label: '공중 선회', min: 8, max: 10,
    create(f, rng) {
      const dir = rng.chance(0.5) ? 1 : -1;
      const a0 = -dir * rng.range(40, 54), a1 = a0 + dir * rng.range(50, 66);
      return {
        fov: 40,
        update(t, k, out) {
          const e = smootherstep(0, 1, k);
          const r = lerp(f.size * 1.2, f.size * 1.02, e);
          const el = (lerp(22, 34, e) * Math.PI) / 180;
          around(f.front, lerp(a0, a1, e), out.position).multiplyScalar(r * Math.cos(el)).add(f.center);
          out.position.y = f.center.y + r * Math.sin(el);
          out.target.copy(f.center).add(tmp.set(0, -2, 0));
          out.fov = 40;
        },
        look: { yaw: 0.25, pitch: 0.15 },
      };
    },
  },

  // 디테일. 망원으로 공포·처마·난간을 옆으로 훑는다는 뜻
  detail: {
    label: '디테일', min: 6, max: 7,
    create(f, rng) {
      const d = f.details[rng.int(0, f.details.length - 1)];
      const slide = rng.chance(0.5) ? 1 : -1;
      const along = tmp.copy(d.look).sub(d.pos).setY(0).cross(UP).normalize().multiplyScalar(slide * 2.6).clone();
      return {
        fov: 28,
        update(t, k, out) {
          const e = smootherstep(0, 1, k);
          out.position.copy(d.pos).addScaledVector(along, e - 0.5);
          keepAbove(f, out.position);
          out.target.copy(d.look);
          out.fov = lerp(30, 25, e);
        },
        look: { yaw: 0.15, pitch: 0.1 },
      };
    },
  },

  // 크레인. 바닥에서 시작해 위로 솟으며 뒤로 물러난다는 뜻
  crane: {
    label: '상승', min: 8, max: 9,
    create(f, rng) {
      const a = rng.range(-12, 12);
      return {
        fov: 36,
        update(t, k, out) {
          const e = smootherstep(0, 1, k);
          around(f.front, a, out.position).multiplyScalar(lerp(f.size * 0.92, f.size * 1.22, e)).add(f.center);
          out.position.y = lerp(1.8, f.height * 1.35, e);
          keepAbove(f, out.position);
          out.target.set(f.center.x, lerp(f.center.y + 0.5, f.center.y - 2.5, e), f.center.z);
          out.fov = 36;
        },
        look: { yaw: 0.3, pitch: 0.2 },
      };
    },
  },
};

export const SHOT_KEYS = ['hero', 'walk', 'low', 'drone', 'detail', 'crane'];
// 감독 모드가 한 명소에서 돌리는 순서. 비슷한 샷이 붙지 않게 섞었다는 뜻
export const DIRECTOR_ORDER = ['hero', 'walk', 'low', 'drone', 'detail', 'crane'];
export { clamp };
