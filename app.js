const KEY = 'books-read-v1';
const REVIEW_DAYS = [3, 7];
const app = document.getElementById('app');

// ---------- 저장 ----------
// records[id] = { dates: ['YYYY-MM-DD'], score, memo, reviews }, progress[id] = 펼친 장 수(1~5)
const state = { records: {}, progress: {}, size: '1', theme: 'auto' };
try { Object.assign(state, JSON.parse(localStorage.getItem(KEY))); } catch { /* 손상된 기록은 무시 */ }

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}

// ---------- 날짜 (기기 현지 시각 기준) ----------
function dayKey(d = new Date()) {
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}
const dayNumber = key => Date.parse(key) / 86400000;

function streak() {
  const days = new Set(Object.values(state.records).flatMap(r => r.dates.map(dayNumber)));
  let day = dayNumber(dayKey());
  if (!days.has(day)) day--; // 오늘 아직 안 읽었어도 어제까지의 기록은 유지
  let n = 0;
  while (days.has(day)) { n++; day--; }
  return n;
}

// ---------- 도우미 ----------
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style.cssText = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter(c => c != null && c !== false));
  return el;
}
const bars = n => h('div', { class: 'bars', 'aria-hidden': 'true' },
  Array.from({ length: 5 }, (_, i) => h('i', { class: i < n ? 'on' : null })));

