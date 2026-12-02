// 로딩 화면. 단계 이름과 진행 막대만 바꿔 준다는 뜻
const sub = document.getElementById('loader-sub');
const fill = document.getElementById('loader-fill');
const root = document.getElementById('loader');
const error = document.getElementById('loader-error');

export const loader = {
  set(progress, label) {
    if (label) sub.textContent = label;
    fill.style.width = `${Math.round(progress * 100)}%`;
  },
  done() { root.classList.add('done'); },
  fail(message) {
    sub.textContent = '열 수 없어요';
    error.hidden = false;
    error.textContent = message;
  },
};
