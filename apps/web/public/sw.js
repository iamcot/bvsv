/* Service worker của BVSV: nhận Web Push, mở đúng trang khi bấm thông báo. Không cache trang (luôn lấy bản mới). */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch {
    msg = { title: 'Thông báo', body: event.data ? event.data.text() : '' };
  }
  const title = msg.title || 'Chấm công Sao Vàng';
  const options = {
    body: msg.body || '',
    tag: msg.tag || undefined,
    renotify: !!msg.tag,
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    data: { url: msg.url || '/' },
  };
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // Báo các tab đang mở để chuông cập nhật ngay.
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of tabs) c.postMessage({ type: 'bvsv-notice' });
      if (self.navigator && 'setAppBadge' in self.navigator) {
        try {
          await self.navigator.setAppBadge();
        } catch {
          /* không hỗ trợ */
        }
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin)
    .href;
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of tabs) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          await c.focus();
          if ('navigate' in c) {
            try {
              await c.navigate(url);
            } catch {
              c.postMessage({ type: 'bvsv-open', url });
            }
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
