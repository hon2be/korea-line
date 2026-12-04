#!/usr/bin/env node
// 푸시 전 스모크 테스트. 푸시할 커밋을 따로 꺼내 빌드하고, 헤드리스 Chrome 으로 열어 "준비 끝"이 뜨는지 보고
// 스크린샷을 refs/smoke/ 에 남긴다는 뜻. 새 의존성 없이 Chrome DevTools 프로토콜을 Node 내장 WebSocket 으로 직접 쓴다.
// 사용: node tools/smoke.mjs [커밋]      (기본은 HEAD)
import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const rev = process.argv[2] ?? 'HEAD';
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TIMEOUT_MS = 90_000;
const git = (...args) => execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));


// ---------- 야경 판정 (R31, C29 와 짝) ----------
// 스크린샷 PNG 를 직접 풀어 픽셀 통계를 낸다는 뜻(새 의존성 없이 zlib 만 쓴다). 8비트 RGB·RGBA, 인터레이스 없음만 안다
function decodePng(buf) {
  let pos = 8, w = 0, h = 0, depth = 0, ctype = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos), type = buf.toString('ascii', pos + 4, pos + 8);
    const body = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); depth = body[8]; ctype = body[9]; if (body[12] !== 0) throw new Error('인터레이스 PNG 는 못 읽음'); }
    else if (type === 'IDAT') idat.push(body);
    pos += 12 + len;
  }
  if (depth !== 8 || (ctype !== 2 && ctype !== 6)) throw new Error(`PNG 형식(${depth}비트, 유형 ${ctype})을 못 읽음`);
  const bpp = ctype === 6 ? 4 : 3, stride = w * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? out[y * stride + i - bpp] : 0, b = y ? out[(y - 1) * stride + i] : 0, c = i >= bpp && y ? out[(y - 1) * stride + i - bpp] : 0;
      let v = line[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[y * stride + i] = v & 255;
    }
  }
  return { w, h, bpp, data: out };
}

