// HUD. 명소 카드, 20곳 눈금, 시간대 문구, 감독 모드용 하단 자막을 맡는다는 뜻
import { STAGES, stageReady, stageDone } from '../stages/index.js';

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');

/** 시간대 곡선 위치(0~1)를 사람이 읽는 말로 바꾼다는 뜻 */
export function clockLabel(t) {
  if (t < 0.22) return '황금빛 오후';
  if (t < 0.5) return '해 질 녘';
  if (t < 0.8) return '황혼';
  return '푸른 시간';
}

export function createHud({ onPick, enabled = true }) {
  const hud = $('hud');
  const lower = $('lower-third');
  let lowerTimer = 0;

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
    setClock(t) { $('clock-label').textContent = clockLabel(t); },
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
