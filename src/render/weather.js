// 날씨. 평온 · 바람 · 비 · 눈 네 상태를 하늘·빛·안개·입자·젖음으로 보여 준다는 뜻.
// 계산(상태 → 파라미터, 하늘 덮어쓰기, 기상청 응답 읽기)은 weather-model.js 에 있고, 여기는 three 쪽(입자 한 덩어리 · 젖은 재질 · 실시간 읽기)이다.
//
// 입자는 InstancedMesh 하나(그리기 한 번)이고 위치를 전부 GPU 에서 계산한다. 평온일 땐 아예 안 그린다(그리기 0번).
// 입자 시계(wt)는 시뮬레이션이 멈추면(dayspeed=0) 같이 멈춰서, 같은 상태를 같은 시각에 찍으면 같은 화면이 나온다.
import * as THREE from 'three/webgpu';
import {
  Fn, vec2, vec3, vec4, float, instanceIndex, fract, sin, cos, mix, mod, max, normalize, cross,
  positionLocal, cameraPosition, smoothstep, select, uv, length, cameraWorldMatrix, step, distance,
  materialColor, normalWorld, positionWorld, instanceColor,
} from 'three/tsl';
import { g, LAYER } from './globals.js';
import {
  STATES, STATE_LABEL, STALE_MS, createWeatherState, shapeSky,
} from './weather-model.js';

// 기상청 값이 아직 안 들어온 동안 쓰는 바람 방향(바람이 가는 쪽 방위). 겨울 북서풍 → 동남동 쪽이라는 뜻
const DEFAULT_HEADING = 120;
// 바람이 구름을 더 밀어내는 빠르기(하늘 투영 좌표/시뮬초). 평소 구름 속도의 40배쯤이라는 뜻
const WIND_EXTRA_RATE = 0.0009 * 0.115 * 40;

const N_RAIN = 9000, N_SNOW = 7000, N_DUST = 500;
const N_ALL = N_RAIN + N_SNOW + N_DUST;
// 카메라를 따라다니는 입자 상자 크기(m). 입자는 월드에 붙어 있고 상자만 따라온다는 뜻
const BOX_RAIN = [52, 30, 52], BOX_SNOW = [40, 22, 40], BOX_DUST = [36, 10, 36];

/** 실제 날씨 파일(없으면 빈 칸). 빌드에 들어간 스냅샷이라는 뜻 */
const BUNDLED = Object.values(import.meta.glob('../../assets/weather/latest.json', { query: '?url', import: 'default', eager: true }))[0] ?? '';

