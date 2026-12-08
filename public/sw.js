// CIM service worker — PWA 安裝、離線開啟、離線推播通知。
// 推播為「無內容喚醒」：伺服器不送訊息內容，這裡只顯示中性的提醒（也顧及低調需求）。

// 離線開啟：把網頁本身（HTML、程式、樣式、圖示）存起來；沒網路時用存下來的版本打開。
// 旅程資料不放在這裡（由 app.js 存在這台裝置，登出時清掉）；/api、/ws 一律不經過快取。
const SHELL = 'cim-shell-v1';
const SHELL_FILES = [
  '/', '/app.js', '/style.css', '/trip-rules.js', '/icon.svg', '/doc.svg', '/manifest.webmanifest',
  '/icons/icon-192.png', '/icons/apple-touch-icon.png',
  '/fonts/huninn.css', '/fonts/noto-sans-tc.css', // 預設字型的 CSS（字型分片用到才下載，下載過的也會存起來）
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).catch(() => {}));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== SHELL) await caches.delete(key);
    await self.clients.claim();
  })());
});

const timeout = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

// 先用網路（拿到最新版就順便更新快取），4 秒沒回應或離線才用快取
async function networkFirst(request) {
  const cache = await caches.open(SHELL);
  const key = request.mode === 'navigate' ? '/' : request;
  try {
    const res = await Promise.race([fetch(request), timeout(4000)]);
    if (res.ok && res.type === 'basic') cache.put(key, res.clone()).catch(() => {});
    return res;
  } catch (err) {
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js') return;              // service worker 自己不進快取
  if (url.pathname.startsWith('/api/') || url.pathname === '/ws') return;

  // 晴耕谷（/games/farm/）：先連網路拿最新的，連不上才用快取。
  // 遊戲是很多個互相 import 的模組，新舊版混在一起會壞掉，所以不能用「先回快取」的做法，
  // 也不套 networkFirst 的 4 秒逾時（逾時改用快取會讓部分模組變成舊版）
  if (url.pathname.startsWith('/games/farm/')) {
    e.respondWith((async () => {
      const cache = await caches.open(SHELL);
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
        return res;
      } catch (err) {
        const hit = await cache.match(req);
        if (hit) return hit;
        throw err;
      }
    })());
    return;
  }

  e.respondWith(networkFirst(req));
});

self.addEventListener('push', (e) => {
  e.waitUntil(
    self.registration.showNotification('新訊息', {
      body: '有人傳訊息給你，打開看看吧',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag: 'cim-push',
    })
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (list.length) return list[0].focus();
    return self.clients.openWindow('/');
  })());
});
