// Generic notifications open a fixed Admin page. No cached data or background approvals.
// Flow: a browser event shows a notice. Tapping it opens an authenticated review.
// Works with: phone.js and phone.mjs.
const categories = ['test', 'contracts', 'jobs', 'devices', 'missions', 'policy', 'bell'];
self.addEventListener('push', (event) => {
  const kind = event.data?.text();
  const category = categories.includes(kind) ? kind : 'bell';
  event.waitUntil(
    self.registration.showNotification('DreamSuite Admin', {
      body: category === 'test' ? 'Phone alerts are on.' : 'Something needs your attention. Open Admin to review.',
      tag: 'dreamsuite-' + category,
      data: category,
    }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const kind = event.notification.data;
  event.waitUntil(self.clients.openWindow('/web/start.html#alert-' + (categories.includes(kind) ? kind : 'bell')));
});
