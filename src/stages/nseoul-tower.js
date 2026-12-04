// 02 N서울타워 뼈대. 지금은 땅·원경·나무·광장 바닥만 있고, 타워·팔각정·플라자는 AG-M 이 이어서 얹는다는 뜻.
// 좌표: 타워 자리가 원점, 광장 바닥이 y=0, 북쪽이 +z, 동쪽이 -x (천체에 northBearingDeg=180 을 넘겨서 맞춘다)
// 만들기 전 조사: build-log/research/02-materials.md · build-log/parts/20-nseoul-plan.md · parts/21-nseoul-terrain-skyline.md
import * as THREE from 'three/webgpu';
import { buildSummit, groundAt, plazaQ, PLAZA, atBearing, basinH, moundH, riverCenterAt, riverDist, RIVER_HALF } from './nseoul-terrain.js';
import { buildSkyline } from './nseoul-skyline.js';
import { addTowerBody } from './nseoul-tower-body.js';   // 탑신·드럼·마스트·플라자·KBS 송신탑 (AG-B)
import { addPavilion } from './nseoul-pavilion.js';   // 남산 팔각정 (AG-F2)
import { addProps } from './nseoul-props.js';   // 광장 소품: 연석·난간·차단기·석축·벤치·가로등 기둥 (AG-M)
import { aimUp, focusAt, nearFor, orbit } from '../director/shots.js';
import { createNight } from '../render/night.js';   // 야경 (AG-S)
import { connectTowerLed } from '../render/tower-led.js';
import { cityBlockMaterial } from '../library/material/city-night.js';
import { NIGHT_LIGHTS, CITY_WINDOW_HUES } from './nseoul-tower-night.js';

/** 천체에 넘길 자리. 위경도는 위키 좌표(OSM 타워 건물 중심과 약 8m 차이, 탑신 축은 ±15m), 정면(+z)이 진북이라 180 */
export const SKY = { lat: 37.551216, lon: 126.988276, northBearingDeg: 180 };
/**
 * 박무층 설정. 정상은 분지(바닥 -205m)보다 205m 높아서 박무는 아래로 깔려 보여야 한다는 뜻.
 * valleyBase 는 박무가 가장 짙은 높이, valleyFalloff 는 위로 얇아지는 속도(1/m), valleyScale 은 시간대 값에 곱하는 배율,
 * fogScale 은 먼 안개 배율(맑은 겨울 공기라서 북한산·관악산이 묻히지 않게 줄인다),
 * ridgeScale 은 하늘에 그려진 먼 능선의 키 배율(진짜 산 지오메트리가 능선에 묻히지 않게 낮춘다)
 */
export const HAZE = { valleyBase: -190, valleyFalloff: 1 / 70, valleyScale: 0.28, fogScale: 0.42, ridgeScale: 0.6 };

/**
 * 타워·정자·플라자가 설 자리. 나무를 심지 않는 원이고, AG-M 이 실제 놓은 자리에 맞춰 고친다는 뜻 (x,z 는 장면 좌표, r 은 반경 m).
 * 지도 좌표(동 +, 북 +)를 장면 좌표(서 +x, 북 +z)로 옮긴 값: 팔각정은 북서 312° 74m 라 (55, 50), 봉수대는 (68, 93),
 * 옆 송신탑(KBS)은 서 263° 75m 라 (74.4, -9.1) (북 +z, 서 +x 라서 남쪽으로 살짝 내려간다는 뜻). 플라자 건물 외곽은 동서 -31~+41, 남북 -33~+43 (02-materials §10)
 */
export const RESERVED = [
  { name: 'tower+plaza', x: 5, z: 5, r: 42 },
  { name: 'pavilion', x: 55, z: 50, r: 16 },
  { name: 'bongsudae', x: 68, z: 93, r: 12 },
  { name: 'kbs-mast', x: 74.4, z: -9.1, r: 14 },
];

