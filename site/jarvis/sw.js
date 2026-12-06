/* Service worker de Jarvis : l'appli s'ouvre sans réseau.
   Les fichiers du modèle (Hugging Face, GitHub) sont gardés en cache par WebLLM lui-même. */
const CACHE = 'jarvis-v4';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'worker.js', 'web-llm.js',
  'icon.svg', 'apple-touch-icon.png', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('jarvis-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // web-llm.js est lourd : cache d'abord. Le reste : réseau d'abord, cache en secours.
  if (url.pathname.endsWith('/web-llm.js')) {
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
    return;
  }
  // no-cache : on redemande toujours au serveur s'il y a une nouvelle version.
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })
    .then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
