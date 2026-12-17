// Opens (or focuses) LifeOps at the right page when a reminder notification is tapped.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

// Notifications sent by the LifeOps server (last dates, blood requests nearby).
self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = { body: event.data ? event.data.text() : '' };
  }
  const urgent = typeof m.tag === 'string' && m.tag.startsWith('blood-');
  event.waitUntil(
    self.registration.showNotification(m.title || 'LifeOps', {
      body: m.body || '',
      tag: m.tag,
      // a blood request rings again when updated; a reminder the app already showed does not
      renotify: urgent || (typeof m.tag === 'string' && m.tag.startsWith('offer-')),
      requireInteraction: urgent,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      vibrate: urgent ? [200, 100, 200] : undefined,
      data: { url: m.url || '/' },
    }),
  );
});
