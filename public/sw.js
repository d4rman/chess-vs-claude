// Кэш статики: при установке кладём оболочку и движок, остальное (хэшированные JS/CSS от Vite)
// кэшируется при первой загрузке. Страница: сеть, кэш только офлайн. Остальное: из кэша, в фоне обновляем.
const CACHE = 'chess-v38';
const CORE = [
  './',
  './index.html',
  './manifest.json',
  './puzzles.json',
  './icons/icon-180.png',
  './icons/icon-512.png',
  './engine/stockfish-19-lite-single.js',
  './engine/stockfish-19-lite-single.wasm',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return; // API Anthropic не трогаем
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = req.mode === 'navigate' ? './index.html' : req;
    // страницу сверяем с сервером: GitHub Pages разрешает кэш на 10 минут, и после деплоя открывалась старая версия
    const fresh = fetch(req, req.mode === 'navigate' ? { cache: 'no-cache' } : undefined).then((res) => {
      if (res.ok && !res.redirected) cache.put(key, res.clone());
      return res;
    });
    // Страницу берём из сети: старый index.html из кэша ссылается на JS/CSS, которых после деплоя уже нет.
    if (req.mode === 'navigate') {
      return fresh.catch(async () => (await cache.match(key)) || Response.error());
    }
    const cached = await cache.match(key, { ignoreSearch: true });
    if (cached) {
      e.waitUntil(fresh.catch(() => {}));
      return cached;
    }
    return fresh;
  })());
});