export function createWeather({ scene, endpoint = '', initial = 'calm', source = 'manual' }) {
  const wstate = createWeatherState({ state: initial, source, heading: DEFAULT_HEADING });
  let wt = 0;                       // 입자 시계(초)
  let stepSec = 0;
  const live = { url: endpoint || BUNDLED, status: 'off', info: null, nextAt: 0 };

  // ---------- 입자 ----------
  const uWt = g(0), uRain = g(0), uSnow = g(0), uDust = g(0);
  const uWind = g(new THREE.Vector2(0, 0));         // 바람이 가는 쪽(월드 x, z) × 세기
  const cRain = g(new THREE.Color()), cSnow = g(new THREE.Color()), cDust = g(new THREE.Color());

  const idx = float(instanceIndex);
  const H = (k) => fract(sin(idx.mul(12.9898).add(k * 78.233)).mul(43758.5453));
  const isRain = idx.lessThan(N_RAIN);
  const isSnow = idx.greaterThanEqual(N_RAIN).and(idx.lessThan(N_RAIN + N_SNOW));
  const kindNode = select(isRain, float(0), select(isSnow, float(1), float(2)));
  const rank = select(isRain, idx.div(N_RAIN), select(isSnow, idx.sub(N_RAIN).div(N_SNOW), idx.sub(N_RAIN + N_SNOW).div(N_DUST)));
  const level = select(isRain, uRain, select(isSnow, uSnow, uDust));
  const alive = step(rank.add(1e-4), level);   // 수준 0 이면 첫 입자(순위 0)도 죽은 것으로 본다는 뜻

  const boxed = (base, vel, box) => {
    const size = vec3(...box);
    const raw = base.mul(size).add(vel.mul(uWt));
    return cameraPosition.add(mod(raw.sub(cameraPosition), size).sub(size.mul(0.5)));
  };

  // 비: 바람 방향으로 기운 가는 줄. 눈: 느리게 흔들리며 내리는 둥근 점. 먼지·낙엽: 바람 따라 옆으로 가는 짧은 줄
  const velRain = vec3(uWind.x.mul(6), H(4).mul(-2).sub(9.5), uWind.y.mul(6));
  const velSnow = vec3(uWind.x.mul(1.2), H(4).mul(-0.7).sub(1.0), uWind.y.mul(1.2));
  const velDust = vec3(uWind.x.mul(5).mul(H(4).mul(0.7).add(0.5)), sin(uWt.mul(H(6).add(0.6)).add(H(7).mul(6.28))).mul(0.5), uWind.y.mul(5).mul(H(4).mul(0.7).add(0.5)));

  const baseP = vec3(H(1), H(2), H(3));
  const posRain = boxed(baseP, velRain, BOX_RAIN);
  const flutter = vec3(sin(uWt.mul(H(5).add(0.7)).add(H(6).mul(6.28))), 0, cos(uWt.mul(H(7).add(0.9)).add(H(5).mul(6.28)))).mul(0.35);
  const posSnow = boxed(baseP, velSnow, BOX_SNOW).add(flutter);
  const posDust = boxed(baseP, velDust, BOX_DUST);
  const centre = select(isRain, posRain, select(isSnow, posSnow, posDust));

  const vertex = Fn(() => {
    const toCam = normalize(cameraPosition.sub(centre));
    const vel = select(isRain, velRain, velDust);
    const along = normalize(vel);
    const side = normalize(cross(along, toCam));
    const len = select(isRain, H(8).mul(0.5).add(0.55), float(0.28));
    const wid = select(isRain, float(0.011), float(0.05));
    const streak = centre.add(side.mul(positionLocal.x.mul(wid))).add(along.mul(positionLocal.y.mul(len)));
    // 눈: 카메라를 보는 둥근 판. 가까운 것은 커 보이고 먼 것은 작아 보인다는 뜻
    const right = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
    const up = cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz;
    const size = H(8).mul(0.045).add(0.03);
    const flake = centre.add(right.mul(positionLocal.x.mul(size))).add(up.mul(positionLocal.y.mul(size)));
    return select(isSnow, flake, streak);
  })();

  // 살아 있는 입자만 보이고, 카메라에 너무 붙은 것은 사라진다는 뜻
  const vAlpha = alive.mul(smoothstep(0.5, 2.2, distance(centre, cameraPosition))).toVarying('wAlpha');
  const vKind = kindNode.toVarying('wKind');

  const fragment = Fn(() => {
    const p = uv();
    const across = float(1).sub(p.x.mul(2).sub(1).abs());
    const endFade = smoothstep(0, 0.22, p.y).mul(smoothstep(1, 0.7, p.y));
    const rainA = across.pow(1.4).mul(endFade).mul(0.5);
    const r = length(p.sub(0.5)).mul(2);
    const snowA = smoothstep(1, 0.3, r).mul(0.9);
    const dustA = across.mul(endFade).mul(0.55);
    const isR = step(vKind, 0.5), isS = step(0.5, vKind).mul(step(vKind, 1.5)), isD = step(1.5, vKind);
    const a = rainA.mul(isR).add(snowA.mul(isS)).add(dustA.mul(isD)).mul(vAlpha);
    const rgb = cRain.mul(isR).add(cSnow.mul(isS)).add(cDust.mul(isD));
    return vec4(rgb, a);
  })();

  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  material.positionNode = vertex;
  material.colorNode = fragment;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, N_ALL);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  mesh.visible = false;
  mesh.name = 'weather-particles';
  mesh.layers.set(LAYER.NO_REFLECT);   // 호수 거울에는 안 비친다는 뜻
  scene.add(mesh);

  // ---------- 젖은 땅 · 쌓인 눈 ----------
  // 모든 재질의 색 노드를 한 번 감싸서, 전역 값(젖음·눈 쌓임)으로 어둡게 하거나 위를 보는 면만 하얗게 덮는다는 뜻.
  // 날씨가 처음 비·눈이 되는 순간에만 감싼다(그때 셰이더가 한 번 다시 굽힌다). 평온만 보는 동안은 비용이 없다.
  const uWet = g(0), uSnowCover = g(0);
  const SNOW_ALBEDO = vec3(0.86, 0.9, 0.96);
  let armed = false;
  let wetApplied = -1;
  let wetDirty = true;
  const wetSet = new Set();
  const instColored = new Map();   // 재질 → 그 재질을 쓰는 메시가 전부 인스턴스 색을 가졌는지
  function collectMaterials() {
    wetSet.clear();
    instColored.clear();
    scene.traverse((o) => {
      if (o === mesh || !o.isMesh) return;
      const has = !!(o.isInstancedMesh && o.instanceColor);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (!m || !m.isMeshStandardMaterial) continue;
        wetSet.add(m);
        instColored.set(m, (instColored.get(m) ?? true) && has);
      }
    });
    wetDirty = false;
  }
  function wrapMaterial(m) {
    if (m.userData._wx || m.transparent || m.alphaTest > 0) return;   // 투명·잎사귀 카드는 건드리지 않는다는 뜻
    m.userData._wx = { roughness: m.roughness, hasRoughNode: !!m.roughnessNode };
    const base = (m.colorNode ?? materialColor).rgb;
    const up = smoothstep(0.3, 0.66, normalWorld.y);   // 기와 지붕처럼 기운 면에도 쌓이게 문턱을 낮췄다는 뜻
    const breakup = sin(positionWorld.x.mul(1.7)).mul(sin(positionWorld.z.mul(1.3))).mul(0.12).add(0.88);   // 덮인 두께가 고르지 않게
    const cover = uSnowCover.mul(up).mul(breakup);
    // 기와처럼 인스턴스 색이 뒤에서 곱해지는 재질은 눈색을 그 색으로 나눠 넣어서 곱한 뒤 눈색이 되게 한다는 뜻
    const snow = instColored.get(m) ? SNOW_ALBEDO.div(max(instanceColor, float(0.04))) : SNOW_ALBEDO;
    m.colorNode = vec4(mix(base.mul(float(1).sub(uWet.mul(0.36))), snow, cover), 1);
    if (m.roughnessNode) m.roughnessNode = m.roughnessNode.mul(float(1).sub(uWet.mul(0.5)));
    m.needsUpdate = true;
  }
  function wrapAll() { for (const m of wetSet) wrapMaterial(m); }
  function syncGround(p) {
    const want = p.wet > 0.004 || p.snowCover > 0.004;
    if (!armed && want) { armed = true; wetDirty = true; }
    if (wetDirty) { collectMaterials(); if (armed) wrapAll(); }
    uWet.value = p.wet;
    uSnowCover.value = p.snowCover;
    if (armed && Math.abs(p.wet - wetApplied) > 0.004) {
      // 거칠기 값이 숫자인 재질은 숫자로 낮춘다는 뜻
      for (const m of wetSet) { const o = m.userData._wx; if (o && !o.hasRoughNode) m.roughness = o.roughness * (1 - 0.5 * p.wet); }
      wetApplied = p.wet;
    }
  }

  // ---------- 실시간 읽기 ----------
  const ageOf = (info, nowMs) => (info?.observedAt ? nowMs - Date.parse(info.observedAt) : Infinity);
  async function readLive(nowMs) {
    if (!live.url) { live.status = 'none'; wstate.set('calm', { src: 'live', instant: true }); return; }
    try {
      const res = await fetch(live.url, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      const info = await res.json();
      live.info = info;
      if (!STATES.includes(info.state) || ageOf(info, nowMs) > STALE_MS) { live.status = 'stale'; wstate.set('calm', { src: 'live' }); return; }
      live.status = 'ok';
      wstate.set(info.state, {
        src: 'kma', info, observedAt: info.observedAt,
        headingTo: Number.isFinite(info.windFromDeg) ? (info.windFromDeg + 180) % 360 : DEFAULT_HEADING,
      });
    } catch {
      live.status = 'none';
      wstate.set('calm', { src: 'live' });
    }
  }

  const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

  return {
    mesh,
    get state() { return wstate.state; },
    get source() { return wstate.s.source; },
    get liveStatus() { return live.status; },
    /** 시간대 계산이 매번 부르는 하늘 덮어쓰기라는 뜻 */
    shape(p) { return shapeSky(p, wstate.params, wstate.s.heading, wstate.s.drift); },
    /** 상태를 바꾼다. instant 면 섞지 않고 곧바로 */
    set(state, opts = {}) {
      wstate.set(state, { src: 'manual', ...opts });
    },
    /** W 키: 평온 → 바람 → 비 → 눈 순서로 돈다는 뜻 */
    cycle() {
      const next = STATES[(STATES.indexOf(wstate.state) + 1) % STATES.length];
      wstate.set(next, { src: 'manual' });
      return next;
    },
    /** 장면이 바뀌면 젖음을 새 재질에도 입힌다는 뜻 */
    stageChanged() { wetDirty = true; },
    /** 실시간 모드 시작: 기상청 관측 파일을 읽고 그 뒤 10분마다 다시 읽는다는 뜻 */
    startLive(nowMs) {
      live.status = 'loading';
      live.nextAt = nowMs + 600000;
      return readLive(nowMs);
    },
    /** 화면에 적을 한 줄 */
    label() {
      const name = STATE_LABEL[wstate.state];
      if (live.status === 'loading') return '날씨 읽는 중';
      if (wstate.s.source === 'kma') {
        const t = wstate.s.observedAt?.slice(11, 16) ?? '';
        return `날씨 ${name} · 기상청 ${t} 관측${live.info?.tempC !== undefined ? ` ${Math.round(live.info.tempC)}°C` : ''}`;
      }
      // W 키로 직접 바꾼 건 관측값이 없어도 수동이라고 적는다는 뜻
      if (wstate.s.source === 'manual') return `날씨 ${name} · 수동 (W 키)`;
      if (live.status === 'stale') return '날씨 평온 · 기상청 값이 오래됨';
      return '날씨 평온 · 날씨 정보 없음';
    },
    /** 프레임 앞쪽(시간대 갱신 전): 날씨를 섞고 바람이 구름을 민 거리를 쌓는다는 뜻. dt 는 실제 초 */
    advance(dt, tod, nowMs = null) {
      wstate.update(dt);
      wstate.advance(tod.stepSec, WIND_EXTRA_RATE);   // 직전 프레임에 시뮬레이션이 흐른 초라는 뜻
      if (tod.speed > 0) wt += dt;
      if (live.status !== 'off' && nowMs !== null && nowMs >= live.nextAt) { live.nextAt = nowMs + 600000; readLive(nowMs); }
    },
    /** 프레임 뒤쪽(시간대 갱신 뒤): 입자 값과 젖음을 맞춘다는 뜻 */
    sync(tod) {
      const p = tod.params;
      uWt.value = wt;
      uRain.value = p.rain; uSnow.value = p.snow; uDust.value = p.dust;
      const a = (p.windHeading * Math.PI) / 180;
      uWind.value.set(Math.sin(a) * p.windStrength, -Math.cos(a) * p.windStrength);
      // 입자 색: 안개 색에 맞춰 밤엔 어둡고 낮엔 밝다는 뜻
      const base = lum(p.fogAway);
      cRain.value.setRGB(0.62, 0.7, 0.8).multiplyScalar(0.06 + base * 3.4);
      cSnow.value.setRGB(0.95, 0.97, 1.0).multiplyScalar(0.12 + base * 4.4);
      cDust.value.setRGB(0.55, 0.46, 0.34).multiplyScalar(0.12 + base * 2.2);
      mesh.visible = p.rain + p.snow + p.dust > 0.004;
      syncGround(p);
    },
  };
}
