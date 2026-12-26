// MyJyotish service worker: offline support + daily reminder (periodic sync where the browser allows it)
const CACHE = 'mj-v1';
const CORE = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  // network first, so updates arrive at once; cache as offline fallback
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request).then(r => r || caches.match('/'))));
});
self.addEventListener('periodicsync', e => {
  if (e.tag !== 'mj-daily') return;
  e.waitUntil(self.registration.showNotification('☀️ Your day with MyJyotish', {
    body: 'Your Today card is ready: your star, Rahu Kaal and a Gita verse for the day.',
    icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'mj-daily', data: { url: '/?source=reminder' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(ws => { for (const w of ws) { if ('focus' in w) return w.focus(); } return self.clients.openWindow((e.notification.data && e.notification.data.url) || '/'); }));
});