/** 휘도·밝은 픽셀·칠흑 비율·색상환 구간·번짐(포화) 통계라는 뜻. 색상은 12구간(30도), 채도 0.25·밝기 0.18 넘는 픽셀만 센다 */
function nightStats(png) {
  const { w, h, bpp, data } = png, n = w * h;
  let sum = 0, bright = 0, dark = 0, blown = 0;
  const bins = new Array(12).fill(0);
  for (let i = 0; i < n; i++) {
    const r = data[i * bpp] / 255, g = data[i * bpp + 1] / 255, b = data[i * bpp + 2] / 255;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sum += luma;
    if (luma > 0.35) bright++;
    if (luma < 0.04) dark++;
    if (mx > 0.98) blown++;
    if (mx > 0.18 && mx > 0 && (mx - mn) / mx > 0.25) {
      const d = mx - mn;
      const hue = (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
      bins[Math.floor(hue / 30) % 12]++;
    }
  }
  return { mean: sum / n, bright: bright / n, dark: dark / n, blown: blown / n, hues: bins.filter((c) => c / n >= 0.002).length };
}

// 합격선: 근정전 달 없는 밤 합격 화면(refs/probe/night-r7-dark.png 평균 0.093 · 밝은 픽셀 8.2% · 칠흑 57% · 포화 0.13% · 색 구간 4)과
// 예전 칠흑 화면(night-now-stage1.png 평균 0.029 · 밝은 픽셀 1.3% · 칠흑 76% · 색 구간 1)의 사이에 둔다. 근거는 build-log/parts/23-night.md
const NIGHT_LIMITS = { meanMin: 0.06, meanMax: 0.4, brightMin: 0.04, darkMax: 0.68, blownMax: 0.01, huesMin: 3 };
// 명소 2(N서울타워)는 타워 야경 화면을 눈으로 본 뒤 정했다(근거 build-log/parts/27-nseoul-night.md). 올려다보는 hero 는 하늘이 대부분이라 근정전보다 어둡고 색이 적다
const NIGHT_LIMITS_TOWER = { ...NIGHT_LIMITS, meanMin: 0.04, meanMax: 0.4, brightMin: 0.03, darkMax: 0.8, huesMin: 2 };
// 도시가 보이는 드론 샷은 원경 불빛이 다채로워야 한다는 뜻(분홍·청록·초록·파랑·주황)
const NIGHT_LIMITS_TOWER_CITY = { ...NIGHT_LIMITS, meanMin: 0.04, brightMin: 0.03, darkMax: 0.85, huesMin: 5 };
function nightVerdict(st, L = NIGHT_LIMITS) {
  const bad = [];
  if (st.mean < L.meanMin) bad.push(`평균 휘도 ${st.mean.toFixed(3)} < ${L.meanMin} (칠흑)`);
  if (st.mean > L.meanMax) bad.push(`평균 휘도 ${st.mean.toFixed(3)} > ${L.meanMax} (밤이 아님)`);
  if (st.bright < L.brightMin) bad.push(`밝은 픽셀 ${(st.bright * 100).toFixed(1)}% < ${L.brightMin * 100}% (불빛 없음)`);
  if (st.dark > L.darkMax) bad.push(`칠흑 픽셀 ${(st.dark * 100).toFixed(0)}% > ${L.darkMax * 100}%`);
  if (st.blown > L.blownMax) bad.push(`포화 픽셀 ${(st.blown * 100).toFixed(2)}% > ${L.blownMax * 100}% (번짐 과다)`);
  if (st.hues < L.huesMin) bad.push(`색상환 구간 ${st.hues}개 < ${L.huesMin} (단조로운 색)`);
  return bad;
}

if (!existsSync(CHROME)) {
  console.log('! Chrome 을 찾지 못해 스모크 테스트를 건너뜀 (CHROME_BIN 환경변수로 경로 지정 가능)');
  process.exit(0);
}

// SMOKE_CURRENT=1 이면 커밋 전 작업 폴더를 그대로 시험한다는 뜻(성능 비교용). 작업 폴더는 지우지 않는다
const current = process.env.SMOKE_CURRENT === '1';
const sha = current ? `${git('rev-parse', '--short', rev)}+작업폴더` : git('rev-parse', '--short', rev);
const work = mkdtempSync(join(tmpdir(), 'korea-smoke-'));
const tree = current ? ROOT : join(work, 'tree');
const profile = join(work, 'profile');
let chrome = null;
let server = null;

function cleanup() {
  try { chrome?.kill('SIGKILL'); } catch { /* 이미 끝남 */ }
  try { server?.close(); } catch { /* 이미 끝남 */ }
  if (!current) { try { git('worktree', 'remove', '--force', tree); } catch { /* 없으면 넘어감 */ } }
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });   // 크롬이 프로필 폴더를 늦게 놓아 비우기가 실패한 적이 있다는 뜻
}
const fail = (msg) => { console.log(`✗ 스모크 실패 (${sha}): ${msg}`); cleanup(); process.exit(1); };

