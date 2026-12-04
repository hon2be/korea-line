// 카메라를 쥔 쪽. 수동 모드는 샷 하나를 잡고 마우스로 둘러보게 하고,
// 감독 모드는 편집자처럼 샷을 이어 붙이다가 명소 한 바퀴가 끝나면 알려 준다는 뜻
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { makeRig, shotSpec, shotOrder } from './shots.js';
import { DEFAULT_FOCUS } from '../render/pipeline.js';

// onFocus(미터) 는 샷이 초점 거리를 바꿀 때 부른다는 뜻 (main 이 pipeline.setFocus 를 넘기면 된다)
export function createCameraman({ camera, seed = 11, onFocus = null }) {
  const rng = new Rng(seed);
  const out = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40, near: undefined, focusDistance: undefined };
  const baseNear = camera.near;   // 샷이 near 를 안 주면 돌아갈 값이라는 뜻
  let lastFocus = DEFAULT_FOCUS;
  const look = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 };
  const listeners = { cut: [], round: [], focus: [] };

  let focus = null;
  let rig = null;
  let shotId = 'hero';
  let elapsed = 0;
  let duration = 8;
  let director = false;
  let order = 0;
  let cuts = 0;
  let sway = 0;

  function begin(id) {
    const spec = shotSpec(id, focus);
    shotId = id;
    rig = makeRig(id, focus, rng);
    elapsed = 0;
    // 명소가 길이를 따로 줘도 난수는 한 번만 뽑는다는 뜻 (안 준 명소의 난수 흐름이 그대로라서)
    duration = rig.range ? rng.range(rig.range[0], rig.range[1]) : rng.range(spec.min, spec.max);
    look.yaw = look.pitch = look.targetYaw = look.targetPitch = 0;
    cuts++;
    for (const fn of listeners.cut) fn(id, spec);
  }

  // 감독 순서는 부를 때마다 명소에서 읽는다는 뜻 (명소가 샷을 덧붙여도 바로 반영)
  const nextId = () => { const seq = shotOrder(focus); return seq[order++ % seq.length]; };

  return {
    get director() { return director; },
    get shotId() { return shotId; },
    get cuts() { return cuts; },
    /** 지금 샷이 바라는 초점 거리(m). 안 정했으면 기본값이라는 뜻 */
    get focusDistance() { return lastFocus; },
    on(event, fn) { listeners[event].push(fn); },

    /** 새 명소에 들어갈 때마다 부른다는 뜻 */
    setFocus(f, id = 'hero') { focus = f; order = shotOrder(f).indexOf(id) + 1; begin(id); },

    setDirector(on) {
      director = on;
      if (on) { order = 0; begin(nextId()); }
    },

    select(id) { director = false; begin(id); },

    addLook(dx, dy) {
      if (!rig || director) return;
      look.targetYaw = clamp(look.targetYaw - dx, -rig.look.yaw, rig.look.yaw);
      look.targetPitch = clamp(look.targetPitch - dy, -rig.look.pitch, rig.look.pitch);
    },

    /** 화각이나 near 가 바뀌어 그림자 범위를 다시 잡아야 하면 true 라는 뜻 (near 도 샷이 바꾼다) */
    update(dt) {
      elapsed += dt;
      sway += dt;
      if (director && elapsed >= duration) {
        const wrapped = order > 0 && order % shotOrder(focus).length === 0;
        if (wrapped) {
          // 누가 다음 명소로 넘어갔다면(setFocus 가 불렸다면) 여기서 샷을 또 시작하지 않는다는 뜻
          let handled = false;
          for (const fn of listeners.round) handled = fn() === true || handled;
          if (handled) return true;
        }
        begin(nextId());
      }
      const k = clamp(elapsed / duration, 0, 1);
      out.near = out.focusDistance = undefined;   // 샷이 채울 때만 값이 있다는 뜻
      rig.update(elapsed, k, out);

      camera.position.copy(out.position);
      camera.up.set(0, 1, 0);
      camera.lookAt(out.target);

      // 손으로 든 카메라처럼 아주 느리게 일렁이는 미세한 흔들림이라는 뜻
      const s = sway;
      camera.rotateOnWorldAxis(camera.up, Math.sin(s * 0.53) * 0.0016 + Math.sin(s * 1.31) * 0.0007);
      camera.rotateX(Math.sin(s * 0.41 + 1.3) * 0.0012);

      const k2 = 1 - Math.exp(-dt * 14);
      look.yaw += (look.targetYaw - look.yaw) * k2;
      look.pitch += (look.targetPitch - look.pitch) * k2;
      if (look.yaw || look.pitch) {
        camera.rotateOnWorldAxis(camera.up, look.yaw);
        camera.rotateX(look.pitch);
      }
      // near 는 샷이 줄 때만 바뀌고, 안 주면 처음 값으로 돌아온다는 뜻
      const near = out.near ?? baseNear;
      const nearMoved = Math.abs(camera.near - near) > camera.near * 0.005;
      const fovMoved = Math.abs(camera.fov - out.fov) > 0.01;
      if (nearMoved) camera.near = near;
      if (fovMoved) camera.fov = out.fov;
      if (nearMoved || fovMoved) camera.updateProjectionMatrix();

      const want = out.focusDistance ?? DEFAULT_FOCUS;
      if (Math.abs(want - lastFocus) > 0.01) {
        lastFocus = want;
        onFocus?.(want);
        for (const fn of listeners.focus) fn(want);
      }
      return nearMoved || fovMoved;
    },
  };
}
