// KASI 서울 출몰 표(celestial-kasi.json)와 celestial.js 계산값을 분 단위로 맞춰 보는 스크립트라는 뜻.
// 실행: node tools/fixtures/celestial-compare.mjs
import fs from 'node:fs';
import { sunTimes, moonTimes } from '../../src/render/celestial.js';

const fx = JSON.parse(fs.readFileSync(new URL('./celestial-kasi.json', import.meta.url), 'utf8'));
const toMin = (s) => { if (!s) return null; const [h, m, sec] = s.split(':').map(Number); return h * 60 + m + (sec || 0) / 60; };
const { lat, lon } = fx.observer;
const worst = { 해: 0, 달: 0 };
for (const c of fx.cases) {
  const st = sunTimes(c.date, lat, lon), mt = moonTimes(c.date, lat, lon);
  const rows = [['일출', st.sunrise, c.sunrise], ['일몰', st.sunset, c.sunset], ['시민박명', st.civilDawn, c.civilDawn], ['시민황혼', st.civilDusk, c.civilDusk], ['월출', mt.moonrise, c.moonrise], ['월몰', mt.moonset, c.moonset]];
  const text = rows.map(([name, mine, ref]) => {
    const r = toMin(ref);
    if (mine == null || r == null) return `${name} -`;
    const diff = mine * 60 - r;
    const key = name.startsWith('월') ? '달' : '해';
    worst[key] = Math.max(worst[key], Math.abs(diff));
    return `${name} ${diff >= 0 ? '+' : ''}${diff.toFixed(1)}분`;
  });
  console.log(c.date, c.note, text.join(' · '));
}
console.log('최대 오차(분)', worst);
