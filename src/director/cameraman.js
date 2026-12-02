// 카메라를 쥔 쪽. 수동 모드는 샷 하나를 잡고 마우스로 둘러보게 하고,
// 감독 모드는 편집자처럼 샷을 이어 붙이다가 명소 한 바퀴가 끝나면 알려 준다는 뜻
import * as THREE from 'three/webgpu';
import { Rng } from '../core/rng.js';
import { clamp } from '../core/math.js';
import { SHOTS, DIRECTOR_ORDER } from './shots.js';

export function createCameraman({ camera, seed = 11 }) {
  const rng = new Rng(seed);
  const out = { position: new THREE.Vector3(), target: new THREE.Vector3(), fov: 40 };
  const look = { yaw: 0, pitch: 0, targetYaw: 0, targetPitch: 0 };
  const listeners = { cut: [], round: [] };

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
    const spec = SHOTS[id];
    shotId = id;
    rig = spec.create(focus, rng);
    elapsed = 0;
    duration = rng.range(spec.min, spec.max);
    look.yaw = look.pitch = look.targetYaw = look.targetPitch = 0;
    cuts++;
    for (const fn of listeners.cut) fn(id, spec);
  }

  const nextId = () => DIRECTOR_ORDER[order++ % DIRECTOR_ORDER.length];

  return {
    get director() { return director; },
    get shotId() { return shotId; },
    get cuts() { return cuts; },
    on(event, fn) { listeners[event].push(fn); },

    /** 새 명소에 들어갈 때마다 부른다는 뜻 */
    setFocus(f, id = 'hero') { focus = f; order = DIRECTOR_ORDER.indexOf(id) + 1; begin(id); },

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

    /** 화각이나 near 가 바뀌어 그림자 범위를 다시 잡아야 하면 true 라는 뜻 */
    update(dt) {
      elapsed += dt;
      sway += dt;
      if (director && elapsed >= duration) {
        const wrapped = order > 0 && order % DIRECTOR_ORDER.length === 0;
        if (wrapped) {
          // 누가 다음 명소로 넘어갔다면(setFocus 가 불렸다면) 여기서 샷을 또 시작하지 않는다는 뜻
          let handled = false;
          for (const fn of listeners.round) handled = fn() === true || handled;
          if (handled) return true;
        }
        begin(nextId());
      }
      const k = clamp(elapsed / duration, 0, 1);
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
      if (Math.abs(camera.fov - out.fov) > 0.01) {
        camera.fov = out.fov;
        camera.updateProjectionMatrix();
        return true;
      }
      return false;
    },
  };
}
