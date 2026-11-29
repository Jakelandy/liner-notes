/* Liner Notes offline helper: keeps the app's own files so it opens instantly and works offline.
   It only ever handles this site's files. Spotify, MusicBrainz and the scan archive go straight to the network. */
const CACHE = 'liner-notes';
const SHELL = ['./', 'app.js', 'demo.js', 'styles.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2',
  'fonts/fraunces-latin-400-normal.woff2', 'fonts/fraunces-latin-600-normal.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => { e.waitUntil(self.clients.claim()); });

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // The page itself: always try for the newest version, fall back to the saved one when offline
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put('./', copy));
      return res;
    }).catch(() => caches.match('./')));
    return;
  }
  // Scripts, styles, fonts and icons: answer from the saved copy at once and refresh it in the background
  e.respondWith(caches.open(CACHE).then(async c => {
    const saved = await c.match(req);
    // Offline with no exact copy (say, a newer version address): fall back to the same file saved under another version
    const fresh = fetch(req).then(res => { if (res.ok) c.put(req, res.clone()); return res; })
      .catch(() => saved || c.match(req, { ignoreSearch: true }));
    return saved || fresh;
  }));
});
