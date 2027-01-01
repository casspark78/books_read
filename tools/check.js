// 모든 책의 형식과 화면 맞춤을 검사한다. Playwright가 필요하다: node tools/check.js
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..');
const LABELS = ['왜 읽나', '뼈대', '핵심', '깊이', '내 것으로'];
const CATEGORIES = ['철학', '문학', '역사', '사회', '과학', '경제', '심리', '자기계발', '에세이', '생활'];
const errors = [];
const text = v => typeof v === 'string' && v.trim() !== '';
const readJSON = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'books', f), 'utf8'));

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const BLOCKS = {
  p: b => text(b.text), h: b => text(b.text),
  quote: b => text(b.text) && text(b.source),
  ask: b => text(b.label) && text(b.text),
  steps: b => b.items?.length > 0 && b.items.every(i => text(i.title) && text(i.text)),
  pair: b => b.items?.length === 2 && b.items.every(i => text(i.title) && text(i.text)),
};

function checkBook(id, book) {
  const must = (ok, message) => { if (!ok) errors.push(`${id}: ${message}`); };
  must(/^[a-z0-9-]+$/.test(id) && book.id === id, 'id가 파일 이름과 다르거나 형식이 잘못됨');
  for (const key of ['title', 'author', 'era', 'oneLine']) must(text(book[key]), `${key} 없음`);
  must(book.oneLine?.length <= 60, 'oneLine이 60자를 넘음');
  must(['classic', 'modern'].includes(book.kind), 'kind는 classic 또는 modern');
  must(CATEGORIES.includes(book.category), `category는 ${CATEGORIES.join(', ')} 중 하나`);
  must(/^#[0-9a-f]{6}$/i.test(book.color) && 1.05 / (luminance(book.color) + 0.05) >= 7, 'color가 흰 글자를 읽기에 밝음');
  must(book.pages?.length === 5, '5장이 아님');
  book.pages?.forEach((page, i) => {
    must(page.label === LABELS[i], `${i + 1}장 label은 '${LABELS[i]}'`);
    must(text(page.title) && page.blocks?.length > 0, `${i + 1}장 제목이나 본문 없음`);
    page.blocks?.forEach(b => {
      must(Object.hasOwn(BLOCKS, b.type) && BLOCKS[b.type](b), `${i + 1}장에 잘못된 블록(${b.type})`);
      must(!(book.kind === 'modern' && b.type === 'quote'), `${i + 1}장: 현대 책에는 quote를 쓰지 않음`);
    });
  });
  must(book.quiz?.length === 3, '퀴즈가 3문항이 아님');
  book.quiz?.forEach((q, i) => must(text(q.q) && text(q.why) && q.options?.length === 3 && q.options.every(text)
    && new Set(q.options).size === 3 && [0, 1, 2].includes(q.answer), `퀴즈 ${i + 1} 형식 오류`));
  must(new Set(book.quiz?.map(q => q.answer)).size > 1, '퀴즈 정답 위치가 모두 같음');
  must(book.review?.length === 2 && book.review.every(r => text(r.q) && text(r.a)), 'review가 2개가 아니거나 비어 있음');
}

function serve() {
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(ROOT, name === '/' ? 'index.html' : name);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// 화면 크기별 최소 글자 크기(px). 본문이 넘치면 안 된다
const SCREENS = [{ width: 390, height: 763, min: 16 }, { width: 360, height: 640, min: 14 }];

async function checkScreens(ids) {
  const server = await serve();
  const browser = await chromium.launch();
  try {
    await Promise.all(SCREENS.map(async ({ width, height, min }) => {
      const context = await browser.newContext({ viewport: { width, height }, serviceWorkers: 'block' });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror', e => errors.push(`앱 오류: ${e.message}`));
      for (const id of ids) {
        await page.goto('about:blank');
        await page.goto(`http://127.0.0.1:${server.address().port}/#/read/${id}`);
        await page.waitForSelector('.page.end', { state: 'attached' });
        const { size, over } = await page.evaluate(() => {
          const pages = [...document.querySelectorAll('.page:not(.end)')];
          return { size: parseFloat(getComputedStyle(pages[0]).fontSize), over: pages.map(p => p.scrollHeight - p.clientHeight) };
        });
        console.log(`${id} ${width}x${height}: 글자 ${size}px`);
        over.forEach((n, i) => { if (n > 0) errors.push(`${id}: ${width}x${height}에서 ${i + 1}장이 ${n}px 넘침`); });
        if (size < min) errors.push(`${id}: ${width}x${height}에서 글자가 ${size}px(최소 ${min}px). 가장 긴 장을 줄일 것`);
        await page.goto(`http://127.0.0.1:${server.address().port}/#/finish/${id}`);
        await page.waitForSelector('#memo');
      }
    }));
  } finally {
    await browser.close();
    server.close();
  }
}

(async () => {
  const ids = readJSON('index.json');
  if (new Set(ids).size !== ids.length) errors.push('index.json에 중복 id');
  const files = fs.readdirSync(path.join(ROOT, 'books')).filter(f => f !== 'index.json').map(f => f.replace(/\.json$/, ''));
  files.filter(f => !ids.includes(f)).forEach(f => errors.push(`${f}: index.json에 없음`));
  const books = ids.map(id => readJSON(`${id}.json`));
  books.forEach((b, i) => checkBook(ids[i], b));
  if (new Set(books.map(b => b.title)).size !== books.length) errors.push('제목이 같은 책이 있음');
  if (!errors.length) await checkScreens(ids.slice(-10)); // 최근 10권만 화면 검사
  if (errors.length) {
    console.error(`실패 ${errors.length}건\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`통과: ${ids.length}권`);
})().catch(e => { console.error(e); process.exit(1); });
