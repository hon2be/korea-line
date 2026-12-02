// 물 시뮬레이션 컴퓨트 패스. 높이(eta)와 높이 변화 속도(w)를 한 칸에 담고, 깊이에 따라 속도가 달라지는
// 파동 방정식을 풀면서 흐름(current)에 실려 옮겨 가게 한다는 뜻. 얕은 물 방정식을 선형화한 근사이고,
// 흐름 자체를 푸는 건 아니다(흐름은 미리 구워 둔 속도장).
import * as THREE from 'three/webgpu';
import {
  Fn, If, instanceIndex, instancedArray, storage, uniform, float, int, vec2, vec4,
  clamp, mix, floor, fract, abs, max, min, sin, exp, length, smoothstep, select, step,
} from 'three/tsl';

const WALL = 0.03;          // 깊이가 이 아래면 땅이라는 뜻
export const MAX_SPLASH = 8;

export function createSim({ cfg, stat }) {
  const { nx, nz, dx, sizeX } = cfg;
  const N = nx * nz;
  const NXi = int(nx), NXm1 = int(nx - 1), NZm1 = int(nz - 1), ZERO = int(0), ONE = int(1);

  // 상태는 두 장을 번갈아 쓴다는 뜻. (eta, w, 포말, 안 씀)
  const bufA = instancedArray(N, 'vec4');
  const bufB = instancedArray(N, 'vec4');
  const statBuf = instancedArray(stat, 'vec4');
  const renderBuf = instancedArray(N, 'vec4');   // (높이, 기울기x, 기울기z, 포말) 화면용

  // 같은 저장소를 읽기 전용 / 쓰기 가능 두 얼굴로 쓴다는 뜻
  const ro = (b) => storage(b.value, 'vec4', N).toReadOnly();
  const rw = (b) => storage(b.value, 'vec4', N);
  const S = ro(statBuf);

  const u = {
    dt: uniform(1 / 60), time: uniform(0),
    flow: uniform(new THREE.Vector2(cfg.flow[0], cfg.flow[1])),
    c2: uniform(cfg.waveSpeed * cfg.waveSpeed),
    damp: uniform(cfg.damping), beach: uniform(cfg.beach), visc: uniform(cfg.visc),
    foamLife: uniform(cfg.foamLife), amp: uniform(cfg.amp ?? 0), maxEta: uniform(cfg.maxEta ?? cfg.depth * 0.45),
    breakK: uniform(cfg.breakK ?? (cfg.kind === 'sea' ? 1.4 : cfg.kind === 'river' ? 0.35 : 0.3)),
    bankK: uniform(cfg.bankK ?? (cfg.kind === 'river' ? 0.9 : 0)),
  };
  const splash = Array.from({ length: MAX_SPLASH }, () => uniform(new THREE.Vector4(0, 0, 1, 0)));

  const neighbors = (idx) => {
    const i = idx.mod(NXi), j = idx.div(NXi);
    const iW = max(i.sub(ONE), ZERO), iE = min(i.add(ONE), NXm1);
    const jN = max(j.sub(ONE), ZERO), jS = min(j.add(ONE), NZm1);
    return {
      i, j,
      E: j.mul(NXi).add(iE), W: j.mul(NXi).add(iW),
      S: jS.mul(NXi).add(i), N: jN.mul(NXi).add(i),
    };
  };

  // 칸 사이 좌표(칸 중심이 정수)에서 쌍선형 보간해 읽는다는 뜻
  const bilerp = (buf) => Fn(([px, py]) => {
    const x = clamp(px, 0, nx - 1).toVar();
    const y = clamp(py, 0, nz - 1).toVar();
    const x0 = floor(x).toVar(), y0 = floor(y).toVar();
    const x1 = min(x0.add(1), nx - 1), y1 = min(y0.add(1), nz - 1);
    const fx = x.sub(x0), fy = y.sub(y0);
    const row0 = int(y0).mul(NXi), row1 = int(y1).mul(NXi);
    const a = buf.element(row0.add(int(x0))), b = buf.element(row0.add(int(x1)));
    const c = buf.element(row1.add(int(x0))), d = buf.element(row1.add(int(x1)));
    return mix(mix(a, b, fx), mix(c, d, fx), fy);
  });

  const stepKernel = (srcBuf, dstBuf) => {
    const src = ro(srcBuf), dst = rw(dstBuf), sample = bilerp(src);
    return Fn(() => {
      const idx = int(instanceIndex).toVar();
      const nb = neighbors(idx);
      const me = src.element(idx).toVar();
      const st = S.element(idx).toVar();
      const D = st.x;
      const out = vec4(0, 0, 0, 0).toVar();

      If(D.greaterThan(WALL), () => {
        const fi = float(nb.i).toVar(), fj = float(nb.j).toVar();
        // 흐름: 구워 둔 세기 P 와 굽이 기울기 Ps 로 칸마다 속도를 만든다는 뜻
        const flow = vec2(u.flow.x.mul(st.y), u.flow.y.mul(st.y).add(u.flow.x.mul(st.z))).toVar();
        const back = vec2(fi, fj).sub(flow.mul(u.dt.div(dx))).toVar();
        const adv = sample(back.x, back.y).toVar();

        // 네 이웃: 땅이면 흐름이 없으니 벽(반사)이 된다는 뜻
        const nE = src.element(nb.E), nW = src.element(nb.W), nS = src.element(nb.S), nN = src.element(nb.N);
        const sE = S.element(nb.E).x, sW = S.element(nb.W).x, sS = S.element(nb.S).x, sN = S.element(nb.N).x;
        const mE = step(WALL, sE), mW = step(WALL, sW), mS = step(WALL, sS), mN = step(WALL, sN);
        const face = (m, sD, n) => m.mul(D.add(sD).mul(0.5)).mul(n.x.sub(me.x));
        const lapDepth = face(mE, sE, nE).add(face(mW, sW, nW)).add(face(mS, sS, nS)).add(face(mN, sN, nN)).toVar();
        const lapPlain = mE.mul(nE.x.sub(me.x)).add(mW.mul(nW.x.sub(me.x))).add(mS.mul(nS.x.sub(me.x))).add(mN.mul(nN.x.sub(me.x))).toVar();

        // 얕은 가장자리(해변·기슭)에서는 에너지를 더 먹는다는 뜻
        const shore = float(1).sub(smoothstep(WALL, 0.3, D));
        const damp = exp(u.damp.add(u.beach.mul(shore)).mul(u.dt).negate());
        const w = adv.y.add(u.c2.mul(u.dt).div(dx * dx).mul(lapDepth)).mul(damp)
          .mul(float(1).sub(st.w.mul(0.14))).toVar();
        const eta = adv.x.add(u.dt.mul(w)).add(u.visc.mul(0.25).mul(lapPlain)).mul(float(1).sub(st.w.mul(0.03))).toVar();
        const foam = adv.z.mul(exp(u.dt.div(u.foamLife).negate())).toVar();

        // 돌 떨어짐·발자국: 한 번에 최대 8개. 가운데를 눌러 내리면 그게 고리로 퍼진다는 뜻
        for (const sp of splash) {
          const d = length(vec2(fi, fj).sub(sp.xy)).div(max(sp.z, 0.001));
          const bump = float(1).sub(smoothstep(0, 1, d)).toVar();
          eta.addAssign(sp.w.mul(bump));
          foam.addAssign(abs(sp.w).mul(bump).mul(1.6));
        }

        if (cfg.kind === 'sea') {
          // 먼바다 가장자리에서 너울 세 겹을 밀어 넣는다는 뜻. 해변 쪽으로 퍼져 간다
          const lx = fi.add(0.5).mul(dx).sub(sizeX / 2);
          const w1 = (Math.PI * 2) / cfg.period, c = cfg.waveSpeed;
          const group = sin(u.time.mul(0.21).add(lx.mul(0.004))).mul(0.25).add(0.75);
          const target = sin(u.time.mul(w1).sub(lx.mul((w1 / c) * Math.sin(0.14)))).mul(0.62)
            .add(sin(u.time.mul(w1 * 1.37).add(1.3).sub(lx.mul(((w1 * 1.37) / c) * Math.sin(-0.22)))).mul(0.28))
            .add(sin(u.time.mul(w1 * 0.71).add(2.1).sub(lx.mul(((w1 * 0.71) / c) * Math.sin(0.05)))).mul(0.2))
            .mul(group).mul(u.amp);
          If(nb.j.lessThan(int(3)), () => { eta.assign(mix(eta, target, 0.5)); });
        }

        // 포말: 깊이에 비해 물결이 높으면 부서지고, 강은 기슭에서 흐름이 거품을 만든다는 뜻
        const br = abs(eta).div(max(D.mul(cfg.depth), 0.14));
        const gen = smoothstep(0.55, 1.05, br).mul(u.breakK)
          .add(shore.mul(length(flow)).mul(u.bankK).mul(0.6));
        foam.addAssign(gen.mul(u.dt).mul(2.2));

        out.assign(vec4(clamp(eta, u.maxEta.negate(), u.maxEta), clamp(w, -4, 4), clamp(foam, 0, 1), 0));
      });
      dst.element(idx).assign(out);
    })().compute(N);
  };

  // 화면용: 높이에서 기울기를 뽑아 둔다는 뜻 (땅 쪽 이웃은 가운데 값으로 대신)
  const prepKernel = (srcBuf) => {
    const src = ro(srcBuf), rb = rw(renderBuf);
    return Fn(() => {
      const idx = int(instanceIndex).toVar();
      const nb = neighbors(idx);
      const me = src.element(idx);
      const pick = (nidx) => select(S.element(nidx).x.greaterThan(WALL), src.element(nidx).x, me.x);
      const sx = pick(nb.E).sub(pick(nb.W)).div(2 * dx);
      const sz = pick(nb.S).sub(pick(nb.N)).div(2 * dx);
      rb.element(idx).assign(vec4(me.x, sx, sz, me.z));
    })().compute(N);
  };

  const kernels = {
    AtoB: stepKernel(bufA, bufB), BtoA: stepKernel(bufB, bufA),
    prepA: prepKernel(bufA), prepB: prepKernel(bufB),
  };
  let cur = 0;   // 0: bufA 가 최신

  return {
    u, splash, statBuf, renderBuf,
    get current() { return cur === 0 ? bufA : bufB; },
    /** 한 걸음 풀고 화면용 버퍼까지 갱신한다는 뜻 */
    step(renderer) {
      renderer.compute(cur === 0 ? kernels.AtoB : kernels.BtoA);
      cur = 1 - cur;
      renderer.compute(cur === 0 ? kernels.prepA : kernels.prepB);
    },
    dispose() {
      for (const b of [bufA, bufB, statBuf, renderBuf]) b.value.dispose?.();
      for (const k of Object.values(kernels)) k.dispose?.();
    },
  };
}
