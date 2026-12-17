/* Glasmort — cache hors ligne. Le cœur du jeu est mis en cache à l'installation,
   les modèles 3D, sons et textures au fur et à mesure qu'ils sont chargés. */
const V = 'glasmort-m1';
const CORE = ['./', './index.html', './game.js', './data.js', './mobile.js', './mobile.css', './manifest.json', './icon-192.png', './icon-512.png',
  './lib/three.min.js', './lib/GLTFLoader.js', './lib/peerjs.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== V).map(n => caches.delete(n)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range')) return;
  const code = /\.(html|js|css|json)$/.test(u.pathname) || u.pathname.endsWith('/');
  if (code) {
    // le code : réseau d'abord (mises à jour), cache si hors ligne
    e.respondWith(fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; }).catch(() => caches.match(r)));
  } else {
    // modèles, sons, images, polices : cache d'abord
    e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok && res.status === 200) { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); } return res; })));
  }
});
