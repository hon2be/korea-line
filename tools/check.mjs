#!/usr/bin/env node
// 하네스 자동 검사. 규칙 문서(harness/규칙.md)에서 기계로 확인할 수 있는 것만 여기서 막는다는 뜻
// 사용: node tools/check.mjs            검사
//       node tools/check.mjs --update-baseline   현재 수치를 래칫 기준선으로 저장
import { readFileSync, readdirSync, existsSync, writeFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, extname, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASELINE = join(ROOT, 'tools/baseline.json');
const inCI = !!process.env.CI;
const results = [];
const add = (id, rule, status, msg) => results.push({ id, rule, status, msg });

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const walk = (dir, out = []) => {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return out;
  for (const name of readdirSync(abs)) {
    const rel = join(dir, name);
    if (statSync(join(ROOT, rel)).isDirectory()) walk(rel, out); else out.push(rel);
  }
  return out;
};
// 쉘을 거치지 않고 인자 배열로 git 을 부른다는 뜻
const git = (...args) => { try { return execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return null; } };

// ---------- 명소 목록 (R01, R13) ----------
const indexSrc = read('src/stages/index.js');
const defsBlock = indexSrc.slice(indexSrc.indexOf('const defs = ['), indexSrc.indexOf('];', indexSrc.indexOf('const defs = [')));
const rows = defsBlock.split('\n').filter((l) => /^\s*(\[\s*'[a-z0-9-]+'|\{\s*id:\s*')/.test(l));
add('C01', 'R01', rows.length === 20 ? 'PASS' : 'FAIL', `명소 ${rows.length}곳 (20곳이어야 함)`);

// ---------- 완성 명소의 제작 기록 (R04) ----------
const HEADINGS = ['## 1. 참고 수집', '## 2. 지시', '## 3. 생성 과정', '## 4. 렌더 스틸', '## 5. 틀린 곳과 고친 곳', '## 6. 영상 자막 후보', '## 7. 근경·중경·원경'];
rows.forEach((line, i) => {
  if (!/done:\s*true/.test(line)) return;
  const nn = String(i + 1).padStart(2, '0');
  const file = existsSync(join(ROOT, 'build-log')) ? readdirSync(join(ROOT, 'build-log')).find((f) => f.startsWith(`${nn}-`) && f.endsWith('.md')) : null;
  if (!file) { add('C02', 'R04', 'FAIL', `${nn}번은 완성 처리인데 build-log/${nn}-*.md 가 없음`); return; }
  const text = read(join('build-log', file));
  const missing = HEADINGS.filter((h) => !text.includes(h));
  add('C02', 'R04', missing.length ? 'FAIL' : 'PASS', missing.length ? `${file} 에 빠진 항목: ${missing.join(', ')}` : `${file} ${HEADINGS.length}항목 모두 있음`);
  // 7항목 안에 근경·중경·원경이 모두 나와야 한다는 뜻 (R21)
  const depth = text.split('## 7. 근경·중경·원경')[1] ?? '';
  const layers = ['근경', '중경', '원경'].filter((w) => !depth.includes(w));
  add('C13', 'R21', layers.length ? 'FAIL' : 'PASS', layers.length ? `${file} 7항목에 빠진 층: ${layers.join(', ')}` : `${file} 근경·중경·원경 분석 있음`);
});

// ---------- 이미지·모델·오디오 파일 금지 (R02) ----------
const IMAGES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.ktx2', '.hdr', '.exr']);
const FORBIDDEN = new Set(['.glb', '.gltf', '.obj', '.fbx', '.mp3', '.wav', '.ogg', '.mp4', '.mov']);
// 개인정보 스캔처럼 바이너리를 건너뛸 때 쓰는 합친 목록이라는 뜻
const BINARY = new Set([...IMAGES, ...FORBIDDEN]);
// 이미지는 assets/textures 에서만 허용하고, 3D 모델·오디오는 어디에도 두지 않는다는 뜻
const stray = [...walk('src'), ...walk('public')].filter((f) => IMAGES.has(extname(f).toLowerCase()) || FORBIDDEN.has(extname(f).toLowerCase()));
const strayModels = [...walk('assets')].filter((f) => FORBIDDEN.has(extname(f).toLowerCase()) && !(f.startsWith('assets/models/') && f.endsWith('.glb')));   // 블렌더 스크립트로 만든 glb 는 assets/models 에서만 허용한다는 뜻
const strayImages = walk('assets').filter((f) => IMAGES.has(extname(f).toLowerCase()) && !f.startsWith('assets/textures/'));
const bad = [...stray, ...strayModels, ...strayImages];
add('C03', 'R02', bad.length ? 'FAIL' : 'PASS', bad.length ? `허용 밖 에셋 파일: ${bad.join(', ')}` : 'src·public 에 에셋 파일 없음, 이미지는 assets/textures, 모델은 assets/models(glb)에만 있음');

// ---------- 텍스처는 생성 스크립트와 짝이 있어야 한다 (R02) ----------
const texFiles = walk('assets/textures').filter((f) => IMAGES.has(extname(f).toLowerCase()));
if (!texFiles.length) add('C17', 'R02', 'PASS', 'assets/textures 에 텍스처 아직 없음');
else {
  let manifest = null;
  try { manifest = JSON.parse(read('assets/textures/manifest.json')); } catch { /* 없거나 깨졌다는 뜻 */ }
  if (!manifest?.textures) add('C17', 'R02', 'FAIL', 'assets/textures/manifest.json 이 없거나 깨짐');
  else {
    const listed = new Set(manifest.textures.flatMap((m) => (m.files || []).map((f) => `assets/textures/${f}`)));
    const orphan = texFiles.filter((f) => !listed.has(f));
    const noGen = manifest.textures.filter((m) => !m.generator || !existsSync(join(ROOT, m.generator)) || m.seed === undefined);
    const huge = texFiles.filter((f) => statSync(join(ROOT, f)).size > 2 * 1024 * 1024);
    const total = texFiles.reduce((s, f) => s + statSync(join(ROOT, f)).size, 0);
    const problems = [orphan.length && `매니페스트에 없는 PNG ${orphan.length}개(${orphan[0]} …)`, noGen.length && `생성 스크립트·시드 없음: ${noGen.map((m) => m.id).join(', ')}`, huge.length && `2MB 초과: ${huge.join(', ')}`, total > 40 * 1024 * 1024 && `전체 ${(total / 1048576).toFixed(1)}MB (40MB 상한)`].filter(Boolean);
    add('C17', 'R02', problems.length ? 'FAIL' : 'PASS', problems.length ? problems.join(' / ') : `텍스처 ${texFiles.length}개 · 매니페스트 ${manifest.textures.length}건 · ${(total / 1048576).toFixed(1)}MB`);
  }
}

// ---------- 3D 모델은 블렌더 스크립트와 짝이 있어야 한다 (R02, R27) ----------
const modelFiles = walk('assets/models').filter((f) => f.endsWith('.glb'));
if (!modelFiles.length) add('C24', 'R27', 'PASS', 'assets/models 에 모델 아직 없음');
else {
  let mm = null;
  try { mm = JSON.parse(read('assets/models/manifest.json')); } catch { /* 없거나 깨졌다는 뜻 */ }
  if (!mm?.models) add('C24', 'R27', 'FAIL', 'assets/models/manifest.json 이 없거나 깨짐');
  else {
    const listedM = new Set(mm.models.flatMap((m) => (m.files || []).map((f) => `assets/models/${f}`)));
    const orphanM = modelFiles.filter((f) => !listedM.has(f));
    const badM = mm.models.filter((m) => !m.generator || !/^tools\/blender\/.+\.py$/.test(m.generator) || !existsSync(join(ROOT, m.generator)) || m.seed === undefined || !m.blender || !m.tris);
    const hugeM = modelFiles.filter((f) => statSync(join(ROOT, f)).size > 2 * 1024 * 1024);
    const totalM = modelFiles.reduce((t, f) => t + statSync(join(ROOT, f)).size, 0);
    const pm = [orphanM.length && `매니페스트에 없는 glb ${orphanM.length}개(${orphanM[0]} …)`, badM.length && `생성 스크립트·시드·블렌더 버전·삼각형 수 빠짐: ${badM.map((m) => m.id).join(', ')}`, hugeM.length && `2MB 초과: ${hugeM.join(', ')}`, totalM > 20 * 1024 * 1024 && `전체 ${(totalM / 1048576).toFixed(1)}MB (20MB 상한)`].filter(Boolean);
    add('C24', 'R27', pm.length ? 'FAIL' : 'PASS', pm.length ? pm.join(' / ') : `모델 ${modelFiles.length}개 · 매니페스트 ${mm.models.length}건 · ${(totalM / 1048576).toFixed(1)}MB`);
  }
}

// ---------- 감사 보고서는 4관점 표가 있어야 한다 (R28) ----------
const audits = (existsSync(join(ROOT, 'build-log/audit')) ? readdirSync(join(ROOT, 'build-log/audit')) : []).filter((f) => /^audit-(\d+)\.md$/.test(f) && Number(f.match(/\d+/)[0]) >= 4);
if (!audits.length) add('C25', 'R28', 'WARN', '04번 이후 감사 보고서 아직 없음 (4관점 채점 표가 있는 감사가 나오면 실패로 승격)');
else {
  const latest = audits.sort().at(-1);
  const body = read(`build-log/audit/${latest}`);
  const sec = body.split('## 4관점 채점')[1]?.split(/\n## /)[0] ?? '';
  const tbl = sec.split('\n').filter((l) => l.trim().startsWith('|'));
  const header = tbl[0] ?? '';
  const needCols = ['하', '우', '좌', '상'].filter((c) => !header.includes(c));
  const rowsM = tbl.slice(2);
  const emptyCell = rowsM.filter((r) => r.split('|').slice(1, -1).some((c) => !c.trim() || /^[-–—]+$/.test(c.trim())));
  const probs = [!sec && '`## 4관점 채점` 항목이 없음', sec && needCols.length && `표 열 빠짐: ${needCols.join('·')}`, sec && !rowsM.length && '표에 오브젝트 행이 없음', emptyCell.length && `빈 칸이 있는 행 ${emptyCell.length}개`].filter(Boolean);
  add('C25', 'R28', probs.length ? 'FAIL' : 'PASS', probs.length ? `${latest}: ${probs.join(' / ')}` : `${latest} 4관점 표 ${rowsM.length}행, 빈 칸 없음`);
}

// ---------- 로드뷰 캡쳐는 저장소에 올리지 않는다 (R05, R18) ----------
const trackedRefs = git('ls-files', 'refs');
add('C04', 'R05', trackedRefs ? 'FAIL' : 'PASS', trackedRefs ? `refs/ 가 git 에 올라가 있음: ${trackedRefs.split('\n')[0]} …` : 'refs/ 는 git 추적 대상이 아님');

// ---------- 조사 파일: 출처 URL 2개 이상 (R06) ----------
const research = walk('build-log/research').filter((f) => /\/(?!00-)\d\d-.+\.md$/.test(f));
const weak = research.filter((f) => (read(f).match(/https?:\/\//g) || []).length < 2);
add('C05', 'R06', weak.length ? 'FAIL' : 'PASS', weak.length ? `출처 URL 이 2개 미만: ${weak.map((f) => f.split('/').pop()).join(', ')}` : `조사 파일 ${research.length}개 모두 출처 2개 이상`);

// ---------- 폰트와 한글 줄바꿈 (R12) ----------
const html = read('index.html');
const css = read('src/ui/style.css');
const fontsOk = /fonts\.googleapis\.com/.test(html) && /Noto\+Serif\+KR/.test(html) && /Noto\+Sans\+KR/.test(html);
add('C06', 'R12', fontsOk ? 'PASS' : 'FAIL', fontsOk ? 'Google Fonts(Noto Serif KR · Noto Sans KR) 연결됨' : 'index.html 에 Google Fonts 연결이 없음');
add('C07', 'R12', /word-break:\s*keep-all/.test(css) ? 'PASS' : 'FAIL', 'style.css 에 word-break: keep-all');
const externals = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="(https?:\/\/[^"]+)"/g)].map((m) => m[1]).filter((u) => !/fonts\.(googleapis|gstatic)\.com/.test(u));
add('C08', 'R12', externals.length ? 'FAIL' : 'PASS', externals.length ? `허용 밖 외부 리소스: ${externals.join(', ')}` : 'Google Fonts 외 외부 스크립트·스타일 없음');

// ---------- 커밋 이메일과 민감 문자열 (R14, R18) ----------
const email = git('config', 'user.email');
if (email === null) add('C09', 'R14', 'WARN', 'git 저장소가 아니라 이메일 검사를 건너뜀');
else { const ok = /users\.noreply\.github\.com$/.test(email); add('C09', 'R14', ok ? 'PASS' : 'FAIL', ok ? '커밋 이메일이 GitHub noreply 주소' : '커밋 이메일이 noreply 주소가 아님 (git config user.email 확인)'); }

// 개인 문자열은 소스에 적지 않는다는 뜻. 토큰 모양과 "공개 주소 말고 다른 지메일 주소"를 일반 규칙으로 잡고,
// 더 막고 싶은 문자열은 환경변수 PRIVATE_PATTERNS(쉼표 구분)나 git 에 안 올리는 tools/.private-patterns 에서 읽는다
const PUBLIC_EMAILS = new Set(['hone2be@gmail.com']);
const TOKEN = /gh[opsu]_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|api[_-]?key\s*[:=]\s*['"][^'"]{8,}/i;
const localFile = join(ROOT, 'tools/.private-patterns');
const extra = [process.env.PRIVATE_PATTERNS ?? '', existsSync(localFile) ? readFileSync(localFile, 'utf8').split('\n').join(',') : '']
  .join(',').split(',').map((x) => x.trim()).filter(Boolean);
const leaksIn = (text) => {
  if (TOKEN.test(text)) return true;
  const mails = text.match(/[A-Za-z0-9._%+-]+@gmail\.com/gi) ?? [];
  if (mails.some((m) => !PUBLIC_EMAILS.has(m.toLowerCase()))) return true;
  return extra.some((x) => text.toLowerCase().includes(x.toLowerCase()));
};
const scan = [...walk('src'), ...walk('build-log'), ...walk('harness'), ...walk('tools'), ...walk('.githooks'), ...walk('.github'), 'README.md', 'index.html', 'package.json']
  .filter((f) => existsSync(join(ROOT, f)) && !BINARY.has(extname(f)) && !f.endsWith('.private-patterns'));
const leaks = scan.filter((f) => leaksIn(read(f)));
add('C10', 'R18', leaks.length ? 'FAIL' : 'PASS', leaks.length ? `개인 주소·토큰 의심 문자열: ${leaks.join(', ')}` : '개인 주소·토큰 의심 문자열 없음');

// ---------- 래칫: 주석 말투(R15), 단색 재질(R07) ----------
const OWN_DIRS = ['src/stages', 'src/director', 'src/ui', 'src/physics', 'src/water'];
const ownFiles = [...OWN_DIRS.flatMap((d) => walk(d)), 'src/main.js'].filter((f) => f.endsWith('.js') && existsSync(join(ROOT, f)));
let englishComments = 0;
const englishAt = [];   // 어디서 걸렸는지 알려 주려고 파일:줄 번호를 모은다는 뜻
for (const f of ownFiles) {
  for (const [n, line] of read(f).split('\n').entries()) {
    const m = line.match(/^\s*(?:\/\/|\/\*\*?|\*)\s?(.*)$/);
    if (!m) continue;
    const text = m[1].replace(/\*\/\s*$/, '').trim();
    if (text.length < 14 || /[가-힣]/.test(text) || /eslint|https?:/.test(text)) continue;
    if ((text.match(/[A-Za-z]{3,}/g) || []).length >= 3) { englishComments++; englishAt.push(`${f}:${n + 1}`); }
  }
}
const flatFiles = ['src/stages/geunjeongjeon.js', 'src/stages/parts.js'].filter((f) => existsSync(join(ROOT, f)));
let flatPaint = 0;
for (const f of flatFiles) flatPaint += (read(f).match(/\bpaint\(/g) || []).length;

const boxFiles = ['src/stages/geunjeongjeon.js', 'src/stages/parts.js', 'src/stages/roof.js'].filter((f) => existsSync(join(ROOT, f)));
let plainBoxes = 0;
for (const f of boxFiles) plainBoxes += (read(f).match(/(?<![A-Za-z_])(?:[A-Za-z_]+\.)?box\(|new THREE\.BoxGeometry\(/g) || []).length;

// 굴곡 처리를 가진 재질 개수 (R23): 노멀·범프·정점 변위 중 하나라도 쓰는 핵심 재질 함수 수라는 뜻
const RELIEF_FNS = ['stoneMaterial', 'tileMaterial', 'dancheongBand', 'latticePanel', 'rafterUnderside', 'woodColumn', 'woodBeam', 'dancheongMoro', 'changhoPanel', 'marbleStone'];
const kitBodies = read('src/stages/kit.js').split(/(?=export function )/);
const reliefOf = (name) => { const b = kitBodies.find((x) => x.startsWith(`export function ${name}(`)); return !!b && /normalNode|bumpNode|positionNode/.test(b); };
const reliefMaterials = RELIEF_FNS.filter(reliefOf).length;

// 장면 파일이 나무·바위·석물류 지오메트리를 직접 만드는 호출 수 (R26 L05). 부품은 library 로 보낸다는 뜻
const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const sceneFiles = walk('src/stages').filter((f) => /\/(scenery[^/]*|geunjeongjeon)\.js$/.test(f));
let directBuilds = 0;
for (const f of sceneFiles) directBuilds += (stripComments(read(f)).match(/new\s+THREE\.(?:Icosahedron|Lathe|Cylinder|Sphere|Cone|Torus|Capsule)Geometry|new\s+THREE\.InstancedMesh|new\s+THREE\.BufferGeometry/g) || []).length;

const current = { englishComments, flatPaint, plainBoxes, reliefMaterials, directBuilds };
if (process.argv.includes('--update-baseline')) {
  writeFileSync(BASELINE, `${JSON.stringify(current, null, 2)}\n`);
  console.log('baseline 저장:', current);
  process.exit(0);
}
if (!existsSync(BASELINE)) {
  add('C11', 'R15', 'WARN', `baseline 없음. 현재 영어 주석 ${englishComments}줄 (node tools/check.mjs --update-baseline 으로 기준선 저장)`);
  add('C12', 'R07', 'WARN', `baseline 없음. 현재 단색 paint() 호출 ${flatPaint}곳`);
  add('C14', 'R23', 'WARN', `baseline 없음. 현재 단순 box 호출 ${plainBoxes}곳`);
  add('C15', 'R23', 'WARN', `baseline 없음. 굴곡 처리 재질 ${reliefMaterials}/${RELIEF_FNS.length}`);
} else {
  const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
  add('C11', 'R15', englishComments > base.englishComments ? 'FAIL' : 'PASS', `영어 주석 ${englishComments}줄 (기준선 ${base.englishComments}, 늘면 실패)${englishComments > base.englishComments ? ` → ${englishAt.slice(0, 5).join(', ')}` : ''}`);
  add('C12', 'R07', flatPaint > base.flatPaint ? 'FAIL' : 'PASS', `단색 paint() 호출 ${flatPaint}곳 (기준선 ${base.flatPaint}, 늘면 실패)`);
  if (base.plainBoxes === undefined) add('C14', 'R23', 'WARN', `baseline 에 plainBoxes 없음. 현재 단순 box 호출 ${plainBoxes}곳 (--update-baseline 으로 기준선 저장)`);
  else add('C14', 'R23', plainBoxes > base.plainBoxes ? 'FAIL' : 'PASS', `단순 box 호출 ${plainBoxes}곳 (기준선 ${base.plainBoxes}, 늘면 실패)`);
  if (base.reliefMaterials === undefined) add('C15', 'R23', 'WARN', `baseline 에 reliefMaterials 없음. 굴곡 처리 재질 ${reliefMaterials}/${RELIEF_FNS.length}`);
  else add('C15', 'R23', reliefMaterials < base.reliefMaterials ? 'FAIL' : reliefMaterials < RELIEF_FNS.length ? 'WARN' : 'PASS', `굴곡 처리 재질 ${reliefMaterials}/${RELIEF_FNS.length} (기준선 ${base.reliefMaterials}, 줄면 실패, 목표는 전부)`);
  if (base.directBuilds === undefined) add('C21', 'R26', 'WARN', `baseline 에 directBuilds 없음. 현재 장면 직접 제작 ${directBuilds}곳`);
  else add('C21', 'R26', directBuilds > base.directBuilds ? 'FAIL' : 'PASS', `장면 파일의 직접 제작 지오메트리 ${directBuilds}곳 (기준선 ${base.directBuilds}, 늘면 실패. 부품은 src/library 로)`);
}

// ---------- 지붕 기와는 실제 형태로 (R23) ----------
const roofFile = join(ROOT, 'src/stages/roof.js');
if (!existsSync(roofFile)) add('C16', 'R23', 'WARN', 'src/stages/roof.js 아직 없음 (곡면 지붕과 기와 인스턴싱이 들어오면 실패로 승격)');
else {
  const roofSrc = readFileSync(roofFile, 'utf8');
  const ok = /InstancedMesh/.test(roofSrc) && /기와|tile/i.test(roofSrc);
  add('C16', 'R23', ok ? 'PASS' : 'FAIL', ok ? 'roof.js 가 기와를 InstancedMesh 로 만듦' : 'roof.js 에 기와 InstancedMesh 가 없음');
}

// ---------- 재사용 부품 라이브러리 (R26) ----------
const libFiles = walk('src/library').filter((f) => f.endsWith('.js'));
if (!libFiles.length) {
  add('C18', 'R26', 'WARN', 'src/library 아직 없음 (첫 부품이 들어오면 의존 방향·결정론·레지스트리 검사가 실패로 승격)');
} else {
  // 의존 방향: library 는 stages 를 가리키지 않는다는 뜻
  const back = libFiles.filter((f) => /from\s+['"][^'"]*\/stages\//.test(read(f)) || /import\s*\(\s*['"][^'"]*\/stages\//.test(read(f)));
  add('C18', 'R26', back.length ? 'FAIL' : 'PASS', back.length ? `library 가 stages 를 import: ${back.join(', ')}` : `library ${libFiles.length}개 파일이 stages 를 가리키지 않음`);
  // 결정론: 같은 시드면 같은 모양이어야 해서 난수·시계를 못 쓴다는 뜻
  const nondet = libFiles.filter((f) => /Math\.random|Date\.now|performance\.now/.test(read(f).replace(/\/\/.*$/gm, '')));
  add('C19', 'R26', nondet.length ? 'FAIL' : 'PASS', nondet.length ? `library 에 Math.random·시계 사용: ${nondet.join(', ')}` : 'library 가 시드 난수만 씀');
  // 레지스트리 완전성: 부품 파일마다 registry 에 이름이 있다는 뜻
  const regFile = 'src/library/registry.js';
  if (!existsSync(join(ROOT, regFile))) add('C20', 'R26', 'FAIL', 'src/library/registry.js 가 없음');
  else {
    const reg = read(regFile);
    const parts = libFiles.filter((f) => f !== regFile && !/\/(core|material)\//.test(f) && !f.endsWith('/index.js'));
    const missing = parts.filter((f) => !reg.includes(f.replace(/^src\/library\//, '').replace(/\.js$/, '')));
    add('C20', 'R26', missing.length ? 'FAIL' : 'PASS', missing.length ? `registry 에 없는 부품 파일: ${missing.join(', ')}` : `부품 파일 ${parts.length}개가 registry 에 모두 있음`);
    // 동명 중복 (L02): 부품이 내보내는 이름을 장면 파일이 새로 선언하면 실패. re-export 는 선언이 아니라 통과
    const { PARTS = {}, MATERIALS = {} } = await import(pathToFileURL(join(ROOT, regFile)).href);
    const all = { ...PARTS, ...MATERIALS };
    const camel = (id) => id.replace(/-(\w)/g, (_, c) => c.toUpperCase());
    const names = [...new Set(Object.entries(all).flatMap(([id, p]) => [...(p.exports ?? []), camel(id)]))];
    const stageFiles = walk('src/stages').filter((f) => f.endsWith('.js'));
    const decl = new RegExp(String.raw`^\s*(?:export\s+)?(?:async\s+)?(?:function\s*\*?\s+|(?:const|let|var)\s+)(${names.join('|')})\b`, 'm');
    const dup = stageFiles.filter((f) => decl.test(stripComments(read(f))));
    add('C22', 'R26', dup.length ? 'FAIL' : 'PASS', dup.length ? `장면 파일이 부품 이름을 새로 선언: ${dup.join(', ')}` : `부품 이름 ${names.length}개를 장면 파일이 다시 만들지 않음`);
    // usedBy 일치 (L04): 명소 진입 파일에서 import 를 따라가 닿는 library 파일 ↔ registry 의 usedBy
    const idx = read('src/stages/index.js');
    const defsAt = idx.slice(idx.indexOf('const defs = ['));
    const order = [...defsAt.matchAll(/^\s*(?:\{\s*id:\s*|\[\s*)'([a-z0-9-]+)'/gm)].map((m) => m[1]);
    const reach = (entry) => {
      const seen = new Set(); const stack = [entry];
      while (stack.length) {
        const f = stack.pop(); if (seen.has(f) || !existsSync(join(ROOT, f))) continue; seen.add(f);
        for (const m of stripComments(read(f)).matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
          const abs = join(f.replace(/\/[^/]*$/, ''), m[1]);
          stack.push(abs.endsWith('.js') ? abs : `${abs}.js`);
        }
      }
      return seen;
    };
    const usedNow = {};
    for (const m of idx.matchAll(/import\s+\*\s+as\s+(\w+)\s+from\s+'\.\/([^']+)'/g)) {
      const no = order.map((id) => id.replace(/-/g, '')).indexOf(m[1].toLowerCase()) + 1;   // 명소 id 의 하이픈은 식별자에 못 쓰니 빼고 비교한다는 뜻
      if (!no) continue;
      for (const f of reach(`src/stages/${m[2]}`)) {
        const part = Object.entries(all).find(([, p]) => `src/library/${p.path}` === f);
        if (part) (usedNow[part[0]] ??= new Set()).add(no);
      }
    }
    const mism = Object.entries(all).filter(([id, p]) => {
      const want = new Set(p.usedBy ?? []); const got = usedNow[id] ?? new Set();
      return want.size !== got.size || [...want].some((n) => !got.has(n));
    }).map(([id]) => id);
    add('C23', 'R26', mism.length ? 'FAIL' : 'PASS', mism.length ? `registry usedBy 와 실제 사용 명소가 다름: ${mism.join(', ')}` : `registry 부품 ${Object.keys(all).length}개의 usedBy 가 실제 사용과 일치`);
  }
}

// ---------- 시계와 날씨 (R29, R30) ----------
// 렌더 코드는 실시계·난수를 못 쓴다: 현재 시각은 clock.js 한 곳에서만 읽는다는 뜻
const renderFiles = walk('src/render').filter((f) => f.endsWith('.js') && f !== 'src/render/clock.js');
const NONDET = /Date\.now\s*\(|new\s+Date\(\s*\)|performance\.now\s*\(|Math\.random\s*\(/;
const clockLeaks = renderFiles.filter((f) => NONDET.test(stripComments(read(f))));
add('C26', 'R29', clockLeaks.length ? 'FAIL' : 'PASS', clockLeaks.length ? `src/render 에서 실시계·난수 사용(clock.js 만 허용): ${clockLeaks.join(', ')}` : `src/render ${renderFiles.length}개 파일이 실시계·난수를 안 씀 (현재 시각은 clock.js 한 곳)`);

// 날씨 변환: 기상청 응답 픽스처가 네 상태로 정확히 갈리고, 격자와 base_time 규칙이 맞다는 뜻
try {
  const wm = await import(pathToFileURL(join(ROOT, 'src/render/weather-model.js')).href);
  const want = { calm: 'calm', wind: 'wind', rain: 'rain', snow: 'snow' };
  const wrong = [];
  for (const [name, state] of Object.entries(want)) {
    const f = `tools/fixtures/kma-ultrasrtncst-${name}.json`;
    if (!existsSync(join(ROOT, f))) { wrong.push(`${name} 픽스처 없음`); continue; }
    const got = wm.normalizeUltraSrtNcst(JSON.parse(read(f)));
    if (!got || got.state !== state) wrong.push(`${name} → ${got?.state ?? '읽기 실패'}`);
  }
  if (wm.normalizeUltraSrtNcst(JSON.parse(read('tools/fixtures/kma-ultrasrtncst-error.json'))) !== null) wrong.push('오류 응답을 null 로 안 돌려줌');
  const edge = [[{ ptyCode: 3, windMs: 0 }, 'snow'], [{ ptyCode: 2, windMs: 0 }, 'snow'], [{ ptyCode: 6, windMs: 0 }, 'snow'], [{ ptyCode: 5, windMs: 0 }, 'rain'], [{ ptyCode: 0, windMs: 3.9 }, 'calm'], [{ ptyCode: 0, windMs: 4.0 }, 'wind'], [{ ptyCode: 1, windMs: 12 }, 'rain']];
  for (const [input, state] of edge) if (wm.classifyKma(input) !== state) wrong.push(`classify ${JSON.stringify(input)} → ${wm.classifyKma(input)}`);
  const grid = wm.gridFromLatLon(37.5796, 126.977);
  if (grid.nx !== 60 || grid.ny !== 127) wrong.push(`경복궁 격자 ${grid.nx},${grid.ny} (60,127 이어야 함)`);
  const b1 = wm.baseTimeFor(Date.UTC(2026, 11, 4, 10, 30)), b2 = wm.baseTimeFor(Date.UTC(2026, 11, 3, 15, 20));
  if (b1.baseTime !== '1800' || b2.baseDate !== '20261203' || b2.baseTime !== '2300') wrong.push('base_time 규칙(40분 미만이면 한 시간 전)');
  add('C27', 'R29', wrong.length ? 'FAIL' : 'PASS', wrong.length ? `날씨 변환 오류: ${wrong.join(' · ')}` : '날씨 변환: 기상청 픽스처 4종·오류 응답·경계값·격자(60,127)·base_time 규칙 맞음');
} catch (e) {
  add('C27', 'R29', 'FAIL', `날씨 모듈을 읽지 못함: ${e.message}`);
}

// 기상청 인증키가 코드·문서·관측 파일에 박히지 않았다는 뜻(공개 저장소)
const KEYLIKE = /(?:serviceKey|authKey|KMA_SERVICE_KEY)\s*[=:]\s*['"]?[A-Za-z0-9%+/=]{16,}/;
const keyFiles = [...walk('src'), ...walk('tools'), ...walk('assets/weather'), ...walk('build-log'), ...walk('harness'), 'README.md']
  .filter((f) => existsSync(join(ROOT, f)) && !BINARY.has(extname(f)) && !f.endsWith('baseline.json') && f !== 'tools/check.mjs');
const keyLeaks = keyFiles.filter((f) => KEYLIKE.test(read(f)));
add('C28', 'R30', keyLeaks.length ? 'FAIL' : 'PASS', keyLeaks.length ? `기상청 인증키로 보이는 문자열: ${keyLeaks.join(', ')}` : '기상청 인증키로 보이는 문자열 없음 (키는 환경변수로만)');


// ---------- 야경 광원 (R31) ----------
// 완성(done) 명소는 src/stages/<id>-night.js 에 NIGHT_LIGHTS 를 선언해야 한다: 3종 이상 · 색 계열 2가지 이상 · 근거 · 원경 불빛.
// 선언이 밤 렌더를 실제로 몬다는 것(명소 파일이 불러 씀)도 본다. 아직 done 이 아닌 명소는 경고만 낸다는 뜻
{
  const { KINDS, familyOf, flickerAt } = await import(pathToFileURL(join(ROOT, 'src/library/lighting/night-kinds.js')).href);
  // 깜빡임은 시뮬레이션 위상의 정수배 sin 이라야 하루가 접히는 자리(위상 40π)에서 값이 튀지 않는다는 뜻
  const badFlicker = Object.entries(KINDS).filter(([, k]) => k.flicker && (!Number.isInteger(k.flicker.k) || Math.abs(flickerAt(k.flicker, 1.234, 0.3) - flickerAt(k.flicker, 1.234 + 40 * Math.PI, 0.3)) > 1e-6)).map(([id]) => id);
  if (badFlicker.length) add('C29', 'R31', 'FAIL', `깜빡임이 위상 주기(40π)에서 이어지지 않는 종류: ${badFlicker.join(', ')}`);
  const doneIds = rows.filter((l) => /done:\s*true/.test(l)).map((l) => l.match(/id:\s*'([a-z0-9-]+)'/)?.[1]).filter(Boolean);
  const allIds = rows.map((l) => l.match(/id:\s*'([a-z0-9-]+)'/)?.[1] ?? l.match(/\[\s*'([a-z0-9-]+)'/)?.[1]).filter(Boolean);
  const GRADES = new Set(['확인', '추정', '미확인']);
  const noDecl = [];
  for (const id of allIds) {
    const f = `src/stages/${id}-night.js`;
    const isDone = doneIds.includes(id);
    if (!existsSync(join(ROOT, f))) { if (!isDone) noDecl.push(id); else add('C29', 'R31', 'FAIL', `${id} 는 완성인데 ${f}(NIGHT_LIGHTS 선언)가 없음`); continue; }
    let list = null;
    try { list = (await import(pathToFileURL(join(ROOT, f)).href)).NIGHT_LIGHTS; } catch (e) { add('C29', 'R31', 'FAIL', `${f} 를 읽지 못함: ${e.message}`); continue; }
    const problems = [];
    if (!Array.isArray(list) || !list.length) problems.push('NIGHT_LIGHTS 가 비어 있음');
    else {
      const kinds = new Set(list.map((x) => x.kind));
      const families = new Set(list.map((x) => familyOf(x)).filter(Boolean));
      const unknown = list.filter((x) => !KINDS[x.kind]);
      const noEvidence = list.filter((x) => typeof x.evidence !== 'string' || x.evidence.trim().length < 20 || !GRADES.has(x.grade));
      const noCount = list.filter((x) => !(x.count > 0 || x.area > 0));
      const sure = list.filter((x) => x.grade === '확인');
      const noUrl = sure.filter((x) => !/https?:\/\//.test(x.evidence));
      if (kinds.size < 3) problems.push(`광원 종류 ${kinds.size}종 (3종 이상이어야 함)`);
      if (families.size < 2) problems.push(`색 계열 ${families.size}가지 (따뜻함·차가움 등 2가지 이상이어야 함)`);
      if (!list.some((x) => KINDS[x.kind]?.far || x.far)) problems.push('원경 불빛(far) 항목이 없음');
      if (!sure.length) problems.push('근거가 확인(출처 URL)된 광원이 하나도 없음');
      if (unknown.length) problems.push(`종류표에 없는 kind: ${unknown.map((x) => x.kind).join(', ')}`);
      if (noEvidence.length) problems.push(`evidence·grade(확인/추정/미확인) 가 빠진 항목: ${noEvidence.map((x) => x.id ?? x.kind).join(', ')}`);
      if (noCount.length) problems.push(`count/area 가 빠진 항목: ${noCount.map((x) => x.id ?? x.kind).join(', ')}`);
      if (noUrl.length) problems.push(`grade 가 확인인데 출처 URL 이 없는 항목: ${noUrl.map((x) => x.id ?? x.kind).join(', ')}`);
      // 선언이 실제 렌더로 이어지는지: 명소 진입 파일이 선언 파일을 불러 addLights 에 넘겨야 한다는 뜻
      const entry = existsSync(join(ROOT, `src/stages/${id}.js`)) ? read(`src/stages/${id}.js`) : '';
      if (!entry.includes(`${id}-night.js`) || !/addLights\s*\(/.test(entry)) problems.push(`src/stages/${id}.js 가 ${id}-night.js 를 불러 addLights 로 렌더하지 않음`);
      if (!problems.length) add('C29', 'R31', 'PASS', `${id}: 광원 ${kinds.size}종 · 색 계열 ${[...families].join('·')} · 원경 있음 · 근거 ${list.length}건(확인 ${sure.length})`);
    }
    if (problems.length) add('C29', 'R31', isDone ? 'FAIL' : 'WARN', `${id}: ${problems.join(' / ')}`);
  }
  if (noDecl.length) add('C29', 'R31', 'WARN', `nightLights 선언이 아직 없는 명소 ${noDecl.length}곳 (done 이 되기 전에 src/stages/<id>-night.js 를 만들어야 함): ${noDecl.slice(0, 4).join(', ')} …`);
  // 야경 프레임워크가 실시계·난수를 안 쓰는지는 C26 이 src/render 전체로 이미 본다. 스모크 야간 샷(tools/smoke.mjs)은 푸시 직전 훅에서 돈다
}

// ---------- 출력 ----------
const mark = { PASS: '✓', FAIL: '✗', WARN: '!' };
for (const r of results) console.log(`${mark[r.status]} ${r.id} [${r.rule}] ${r.msg}`);
const failed = results.filter((r) => r.status === 'FAIL');
console.log(`\n${failed.length ? `실패 ${failed.length}건` : '통과'} · 경고 ${results.filter((r) => r.status === 'WARN').length}건${inCI ? ' (CI)' : ''}`);
process.exit(failed.length ? 1 : 0);