const darkQuery = matchMedia('(prefers-color-scheme: dark)');
function applySettings() {
  const dark = state.theme === 'dark' || (state.theme === 'auto' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.size = state.size;
  document.querySelector('meta[name=theme-color]').content = dark ? '#171219' : '#f5f3f6';
}
darkQuery.addEventListener('change', applySettings);

function openSettings() {
  const group = (title, name, options) => h('fieldset', { class: 'seg' }, h('legend', {}, title),
    options.map(([value, label]) => h('label', {},
      h('input', {
        type: 'radio', name, value, checked: state[name] === value,
        onchange: () => { state[name] = value; save(); applySettings(); },
      }), h('span', {}, label))));
  const dialog = h('dialog', { 'aria-label': '보기 설정', onclose: () => dialog.remove() },
    h('form', { method: 'dialog' },
      group('글자 크기', 'size', [['0', '작게'], ['1', '보통'], ['2', '크게']]),
      group('화면', 'theme', [['auto', '자동'], ['light', '밝게'], ['dark', '어둡게']]),
      h('button', { class: 'btn' }, '닫기')));
  document.body.append(dialog);
  dialog.showModal();
}
const settingsButton = () => h('button', { class: 'icon-btn', 'aria-label': '보기 설정', onclick: openSettings }, '가');

const tabs = current => h('nav', { class: 'tabs', 'aria-label': '주 메뉴' },
  [['#/', '오늘'], ['#/library', '서재']].map(([href, label]) =>
    h('a', { href, 'aria-current': current === href ? 'page' : null }, label)));

// ---------- 오늘 ----------
let books = [];

function pickToday() {
  const today = dayKey();
  const last = b => state.records[b.id]?.dates.at(-1) ?? '';
  return books.find(b => last(b) === today)
    ?? books.find(b => !state.records[b.id])
    ?? [...books].sort((a, b) => last(a).localeCompare(last(b)))[0]; // 모두 읽었으면 가장 오래된 책
}

function dueReview() {
  for (const book of books) {
    const record = state.records[book.id];
    if (!record) continue;
    const step = record.reviews ?? 0;
    const passed = dayNumber(dayKey()) - dayNumber(record.dates[0]);
    if (step < REVIEW_DAYS.length && book.review[step] && passed >= REVIEW_DAYS[step]) {
      return { book, record, step, card: book.review[step] };
    }
  }
}

function reviewCard({ book, record, step, card }) {
  const reveal = h('button', { class: 'btn plain', onclick: () => {
    const done = h('button', { class: 'btn', onclick: () => { record.reviews = step + 1; save(); render(); } }, '기억했어요');
    reveal.replaceWith(h('p', {}, card.a), done);
    done.focus();
  } }, '답 보기');
  return h('section', { class: 'card' },
    h('p', { class: 'muted' }, `다시 떠올리기: ${book.title}`), h('h2', {}, card.q), reveal);
}

function todayView() {
  const book = pickToday();
  const record = state.records[book.id];
  const doneToday = record?.dates.includes(dayKey());
  const progress = state.progress[book.id] ?? 0;
  const review = dueReview();
  const n = streak();
  const date = new Intl.DateTimeFormat('ko-KR', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
  return h('div', { class: 'screen' },
    h('div', { class: 'top' },
      h('div', {}, h('h1', { tabindex: '-1' }, '오늘의 한 권'),
        h('p', { class: 'muted' }, n ? `${date}, ${n}일째 이어 읽는 중` : date)),
      settingsButton()),
    review && reviewCard(review),
    h('section', { class: 'cover', style: `--book:${book.color}` },
      h('p', {}, `${book.era} ${book.category}`),
      h('h2', {}, book.title),
      h('p', {}, book.author),
      h('p', { class: 'one' }, book.oneLine),
      bars(doneToday ? 5 : progress)),
    h('a', { class: `btn${doneToday ? ' plain' : ''}`, href: `#/read/${book.id}` },
      doneToday ? '다시 펼쳐 보기' : progress ? '이어서 읽기' : record ? '다시 읽기' : '5분 읽기'),
    doneToday && h('p', { class: 'muted' }, '오늘 읽기를 마쳤어요. 메모는 서재에서 볼 수 있어요.'),
    tabs('#/'));
}

// ---------- 리더 ----------
const blocks = {
  p: b => h('p', {}, b.text),
  h: b => h('h3', {}, b.text),
  quote: b => h('blockquote', {}, b.text, h('cite', {}, b.source)),
  ask: b => h('div', { class: 'ask' }, h('small', {}, b.label), h('p', {}, b.text)),
  steps: b => h('ol', { class: 'steps' }, b.items.map(i => h('li', {}, h('div', {}, h('strong', {}, i.title), h('p', {}, i.text))))),
  pair: b => h('div', { class: 'pair' }, b.items.map(i => h('div', {}, h('strong', {}, i.title), i.text))),
};

function readerView(book) {
  const total = book.pages.length;
  let current = Math.max(0, (state.progress[book.id] ?? 1) - 1);
  const smooth = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

  const pages = book.pages.map((p, i) => h('article', { class: 'page', tabindex: '-1', 'aria-label': `${total}장 중 ${i + 1}장` },
    h('p', { class: 'label' }, p.label), h('h2', {}, p.title), p.blocks.map(b => blocks[b.type](b))));
  const track = h('div', { class: 'pages', onscroll: () => {
    const i = Math.round(track.scrollLeft / track.clientWidth);
    if (i !== current && pages[i]) show(i);
  } }, pages);
  const count = h('span', { class: 'muted', 'aria-live': 'polite' });
  const prev = h('button', { class: 'btn plain', onclick: () => go(target - 1) }, '이전');
  const next = h('button', { class: 'btn', onclick: () => (target === total - 1 ? (location.hash = `#/finish/${book.id}`) : go(target + 1)) });
  let barRow = bars(0);
  let target = current; // 스크롤이 끝나기 전에 연달아 눌러도 장을 건너뛰지 않도록 따로 기억

  function go(i) {
    target = Math.min(Math.max(i, 0), total - 1);
    track.scrollTo({ left: target * track.clientWidth, behavior: smooth });
  }
  function show(i) {
    current = target = i;
    state.progress[book.id] = i + 1;
    save();
    pages.forEach((p, n) => { p.inert = n !== i; });
    count.textContent = `${i + 1} / ${total}`;
    prev.disabled = i === 0;
    next.textContent = i === total - 1 ? '퀴즈로 확인하기' : '다음 장';
    const fresh = bars(i + 1);
    barRow.replaceWith(fresh);
    barRow = fresh;
  }

  const view = h('div', { class: 'reader' },
    h('header', {},
      h('div', { class: 'top' },
        h('a', { class: 'icon-btn', href: '#/', 'aria-label': '닫기' }, '✕'),
        h('h1', { class: 'name', tabindex: '-1' }, book.title, ' ', count),
        settingsButton()),
      barRow),
    track,
    h('footer', {}, prev, next));

  const align = () => { track.scrollLeft = current * track.clientWidth; };
  const onKey = e => {
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'ArrowRight') go(target + 1);
    if (e.key === 'ArrowLeft') go(target - 1);
  };
  addEventListener('keydown', onKey);
  addEventListener('resize', align);
  cleanup = () => { removeEventListener('keydown', onKey); removeEventListener('resize', align); };
  afterMount = () => { align(); show(current); };
  return view;
}

// ---------- 퀴즈와 메모 ----------
function finishView(book) {
  const record = state.records[book.id];
  const answers = new Map();

  const quiz = book.quiz.map((item, qi) => {
    const feedback = h('p', { class: 'muted', role: 'status' });
    const options = item.options.map((text, oi) => h('button', { class: 'opt', type: 'button', onclick: () => {
      const right = oi === item.answer;
      answers.set(qi, right);
      options.forEach((o, n) => {
        o.disabled = true;
        if (n === item.answer) { o.classList.add('right'); o.append(' ✓'); }
      });
      if (!right) { options[oi].classList.add('wrong'); options[oi].append(' ✕'); }
      feedback.textContent = `${right ? '맞았어요.' : '아쉬워요.'} ${item.why}`;
    } }, text));
    return h('section', { class: 'card' }, h('fieldset', {}, h('legend', {}, `${qi + 1}. ${item.q}`), options), feedback);
  });

  const memo = h('textarea', { id: 'memo', placeholder: '이 책을 한 문장으로 말한다면?' });
  memo.value = record?.memo ?? '';
  const error = h('p', { role: 'alert' });

  const finish = () => {
    const r = state.records[book.id] ??= { dates: [], reviews: 0 };
    if (!r.dates.includes(dayKey())) r.dates.push(dayKey());
    if (answers.size === book.quiz.length) r.score = [...answers.values()].filter(Boolean).length;
    r.memo = memo.value.trim();
    delete state.progress[book.id];
    if (save()) location.hash = '#/';
    else error.textContent = '기기에 저장하지 못했어요. 저장 공간이나 사생활 보호 모드를 확인해 주세요.';
  };

  return h('div', { class: 'screen' },
    h('div', { class: 'top' },
      h('h1', { tabindex: '-1' }, '얼마나 남았나요?'),
      h('a', { class: 'icon-btn', href: `#/read/${book.id}`, 'aria-label': '책으로 돌아가기' }, '✕')),
    quiz,
    h('section', { class: 'card' }, h('h2', {}, h('label', { for: 'memo' }, '한 줄 메모')), memo),
    error,
    h('button', { class: 'btn', onclick: finish }, '오늘 읽기 마치기'));
}

// ---------- 서재 ----------
function libraryView() {
  return h('div', { class: 'screen' },
    h('div', { class: 'top' }, h('h1', { tabindex: '-1' }, '서재'), settingsButton()),
    books.map(book => {
      const r = state.records[book.id];
      const status = r
        ? `${r.dates.at(-1).replaceAll('-', '.')} 읽음${r.score == null ? '' : `, 퀴즈 ${r.score}/${book.quiz.length}`}`
        : '아직 읽지 않음';
      return h('section', { class: 'card' },
        h('a', { class: 'book-row', href: `#/read/${book.id}` },
          h('div', { class: 'spine', style: `--book:${book.color}` }),
          h('div', {}, h('h2', {}, book.title), h('p', {}, book.author), h('p', { class: 'muted' }, status))),
        r?.memo && h('p', { class: 'memo' }, r.memo));
    }),
    tabs('#/library'));
}

// ---------- 화면 전환 ----------
let cleanup = null;
let afterMount = null;

function render() {
  cleanup?.();
  cleanup = afterMount = null;
  const [, route, id] = location.hash.split('/');
  const book = books.find(b => b.id === id);
  const view = route === 'read' && book ? readerView(book)
    : route === 'finish' && book ? finishView(book)
    : route === 'library' ? libraryView()
    : todayView();
  app.replaceChildren(view);
  scrollTo(0, 0);
  view.querySelector('h1')?.focus({ preventScroll: true });
  afterMount?.();
}

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

async function start() {
  applySettings();
  try {
    const ids = await getJSON('books/index.json');
    books = await Promise.all(ids.map(id => getJSON(`books/${id}.json`)));
  } catch (e) {
    console.error(e);
    app.replaceChildren(h('div', { class: 'screen' },
      h('h1', {}, '책을 불러오지 못했어요'),
      h('p', {}, '인터넷 연결을 확인하고 다시 시도해 주세요.'),
      h('button', { class: 'btn', onclick: () => location.reload() }, '다시 시도')));
    return;
  }
  addEventListener('hashchange', render);
  // 앱을 켜 둔 채 날짜가 바뀌면 오늘 화면을 새로 그린다
  let shownDay = dayKey();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && shownDay !== dayKey()) {
      shownDay = dayKey();
      if (!location.hash || location.hash === '#/') render();
    }
  });
  render();
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
start();
