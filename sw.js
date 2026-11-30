// オフライン対応：ネットにつながっていれば最新のファイル、つながっていなければ保存済みのファイルを使う。
// Firebase との通信（ログイン・データ）はここでは扱わない（Firebase が自分でオフライン対応する）。
const CACHE = 'mainichi-stamp-v2';
const CACHEABLE = (url) =>
  url.origin === self.location.origin ||
  url.href.startsWith('https://www.gstatic.com/firebasejs/') ||
  url.hostname === 'fonts.googleapis.com' ||
  url.hostname === 'fonts.gstatic.com';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
);

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || !CACHEABLE(url)) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./')))
  );
});
