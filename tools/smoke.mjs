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

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const rev = process.argv[2] ?? 'HEAD';
const CHROME = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TIMEOUT_MS = 90_000;
const git = (...args) => execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  rmSync(work, { recursive: true, force: true });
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
  const queries = process.argv[3] ? [process.argv[3]] : [`stage=1&cam=hero&${FIXED}`, `stage=11&cam=hero&${FIXED}`];
  mkdirSync(join(ROOT, 'refs/smoke'), { recursive: true });
  const read = async () => (await send('Runtime.evaluate', { expression: "document.getElementById('loader-sub')?.textContent ?? ''", returnByValue: true }))?.result?.value ?? '';
  for (const query of queries) {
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
    console.log(`✓ 스모크 통과 (${sha}) [${query}]: 준비 끝, 콘솔 오류 없음${perf}. 스크린샷: ${out}`);
  }
  cleanup();
} catch (error) {
  fail(error?.message ?? String(error));
}
