// 인터넷이 되면 최신 버전을 받고, 안 되면 저장해 둔 것을 보여준다
const CACHE = 'choir-seating-v36';
const FILES = ['./', 'index.html', 'style.css', 'core.js', 'board.js', 'app.js', 'sync.js', 'excel.js', 'report.js', 'dan-template.xlsx', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const LIBS = ['https://cdn.jsdelivr.net/', 'https://cdn.sheetjs.com/', 'https://storage.googleapis.com/mediapipe-models/'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))));
self.addEventListener('fetch', e => {
  const url = e.request.url;
  if (e.request.method !== 'GET' || !(url.startsWith(self.registration.scope) || LIBS.some(l => url.startsWith(l)))) return;
  e.respondWith(
    fetch(e.request, url.startsWith(self.registration.scope) ? { cache: 'no-cache' } : undefined).then(   // 우리 파일은 늘 새 것인지 확인
      res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request))
  );
});
