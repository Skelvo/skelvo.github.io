// Reçoit les alertes de réservation. Ne garde aucune page en mémoire : le site reste toujours à jour.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const pages = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.filter(c => new URL(c.url).pathname.endsWith('/equipe.html')));
self.addEventListener('push', e => {
  let m = {}; try { m = e.data.json(); } catch { }
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.titre || 'Nouvelle réservation', { body: m.texte || 'Ouvrez l’espace équipe.', tag: m.tag || 'bcv', icon: 'icone-192.png', lang: 'fr' }),
    pages().then(l => l.forEach(c => c.postMessage('relire'))),
  ]));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(pages().then(l => l[0] ? l[0].focus() : self.clients.openWindow('equipe.html')));
});
