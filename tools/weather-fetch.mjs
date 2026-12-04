#!/usr/bin/env node
// 기상청 초단기실황을 받아 네 상태(평온·바람·비·눈)로 줄여 assets/weather/latest.json 에 쓴다는 뜻.
// 사용:  KMA_SERVICE_KEY=<공공데이터포털 인증키> node tools/weather-fetch.mjs
//        node tools/weather-fetch.mjs --from-file tools/fixtures/kma-ultrasrtncst-snow.json   (키 없이 변환만 시험)
//        --out <경로>  --lat 37.5796 --lon 126.977   (기본은 경복궁 근정전, 격자 60,127)
//
// 인증키는 환경변수로만 받는다. 파일·로그·출력에 키를 적지 않는다(공개 저장소).
// 실패하면 기존 latest.json 을 건드리지 않고 0이 아닌 코드로 끝난다.
// ⚠ 실제 API 응답으로는 아직 시험하지 못했다(키 없음). 응답 모양은 공식 문서 형태의 픽스처로만 검증했다.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeUltraSrtNcst, baseTimeFor, gridFromLatLon } from '../src/render/weather-model.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ENDPOINT = 'http://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst';

const args = process.argv.slice(2);
const opt = (name, fallback = null) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const out = opt('--out', join(ROOT, 'assets/weather/latest.json'));
const fromFile = opt('--from-file');
const lat = Number(opt('--lat', 37.5796)), lon = Number(opt('--lon', 126.977));

const fail = (msg, code = 1) => { console.error(`✗ ${msg}`); process.exit(code); };

let json;
if (fromFile) {
  json = JSON.parse(readFileSync(fromFile, 'utf8'));
} else {
  const raw = process.env.KMA_SERVICE_KEY;
  if (!raw) fail('KMA_SERVICE_KEY 환경변수가 없어요. 공공데이터포털 "기상청_단기예보 조회서비스" 인증키를 넣어 주세요. 키 없이 변환만 보려면 --from-file 을 쓰세요.', 2);
  // 포털이 주는 키는 이미 퍼센트 인코딩된 것도 있고 아닌 것도 있어서, 한 번 풀었다가 다시 인코딩한다는 뜻
  let key = raw;
  try { key = decodeURIComponent(raw); } catch { /* 풀 수 없으면 그대로 */ }
  const { nx, ny } = gridFromLatLon(lat, lon);
  const { baseDate, baseTime } = baseTimeFor(Date.now());
  const url = `${ENDPOINT}?serviceKey=${encodeURIComponent(key)}&pageNo=1&numOfRows=10&dataType=JSON&base_date=${baseDate}&base_time=${baseTime}&nx=${nx}&ny=${ny}`;
  let res;
  try { res = await fetch(url, { signal: AbortSignal.timeout(15000) }); } catch (e) { fail(`기상청 서버에 연결하지 못했어요: ${e.name}`); }
  const text = await res.text();
  if (!res.ok) fail(`기상청 응답 오류 HTTP ${res.status}`);
  try { json = JSON.parse(text); } catch {
    // 키 오류 같은 경우 포털은 JSON 이 아니라 XML 로 답한다는 뜻
    const msg = text.match(/<returnAuthMsg>([^<]*)</)?.[1] ?? text.match(/<resultMsg>([^<]*)</)?.[1] ?? '알 수 없는 응답';
    fail(`기상청이 JSON 이 아닌 응답을 줬어요: ${msg}`);
  }
}

const info = normalizeUltraSrtNcst(json);
if (!info) {
  const header = json?.response?.header;
  fail(`관측값을 읽지 못했어요${header ? ` (resultCode ${header.resultCode}: ${header.resultMsg})` : ''}`);
}
info.fetchedAt = new Date().toISOString();

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(info, null, 2)}\n`);
console.log(`✓ ${info.state} · ${info.observedAt} 관측 · ${info.tempC}°C · 바람 ${info.windMs}m/s (${info.windFromDeg}°에서) · 강수 ${info.rainMmH}mm/h · PTY ${info.ptyCode} → ${out}`);
