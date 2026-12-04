// 낮은 석축·돌담: 경로를 따라 성돌을 한 장씩 어긋나게 쌓는다는 뜻. 돌 한 장 모양은 tools/blender/wall_stone.py 가 만든 glb 이고,
// 여기서는 경로·높이·돌 크기·시드만 받아 줄 쌓기 자리를 계산하고(순수 함수, R26) InstancedMesh 로 찍는다.
// 가까운 구간은 상세 돌(104삼각형), 먼 구간은 단순 돌(44삼각형)로 구간마다 LOD 를 건다. 수원 화성 성곽(wall-fortress)도 이 쌓기를 쓸 수 있다.
// 좌표: 경로는 (x, z) 점열, 돌의 앞면(+z)이 경로의 왼쪽(진행 방향 기준 side=+1)을 본다
import * as THREE from 'three/webgpu';
import { Rng } from '../../core/rng.js';

const NOMINAL = { len: 0.48, h: 0.30, depth: 0.40 };   // 블렌더 돌 한 장의 기본 크기(m)

/** 호 길이 기준으로 경로를 샘플한다는 뜻. 반환: { at(s) -> {x, z, tx, tz}, length } */
function pathSampler(path) {
  const cum = [0];
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const length = cum[cum.length - 1];
  let k = 0;
  const at = (s) => {
    s = Math.min(length, Math.max(0, s));
    k = 0;
    while (k < path.length - 2 && cum[k + 1] < s) k++;
    const dx = path[k + 1][0] - path[k][0], dz = path[k + 1][1] - path[k][1], len = Math.hypot(dx, dz) || 1;
    const t = (s - cum[k]) / len;
    return { x: path[k][0] + dx * t, z: path[k][1] + dz * t, tx: dx / len, tz: dz / len };
  };
  return { at, length };
}

/**
 * 돌 놓을 자리 계산. 반환: stones[{ s, x, y, z, yaw, sx, sy, sz, tone, variant, merlon }], core(속채움 단면 점들), length.
 * height 는 몸체 높이, thick 은 벽 두께, merlon 을 주면 꼭대기에 여장(낮은 돌 블록)을 pitch 마다 올린다는 뜻.
 * regular 는 0(막쌓기, 돌 크기·줄 높이가 제각각)~1(정연한 줄 쌓기), batter 는 줄마다 안쪽으로 기울어 쌓는 양(m)
 */
export function wallStonePlan({
  path, seed = 1, height = 1.1, thick = 0.9, stoneLen = [0.38, 0.66], regular = 0.7, batter = 0.025,
  merlon = null, baseY = () => 0,
}) {
  const rng = new Rng(seed);
  const { at, length } = pathSampler(path);
  const courses = Math.max(2, Math.round(height / NOMINAL.h));
  const ch = height / courses;                       // 줄 하나 높이(m)
  const stones = [];
  for (const side of [1, -1]) {
    for (let j = 0; j < courses; j++) {
      let s = -rng.range(0, 0.4);                    // 줄마다 시작을 어긋나게 해서 세로 줄눈이 이어지지 않게 한다는 뜻
      while (s < length) {
        const l = rng.range(stoneLen[0], stoneLen[1]) * (0.85 + 0.15 * regular) + (1 - regular) * rng.range(-0.08, 0.1);
        const mid = s + l / 2;
        if (mid >= 0 && mid <= length) {
          const p = at(mid);
          const sh = ch * (1 + (1 - regular) * rng.range(-0.12, 0.12));
          const dep = NOMINAL.depth * rng.range(0.92, 1.12);
          // 면 쪽 돌 가운데: 벽 두께의 절반에서 돌 깊이의 절반을 뺀 곳. 줄이 올라갈수록 batter 만큼 안쪽으로
          const off = side * (thick / 2 - dep / 2 + 0.02 - batter * j);
          const nx = -p.tz, nz = p.tx;                // 진행 방향의 왼쪽 법선
          const y = baseY(p.x, p.z) + j * ch;
          // 앞면(+z)이 바깥을 보게 돌린다: side=+1 은 왼쪽, -1 은 오른쪽
          const yaw = Math.atan2(-p.tz, p.tx) + (side > 0 ? 0 : Math.PI) + rng.range(-0.03, 0.03) * (1 - regular * 0.5);
          stones.push({
            s: mid, x: p.x + nx * off, y, z: p.z + nz * off, yaw,
            sx: l / NOMINAL.len, sy: sh / NOMINAL.h, sz: dep / NOMINAL.depth,
            tone: 0.9 + rng.next() * 0.2, variant: Math.floor(rng.next() * 3), merlon: false,
          });
        }
        s += l + rng.range(0.004, 0.012);            // 돌 사이 줄눈 4~12mm
      }
    }
  }
  if (merlon) {
    // 꼭대기 여장: 속이 찬 돌 블록을 pitch 간격으로 올린다는 뜻 (두께 방향 가운데, 폭 w, 높이 h)
    const n = Math.floor(length / merlon.pitch);
    for (let i = 0; i < n; i++) {
      const p = at((i + 0.5) * merlon.pitch);
      const y = baseY(p.x, p.z) + height;
      stones.push({
        s: (i + 0.5) * merlon.pitch, x: p.x, y, z: p.z, yaw: Math.atan2(-p.tz, p.tx),
        sx: merlon.w / NOMINAL.len, sy: merlon.h / NOMINAL.h, sz: (thick * 0.78) / NOMINAL.depth,
        tone: 0.92 + rng.next() * 0.16, variant: i % 3, merlon: true,
      });
    }
  }
  // 속채움: 양쪽 돌 안쪽을 메우는 닫힌 띠의 단면 점(경로 1m 마다)이라는 뜻
  const core = [];
  const step = Math.max(1, Math.ceil(length));
  for (let i = 0; i <= step; i++) {
    const p = at((length * i) / step);
    core.push({ x: p.x, z: p.z, nx: -p.tz, nz: p.tx, y: baseY(p.x, p.z) });
  }
  return { stones, core, length, courses, height, thick };
}

