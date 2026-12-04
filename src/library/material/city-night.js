// 도시 원경 재질 세 가지: 건물(낮엔 유리 창, 밤엔 켜진 창), 도시 바닥(밤엔 가로등 줄), 강 띠(하늘 반사).
// 밤 불빛은 대기의 lamps 값(0 낮 → 1 밤, 시계가 정한다)에 묶여서 시계와 같이 켜진다는 뜻
import * as THREE from 'three/webgpu';
import {
  float, vec2, vec3, vec4, mix, smoothstep, step, floor, fract, abs, max, pow, dot, reflect, normalize,
  texture, length, positionWorld, positionLocal, normalLocal, cameraPosition, attribute, hash as nodeHash,
} from 'three/tsl';
import { hazeLink } from '../../render/haze-link.js';

const lamps = () => hazeLink.uniforms.lamps;

/**
 * 건물 재질. 지오메트리의 'blk'(폭·높이·깊이·씨앗, 인스턴스마다) 속성과 인스턴스 색을 읽는다는 뜻.
 * 창은 면을 따라 칸(폭 약 3m, 한 층 3.5m)으로 나눠 찍고, 칸마다 해시로 켜짐을 정한다.
 * 멀면 창 하나가 한 픽셀보다 작아 지글거리니까 거리에 따라 평균 밝기로 녹인다.
 * gain 은 밤 창 세기(기본 0.95). 색이 다채로울 땐 밝기를 낮춰야 흰색으로 날아가지 않는다.
 * hues 는 밤 창 색 분포라는 뜻: [{ color:[r,g,b](선형), w:비율 }]. 안 주면 예전 그대로 따뜻한 쪽 72% · 차가운 쪽 28% 라서 다른 명소는 안 바뀐다
 */
export function cityBlockMaterial({ hues = null, gain = 0.95 } = {}) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.88, metalness: 0 });
  const blk = attribute('blk', 'vec4');
  const lp = positionLocal.mul(blk.xyz);                       // 건물 몸 좌표(m). y 는 바닥에서의 높이
  const n = normalLocal;
  const sideFace = float(1).sub(step(0.5, abs(n.y)));          // 옆면이면 1, 지붕이면 0
  const zFace = step(0.5, abs(n.z));                           // z 방향 면이면 x 를 따라 창이 늘어선다는 뜻
  const along = mix(lp.z, lp.x, zFace);
  const colW = float(2.8).add(blk.w.mul(1.7));
  const salt = n.x.mul(1.3).add(n.z.mul(2.1)).add(blk.w.mul(1000));
  const dist = length(positionWorld.sub(cameraPosition));

  // 창 격자 한 겹. scale 이 2배면 칸도 2배라서 멀리서도 창이 한 픽셀보다 크게 남는다는 뜻
  const grid = (scale) => {
    const cu = along.div(colW.mul(scale)), cv = lp.y.div(float(3.5).mul(scale));
    const cell = vec2(floor(cu), floor(cv));
    const fu = fract(cu), fv = fract(cv);
    const win = step(0.14, fu).mul(step(fu, 0.86)).mul(step(0.22, fv)).mul(step(fv, 0.78)).mul(sideFace);
    const h1 = nodeHash(cell.x.add(cell.y.mul(57.1)).add(salt.mul(13.7)).add(scale.mul(3.1)));
    const h2 = nodeHash(cell.x.mul(3.3).add(cell.y.mul(11.7)).add(salt).add(9.1).add(scale));
    return { win, h1, h2 };
  };
  // 거리에 따라 격자 크기를 2배씩 키우고, 두 단계를 부드럽게 섞어서 단계가 바뀌는 줄이 안 보이게 한다는 뜻
  const lvl = dist.div(300).add(1).log2();
  const t = fract(lvl);
  const s0 = float(2).pow(floor(lvl)), s1 = s0.mul(2);
  const g0 = grid(s0), g1 = grid(s1);

  // 낮: 창은 하늘을 비춘 어두운 유리색, 지붕은 약간 더 어둡게
  const glassDay = vec3(0.13, 0.17, 0.21);
  const wallTone = float(1).sub(float(0.18).mul(float(1).sub(sideFace)));
  const dayWin = mix(g0.win, g1.win, t).mul(0.78);
  m.colorNode = mix(vec3(1, 1, 1).mul(wallTone), glassDay, mix(dayWin, float(0.3).mul(sideFace), smoothstep(1500, 6000, dist)));

  // 밤: lamps 가 오를수록 켜진 칸이 늘고, 건물마다 밝기 성향이 다르다는 뜻
  const bright = nodeHash(blk.w.mul(91.7)).mul(0.4).add(0.1);
  const litFrac = lamps().mul(bright).mul(0.8).clamp(0, 1);
  const warm = vec3(1.0, 0.74, 0.44), cool = vec3(0.74, 0.88, 1.0);
  const on = (g) => g.win.mul(step(g.h1, litFrac));
  const pick = mix(g0.h2, g1.h2, step(0.5, t));
  let tint = mix(warm, cool, step(0.72, pick));
  if (hues?.length) {
    // 비율을 누적해서 해시값이 어느 구간인지로 색을 고른다는 뜻
    // 건물의 65% 는 한 건물이 한 색(사무 빌딩은 LED 흰색, 간판 건물은 분홍처럼)이라 멀리서도 색 덩어리가 남는다는 뜻
    const whole = step(0.35, nodeHash(blk.w.mul(13.1).add(2.2)));
    const sel = mix(pick, nodeHash(blk.w.mul(47.3).add(5.1)), whole);
    const total = hues.reduce((a, h) => a + h.w, 0);
    let acc = 0;
    tint = vec3(...hues[0].color);
    for (let i = 1; i < hues.length; i++) {
      acc += hues[i - 1].w / total;
      tint = mix(tint, vec3(...hues[i].color), step(acc, sel));
    }
  }
  m.emissiveNode = tint.mul(mix(on(g0), on(g1), t)).mul(gain);
  m.userData.cityBlock = true;
  return m;
}

