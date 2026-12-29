// 인터넷이 되면 최신 버전을 받고, 안 되면 저장해 둔 것을 보여준다
const CACHE = 'choir-seating-v44';
const FILES = ['./', 'index.html', 'style.css', 'core.js', 'board.js', 'app.js', 'sync.js', 'excel.js', 'report.js', 'time.js', 'dan-template.xlsx', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const LIBS = ['https://cdn.jsdelivr.net/', 'https://cdn.sheetjs.com/', 'https://storage.googleapis.com/mediapipe-models/'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(async ks => {
  for (const k of ks.filter(k => k !== CACHE)) {
    const old = await caches.open(k), now = await caches.open(CACHE);
    for (const req of await old.keys()) if (LIBS.some(l => req.url.startsWith(l))) {
      const res = await old.match(req);
      if (res.ok) await now.put(req, res);          // 내용을 확인할 수 있는 정상 파일만 옮긴다
    }
    await caches.delete(k);
  }
})));
self.addEventListener('fetch', e => {
  const url = e.request.url;
  if (e.request.method !== 'GET' || !(url.startsWith(self.registration.scope) || LIBS.some(l => url.startsWith(l)))) return;
  // 버전이 주소에 적힌 도구들은 한 번 받으면 저장해 둔 것을 바로 쓴다 (시작이 빨라진다)
  if (LIBS.some(l => url.startsWith(l))) return e.respondWith(caches.match(e.request).then(hit => (hit?.ok && hit) || fetch(e.request).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return res;
  })));
  e.respondWith(
    fetch(e.request, url.startsWith(self.registration.scope) ? { cache: 'no-cache' } : undefined).then(   // 우리 파일은 늘 새 것인지 확인
      res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request))
  );
});
