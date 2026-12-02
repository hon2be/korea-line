// 물의 종류(연못·강·바다)별 기본값과, 그 종류가 어떤 모양의 물그릇인지 굽는 곳이라는 뜻
// 격자는 물 몸 기준 지역 좌표(lx 가로, lz 세로, 미터)를 쓰고, 월드에 놓을 때 한 번 돌려 얹는다.
import { createNoise } from '../core/noise.js';
import { clamp, smoothstep, lin } from '../core/math.js';

/**
 * size: 가로 길이(m) · nx: 가로 격자 수 · aspect: 세로/가로 · depth: 가장 깊은 곳(m)
 * waveSpeed: 파동이 퍼지는 속도(m/s) · damping: 초당 감쇠 · visc: 잔물결 뭉개기
 * flow: 기본 흐름(m/s, 지역 좌표) · gain: 노멀 과장 · micro: 잔물결 무늬 한 장 크기(m, 1024의 약수)
 */
export const PRESETS = {
  pond: {
    size: 56, nx: 256, aspect: 1, depth: 0.9,
    waveSpeed: 2.2, damping: 0.28, visc: 0.05, beach: 4, foamLife: 1.8,
    flow: [0, 0], wind: [0.012, 0.006], gain: 7, micro: 4, microGain: 0.15, absorb: 1.4,
    deep: 0x1a343c, shallow: 0x46695c, foam: 0xe9eeec, sand: 0x6b6350, mud: 0x2d3a32,
    islands: [{ x: -9, z: -5, r: 2.6 }, { x: 8, z: 7, r: 1.9 }, { x: 11, z: -10, r: 1.3 }],
  },
  river: {
    size: 240, nx: 256, aspect: 0.25, depth: 1.6,
    waveSpeed: 2.4, damping: 0.45, visc: 0.04, beach: 3, foamLife: 2.6,
    flow: [1.6, 0], wind: [0, 0], gain: 9, micro: 8, microGain: 0.2, absorb: 1.1,
    width: 24, meander: 8,
    deep: 0x213f45, shallow: 0x58705a, foam: 0xe6ece9, sand: 0x6e6858, mud: 0x34402f,
    rocks: [{ x: -22, z: -1, r: 1.9 }, { x: 14, z: 4.6, r: 1.5 }, { x: 41, z: 5.3, r: 1.8 }],
  },
  sea: {
    size: 900, nx: 256, aspect: 0.7, depth: 8,
    waveSpeed: 9, damping: 0.02, visc: 0.02, beach: 1.1, foamLife: 5,
    flow: [0, 0], wind: [0.02, 0.01], gain: 5, micro: 16, microGain: 0.45,
    amp: 0.7, period: 7, slope: 0.16, absorb: 0.9,
    deep: 0x0f3340, shallow: 0x3f7f78, foam: 0xf2f6f4, sand: 0x9d8f72, mud: 0x5c5a4a,
  },
};

export function resolveConfig(kind, overrides = {}) {
  const base = PRESETS[kind];
  if (!base) throw new Error(`water: 모르는 종류 '${kind}' (pond · river · sea)`);
  const cfg = { ...base, ...overrides, kind };
  cfg.nx = Math.max(64, Math.round(cfg.nx / 8) * 8);
  cfg.nz = Math.max(32, Math.round(cfg.nx * cfg.aspect / 8) * 8);
  cfg.dx = cfg.size / cfg.nx;
  cfg.sizeX = cfg.size;
  cfg.sizeZ = cfg.nz * cfg.dx;
  cfg.seed = cfg.seed ?? 7;
  // 한 걸음에 파동이 한 칸의 절반도 못 가게 속도를 눌러 둔다는 뜻 (넘으면 폭주한다)
  const maxSpeed = 0.45 * cfg.dx * 30;
  if (cfg.waveSpeed > maxSpeed) {
    console.warn(`water: waveSpeed ${cfg.waveSpeed} 는 격자에 비해 빨라서 ${maxSpeed.toFixed(2)} 로 누른다`);
    cfg.waveSpeed = maxSpeed;
  }
  return cfg;
}

/**
 * 격자마다 (D 깊이 0..1, P 흐름 세기, Ps 굽이 기울기×세기, 스펀지)와 바닥 높이를 계산한다는 뜻.
 * D 가 0.03 아래면 땅(벽)이다.
 */