/**
 * 도시 바닥 재질. 낮엔 회갈색 포장과 골목, 밤엔 큰길·골목의 가로등 줄과 번화가 번짐이라는 뜻.
 * 줄은 격자(90m)를 노이즈로 휘어 잡고, 멀수록 줄 대신 평균 빛으로 녹인다
 */
export function cityGroundMaterial(textures) {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 });
  const tex = texture(textures.noise);
  const p = positionWorld.xz;
  const dist = length(positionWorld.sub(cameraPosition));
  const big = tex.sample(p.div(2400)).r;                        // 번화가·주택가 구역
  const mid = tex.sample(p.div(300)).g;
  const fine = tex.sample(p.div(24)).b;
  const warp = tex.sample(p.div(2200)).a.sub(0.5).mul(40);
  const q = p.add(vec2(warp, warp.mul(-0.7)));
  // 큰길(약 180m 격자 · 폭 14m)과 골목(약 60m 격자 · 폭 5m)이라는 뜻
  const lineAt = (period, width) => {
    const gx = abs(fract(q.x.div(period)).sub(0.5)).mul(period);
    const gy = abs(fract(q.y.div(period)).sub(0.5)).mul(period);
    const half = period / 2 - width / 2;
    return max(step(half, gx), step(half, gy));
  };
  const road = max(lineAt(180, 14), lineAt(60, 5).mul(0.55));
  const roadFar = mix(road, float(0.2), smoothstep(500, 2200, dist));

  const day = mix(vec3(0.25, 0.235, 0.21), vec3(0.17, 0.2, 0.14), smoothstep(0.55, 0.75, big));   // 회갈색 시가지에 공원 초록이 섞인다는 뜻
  const tone = mix(float(0.88), float(1.14), mid.mul(0.6).add(fine.mul(0.4)));
  m.colorNode = mix(day.mul(tone), vec3(0.1, 0.1, 0.1), roadFar.mul(0.6));

  const dense = smoothstep(0.3, 0.65, big).mul(0.7).add(0.3);   // 번화가일수록 밝다는 뜻
  const sodium = vec3(1.0, 0.6, 0.26), led = vec3(0.88, 0.94, 1.0);
  const lampTint = mix(sodium, led, smoothstep(0.45, 0.7, mid));
  const spark = step(0.74, fine).mul(smoothstep(300, 60, dist));    // 가까울 땐 불빛 알갱이도 보인다는 뜻
  const litHere = attribute('lit', 'float');
  m.emissiveNode = lampTint.mul(roadFar.mul(dense).add(spark.mul(0.35)).add(dense.mul(0.04))).mul(lamps()).mul(litHere).mul(0.5);
  return m;
}

/**
 * 강 띠 재질. 하늘을 비추는 얇은 거울이고, 밤엔 양쪽 둑의 불빛이 길게 늘어진 줄무늬로 비친다는 뜻.
 * 물결 시뮬레이션이 아니라 평면이라서 파도 모양은 노이즈 한 장이 전부다
 */
export function riverBandMaterial(textures, atmosphere) {
  const m = new THREE.MeshBasicNodeMaterial({ fog: true });
  const tex = texture(textures.noise);
  const u = hazeLink.uniforms;
  const P = positionWorld;
  const V = normalize(cameraPosition.sub(P));
  // 바람결 잔물결로 법선을 살짝 흔든다는 뜻
  const rip = tex.sample(P.xz.div(vec2(60, 24))).rg.sub(0.5);
  const N = normalize(vec3(rip.x.mul(0.05), 1, rip.y.mul(0.05)));
  const cosT = max(dot(N, V), 0.001);
  const fres = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosT), 5)));
  const R = reflect(V.negate(), N);
  const Rs = normalize(vec3(R.x, max(R.y, 0.02), R.z));
  const sky = atmosphere.skyReflect(Rs);
  const deep = vec3(0.045, 0.075, 0.09);
  const body = deep.mul(u.mid.mul(0.6).add(u.horizonAway.mul(0.25)).add(0.04));
  // 해가 비치는 반짝임
  const glint = pow(max(dot(Rs, u.sunDir), 0), 500).mul(18).add(pow(max(dot(Rs, u.sunDir), 0), 50).mul(0.35));
  const lit = mix(body, sky, fres.mul(0.92)).add(u.sunColor.mul(glint).mul(u.sunVisible).mul(fres.mul(6).add(0.15).clamp(0, 1)));
  // 밤: 둑 쪽 불빛이 남북으로 길게 늘어진 줄무늬라는 뜻
  const streakA = tex.sample(vec2(P.x.div(14), P.z.div(210))).g;
  const streakB = tex.sample(vec2(P.x.div(5), P.z.div(90)).add(0.37)).b;
  const streak = smoothstep(0.62, 0.9, streakA.mul(0.6).add(streakB.mul(0.4)));
  const bank = tex.sample(vec2(P.x.div(900), 0.5)).r.mul(0.7).add(0.5);   // 구간마다 번화한 정도가 다르다는 뜻
  const nightLight = vec3(1.0, 0.7, 0.4).mul(streak).mul(bank).mul(fres.mul(2.5).add(0.12).clamp(0, 1));
  m.colorNode = lit.add(nightLight.mul(u.lamps).mul(0.12));
  return m;
}
