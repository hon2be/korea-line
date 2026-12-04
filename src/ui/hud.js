// HUD. 명소 카드, 20곳 눈금, 시간대 문구, 감독 모드용 하단 자막을 맡는다는 뜻
import { STAGES, stageReady, stageDone } from '../stages/index.js';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');

/** 해 고도(도)와 오전·오후로 사람이 읽는 말을 만든다는 뜻 */
export function clockLabel(sunAlt, morning) {
  if (sunAlt > 24) return '한낮';
  if (sunAlt > 11) return morning ? '오전' : '오후';
  if (sunAlt > 2) return morning ? '아침 햇살' : '황금빛 오후';
  if (sunAlt > -2) return morning ? '해 뜰 녘' : '해 질 녘';
  if (sunAlt > -7) return morning ? '새벽 여명' : '황혼';
  if (sunAlt > -13) return '푸른 시간';
  return '밤';
}

const WEEK = ['일', '월', '화', '수', '목', '금', '토'];
/** 한국시 날짜·시각 글자. 예: 2026-12-22 (화) 17:03 KST */
export function kstLabel(date, hours) {
  const [y, m, d] = date.split('-').map(Number);
  const min = Math.floor(hours * 60);
  return `${date} (${WEEK[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}) ${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)} KST`;
}

export function createHud({ onPick, enabled = true }) {
  const hud = $('hud');
  const lower = $('lower-third');
  let lowerTimer = 0;
  let lastClock = '';

  const dots = $('stage-dots');
  STAGES.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = stageDone(i) ? `${pad(i + 1)} ${s.name}` : `${pad(i + 1)} ${s.name} (제작 예정 · 임시 장면)`;
    b.setAttribute('aria-label', b.title);
    b.disabled = !stageReady(i);
    b.classList.add(stageDone(i) ? 'ready' : 'planned');
    b.addEventListener('click', () => onPick(i));
    dots.appendChild(b);
  });

  if (enabled) hud.hidden = false;

  return {
    setStage(index) {
      const s = STAGES[index];
      $('card-no').textContent = `${pad(index + 1)} / ${STAGES.length}`;
      $('card-name').textContent = s.name;
      // 아직 안 만든 곳은 완성본으로 오해하지 않게 화면에도 적는다는 뜻
      const tag = stageDone(index) ? '' : ' · 제작 예정 (임시 장면)';
      $('card-place').textContent = s.place + tag;
      [...dots.children].forEach((d, i) => d.classList.toggle('current', i === index));
      $('lt-no').textContent = `${pad(index + 1)} / ${STAGES.length}`;
      $('lt-name').textContent = s.name;
      $('lt-place').textContent = s.place + tag;
    },
    /** 시간대 문구와 한국시 시계를 갱신한다. 글자가 바뀔 때만 DOM 을 건드린다는 뜻 */
    setClock(p, weatherText = '') {
      const label = clockLabel(p.sunAlt, p.kstHours < 12);
      const kst = kstLabel(p.date, p.kstHours);
      const moon = `달 ${p.moonAlt > 0 ? '떠 있음' : '아래'} · 밝기 ${Math.round(p.moonIllum * 100)}%`;
      // 날씨 줄은 작게 한 줄 더 붙인다는 뜻
      const text = `${label} · ${kst}\n해 고도 ${p.sunAlt.toFixed(1)}° · ${moon}${weatherText ? `\n${weatherText}` : ''}`;
      if (text === lastClock) return;
      lastClock = text;
      $('clock-label').textContent = text;
    },
    /** 명소에 들어설 때 하단 자막을 잠깐 보여 준다는 뜻 */
    flashTitle(seconds = 5.5) {
      lower.classList.add('show');
      clearTimeout(lowerTimer);
      lowerTimer = setTimeout(() => lower.classList.remove('show'), seconds * 1000);
    },
    setDirector(on) { document.body.classList.toggle('director', on); },
    togglePhoto() { hud.classList.toggle('photo'); },
    get photo() { return hud.classList.contains('photo'); },
  };
}
