/* 11math · 텐텐텐 연산 챌린지 v1.1.0
   HTML·CSS·JS(앱 껍데기)는 **네트워크 먼저** — 새 배포가 캐시에 막히지 않고 다음에 열 때 바로 반영된다.
   네트워크가 안 되면 마지막으로 받아 둔 캐시로 연다(오프라인).
   글꼴·아이콘은 바뀌지 않으니 캐시 먼저(없으면 네트워크).
   구글 시트 동기화(script.google.com 등 외부 POST)는 서비스 워커를 거치지 않는다. */
const CACHE = '101010math-v1.1.0-r15';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css?v=r15',
  './js/curriculum.js?v=r15',
  './js/generator.js?v=r15',
  './js/store.js?v=r15',
  './js/sync.js?v=r15',
  './js/app.js?v=r15',
  './fonts/busanM.woff2',
  './fonts/busanB.woff2',
  './icons/icon-192.png?v=3',
  './icons/icon-512.png?v=3',
  './icons/icon-maskable-192.png?v=3',
  './icons/icon-maskable-512.png?v=3',
  './icons/apple-touch-icon.png?v=3'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ASSETS))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});

/** 화면을 이루는 코드(HTML·CSS·JS·매니페스트)인지 — 이들은 항상 네트워크 먼저 */
function isFreshAsset(url) {
  const p = url.pathname;
  return /\.(?:html|css|js|webmanifest)$/.test(p) || p.endsWith('/');
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 1) 문서 열기·HTML/CSS/JS — 네트워크 먼저(HTTP 캐시도 건너뛰고 확인), 실패할 때만 캐시
  if (req.mode === 'navigate' || isFreshAsset(url)) {
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            const key = req.mode === 'navigate' ? './index.html' : req;
            caches.open(CACHE).then((c) => c.put(key, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => {
          if (req.mode === 'navigate') {
            return caches.match('./index.html').then((r) => r || caches.match('./'));
          }
          return caches.match(req).then((r) => r || caches.match(req, { ignoreSearch: true }));
        })
    );
    return;
  }

  // 2) 글꼴·아이콘 — 캐시 먼저, 없으면 네트워크
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => hit);
      return hit || net;
    })
  );
});
