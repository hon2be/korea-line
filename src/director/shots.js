// 샷 목록. 명소가 알려 주는 focus(중심·크기·정면·디테일 자리)만 보고 구도를 잡는다는 뜻
// 모든 샷은 create(focus, rng) → rig 이고, rig.update(t, k, out) 이 카메라 위치·시선·화각을 채운다.
// t 는 지난 초, k 는 0..1 진행률이라는 뜻
//
// 명소가 건물용 공식 대신 자기 좌표를 넘기고 싶을 때의 계약 (안 넘기면 아래 공식 그대로 돈다는 뜻)
//   모양은 focus.shots[id] = { from, to?, path?, ease?, min?, max?, look?, bob?, keepAbove? } 라는 뜻
//     from·to : { position, target, fov?, focusDistance?, near? }  to 가 없으면 고정 샷, 빠진 칸은 from 값
//     path    : (e, out) => void  직접 길을 그리고 싶을 때 (e 는 0..1 이징 뒤 진행률, orbit() 이 이걸 만든다는 뜻)
//     ease    : 'smoother'(기본) | 'linear' · min/max : 길이(초) · bob : 걸음 흔들림 · keepAbove : false 면 땅 보정 끔
//   id 가 아래 여섯 개가 아니면(예: 'deck') 감독 순서 끝에 덧붙고 cameraman.select('deck') 으로 부른다는 뜻
//   focus.walk 의 추가 칸 : rise(시선 오름 폭, 기본 2.4) · travel(걷는 비율, 기본 0.62) · fov · focusDistance · near
//   focus.details[i] 의 추가 칸 : fov · fovTo · slide(옆으로 훑는 폭, 기본 2.6) · focusDistance · near
//   focusDistance 는 pipeline.setFocus 로, near 는 camera.near 로 이어진다 (안 주면 70m · 원래 near 라는 뜻)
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
          out.position.lerpVectors(from, to, e * (f.walk.travel ?? 0.62));
          // 걸음 흔들림은 사람이 걷는 박자(약 1.8Hz)에 맞춰 위아래·좌우로 작게 준다는 뜻
          out.position.y += Math.sin(t * Math.PI * 3.6) * 0.022;
          out.position.x += Math.sin(t * Math.PI * 1.8) * 0.035;
          out.target.copy(f.walk.look);
          out.target.y = lerp(f.walk.look.y, f.walk.look.y + (f.walk.rise ?? 2.4), smootherstep(0, 1, k));
          out.fov = f.walk.fov ?? 46;
          out.focusDistance = f.walk.focusDistance;
          out.near = f.walk.near;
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
      const along = tmp.copy(d.look).sub(d.pos).setY(0).cross(UP).normalize().multiplyScalar(slide * (d.slide ?? 2.6)).clone();
      return {
        fov: 28,
        update(t, k, out) {
          const e = smootherstep(0, 1, k);
          out.position.copy(d.pos).addScaledVector(along, e - 0.5);
          keepAbove(f, out.position);
          out.target.copy(d.look);
          out.fov = d.fov === undefined ? lerp(30, 25, e) : lerp(d.fov, d.fovTo ?? d.fov, e);
          out.focusDistance = d.focusDistance;
          out.near = d.near;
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

// ---------- 명소가 직접 넘기는 샷 ----------
const EASE = { smoother: (k) => smootherstep(0, 1, k), linear: (k) => k };
const pick = (a, b, e) => (a === undefined ? b : b === undefined ? a : lerp(a, b, e));

/** focus.shots[id] 명세를 rig 로 바꾼다는 뜻 */
function rigFromSpec(o, f) {
  const a = o.from ?? {}, b = o.to ?? a;
  const ease = EASE[o.ease ?? 'smoother'] ?? EASE.smoother;
  const fov0 = a.fov ?? o.fov ?? 40;
  return {
    fov: fov0,
    range: o.min === undefined ? null : [o.min, o.max ?? o.min],
    look: o.look ?? { yaw: 0.25, pitch: 0.15 },
    update(t, k, out) {
      const e = ease(k);
      out.fov = fov0;
      if (o.path) {
        o.path(e, out);
      } else {
        out.position.lerpVectors(a.position, b.position ?? a.position, e);
        out.target.lerpVectors(a.target, b.target ?? a.target, e);
        out.fov = pick(a.fov, b.fov, e) ?? fov0;
        out.focusDistance = pick(a.focusDistance, b.focusDistance, e);
        out.near = pick(a.near, b.near, e);
      }
      if (o.bob) {
        // 걷는 박자에 맞춘 작은 흔들림. walk 샷과 같은 값이라는 뜻
        out.position.y += Math.sin(t * Math.PI * 3.6) * 0.022;
        out.position.x += Math.sin(t * Math.PI * 1.8) * 0.035;
      }
      if (o.keepAbove !== false) keepAbove(f, out.position);
    },
  };
}

/** 이 명소가 따로 넘긴 샷이면 그걸, 아니면 건물용 공식으로 rig 를 만든다는 뜻 (모르는 id 는 hero 로) */
export const makeRig = (id, f, rng) => (f.shots?.[id] ? rigFromSpec(f.shots[id], f) : (SHOTS[id] ?? SHOTS.hero).create(f, rng));

/** 샷 정보(라벨·길이). 명소가 새로 만든 id 는 8~10초 기본값이라는 뜻 */
export const shotSpec = (id, f) => SHOTS[id] ?? { label: f?.shots?.[id]?.label ?? id, min: 8, max: 10 };

/** 감독 순서. 명소가 덧붙인 샷은 맨 뒤라서, 안 덧붙인 명소는 순서가 그대로라는 뜻 */
export const shotOrder = (f) => {
  const extra = f?.shots ? Object.keys(f.shots).filter((id) => !SHOTS[id]) : [];
  return extra.length ? [...DIRECTOR_ORDER, ...extra] : DIRECTOR_ORDER;
};

// ---------- 높은 대상용 도우미 (명소가 shots 좌표를 쉽게 만들게) ----------
/** 눈높이에서 toward 쪽을 보며 pitchDeg 만큼 올려다보는 시선 끝점. 90도 가까이는 피하라는 뜻(85도 이하) */
export function aimUp(position, toward, pitchDeg, dist = 100, out = new THREE.Vector3()) {
  const dx = toward.x - position.x, dz = toward.z - position.z;
  const h = Math.hypot(dx, dz) || 1;
  const p = (clamp(pitchDeg, -85, 85) * Math.PI) / 180;
  return out.set(
    position.x + (dx / h) * Math.cos(p) * dist,
    position.y + Math.sin(p) * dist,
    position.z + (dz / h) * Math.cos(p) * dist,
  );
}

/** 카메라 정면 축으로 잰 point 까지의 거리. 올려다볼 때 상부가 흐려지지 않게 focusDistance 로 쓰라는 뜻 */
export function focusAt(position, target, point) {
  const dir = new THREE.Vector3().copy(target).sub(position).normalize();
  return Math.max(0.1, new THREE.Vector3().copy(point).sub(position).dot(dir));
}

/** 가장 가까운 물체 거리의 1/10 을 near 로 쓴다는 뜻 (0.3 ~ 4m 사이, 깊이 정밀도 확보) */
export const nearFor = (closest) => clamp(closest * 0.1, 0.3, 4);

/** center 둘레를 도는 선회 명세. 반경·높이·각도·시선 높이를 [처음, 끝]으로 주면 된다는 뜻 */
export function orbit({ center, front = new THREE.Vector3(0, 0, 1), radius, height, angle, aimY = [0, 0], fov = 40, focusDistance, near, min, max, ease, look }) {
  const at = (pair, e) => lerp(pair[0], pair[1], e);
  const fovPair = Array.isArray(fov) ? fov : [fov, fov];
  const fdPair = Array.isArray(focusDistance) ? focusDistance : focusDistance === undefined ? null : [focusDistance, focusDistance];
  return {
    min, max, ease, look,
    path(e, out) {
      around(front, at(angle, e), out.position).multiplyScalar(at(radius, e)).add(center);
      out.position.y = at(height, e);
      out.target.set(center.x, center.y + at(aimY, e), center.z);
      out.fov = at(fovPair, e);
      out.focusDistance = fdPair ? at(fdPair, e) : undefined;
      out.near = near === undefined ? undefined : Array.isArray(near) ? at(near, e) : near;
    },
  };
}
