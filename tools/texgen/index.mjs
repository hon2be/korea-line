#!/usr/bin/env node
// 텍스처 생성 CLI. 레시피(코드)가 원본이고 PNG 는 산출물이라는 뜻 (규칙 R02)
// 사용: node tools/texgen/index.mjs [레시피id|분류|all] [--preview] [--verify]
//   --preview  refs/probe/texgen-<id>-{tiled,lit,sheet}.png 확인용 그림도 만든다
//   --verify   파일을 쓰지 않고 다시 구워 디스크의 PNG 와 바이트가 같은지만 비교한다 (결정론 확인)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { encodePNG } from './lib/png.mjs';
import { tiledPreview, litTiled, contactSheet, useamPreview } from './lib/preview.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const OUT = join(ROOT, 'assets/textures');
const PROBE = join(ROOT, 'refs/probe');
const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const target = args.find((a) => !a.startsWith('--')) ?? 'all';

// recipes 폴더의 모든 레시피 파일에서 텍스처 목록을 모은다는 뜻
const recipeDir = join(ROOT, 'tools/texgen/recipes');
const all = [];
for (const f of readdirSync(recipeDir).filter((n) => n.endsWith('.mjs')).sort()) {
  const mod = await import(pathToFileURL(join(recipeDir, f)).href);
  for (const t of mod.textures) all.push({ ...t, generator: `tools/texgen/recipes/${f}` });
}
const picked = all.filter((t) => target === 'all' || t.id === target || t.category === target);
if (!picked.length) { console.error(`레시피 없음: ${target} (있는 것: ${all.map((t) => t.id).join(', ')})`); process.exit(1); }

const MAPS = [['albedo', 3], ['normal', 3], ['roughness', 1], ['ao', 1]];
const kb = (n) => `${(n / 1024).toFixed(0)}KB`;
let bad = 0;
const entries = [];

for (const t of picked) {
  const t0 = Date.now();
  const maps = t.build({ width: t.width, height: t.height, seed: t.seed });
  const files = [];
  const sizes = [];
  for (const [name, ch] of MAPS) {
    const rel = `${t.category}/${t.id}_${name}.png`;
    const buf = encodePNG(t.width, t.height, ch, maps[name]);
    const abs = join(OUT, rel);
    if (flags.has('--verify')) {
      const same = existsSync(abs) && readFileSync(abs).equals(buf);
      if (!same) bad++;
      console.log(`${same ? '같음' : '다름'}  ${rel}`);
    } else {
      mkdirSync(join(OUT, t.category), { recursive: true });
      writeFileSync(abs, buf);
    }
    files.push(rel);
    sizes.push(`${name} ${kb(buf.length)}`);
    if (buf.length > 2 * 1024 * 1024) console.warn(`경고: ${rel} 가 2MB 를 넘음 (${kb(buf.length)}), C17 이 막는다`);
  }
  if (flags.has('--preview') && !flags.has('--verify')) {
    mkdirSync(PROBE, { recursive: true });
    if (t.tiling) writeFileSync(join(PROBE, `texgen-${t.id}-tiled.png`), tiledPreview(maps.albedo, t.width, t.height));
    // 가로(u)만 이어지는 텍스처는 옆으로 두 장 붙여 이음새를 본다는 뜻
    if (t.wrapU) writeFileSync(join(PROBE, `texgen-${t.id}-useam.png`), useamPreview(maps, t.width, t.height));
    writeFileSync(join(PROBE, `texgen-${t.id}-lit.png`), litTiled(maps, t.width, t.height, t.tiling));
    writeFileSync(join(PROBE, `texgen-${t.id}-sheet.png`), contactSheet(maps, t.width, t.height));
  }
  console.log(`${t.id} ${t.width}x${t.height} · ${sizes.join(' · ')} · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  entries.push({
    id: t.id, files, generator: t.generator, seed: t.seed, size: Math.max(t.width, t.height),
    width: t.width, height: t.height, tiling: !!t.tiling, texelDensity: t.texelDensity, uv: t.uv,
  });
}

if (flags.has('--verify')) {
  console.log(bad ? `재생성 결과가 다른 파일 ${bad}개` : '모두 바이트 단위로 같음');
  process.exit(bad ? 1 : 0);
}

// 매니페스트: 이번에 구운 항목만 갈아 끼우고 나머지는 그대로 둔다. id 순으로 정렬해 항상 같은 모양이라는 뜻
const manifestPath = join(OUT, 'manifest.json');
let manifest = { textures: [] };
if (existsSync(manifestPath)) { try { manifest = JSON.parse(readFileSync(manifestPath, 'utf8')); } catch { /* 깨졌으면 새로 쓴다는 뜻 */ } }
const kept = manifest.textures.filter((m) => !entries.some((e) => e.id === m.id));
manifest.textures = [...kept, ...entries].sort((a, b) => a.id.localeCompare(b.id));
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`manifest.json ${manifest.textures.length}건`);
