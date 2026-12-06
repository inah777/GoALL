/* ==========================================================
   sw.js – service worker
   • App shell cached → GoALL opens with no signal
   • Network data: network first, cached copy when offline
   • Map tiles: cached as you use them (max ~300)
   • Push: shows notifications sent by Firebase Cloud Messaging
   Bump VERSION whenever you change files so phones update.
   ========================================================== */
const VERSION = 'goall-v3.0.0';
const SHELL = [
  './', 'index.html', 'driver.html', 'admin.html', 'manifest.json', 'assets/logo.svg', 'css/style.css',
  'js/icons.js', 'js/firebase-config.js', 'js/i18n.js', 'js/geo.js', 'js/network.js', 'js/planner.js', 'js/dodo.js', 'js/maps.js',
  'js/accessibility.js', 'js/storage.js', 'js/auth.js', 'js/live.js', 'js/alerts.js', 'js/voice.js', 'js/app.js',
  'js/driver.js', 'js/admin.js', 'data/network.json'
];
const CDN = [
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(SHELL);
    await Promise.all(CDN.map(u => c.add(new Request(u, { mode: 'no-cors' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION && k !== 'goall-tiles').map(k => caches.delete(k)));
    self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Firestore / auth / weather API: always network (Firestore has its own offline cache)
  if (/firestore\.googleapis|identitytoolkit|securetoken|open-meteo|google-analytics/.test(url.host)) return;

  // Map tiles: cache-first, keep up to 300
  if (/tile\.openstreetmap\.org/.test(url.host)) {
    e.respondWith((async () => {
      const c = await caches.open('goall-tiles');
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        c.put(req, res.clone());
        const keys = await c.keys();
        if (keys.length > 300) c.delete(keys[0]);
        return res;
      } catch (err) { return new Response('', { status: 504 }); }
    })());
    return;
  }

  // Network data: network first so updates arrive, cache when offline
  if (url.pathname.endsWith('/data/network.json')) {
    e.respondWith(fetch(req).then(res => { caches.open(VERSION).then(c => c.put(req, res.clone())); return res; })
      .catch(() => caches.match(req)));
    return;
  }

  // Everything else: cache first, then network
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).catch(() => caches.match('index.html'))));
});

/* Push messages from FCM (see functions/index.js) */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { notification: { body: e.data && e.data.text() } }; }
  const n = d.notification || d.data || {};
  e.waitUntil(self.registration.showNotification(n.title || 'GoALL', {
    body: n.body || '', icon: 'assets/logo.svg', badge: 'assets/logo.svg', tag: n.tag || 'goall-alert',
    vibrate: [700, 200, 700], data: { url: n.click_action || './index.html' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => {
    const open = list.find(c => c.url.includes('index.html') || c.url.endsWith('/'));
    return open ? open.focus() : self.clients.openWindow('./index.html');
  }));
});