/** 속채움 지오메트리: 경로 따라 아랫면이 없는 닫힌 띠(윗면 + 양옆 + 양끝). 윗면은 돌 윗줄 밑 2cm 라 돌에 덮인다는 뜻 */
export function wallCoreGeometry(plan, { shrink = 0.12, color = new THREE.Color(0x77746e) } = {}) {
  const hw = plan.thick / 2 - shrink;
  const top = plan.height - 0.03;
  const pos = [], idx = [];
  const n = plan.core.length;
  for (const c of plan.core) {
    pos.push(c.x + c.nx * hw, c.y - 0.05, c.z + c.nz * hw, c.x + c.nx * hw, c.y + top, c.z + c.nz * hw,
      c.x - c.nx * hw, c.y + top, c.z - c.nz * hw, c.x - c.nx * hw, c.y - 0.05, c.z - c.nz * hw);
  }
  for (let i = 0; i < n - 1; i++) {
    const a = i * 4, b = (i + 1) * 4;
    // 왼쪽 옆면 · 윗면 · 오른쪽 옆면 (바깥쪽이 앞면이 되는 감기)
    idx.push(a, b, b + 1, a, b + 1, a + 1, a + 1, b + 1, b + 2, a + 1, b + 2, a + 2, a + 2, b + 2, b + 3, a + 2, b + 3, a + 3);
  }
  // 양 끝 마개
  const cap = (a, flip) => (flip ? idx.push(a, a + 2, a + 1, a, a + 3, a + 2) : idx.push(a, a + 1, a + 2, a, a + 2, a + 3));
  cap(0, false); cap((n - 1) * 4, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const col = new Float32Array((pos.length / 3) * 3);
  for (let i = 0; i < col.length; i += 3) { col[i] = color.r; col[i + 1] = color.g; col[i + 2] = color.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** 블렌더 돌이 안 읽혔을 때 대신하는 모서리 깎인 단순 돌이라는 뜻 */
function fallbackBlock(tone) {
  const g = new THREE.BoxGeometry(NOMINAL.len, NOMINAL.h, NOMINAL.depth).translate(0, NOMINAL.h / 2, 0);
  const col = new Float32Array(g.attributes.position.count * 3).fill(tone);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

/**
 * 돌 자리 계산 결과를 그룹으로 만든다는 뜻. models 는 {detail:{blk0,blk1,blk2}, mid:{...}} (없으면 상자 돌로 대신),
 * mat 은 정점색 석재 재질. 구간(chunk m)마다 LOD 를 걸어 가까운 구간만 상세 돌을 쓴다
 */
export function buildWallStone(plan, models, mat, { name = 'wall-stone', chunk = 10, lodNear = 24 } = {}) {
  const root = new THREE.Group();
  root.name = name;
  const nChunks = Math.max(1, Math.ceil(plan.length / chunk));
  const levels = [['detail', 0], ['mid', lodNear]];
  const geoOf = (lv, v) => models?.[lv]?.[`blk${v}`] ?? models?.detail?.[`blk${v}`] ?? fallbackBlock(0.3 + v * 0.03);
  for (let ci = 0; ci < nChunks; ci++) {
    const mine = plan.stones.filter((st) => Math.min(nChunks - 1, Math.floor(st.s / chunk)) === ci);
    if (!mine.length) continue;
    const ctr = mine.reduce((a, st) => a.add(_p.set(st.x, st.y + plan.height / 2, st.z)), new THREE.Vector3()).multiplyScalar(1 / mine.length);
    const lod = new THREE.LOD();
    lod.position.copy(ctr);
    lod.name = `${name}-chunk${ci}`;
    for (const [lv, dist] of levels) {
      const grp = new THREE.Group();
      grp.position.copy(ctr).negate();
      for (let v = 0; v < 3; v++) {
        const list = mine.filter((st) => st.variant === v);
        if (!list.length) continue;
        const inst = new THREE.InstancedMesh(geoOf(lv, v), mat, list.length);
        list.forEach((st, i) => {
          _q.setFromAxisAngle(_y, st.yaw);
          _m.compose(_p.set(st.x, st.y, st.z), _q, _s.set(st.sx, st.sy, st.sz));
          inst.setMatrixAt(i, _m);
          inst.setColorAt(i, _c.setScalar(st.tone));
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        inst.castShadow = false;   // 그림자는 속채움 띠가 대신 드리운다는 뜻 (돌 수만 장을 그림자 패스마다 또 그리지 않으려고)
        inst.receiveShadow = true;
        inst.name = `${name}-${lv}-${ci}-${v}`;
        grp.add(inst);
      }
      lod.addLevel(grp, dist);
    }
    root.add(lod);
  }
  const core = new THREE.Mesh(wallCoreGeometry(plan), mat);
  core.name = `${name}-core`;
  core.castShadow = true;
  core.receiveShadow = true;
  root.add(core);
  return root;
}
