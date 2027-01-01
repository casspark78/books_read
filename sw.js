// 네트워크 우선, 느리거나 끊기면 저장본 사용. 파일을 고쳐도 버전을 올릴 필요가 없다.
const PREFIX = 'books-read-';
const CACHE = `${PREFIX}v1`;
const SHELL = ['./', 'style.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'books/index.json'];
const TIMEOUT = 3000;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const fresh = url => new Request(url, { cache: 'reload' });
    await cache.addAll(SHELL.map(fresh));
    const ids = await (await cache.match('books/index.json')).json();
    await cache.addAll(ids.map(id => fresh(`books/${id}.json`)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE);
    await Promise.all(old.map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;

  const network = (async () => {
    const res = await fetch(request);
    if (res.ok) await (await caches.open(CACHE)).put(request, res.clone());
    return res;
  })();
  event.waitUntil(network.catch(() => {}));

  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: request.mode === 'navigate' });
    if (!cached) return network;
    const timeout = new Promise(resolve => setTimeout(resolve, TIMEOUT, cached));
    return Promise.race([network.then(res => (res.ok ? res : cached), () => cached), timeout]);
  })());
});
