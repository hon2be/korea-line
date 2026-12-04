// One atmosphere for everything: the sky dome, the aerial-perspective fog, the environment light and the
// water's sky reflection all call the same functions with the same uniforms, so distant land dissolves into
// exactly the colour of the sky behind it.
import * as THREE from 'three/webgpu';
import {
  Fn, vec2, vec3, vec4, float, exp, abs, select, max, min, dot, mix, pow, smoothstep, length, normalize,
  positionWorld, positionLocal, cameraPosition, positionWorldDirection, output, texture, time, fract, floor, sin, step,
  cameraProjectionMatrix, modelViewMatrix, If, cross, sqrt,
} from 'three/tsl';
import { g } from './globals.js';
import { deg } from '../core/math.js';
import { createFarRidges } from './ridges.js';
import { STARS, starVector } from './celestial.js';
import { hazeLink } from './haze-link.js';

export function createAtmosphere({ renderer, scene, textures }) {
  const u = {
    sunDir: g(new THREE.Vector3(0, 0.15, 1)),     // true direction toward the sun (may dip below the horizon)
    lightDir: g(new THREE.Vector3(0, 0.15, 1)),   // direction of the key light (never below 1.8°)
    sunTan: g(0.15),                              // tan(true elevation), compared with baked horizon tangents
    sunColor: g(new THREE.Color()),
    sunIntensity: g(5),
    sunVisible: g(1),
    zenith: g(new THREE.Color()), mid: g(new THREE.Color()),
    horizonSun: g(new THREE.Color()), horizonAway: g(new THREE.Color()),
    glow: g(new THREE.Color()), glowStrength: g(1),
    fogSun: g(new THREE.Color()), fogAway: g(new THREE.Color()),
    fogDensity: g(0.0002), valleyDensity: g(0.0018),
    valleyBase: g(-30), valleyFalloff: g(1 / 19),
    cloudLit: g(new THREE.Color()), cloudShade: g(new THREE.Color()), cloudAmount: g(0.45),
    overcast: g(0),                               // 날씨: 하늘 전체를 덮는 구름층(0 맑음 ~ 1 꽉 낌)
    cloudShift: g(new THREE.Vector2()),
    cloudShiftHigh: g(new THREE.Vector2()),       // 높은 구름(권운)이 흘러간 거리
    cloudShiftBar: g(new THREE.Vector2()),        // 낮게 깔린 띠구름이 흘러간 거리(띠 좌표계 기준)
    cloudMorph: g(new THREE.Vector2()),           // 구름 결이 천천히 변하는 양
    cloudLight: g(new THREE.Vector3(0, 0.2, 1)),  // 구름을 비추는 빛 쪽 방향(낮엔 해, 밤엔 달)
    cloudLightStep: g(new THREE.Vector2()),       // 구름 밝기 기울기를 재는 한 걸음(수평 성분)
    cloudMoonLit: g(0),                           // 달빛이 구름을 비추는 정도
    blush: g(0),                                  // 노을 번짐
    sunFlat: g(new THREE.Vector2(0, 1)),          // 해 방위(수평 단위벡터 x, z)
    barFrame: g(new THREE.Vector2(0, 1)),         // 띠구름 결 방향(그날 일몰 방위)
    moonDir: g(new THREE.Vector3(0, -1, 0)),
    moonBright: g(new THREE.Vector3(1, 0, 0)),    // 달에서 해 쪽(밝은 가장자리) 방향
    moonPhase: g(new THREE.Vector2(0, 1)),        // sin·cos(위상각)
    moonColor: g(new THREE.Color()),
    moonVis: g(0), moonGain: g(1), moonNight: g(1), moonSky: g(0),
    eqX: g(new THREE.Vector3(1, 0, 0)), eqY: g(new THREE.Vector3(0, 1, 0)), eqZ: g(new THREE.Vector3(0, 0, 1)),   // 건물 좌표 → 별자리 적도 좌표 행
    starPhase: g(0),
    stars: g(0),
    groundBounce: g(new THREE.Color()),
    bounce: g(new THREE.Color()),                 // warm light thrown back by the sunlit country (shadow fill)
    groundFill: g(1),                             // share of the sky light that reaches ground and crop
    lamps: g(0),                                  // 0 in daylight → 1 when lamps and windows are lit
    ridgeScale: g(1),                             // 명소가 하늘에 그린 먼 능선의 키 배율(1 이면 그대로)
    hazeScale: g(1),                              // interiors and tunnels dim the haze
  };

  const sunFlat = u.sunFlat;

  // 명소가 박무층의 바닥 높이·두께·진하기를 바꾸는 자리라는 뜻. 안 정하면 근정전 기본값 (바닥 -30m, 두께 19m, 시간대 값 그대로)
  const mist = { scale: 1, fog: 1 };
  const MIST_DEFAULT = { valleyBase: -30, valleyFalloff: 1 / 19, valleyScale: 1, fogScale: 1, ridgeScale: 1 };

  /** Colour of the air looking along rd: what distant things fade into. */
  const hazeColor = Fn(([rd]) => {
    const flat = normalize(rd.xz.add(vec2(1e-5, 0)));
    const toward = max(dot(flat, sunFlat), 0).toVar();
    const side = pow(toward, 3);
    const base = mix(u.fogAway, u.fogSun, side).toVar();
    const mu = max(dot(rd, u.sunDir), 0).toVar();
    base.addAssign(u.glow.mul(pow(mu, 7).mul(0.2).add(pow(mu, 48).mul(0.45))).mul(u.glowStrength));
    return base;
  });

  hazeLink.hazeColor = hazeColor;
  hazeLink.uniforms = u;

  /** Optical depth of the valley mist integrated analytically along the view ray. */
  const valleyDepth = Fn(([ro, rd, dist]) => {
    const k = u.valleyFalloff;
    const x = max(k.mul(rd.y).mul(dist), -40.0).toVar();
    const flat = abs(x).lessThan(1e-3);
    const safeX = select(flat, float(1.0), x);
    const factor = select(flat, float(1.0).sub(x.mul(0.5)), float(1.0).sub(exp(safeX.negate())).div(safeX));
    const atEye = exp(min(k.negate().mul(ro.y.sub(u.valleyBase)), 2.2));
    return u.valleyDensity.mul(atEye).mul(dist).mul(factor);
  });

  /** Transmittance (rgb) and in-scattered colour between the camera and a world point. */
  const aerialAt = Fn(([world]) => {
    const v = world.sub(cameraPosition).toVar();
    const dist = length(v).toVar();
    const rd = v.div(max(dist, 1e-4)).toVar();
    // Nothing happens in the first stretch, so near subjects keep their full contrast.
    const air = max(dist.sub(35), 0);
    const depth = u.fogDensity.mul(air).add(valleyDepth(cameraPosition, rd, dist).mul(smoothstep(20, 220, dist)));
    const T = exp(vec3(0.9, 1.0, 1.16).mul(depth.mul(u.hazeScale)).negate()).toVar();
    return vec4(hazeColor(rd), dot(T, vec3(1 / 3)));
  });

  const fogNode = Fn(() => {
    const v = positionWorld.sub(cameraPosition).toVar();
    const dist = length(v).toVar();
    const rd = v.div(max(dist, 1e-4)).toVar();
    const air = max(dist.sub(35), 0);
    const depth = u.fogDensity.mul(air).add(valleyDepth(cameraPosition, rd, dist).mul(smoothstep(20, 220, dist)));
    const T = exp(vec3(0.9, 1.0, 1.16).mul(depth.mul(u.hazeScale)).negate()).toVar();
    return vec4(output.rgb.mul(T).add(hazeColor(rd).mul(T.oneMinus())), output.a);
  })();

  const noiseTex = texture(textures.noise);
  const cloudDensity = Fn(([p]) => {
    const a = noiseTex.sample(p).r;
    const b = noiseTex.sample(p.mul(3.17).add(vec2(0.31, 0.77)).add(u.cloudMorph)).g;
    const c = noiseTex.sample(p.mul(9.3).add(u.cloudMorph.mul(1.7))).b;
    return a.mul(0.68).add(b.mul(0.24)).add(c.mul(0.08));
  });

  const ridges = createFarRidges({ u, textures, sunFlat, hazeColor });

  /**
   * Sky radiance toward rd (linear HDR).
   * disc: draw the sun. clouds: draw clouds. ground: paint the lower hemisphere as lit land (env map).
   * bars: the long low cloud bars. far: lay the distant ridge lines over it; pixel is the width of one
   * pixel for their edges.
   */
  const makeSky = ({ disc, clouds, ground, bars = clouds, far = false, pixel = null }) => Fn(([dirIn]) => {
    const rd = normalize(dirIn).toVar();
    const el = rd.y.toVar();
    const up = max(el, 0).toVar();
    const flat = normalize(rd.xz.add(vec2(1e-5, 0)));
    // Rounding can push the base a hair below zero opposite the sun, and pow() of a negative is NaN.
    const side = pow(max(dot(flat, sunFlat).mul(0.5).add(0.5), 0.0), 3.2).toVar();
    const horizon = mix(u.horizonAway, u.horizonSun, side);
    const col = mix(horizon, u.mid, smoothstep(0.0, 0.24, up)).toVar();
    col.assign(mix(col, u.zenith, smoothstep(0.08, 0.78, up)));

    const mu = max(dot(rd, u.sunDir), 0).toVar();
    // The wide soft glare around a low sun, widening into a warm band along the horizon.
    const glare = pow(mu, 5).mul(0.2).add(pow(mu, 28).mul(0.42)).add(pow(mu, 240).mul(1.1));
    col.addAssign(u.glow.mul(glare).mul(u.glowStrength));
    col.addAssign(u.glow.mul(exp(up.mul(-13)).mul(side).mul(0.22)).mul(u.glowStrength));
    // 달 둘레의 번짐. 밤하늘이 달 쪽으로 살짝 밝아진다는 뜻
    const mum = max(dot(rd, u.moonDir), 0).toVar();
    col.addAssign(u.moonColor.mul(pow(mum, 14).mul(0.0007).add(pow(mum, 160).mul(0.006))).mul(u.moonSky));

    // 구름이 하늘을 얼마나 덮었는지. 별과 해·달 원반을 가릴 때 쓴다는 뜻
    const cloudCover = float(0).toVar();

    if (clouds) {
      // 맑은 날 적운: 큰 결 노이즈로 모양을 잡고, 빛 쪽으로 한 걸음 옮긴 밀도와 비교해 밝기를 준다.
      // 빛 방향은 낮엔 해, 밤엔 달(천체 계산)이고, 한 걸음의 수평 길이가 빛 고도를 따라 줄어든다는 뜻
      const proj = rd.xz.div(up.add(0.11)).toVar();
      const p = proj.mul(0.115).add(u.cloudShift).toVar();
      const d0 = cloudDensity(p).toVar();
      const d1 = cloudDensity(p.add(u.cloudLightStep));
      const cover = u.cloudAmount;
      const body = smoothstep(float(0.74).sub(cover.mul(0.34)), float(0.9).sub(cover.mul(0.26)), d0).toVar();
      const lit = d0.sub(d1).mul(7).add(0.45).add(u.cloudLight.y.mul(0.25)).clamp(0, 1);
      const thin = body.mul(body.oneMinus()).mul(4);
      const cumulus = mix(u.cloudShade, u.cloudLit, lit).toVar();
      cumulus.addAssign(u.glow.mul(pow(mu, 10).mul(thin).mul(1.5).add(pow(mu, 3).mul(0.1))));
      // 노을 번짐: 해 쪽 구름 아랫면이 해색으로 물든다
      const sunSide = pow(max(dot(flat, sunFlat), 0), 2);
      cumulus.addAssign(u.glow.mul(u.blush).mul(sunSide).mul(lit.mul(0.7).add(0.3)).mul(0.28));
      // 달빛: 몸통을 은은히 밝히고 가장자리가 은빛으로 빛난다
      cumulus.addAssign(u.moonColor.mul(u.cloudMoonLit).mul(lit.mul(0.6).add(0.15)).mul(0.12));
      cumulus.addAssign(u.moonColor.mul(u.cloudMoonLit).mul(pow(mum, 10).mul(thin).mul(1.4).add(pow(mum, 3).mul(0.05))).mul(0.5));
      const fade = smoothstep(0.012, 0.2, up);
      const cumAlpha = body.mul(fade).mul(0.92);
      col.assign(mix(col, cumulus, cumAlpha));

      // 높이 뜬 권운 줄기는 마지막 빛을 받는다. 바람이 더 빠르고 방향이 조금 다르다는 뜻
      const q = proj.mul(vec2(0.032, 0.115)).add(u.cloudShiftHigh).add(vec2(0.37, 0.13));
      const streak = noiseTex.sample(q).g.mul(0.7).add(noiseTex.sample(q.mul(4.1)).b.mul(0.3));
      const veil = smoothstep(0.56, 0.86, streak).mul(smoothstep(0.05, 0.3, up)).mul(0.5).mul(body.oneMinus());
      col.assign(mix(col, u.cloudLit.mul(1.08).add(u.glow.mul(pow(mu, 4).mul(0.35))).add(u.moonColor.mul(u.cloudMoonLit).mul(0.06)), veil));
      cloudCover.assign(float(1).sub(cumAlpha.oneMinus().mul(veil.oneMinus())));

    }

    if (bars) {
      // 낮게 깔린 긴 띠구름. 결은 그날 일몰 방위를 가로지르고(바람 따라 흘러간다), 해 쪽은 금빛, 반대쪽은 흐릿하다는 뜻
      const reach = up.add(0.085);
      const along = dot(rd.xz, u.barFrame).div(reach).toVar();
      const across = rd.x.mul(u.barFrame.y).sub(rd.z.mul(u.barFrame.x)).div(reach).toVar();
      const drift = u.cloudShiftBar;
      const field = noiseTex.sample(vec2(across.mul(0.042), along.mul(0.21)).add(drift)).g.mul(0.68)
        .add(noiseTex.sample(vec2(across.mul(0.15), along.mul(0.62)).add(drift.mul(1.6)).add(vec2(0.43, 0.29))).b.mul(0.32)).toVar();
      const body = smoothstep(0.545, 0.72, field);
      const band = smoothstep(0.03, 0.085, up).mul(smoothstep(0.46, 0.17, up));
      const burning = u.cloudLit.mul(1.1).add(u.glow.mul(pow(mu, 3).mul(0.42).add(pow(mu, 16).mul(0.75))).mul(u.glowStrength));
      const dull = mix(col, u.cloudShade, 0.42);
      const bar = mix(dull, burning, smoothstep(0.6, 0.76, field));
      const barAlpha = body.mul(band).mul(0.78);
      col.assign(mix(col, bar, barAlpha));
      cloudCover.assign(float(1).sub(cloudCover.oneMinus().mul(barAlpha.oneMinus())));
    }

    if (clouds) {
      // 비·눈이 오는 날: 하늘 전체를 덮는 회색 구름층. 띠구름까지 다 그린 뒤에 덮어서 띠구름이 비쳐 나오지 않게 한다는 뜻.
      // 결은 느리게 흐르고 위쪽일수록 두껍게 어둡다
      const ovProj = rd.xz.div(up.add(0.11));
      const ovp = ovProj.mul(0.07).add(u.cloudShift.mul(0.5));
      const ovDetail = noiseTex.sample(ovp).g.mul(0.6).add(noiseTex.sample(ovp.mul(3.3).add(u.cloudMorph)).b.mul(0.4));
      const ovTone = ovDetail.mul(0.8).add(0.1).sub(up.mul(0.18)).clamp(0, 1);
      const ovCol = mix(u.cloudShade, u.cloudLit, ovTone);
      const ovAlpha = u.overcast.mul(0.94);
      col.assign(mix(col, ovCol, ovAlpha));
      cloudCover.assign(float(1).sub(cloudCover.oneMinus().mul(ovAlpha.oneMinus())));
    }

    // Meet the haze exactly at the horizon so there is never a seam between land and sky.
    col.assign(mix(hazeColor(rd), col, smoothstep(0.0, 0.075, up)));

    if (ground) {
      col.assign(mix(col, u.groundBounce, smoothstep(0.0, 0.22, el.negate())));
    } else {
      col.assign(mix(col, hazeColor(rd), step(el, 0)));
    }

    if (disc) {
      // 날카로운 원반 없이: 하얗게 단 중심이 넓은 번짐으로 녹는다(낮은 해를 렌즈로 본 모양). 블룸이 중심과 안쪽 번짐을 집는다.
      // 구름이 낀 만큼 중심은 가려지고 번짐은 남는다는 뜻
      const ang = length(rd.sub(u.sunDir)).toVar();
      const core = exp(ang.mul(ang).mul(-1 / (0.0082 * 0.0082))).mul(24).mul(float(1).sub(cloudCover.mul(0.6)));
      const halo = exp(ang.mul(-1 / 0.019)).mul(2.6).add(exp(ang.mul(-1 / 0.075)).mul(0.42));
      const tint = mix(u.sunColor, vec3(1.0, 0.93, 0.82), exp(ang.mul(-70)).mul(0.55));
      col.addAssign(tint.mul(core.add(halo)).mul(u.sunVisible).mul(smoothstep(-0.004, 0.006, el)).mul(float(1).sub(u.overcast.mul(0.97))));

      // 별: 해 질 때부터 보이고, 적도 좌표에 붙어서 항성시를 따라 북극성 둘레를 돈다. 구름과 달빛에 가려진다는 뜻
      const rdEq = vec3(dot(rd, u.eqX), dot(rd, u.eqY), dot(rd, u.eqZ)).toVar();
      const starVeil = float(1).sub(cloudCover).mul(float(1).sub(u.moonSky.mul(0.45))).mul(smoothstep(0.06, 0.35, up)).toVar();
      If(u.stars.greaterThan(0.01), () => {
        const cell = rdEq.mul(380).toVar();
        const h = fract(sin(dot(floor(cell), vec3(12.9898, 78.233, 37.719))).mul(43758.5453));
        const dotShape = smoothstep(0.38, 0.0, length(fract(cell).sub(0.5)));
        const twinkle = sin(u.starPhase.add(h.mul(400))).mul(0.25).add(0.75);
        const faint = smoothstep(0.9965, 1.0, h).mul(dotShape).mul(twinkle).mul(1.6);
        // 밝은 별 33개(별자리와 북극성)는 실제 좌표에 둔다
        const bright = float(0).toVar();
        for (const [, ra, dec, mag] of STARS) {
          const v = starVector(ra, dec);
          const sigma = 0.0011 + 0.00045 * Math.max(0, 1.2 - mag * 0.5);
          const dd = length(rdEq.sub(vec3(v[0], v[1], v[2])));
          bright.addAssign(exp(dd.mul(dd).mul(-1 / (sigma * sigma))).mul(1.6 * Math.pow(10, -0.12 * mag)));
        }
        col.addAssign(vec3(0.75, 0.82, 1.0).mul(faint.add(bright.mul(twinkle.mul(0.5).add(0.6)))).mul(u.stars).mul(starVeil));
      });

      // 달: 위상을 가진 공. 밝은 쪽이 해를 향하고 어두운 쪽은 지구그늘(지구조)만 아주 약하게 보인다는 뜻
      const cosA = dot(rd, u.moonDir).toVar();
      const rM = 0.0065;                                        // 실제 반지름(0.0045rad)의 약 1.4배, 영상용 과장
      const v = rd.sub(u.moonDir.mul(cosA)).toVar();
      const e2 = cross(u.moonDir, u.moonBright);
      const mx = dot(v, u.moonBright).div(rM).toVar();
      const my = dot(v, e2).div(rM).toVar();
      const r = sqrt(mx.mul(mx).add(my.mul(my))).toVar();
      const px = (pixel ?? float(0.0007)).div(rM);
      const inside = smoothstep(float(1).add(px), float(1).sub(px), r).mul(step(0, cosA)).mul(u.moonVis).toVar();
      const mz = sqrt(max(float(1).sub(r.mul(r)), 0));
      const ndl = mx.mul(u.moonPhase.x).add(mz.mul(u.moonPhase.y));
      const phaseLit = smoothstep(-0.03, 0.07, ndl);
      // 바다(어두운 무늬)와 잔 얼룩은 노이즈로, 가장자리는 살짝 어둡게
      const maria = smoothstep(0.4, 0.6, noiseTex.sample(vec2(mx, my).mul(0.32).add(0.5)).g);
      const grain = noiseTex.sample(vec2(mx, my).mul(1.7).add(0.23)).b;
      const albedo = mix(0.38, 1.0, maria).mul(grain.mul(0.25).add(0.85)).mul(mz.mul(0.25).add(0.75));
      const litCol = u.moonColor.mul(u.moonGain).mul(albedo);
      const earth = u.moonColor.mul(0.02).mul(u.moonNight);
      const dark = mix(col.mul(0.3).add(earth), col, u.moonNight.oneMinus());
      const moonCol = mix(dark, litCol, phaseLit).toVar();
      col.assign(mix(col, moonCol, inside.mul(float(1).sub(cloudCover.mul(0.85)))));
      // 달 둘레의 둥근 번짐(옅은 구름 위로 달무리처럼 번진다)
      const mAng = length(rd.sub(u.moonDir));
      col.addAssign(u.moonColor.mul(exp(mAng.mul(-1 / 0.016)).mul(0.07).add(exp(mAng.mul(-1 / 0.07)).mul(0.004))).mul(u.moonSky).mul(float(1).sub(cloudCover.mul(0.5))).mul(step(0, cosA)));
    }

    if (far) {
      col.assign(ridges.paint(rd, col, pixel));
      // Veiling glare washes back over whatever stands under the sun.
      col.addAssign(u.glow.mul(pow(mu, 60).mul(0.16).add(pow(mu, 12).mul(0.035))).mul(u.glowStrength).mul(u.sunVisible));
    }
    return col;
  });

  const skyPixel = g(0.0009);          // radians across one pixel of the main view
  const skyVisible = makeSky({ disc: true, clouds: true, ground: false, far: true, pixel: skyPixel });
  // Water and the train's paint evaluate this per pixel, so it carries neither bars nor ridges. The lake's
  // mirror renders the sky dome itself, ridges and all.
  const skyReflect = makeSky({ disc: false, clouds: true, ground: false, bars: false });
  const skyEnvironment = makeSky({ disc: false, clouds: true, ground: true });

  // The dome is drawn after the opaque world, so the expensive sky only shades visible pixels.
  const domeMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
  domeMaterial.colorNode = skyVisible(positionLocal);
  domeMaterial.vertexNode = Fn(() => {
    const clip = cameraProjectionMatrix.mul(vec4(modelViewMatrix.mul(vec4(positionLocal, 0)).xyz, 1));
    return vec4(clip.xy, clip.w, clip.w);
  })();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), domeMaterial);
  dome.frustumCulled = false;
  dome.renderOrder = 1000;
  dome.name = 'sky';
  scene.add(dome);

  scene.fogNode = fogNode;
  scene.background = new THREE.Color(0x000000);

  // Environment light from the same sky, refreshed as the hour changes.
  const envScene = new THREE.Scene();
  envScene.backgroundNode = skyEnvironment(positionWorldDirection);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget = null;
  let lastEnvT = -1e12;
  let envCooldown = 0;
  function refreshEnvironment() {
    if (!envTarget) {
      envTarget = pmrem.fromScene(envScene, 0, 0.1, 10, { size: 256 });
      scene.environment = envTarget.texture;
    } else {
      pmrem.fromScene(envScene, 0, 0.1, 10, { size: 256, renderTarget: envTarget });
    }
  }

  function directionFrom(elevationDeg, out) {
    const el = deg(elevationDeg), f = u.sunFlat.value;
    return out.set(f.x * Math.cos(el), Math.sin(el), f.y * Math.cos(el));
  }

  function apply(p) {
    // 해·달 자리는 시간대(천체 계산)가 건물 좌표로 이미 풀어서 준다는 뜻
    u.sunFlat.value.copy(p.sunFlat);
    u.sunDir.value.copy(p.sunDirW);
    u.lightDir.value.copy(p.keyDir);
    u.sunTan.value = Math.tan(deg(p.sunAlt));
    u.sunColor.value.copy(p.sunColor);
    u.sunIntensity.value = p.sunIntensity;
    u.sunVisible.value = Math.max(0, Math.min(1, (p.sunAlt + 1) / 2));
    u.moonDir.value.copy(p.moonDirW);
    u.moonBright.value.copy(p.moonBright);
    u.moonPhase.value.set(p.moonPhase[0], p.moonPhase[1]);
    u.moonColor.value.copy(p.moonColor);
    u.moonVis.value = p.moonVis;
    u.moonGain.value = p.moonGain;
    u.moonNight.value = 1 - Math.min(1, Math.max(0, (p.sunAlt + 6) / 9));
    u.moonSky.value = p.moonVis * p.moonIllum * u.moonNight.value;
    u.eqX.value.copy(p.skyRows[0]);
    u.eqY.value.copy(p.skyRows[1]);
    u.eqZ.value.copy(p.skyRows[2]);
    u.starPhase.value = p.starPhase;
    u.cloudShift.value.copy(p.cloudShift);
    u.cloudShiftHigh.value.copy(p.cloudShiftHigh);
    u.cloudShiftBar.value.copy(p.cloudShiftBar);
    u.cloudMorph.value.copy(p.cloudMorph);
    u.barFrame.value.copy(p.barFrame);
    u.cloudLight.value.copy(p.cloudLight);
    u.cloudLightStep.value.set(p.cloudLight.x * 0.013, p.cloudLight.z * 0.013);
    u.cloudMoonLit.value = p.cloudMoonLit;
    u.blush.value = p.blush;
    u.zenith.value.copy(p.skyZenith);
    u.mid.value.copy(p.skyMid);
    u.horizonSun.value.copy(p.skyHorizonSun).multiplyScalar(1.12);
    u.horizonAway.value.copy(p.skyHorizonAway);
    u.glow.value.copy(p.skyGlow);
    u.glowStrength.value = p.glow;
    u.fogSun.value.copy(p.fogSun);
    u.fogAway.value.copy(p.fogAway);
    u.fogDensity.value = p.fogDensity * mist.fog;   // 명소가 맑은 겨울 공기처럼 먼 안개를 옅게 할 때 곱한다는 뜻
    u.valleyDensity.value = p.valleyDensity * mist.scale;   // 명소 박무 배율은 시간대·날씨 값 위에 곱한다는 뜻
    u.cloudLit.value.copy(p.cloudLit);
    u.cloudShade.value.copy(p.cloudShade);
    u.cloudAmount.value = p.cloudAmount;
    u.overcast.value = p.overcast ?? 0;
    u.stars.value = p.stars;
    u.lamps.value = p.lamps;
    u.groundBounce.value.copy(p.hemiGround).multiplyScalar(0.8);
    u.bounce.value.copy(p.sunColor).multiplyScalar(p.sunIntensity * 0.036 * u.sunVisible.value);
    u.groundFill.value = p.groundFill;
  }

  return {
    uniforms: u,
    /** 명소가 박무층을 덮어쓴다는 뜻. { valleyBase(m), valleyFalloff(1/m), valleyScale, fogScale(먼 안개 배율), ridgeScale(하늘 능선 키 배율) } 중 준 것만 바꾸고, null 이면 기본값으로 되돌린다 */
    setHaze(h) {
      const v = { ...MIST_DEFAULT, ...(h ?? {}) };
      u.valleyBase.value = v.valleyBase;
      u.valleyFalloff.value = v.valleyFalloff;
      mist.scale = v.valleyScale;
      mist.fog = v.fogScale;
      u.ridgeScale.value = v.ridgeScale;
    },
    hazeColor,
    aerialAt,
    skyReflect,
    skyColor: skyVisible,
    fogNode,
    dome,
    apply,
    directionFrom,
    refreshEnvironment,
    /** Once per frame, before rendering: the far ridges move with the camera. */
    follow(cameraTrue, camera, bufferHeight) {
      ridges.follow(cameraTrue);
      skyPixel.value = (Math.tan((camera.fov * Math.PI) / 360) * 2) / Math.max(1, bufferHeight);
    },
    /** Re-filters the environment only when the hour has visibly moved. */
    update(dt, p, force = false) {
      envCooldown -= dt;
      // 환경광은 시뮬레이션이 4분쯤 흘렀을 때만 다시 거른다(구름·달·해 고도가 눈에 띄게 바뀐 뒤)
      if (force || (envCooldown <= 0 && Math.abs(p.simSec - lastEnvT) > 240)) {
        refreshEnvironment();
        lastEnvT = p.simSec;
        envCooldown = 3.5;
      }
    },
  };
}
