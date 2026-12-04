// 코리아 라인. 20곳 명소를 한 곳씩 세워 놓고 카메라가 돌아다니며 찍는다는 뜻
// URL 옵션: director=1 감독 모드로 시작 · physics=0 물리·물 소품 끔 · stage=1..20 · cam=hero|walk|low|drone|detail|crane · time=0..1 (예전 황금빛→푸른시간 트랙) · date=2026-12-22 · kst=17.0 (한국시, 소수 시) · 셋 다 없으면 지금 한국시에서 실시간으로 시작 · speed=1 (시간 빠르기, dayspeed 와 같음) · weather=calm|wind|rain|snow|live (live 는 기상청 관측 파일) · hud=0
import * as THREE from 'three/webgpu';
import { createRenderer, createPipeline, pixelRatioFor } from './render/pipeline.js';
import { createNoiseTextures } from './render/noise-textures.js';
import { loadTextureAssets } from './render/texture-assets.js';
import { loadModelAssets } from './render/model-assets.js';
import { createAtmosphere } from './render/atmosphere.js';
import { createLighting } from './render/lighting.js';
import { createTimeOfDay } from './render/timeofday.js';
import { createWeather } from './render/weather.js';
import { nowUtcMs } from './render/clock.js';
import { STATES } from './render/weather-model.js';
import { WEATHER_ENDPOINT } from './config.js';
import { LAYER } from './render/globals.js';
import { STAGES, stageReady, stageDone } from './stages/index.js';
import { disposeTree } from './stages/kit.js';
import { createCameraman } from './director/cameraman.js';
import { SHOT_KEYS } from './director/shots.js';
import { createHud } from './ui/hud.js';
import { loader } from './ui/loader.js';
import { createPhysics } from './physics/world.js';

const params = new URLSearchParams(location.search);
const number = (key, fallback) => (params.has(key) && Number.isFinite(Number(params.get(key))) ? Number(params.get(key)) : fallback);

// 'T' 키로 돌려 보는 시간대 자리라는 뜻
const TIME_STOPS = [0.06, 0.3, 0.55, 0.8, 1.0];

