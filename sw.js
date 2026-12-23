// Permite abrir la app sin internet. Los datos se guardan en el celular y se
// suben a la nube cuando vuelve la conexión.
const CACHE = 'aserradero-v63';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/db.js', 'js/model.js', 'js/icons.js', 'js/ui.js', 'js/screens.js', 'js/admin.js', 'js/pedidos.js', 'js/catalogo.js', 'js/ic.js', 'js/notify.js', 'js/cubicacion.js', 'js/prestamos.js', 'js/finanzas.js', 'js/costos.js', 'js/informePdf.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-600-normal.woff2', 'fonts/barlow-latin-700-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2', 'manifest.webmanifest', 'img/icon.svg', 'img/icon-192.png', 'img/icon-512.png', 'img/plata/b1000.webp', 'img/plata/b2000.webp', 'img/plata/b5000.webp', 'img/plata/b20000.webp', 'img/plata/m10.webp', 'img/plata/m50.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Primero internet (para tener siempre la última versión), si no hay, lo guardado.
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