export function build({ textures, atmosphere, physics }) {
  const root = new THREE.Group();
  root.name = 'nseoul-tower';

  // 확장 지점: AG-M 은 여기 그룹에 타워·정자·플라자·소품을 add 하면 된다는 뜻 (이미 root 에 붙어 있다)
  const parts = {
    tower: new THREE.Group(),       // 탑신 · 전망대 드럼 · 마스트
    plaza: new THREE.Group(),       // 서울타워플라자 건물 · 매표동 · 승강탑
    pavilion: new THREE.Group(),    // 팔각정과 돌계단 기단
    props: new THREE.Group(),       // 난간 · 차단기 · 성곽 · 벤치 같은 소품
    // 매 프레임 불리는 함수와 치울 때 부를 함수를 넣어 두는 자리 (물리 소품이나 점등 같은 것)
    hooks: { update: [], dispose: [] },
    plazaShape: { ...PLAZA, q: plazaQ },     // 광장 타원 (바닥 y=0)
    groundAt,                                  // 광장 밖 사면까지 포함한 땅 높이 (소품·나무를 앉힐 때)
    reserved: RESERVED,
  };
  parts.tower.name = 'part-tower'; parts.plaza.name = 'part-plaza'; parts.pavilion.name = 'part-pavilion'; parts.props.name = 'part-props';
  root.add(parts.tower, parts.plaza, parts.pavilion, parts.props);
  addTowerBody(parts, { textures, atmosphere });   // 숲을 심기 전에 불러서 KBS 자리 보정이 반영되게 한다는 뜻 (AG-B)
  addProps(parts, { textures, atmosphere });   // 소품도 숲 전에 불러서 숲이 소품 자리를 비키게 한다는 뜻 (AG-M)

  const reserved = (x, z) => RESERVED.some((r) => Math.hypot(x - r.x, z - r.z) < r.r);
  const summit = buildSummit({ textures, extraKeepOut: reserved });
  root.add(summit.group);
  const skyline = buildSkyline({ textures, atmosphere });
  root.add(skyline.group);

  // ---------- 밤 (AG-S): 원경 창 색을 다채롭게 바꾸고, 선언한 광원과 탑신 LED 를 얹는다는 뜻 ----------
  const colorful = cityBlockMaterial({ hues: CITY_WINDOW_HUES, gain: 0.5 });   // 건물 재질은 모든 조각이 하나를 같이 써서 한 번에 갈아 끼운다는 뜻
  skyline.group.traverse((o) => { if (o.isInstancedMesh && o.material.userData.cityBlock) o.material = colorful; });
  const night = createNight({ atmosphere });
  night.addLights(NIGHT_LIGHTS, { lampHeads: parts.propsInfo?.lampHeads, heightAt: (x, z) => groundAt(x, z), atBearing, moundH, riverCenterAt, riverDist, riverHalf: RIVER_HALF });
  root.add(night.root, night.lights);
  const led = connectTowerLed(parts.led);
  parts.tower.add(led.halo);
  parts.hooks.update.push(() => night.update(), (dt, env) => led.update(dt, env));
  parts.night = night; parts.towerLed = led;

  // 충돌은 광장 바닥 하나만 있으면 된다는 뜻 (타원을 감싸는 상자)
  physics?.addStaticBox({ x: PLAZA.cx, y: -1, z: PLAZA.cz, hx: PLAZA.ax, hy: 1, hz: PLAZA.az });

  // 샷 계약(focus). size 는 광장 크기라서 hero 가 광장 가장자리쯤에서 찍는다는 뜻 (타워 구도는 AG-M 이 샷마다 좌표를 덮어쓴다)
  const focus = {
    center: new THREE.Vector3(0, 12, 8),
    size: 70,
    height: 40,
    front: new THREE.Vector3(0, 0, 1),
    eye: 1.65,
    clearance: 0.9,
    groundAt: (x, z) => Math.max(0, groundAt(x, z)),
    walk: { from: new THREE.Vector3(0, 1.65, 62), to: new THREE.Vector3(0, 1.65, 26), look: new THREE.Vector3(0, 28, 0) },
    details: [
      // 남쪽 난간에서 도시와 한강 쪽을 내려다보는 자리
      { pos: new THREE.Vector3(18, 1.7, -42), look: new THREE.Vector3(-30, -6, -400) },
      // 북쪽 광장 가장자리 나무 줄
      { pos: new THREE.Vector3(-34, 1.8, 66), look: new THREE.Vector3(30, 7, 46) },
      // 팔각정 자리 쪽 서쪽 가장자리
      { pos: new THREE.Vector3(40, 1.8, 20), look: new THREE.Vector3(82, 5, 42) },
    ],
  };

  // 타워는 건물용 공식(눈높이에서 건물 앞면)으로 찍으면 밑동만 나온다. 샷마다 좌표를 직접 준다는 뜻.
  // 236m 짜리는 땅에서 올려다보는 샷(hero·low·walk)과 높이에서 보는 샷(drone·crane·deck)을 섞는다
  const TOWER = new THREE.Vector3(0, 0, 0);
  const eyeAt = (x, z, h = 1.7) => new THREE.Vector3(x, Math.max(0, groundAt(x, z)) + h, z);
  const heroA = eyeAt(-22, 94), heroB = eyeAt(-6, 90);       // 광장 북쪽 가장자리에서 올려다본다는 뜻
  const lowA = eyeAt(-10, 34), lowB = eyeAt(6, 30);           // 탑신 밑동 가까이서 거의 수직으로 올려다본다는 뜻
  const craneA = eyeAt(81, 135, 3), craneB = eyeAt(81, 135, 38);   // 케이블카 승강장 쪽 사면 위에서 솟아오른다는 뜻
  const mid = (h) => new THREE.Vector3(0, h, 0);
  focus.shots = {
    hero: {
      from: { position: heroA, target: aimUp(heroA, TOWER, 33), fov: 68, focusDistance: focusAt(heroA, aimUp(heroA, TOWER, 33), mid(80)), near: 1 },
      to: { position: heroB, target: aimUp(heroB, TOWER, 36) },
      min: 8, max: 10,
    },
    low: {
      from: { position: lowA, target: aimUp(lowA, TOWER, 70), fov: 64, focusDistance: 60, near: nearFor(12) },
      to: { position: lowB, target: aimUp(lowB, TOWER, 76) },
      min: 8, max: 10,
    },
    drone: orbit({
      center: TOWER, radius: [150, 120], height: [110, 215], angle: [-35, 45],
      aimY: [105, 140], fov: 54, focusDistance: [170, 160], near: nearFor(40),
    }),
    crane: {
      from: { position: craneA, target: mid(70), fov: 58, focusDistance: 170, near: 1 },
      to: { position: craneB, target: mid(110) },
      min: 8, max: 10,
    },
    deck: {   // 전망대 높이(약 130m)에서 남쪽 도시와 한강을 내려다본다는 뜻
      label: '전망대',
      from: { position: new THREE.Vector3(14, 128, 38), target: new THREE.Vector3(-30, 40, -400), fov: 62, focusDistance: 400, near: 2 },
      to: { position: new THREE.Vector3(-14, 128, 38), target: new THREE.Vector3(40, 40, -400) },
      min: 8, max: 10,
    },
  };
  focus.walk = { ...focus.walk, rise: 90, fov: 58, focusDistance: 70, near: 0.6 };

  addPavilion(parts, { textures, atmosphere, physics, focus });   // 팔각정은 focus 가 있어야 디테일 샷 자리를 덮어쓴다 (AG-F2)

  return {
    root, focus, parts,
    // 타워 꼭대기(236m) 그림자가 광장까지 닿도록 광선 여유를 키운다는 뜻 (낮은 해 기준, 근거는 parts/22 기록 §3)
    shadow: { lightMargin: 1100 },
    update(dt, env) { for (const fn of parts.hooks.update) fn(dt, env); },
    dispose() { for (const fn of parts.hooks.dispose) fn(); },
    stats: { blocks: skyline.blockCount, trees: summit.forest.userData.count },
  };
}
