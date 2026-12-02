// 물 표면 메시와 재질. 시뮬레이션 높이로 정점을 움직이고, 기울기로 하늘을 비추고,
// 흐름을 따라 흐르는 잔물결과 포말을 얹는다는 뜻. 조명 모델은 쓰지 않고 하늘 반사 + 프레넬로만 칠한다.
import * as THREE from 'three/webgpu';
import {
  Fn, vec2, vec3, vec4, float, uniform, storage, int, min, max, clamp, mix, floor, normalize, dot, pow, reflect,
  smoothstep, positionLocal, positionWorld, cameraPosition, texture, time, fract, abs, exp, color, length,
} from 'three/tsl';
import { LAYER } from '../render/globals.js';

export function createSurface({ cfg, sim, atmosphere, textures, angle = 0, origin, flat = false }) {
  const { nx, nz, dx, sizeX, sizeZ } = cfg;
  const N = nx * nz;
  const NXi = int(nx);
  const rb = storage(sim.renderBuf.value, 'vec4', N).toReadOnly();
  const st = storage(sim.statBuf.value, 'vec4', N).toReadOnly();

  const lerpFetch = (buf) => Fn(([gx, gz]) => {
    const x = clamp(gx, 0, nx - 1).toVar(), y = clamp(gz, 0, nz - 1).toVar();
    const x0 = floor(x).toVar(), y0 = floor(y).toVar();
    const x1 = min(x0.add(1), nx - 1), y1 = min(y0.add(1), nz - 1);
    const fx = x.sub(x0), fy = y.sub(y0);
    const r0 = int(y0).mul(NXi), r1 = int(y1).mul(NXi);
    const a = buf.element(r0.add(int(x0))), b = buf.element(r0.add(int(x1)));
    const c = buf.element(r1.add(int(x0))), d = buf.element(r1.add(int(x1)));
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
  });
  const readRender = lerpFetch(rb), readStatic = lerpFetch(st);
  const toGrid = (lx, lz) => vec2(lx.add(sizeX / 2).div(dx).sub(0.5), lz.add(sizeZ / 2).div(dx).sub(0.5));

  const cosA = Math.cos(angle), sinA = Math.sin(angle);
  const toWorld2 = (v) => vec2(v.x.mul(cosA).add(v.y.mul(sinA)), v.y.mul(cosA).sub(v.x.mul(sinA)));
  const originU = uniform(new THREE.Vector2(origin.x, origin.z));

  const deep = color(cfg.deep), shallow = color(cfg.shallow), foamCol = color(cfg.foam);
  const wind = uniform(new THREE.Vector2(cfg.wind[0], cfg.wind[1]));
  // 점검용으로 잔물결과 큰 파동의 기울기 세기를 실행 중에 바꿔 볼 수 있게 열어 둔다는 뜻
  const tune = { micro: uniform(1), gain: uniform(1) };
  const u = atmosphere.uniforms;
  const nrm = texture(textures.normal), noise = texture(textures.noise);

  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, side: THREE.DoubleSide });

  // ---- 정점: 시뮬레이션 높이만큼 올린다는 뜻
  if (!flat) {
    const vgrid = toGrid(positionLocal.x, positionLocal.z);
    material.positionNode = vec3(positionLocal.x, readRender(vgrid.x, vgrid.y).x, positionLocal.z);
  }

  // ---- 화소
  const shade = Fn(() => {
    const d = positionWorld.xz.sub(originU);
    const lx = d.x.mul(cosA).sub(d.y.mul(sinA)), lz = d.x.mul(sinA).add(d.y.mul(cosA));
    const g = toGrid(lx, lz).toVar();
    const r = readRender(g.x, g.y).toVar();      // 높이, 기울기x, 기울기z, 포말
    const s = readStatic(g.x, g.y).toVar();      // 깊이, 흐름 세기, 굽이, 스펀지

    const flowL = vec2(sim.u.flow.x.mul(s.y), sim.u.flow.y.mul(s.y).add(sim.u.flow.x.mul(s.z)));
    const flowW = toWorld2(flowL).add(wind).toVar();

    // 잔물결 무늬를 흐름 방향으로 흘린다는 뜻. 위상 둘을 번갈아 섞어서 늘어지지 않게 한다
    const T = 1.6;
    const p0 = fract(time.div(T)), p1 = fract(time.div(T).add(0.5));
    const w0 = float(1).sub(abs(p0.mul(2).sub(1))), w1 = float(1).sub(w0);
    const uvA = positionWorld.xz.div(cfg.micro);
    const uvB = positionWorld.xz.div(cfg.micro * 0.37).add(vec2(0.31, 0.57));
    const micro = (uv, sc) => {
      const a = nrm.sample(uv.sub(flowW.mul(p0.mul(T / sc)))).xy.sub(0.5);
      const b = nrm.sample(uv.sub(flowW.mul(p1.mul(T / sc))).add(vec2(0.5, 0.25))).xy.sub(0.5);
      return mix(b, a, w0);
    };
    const microSlope = micro(uvA, cfg.micro).add(micro(uvB, cfg.micro * 0.37).mul(0.6)).mul(cfg.microGain * 2.2).mul(tune.micro);

    // 물이 얕을수록 큰 파동 기울기를 조금 눌러 해변에서 번쩍이지 않게 한다는 뜻
    // 격자 밖(먼바다 너머 평평한 물)에서는 큰 파동 기울기를 서서히 지운다는 뜻
    const ox = max(lx.abs().sub(sizeX / 2 - dx / 2), 0), oz = max(lz.abs().sub(sizeZ / 2 - dx / 2), 0);
    const inside = float(1).sub(smoothstep(0, 70, length(vec2(ox, oz))));
    const slopeL = vec2(r.y, r.z).mul(cfg.gain).mul(inside).mul(tune.gain);
    const slopeW = toWorld2(slopeL).add(microSlope.mul(smoothstep(0.03, 0.25, s.x)));
    const N3 = normalize(vec3(slopeW.x.negate(), 1, slopeW.y.negate())).toVar();

    const V = normalize(cameraPosition.sub(positionWorld)).toVar();
    const cosT = max(dot(N3, V), 0.001);
    const fres = float(0.02).add(float(0.98).mul(pow(float(1).sub(cosT), 5)));
    const R = reflect(V.negate(), N3).toVar();
    // 반사 방향이 땅 쪽으로 파고들면 지평선으로 눌러 둔다는 뜻 (하늘 함수는 위쪽만 안다)
    const Rs = normalize(vec3(R.x, max(R.y, 0.015), R.z));
    const sky = atmosphere.skyReflect(Rs);

    // 몸 색: 얕으면 밝은 청록, 깊으면 어두운 남청. 하늘빛과 해 기운을 조금 받는다는 뜻
    const depthT = smoothstep(0.04, 0.85, s.x);
    const sunUp = max(dot(N3, u.lightDir), 0);
    const ambient = u.mid.mul(0.55).add(u.horizonAway.mul(0.2)).add(u.sunColor.mul(u.sunIntensity).mul(sunUp).mul(0.02));
    const body = mix(shallow, deep, depthT).mul(ambient.add(0.06));
    const lit = mix(body, sky, fres).toVar();

    // 해 반짝임 (하늘 함수엔 해 원반이 빠져 있어서 따로 얹는다는 뜻)
    const glint = pow(max(dot(Rs, u.sunDir), 0), 700).mul(26).add(pow(max(dot(Rs, u.sunDir), 0), 60).mul(0.5));
    lit.addAssign(u.sunColor.mul(glint).mul(u.sunVisible).mul(fres.mul(8).add(0.2).clamp(0, 1)));

    // 포말: 시뮬레이션이 만든 값에 잔 무늬를 곱해 거품 알갱이로 만든다는 뜻
    const fuv = positionWorld.xz.div(3.2);
    const fa = noise.sample(fuv.sub(flowW.mul(p0.mul(T / 3.2)))).b;
    const fb = noise.sample(fuv.sub(flowW.mul(p1.mul(T / 3.2))).add(vec2(0.5, 0.25))).b;
    const grain = mix(fb, fa, w0);
    const cell = noise.sample(positionWorld.xz.div(1.7).sub(flowW.mul(0.6).mul(time))).a;
    const foamAmt = smoothstep(0.32, 0.62, r.w.mul(inside).mul(0.9).add(grain.sub(0.5).mul(0.7)).add(cell.sub(0.5).mul(0.25)).mul(r.w.mul(inside).mul(1.4).add(0.35)));
    const foamLit = foamCol.mul(ambient.mul(1.15).add(0.12));
    const rgb = mix(lit, foamLit, foamAmt.mul(0.92));

    // 얕은 가장자리는 투명하게, 깊은 곳은 거의 불투명하게
    // 물 깊이만큼 빛이 흡수돼 바닥이 안 비친다는 뜻 (얕으면 맑고 깊으면 짙다)
    const seen = float(1).sub(exp(s.x.mul(cfg.depth * cfg.absorb).negate()));
    const alpha = clamp(smoothstep(0.03, 0.16, s.x).mul(seen).mul(0.98).add(foamAmt.mul(smoothstep(0.03, 0.12, s.x))), 0, 1);
    return vec4(rgb, alpha);
  });

  const result = shade().toVar();
  material.colorNode = result.rgb;
  material.opacityNode = result.a;

  const geometry = flat ? new THREE.PlaneGeometry(1, 1) : new THREE.PlaneGeometry(sizeX - dx, sizeZ - dx, nx - 1, nz - 1);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'water-surface';
  mesh.frustumCulled = false;       // 정점이 올라가니까 경계 상자를 믿지 않는다는 뜻
  mesh.layers.set(LAYER.NO_REFLECT);
  mesh.renderOrder = 5;
  return { mesh, material, wind, tune };
}