try {
  // 1. 푸시할 커밋만 꺼내 빌드한다 (작업 중인 파일이 섞이지 않게 한다는 뜻)
  const dist = join(work, 'dist');
  if (!current) {
    git('worktree', 'add', '--detach', tree, rev);
    symlinkSync(join(ROOT, 'node_modules'), join(tree, 'node_modules'));
  }
  execFileSync(join(ROOT, 'node_modules/.bin/vite'), ['build', '--outDir', dist, '--emptyOutDir'], { cwd: tree, stdio: 'pipe' });

  // 2. 빌드 결과를 정적 서버로 띄운다
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
  server = createServer((req, res) => {
    const p = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    let file = join(dist, p === '/' ? 'index.html' : p);
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(readFileSync(file));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;

  // 3. 헤드리스 Chrome 을 디버그 포트 자동 배정으로 띄운다
  mkdirSync(profile, { recursive: true });
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--enable-unsafe-webgpu',
    '--window-size=1600,900', '--no-first-run', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync', 'about:blank'], { stdio: 'ignore' });
  const portFile = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 300 && !existsSync(portFile); i++) await sleep(100);   // 30초. 크롬 첫 기동이 느린 날이 있었다는 뜻
  if (!existsSync(portFile)) fail('Chrome 디버그 포트가 열리지 않음');
  const port = readFileSync(portFile, 'utf8').split('\n')[0];

  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let nextId = 1;
  const pending = new Map();
  const problems = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg.result ?? msg.error); pending.delete(msg.id); }
    if (msg.method === 'Runtime.exceptionThrown') problems.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') problems.push(msg.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((r) => { const id = nextId++; pending.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable');
  await send('Page.enable');
  // 근정전(건물)과 월지(물 시뮬레이션)를 모두 열어 본다는 뜻. 쿼리를 직접 주면 그것만 연다
  // 시각과 날씨를 못박아 두는 건 기본 시작이 '지금 한국시'가 됐기 때문이다(밤에 찍으면 화면이 달라진다는 뜻)
  const FIXED = 'date=2026-12-22&kst=16.2&weather=calm';
  // 야간 샷: 달 없는 밤(12-12 23시, 달은 지평선 아래 · 밝기 11%)과 달 밝은 밤(12-23 23시, 보름달 고도 74도). speed=0 으로 시계를 세운다는 뜻
  const NIGHT = { dark: 'date=2026-12-12&kst=23&weather=calm&speed=0', bright: 'date=2026-12-23&kst=23&weather=calm&speed=0' };
  // 타워 야간 샷은 LED 점등 시간(동절기 22시까지)을 지키는 21시로 찍는다는 뜻 (근정전은 23시 그대로)
  const NIGHT2 = { dark: 'date=2026-12-12&kst=21&weather=calm&speed=0', bright: 'date=2026-12-23&kst=21&weather=calm&speed=0' };
  const queries = process.argv[3]
    ? [{ query: process.argv[3] }]
    : [{ query: `stage=1&cam=hero&${FIXED}` }, { query: `stage=11&cam=hero&${FIXED}` },
      { query: `stage=1&cam=hero&${NIGHT.dark}`, night: '달 없는 밤', stage: 1 }, { query: `stage=1&cam=hero&${NIGHT.bright}`, night: '달 밝은 밤', stage: 1 },
      { query: `stage=2&cam=hero&${NIGHT2.dark}`, night: '달 없는 밤', stage: 2, limits: NIGHT_LIMITS_TOWER }, { query: `stage=2&cam=hero&${NIGHT2.bright}`, night: '달 밝은 밤', stage: 2, limits: NIGHT_LIMITS_TOWER },
      { query: `stage=2&cam=drone&${NIGHT2.dark}`, night: '달 없는 밤(드론·도시 원경)', stage: 2, limits: NIGHT_LIMITS_TOWER_CITY }];
  // SMOKE_ONLY=night 이면 야간 샷만 찍는다(야경 점검용, 푸시 훅은 전부 돌린다는 뜻)
  if (process.env.SMOKE_ONLY === 'night') queries.splice(0, queries.length, ...queries.filter((q) => q.night));
  mkdirSync(join(ROOT, 'refs/smoke'), { recursive: true });
  const read = async () => (await send('Runtime.evaluate', { expression: "document.getElementById('loader-sub')?.textContent ?? ''", returnByValue: true }))?.result?.value ?? '';
  const nightMeans = {};   // 명소별 [달 없는 밤 평균, 달 밝은 밤 평균]이라는 뜻
  for (const { query, night, stage, limits } of queries) {
    problems.length = 0;
    await send('Page.navigate', { url: `${base}?${query}` });
    await sleep(800);
    // 로딩 문구가 "준비 끝"이 될 때까지 기다린다
    const until = Date.now() + TIMEOUT_MS;
    let text = '';
    while (Date.now() < until) {
      text = await read();
      if (text === '준비 끝' || /열 수 없어요|불러오지 못했어요/.test(text)) break;
      await sleep(500);
    }
    if (text === '준비 끝') {
      // 로딩 막이 완전히 사라질 때까지(투명도 0) 기다려야 장면이 가려지지 않은 채 찍힌다는 뜻
      const gone = "(() => { const l = document.getElementById('loader'); return !l || (l.classList.contains('done') && getComputedStyle(l).visibility === 'hidden'); })()";
      const waitUntil = Date.now() + 20_000;
      while (Date.now() < waitUntil && !(await send('Runtime.evaluate', { expression: gone, returnByValue: true }))?.result?.value) await sleep(300);
      await sleep(2500);   // 그 뒤 몇 프레임 더 그릴 시간을 준다는 뜻
    }
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    // 3초 동안 프레임 수와 프레임당 삼각형·드로우콜을 잰다는 뜻. 실패 판정에는 쓰지 않고 보고만 한다
    let perf = '';
    if (text === '준비 끝') {
      const probe = `new Promise((resolve) => { const r = window.__korea?.renderer; if (!r) { resolve(null); return; } const keep = r.info.autoReset; r.info.autoReset = false; r.info.reset(); let n = 0; const t0 = performance.now(); const tick = () => { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(tick); else { const sec = (performance.now() - t0) / 1000; resolve({ fps: n / sec, tri: r.info.render.triangles / n, calls: r.info.render.calls / n }); r.info.autoReset = keep; } }; requestAnimationFrame(tick); })`;
      const m = (await send('Runtime.evaluate', { expression: probe, awaitPromise: true, returnByValue: true }))?.result?.value;
      if (m) perf = ` · ${m.fps.toFixed(1)}fps · 삼각형 ${(m.tri / 10000).toFixed(0)}만 · 드로우콜 ${Math.round(m.calls)}`;
    }
    const slug = query.replace(/[^a-z0-9]+/gi, '-');
    const out = join(ROOT, `refs/smoke/${sha}-${slug}.png`);
    writeFileSync(out, Buffer.from(shot.data, 'base64'));
    if (text !== '준비 끝') fail(`[${query}] 로딩 문구가 "${text}" 에서 멈춤. 스크린샷: ${out}${problems.length ? `, 오류: ${problems[0]}` : ''}`);
    if (problems.length) fail(`[${query}] 콘솔 오류 ${problems.length}건: ${problems[0]}. 스크린샷: ${out}`);
    let nightNote = '';
    if (night) {
      const st = nightStats(decodePng(Buffer.from(shot.data, 'base64')));
      if (night === '달 없는 밤' || night === '달 밝은 밤') (nightMeans[stage] ??= []).push(st.mean);   // 드론 샷은 짝 비교에서 뺀다는 뜻
      const bad = nightVerdict(st, limits);
      if (night === '달 밝은 밤' && nightMeans[stage]?.length === 2 && nightMeans[stage][1] < nightMeans[stage][0] * 0.9) bad.push('달 밝은 밤이 달 없는 밤보다 어두움');
      if (bad.length) fail(`[${query}] 야경 판정 실패 (${night}): ${bad.join(' / ')}. 스크린샷: ${out}`);
      nightNote = ` · 야경(${night}) 평균 ${st.mean.toFixed(3)} 밝은 ${(st.bright * 100).toFixed(1)}% 칠흑 ${(st.dark * 100).toFixed(0)}% 포화 ${(st.blown * 100).toFixed(2)}% 색구간 ${st.hues}`;
    }
    console.log(`✓ 스모크 통과 (${sha}) [${query}]: 준비 끝, 콘솔 오류 없음${perf}${nightNote}. 스크린샷: ${out}`);
  }
  cleanup();
} catch (error) {
  fail(error?.message ?? String(error));
}
