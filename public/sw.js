const BASE = new URL(self.registration.scope).pathname.replace(/\/$/, '');
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* تنبيه عام */ }
  e.waitUntil(self.registration.showNotification(d.title || 'مكتب الاتصال', {
    body: d.body || '', tag: d.tag, renotify: Boolean(d.tag), lang: 'ar', dir: 'rtl', icon: BASE + '/img/icon-192.png', data: { url: d.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(BASE + (e.notification.data?.url || '/'), self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const list = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => new URL(c.url).pathname.startsWith(BASE + '/'));
    if (list[0]) { await list[0].focus(); list[0].postMessage({ go: url.pathname }); } else await self.clients.openWindow(url.href);
  })());
});