export function bake(cfg) {
  const { nx, nz, dx, sizeX, sizeZ, kind } = cfg;
  const { fbm } = createNoise(cfg.seed);
  const stat = new Float32Array(nx * nz * 4);
  const bed = new Float32Array(nx * nz);
  const color = new Float32Array(nx * nz * 3);
  const sand = lin(cfg.sand), mud = lin(cfg.mud);
  const islands = cfg.islands ?? cfg.rocks ?? [];

  // 섬·바위는 깊이 0 으로 깎고, 바닥을 살짝 솟게 해서 물 위로 머리를 내밀게 한다는 뜻
  const islandAt = (lx, lz) => {
    let keep = 1, rise = 0;
    for (const s of islands) {
      const d = Math.hypot(lx - s.x, lz - s.z) / s.r;
      keep = Math.min(keep, smoothstep(0.78, 1.18, d));
      rise = Math.max(rise, (1 - smoothstep(0.0, 1.05, d)) * Math.min(0.55, s.r * 0.3));
    }
    return { keep, rise };
  };

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      const lx = (i + 0.5) * dx - sizeX / 2, lz = (j + 0.5) * dx - sizeZ / 2;
      let D = 0, P = 0, Ps = 0, sponge = 0;

      if (kind === 'pond') {
        const ang = Math.atan2(lz, lx);
        const R = 0.4 * sizeX * (1 + 0.2 * fbm(Math.cos(ang) * 1.2 + 3, Math.sin(ang) * 1.2));
        const rho = Math.hypot(lx, lz) / R;
        D = Math.pow(clamp((1 - rho) / 0.42, 0, 1), 0.85);
      } else if (kind === 'river') {
        const bendK = (Math.PI * 2) / (sizeX * 0.7);
        const zc = cfg.meander * Math.sin(lx * bendK + 0.6);
        const slope = cfg.meander * bendK * Math.cos(lx * bendK + 0.6);
        const half = (cfg.width / 2) * (1 + 0.2 * fbm(lx * 0.025 + 5, 1.7));
        const t = Math.abs(lz - zc) / half;
        const endFade = smoothstep(0, 34, sizeX / 2 - Math.abs(lx));
        D = Math.pow(clamp((1 - t) / 0.3, 0, 1), 0.85) * endFade;
        P = Math.sqrt(clamp(1 - t * t, 0, 1)) * (0.35 + 0.65 * endFade) * (D > 0.03 ? 1 : 0);
        Ps = P * slope;
        sponge = 1 - smoothstep(0, 9 * dx, sizeX / 2 - Math.abs(lx));
      } else {
        // 바다: 위(−z)는 먼바다, 아래(+z)에 해변. 옆은 만처럼 얕아지게 닫는다
        const shore = sizeZ / 2 - 0.07 * sizeZ + 16 * fbm(lx * 0.006 + 2, 9.1);
        const s = (shore - lz) / (cfg.slope * sizeZ);
        const side = smoothstep(0, 0.14 * sizeX, sizeX / 2 - Math.abs(lx));
        D = s <= 0 ? 0 : Math.pow(clamp(s, 0, 1), 0.7) * side;
        sponge = 1 - smoothstep(0, 8 * dx, sizeX / 2 - Math.abs(lx));
      }

      const isl = islandAt(lx, lz);
      D *= isl.keep;
      if (kind === 'river') { P *= isl.keep; Ps *= isl.keep; }
      if (D < 0.03) D = 0;

      stat[k * 4] = D; stat[k * 4 + 1] = P; stat[k * 4 + 2] = Ps; stat[k * 4 + 3] = sponge;
      bed[k] = -cfg.depth * D + isl.rise;

      // 얕은 곳은 모래빛, 깊은 곳은 진흙빛 + 큰 얼룩
      const wet = smoothstep(0.02, 0.5, D);
      const blot = 0.82 + 0.3 * (fbm(lx * 0.05 + 11, lz * 0.05) + 0.5);
      for (let c = 0; c < 3; c++) color[k * 3 + c] = (sand[c] + (mud[c] - sand[c]) * wet) * blot;
    }
  }
  return { stat, bed, color };
}