async function boot() {
  loader.set(0.05, '렌더러를 깨우는 중');
  const renderer = await createRenderer();
  const canvas = renderer.domElement;
  document.body.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.3, 14000);
  camera.layers.enable(LAYER.NO_REFLECT);

  function resize() {
    renderer.setPixelRatio(pixelRatioFor(innerWidth, innerHeight));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  resize();

  loader.set(0.2, '하늘과 빛을 준비하는 중');
  const textures = { ...createNoiseTextures(), assets: loadTextureAssets(), models: await loadModelAssets() };   // assets 는 구워 둔 PNG 묶음, models 는 블렌더 glb 묶음이라는 뜻
  const atmosphere = createAtmosphere({ renderer, scene, textures });
  const lighting = createLighting({ scene, camera, renderer, atmosphere });
  const post = createPipeline({ renderer, scene, camera });
  addEventListener('resize', () => { resize(); lighting.cameraChanged(); });

  // 날씨: weather=calm|wind|rain|snow 로 못박고, live 면 기상청 관측 파일을 읽는다. 안 주면 평온이라는 뜻
  const weatherParam = params.get('weather') ?? 'calm';
  const weatherLive = weatherParam === 'live';
  const weather = createWeather({
    scene, endpoint: WEATHER_ENDPOINT,
    initial: STATES.includes(weatherParam) ? weatherParam : 'calm',
  });

  // 날짜(date)·한국시(kst)·time 중 하나라도 주면 그 시각으로 못박고, 하나도 없으면 지금 한국시에서 실시간으로 시작한다는 뜻
  const dateParam = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date') : undefined;
  const fixedClock = params.has('kst') || params.has('date') || params.has('time');
  const tod = createTimeOfDay({
    date: dateParam,
    kst: params.has('kst') ? number('kst', 17) : null,
    track: number('time', 0.06),
    speed: number('speed', number('dayspeed', fixedClock ? 0.5 : 1)),
    liveStartMs: fixedClock ? null : nowUtcMs(),
    shape: weather.shape,
  });
  if (weatherLive) weather.startLive(nowUtcMs());
  atmosphere.apply(tod.params);
  lighting.apply(tod.params);

  // 물리(Rapier)는 기본 켬. physics=0 이면 월드를 아예 안 만든다는 뜻
  const physics = params.get('physics') === '0' ? null : await createPhysics();

  const cameraman = createCameraman({ camera, onFocus: post.setFocus });   // 샷마다 초점 거리를 DoF 에 넘긴다는 뜻
  const noUi = params.get('hud') === '0';
  document.body.classList.toggle('no-ui', noUi);

  const state = { index: -1, current: null, envDirty: true, timeStop: 0 };

  const hud = createHud({ enabled: !noUi, onPick: (i) => enterStage(i) });

  // doneOnly 면 만든 명소만 건너뛰고, 아니면 임시 장면까지 포함해 한 칸씩 이동한다는 뜻
  const nextStage = (from, step, doneOnly = false) => {
    for (let n = 1; n <= STAGES.length; n++) {
      const i = (from + step * n + STAGES.length * 2) % STAGES.length;
      if (doneOnly ? stageDone(i) : stageReady(i)) return i;
    }
    return from;
  };

  async function enterStage(i, shot = 'hero', time = null) {
    if (!stageReady(i)) return false;
    const meta = STAGES[i];
    // 이전 명소를 먼저 치우고(물 버퍼 포함) 물리 월드를 비운 뒤에 새 명소를 세운다는 뜻
    if (state.current) { scene.remove(state.current.root); state.current.dispose?.(); disposeTree(state.current.root); state.current = null; }
    physics?.reset();
    // 천체 자리(위경도·정면 방위)와 박무층은 명소가 정한다. 안 정한 명소는 근정전 기본값이라는 뜻
    tod.setPlace(meta.sky ?? null);
    atmosphere.setHaze(meta.haze ?? null);
    const built = meta.build({ textures, renderer, atmosphere, physics });
    state.current = built;
    scene.add(built.root);
    state.index = i;
    if (time !== null) tod.set(time); else tod.restart(meta.time);   // URL 로 준 time 은 첫 입장에만 우선한다는 뜻
    state.envDirty = true;
    atmosphere.apply(tod.params);
    lighting.apply(tod.params);
    lighting.setShadow(built.shadow);   // 명소가 안 줘도 불러야 이전 명소의 그림자 범위가 안 남는다는 뜻
    cameraman.setFocus(built.focus, shot);
    weather.stageChanged();   // 새 장면 재질에도 젖음을 입힌다는 뜻
    lighting.cameraChanged();
    hud.setStage(i);
    hud.flashTitle();
    return true;
  }

  // 감독 모드에서 한 명소를 한 바퀴 돌고 나면 다음 명소로 넘어간다는 뜻
  cameraman.on('round', () => {
    const next = nextStage(state.index, 1, true);
    if (next === state.index) return false;
    enterStage(next);
    return true;
  });
  cameraman.on('cut', () => { if (cameraman.director && tod.wantsNewDay) { tod.restart(STAGES[state.index].time); state.envDirty = true; } });

  loader.set(0.45, '명소를 세우는 중');
  const first = Math.max(0, number('stage', 1) - 1);
  await enterStage(
    stageReady(first) ? first : nextStage(first, 1),
    SHOT_KEYS.includes(params.get('cam')) ? params.get('cam') : 'hero',
    params.has('time') ? number('time', 0.06) : null,
  );
  if (params.get('director') === '1') { cameraman.setDirector(true); hud.setDirector(true); }

  weather.sync(tod);   // 처음부터 비·눈이면 재질을 컴파일 전에 감싼다는 뜻
  loader.set(0.7, '셰이더를 굽는 중');
  await post.scenePass.compileAsync(renderer);

  // ---------- 입력 ----------
  addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === 'd') { const on = !cameraman.director; cameraman.setDirector(on); hud.setDirector(on); }
    else if (k === 'h') hud.togglePhoto();
    else if (k === 'p') state.current?.props?.drop();
    else if (k === 'w') { weather.cycle(); envKick.length = 0; envKick.push(0.2, 2.5, 6); }
    else if (k === 't') { state.timeStop = (state.timeStop + 1) % TIME_STOPS.length; tod.set(TIME_STOPS[state.timeStop]); state.envDirty = true; }
    else if (k === '[') enterStage(nextStage(state.index, -1));
    else if (k === ']') enterStage(nextStage(state.index, 1));
    else if (k >= '1' && k <= String(SHOT_KEYS.length)) { cameraman.select(SHOT_KEYS[Number(k) - 1]); hud.setDirector(false); }
    else if (k === 'escape' && hud.photo) hud.togglePhoto();
  });
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); if (hud.photo) hud.togglePhoto(); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    cameraman.addLook((e.clientX - drag.x) * 0.0032, (e.clientY - drag.y) * 0.0032);
    drag.x = e.clientX; drag.y = e.clientY;
  });
  canvas.addEventListener('pointerup', () => { drag = null; });

  // ---------- 프레임 ----------
  let last = performance.now();
  const envKick = [];   // 날씨가 바뀐 뒤 환경광을 몇 번 다시 거르는 시각(초)이라는 뜻
  let envClock = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    weather.advance(dt, tod, nowUtcMs());
    tod.update(dt);
    weather.sync(tod);
    hud.setClock(tod.params, weather.label());
    if (envKick.length) { envClock += dt; if (envClock >= envKick[0]) { envKick.shift(); state.envDirty = true; } } else envClock = 0;
    if (cameraman.update(dt)) lighting.cameraChanged();
    // 수동으로 둘러볼 때만 충돌체를 뚫지 않게 밀어낸다. 감독 모드의 샷은 대본대로라는 뜻
    if (physics && !cameraman.director) physics.pushOut(camera.position, 0.45);
    physics?.step(dt);
    // 명소가 점등 시간(탑신 LED 컷오프 같은 것)을 지키도록 한국시와 달을 같이 넘긴다는 뜻
    state.current?.update?.(dt, { director: cameraman.director, kstHours: tod.kstHours, month: Number(tod.date.slice(5, 7)) });
    atmosphere.apply(tod.params);
    lighting.apply(tod.params);
    renderer.toneMappingExposure = tod.params.exposure;
    atmosphere.follow(camera.position, camera, canvas.height);
    atmosphere.update(dt, tod.params, state.envDirty);
    state.envDirty = false;
    lighting.beforeRender();
    post.render();
  }
  renderer.setAnimationLoop(frame);

  loader.set(1, '준비 끝');
  atmosphere.refreshEnvironment();
  setTimeout(() => loader.done(), 350);

  // 캡쳐·점검용 손잡이라는 뜻
  window.__korea = { state, cameraman, tod, weather, enterStage, scene, camera, renderer, physics, lighting, post };
}

boot().catch((error) => {
  console.error(error);
  const noGpu = /WebGPU/i.test(String(error?.message));
  loader.fail(noGpu
    ? 'WebGPU를 쓸 수 있는 최신 크롬이나 엣지(데스크톱)에서 열어 주세요.'
    : `오류가 났어요: ${error?.message ?? error}`);
});
