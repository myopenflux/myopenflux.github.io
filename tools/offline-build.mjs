import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../dist/', import.meta.url);
const assets = (await readdir(new URL('assets/', root))).sort().map((file) => 'assets/' + file);
const covers = (await readdir(new URL('examples/covers/', root))).sort().map((file) => 'examples/covers/' + file);
const files = ['index.html', 'manifest.webmanifest', 'icons/favicon.ico', 'icons/apple-touch-icon.png', 'examples/signal.wav', 'examples/flux.mp4', 'examples/logos/bleu-corail.webp', ...covers, ...assets];
const revision = createHash('sha256');
for (const file of files) revision.update(await readFile(new URL(file, root)));
revision.update(await readFile(new URL(import.meta.url)));
const version = revision.digest('hex').slice(0, 20);

await writeFile(new URL('sw.js', root), `
const scope = self.registration.scope;
const prefix = 'myopenflux:' + scope + ':';
const cacheName = prefix + '${version}';
const assets = ${JSON.stringify(files)}.map(path => new URL(path, scope).href);

// 'no-cache' : sans quoi le cache HTTP du navigateur peut fournir l'index de la version précédente.
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(assets.map(url => new Request(url, { cache: 'no-cache' }))))
    .then(() => self.skipWaiting()));
});

// La version précédente reste en cache : un onglet encore ouvert peut avoir besoin de ses fichiers.
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== cacheName).slice(0, -1).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

const cached = async url => (await caches.open(cacheName)).match(url, { ignoreVary: true });

// En ligne, la page vient toujours du site ; le cache prend le relais sans réseau ou s'il est trop lent.
async function page() {
  const saved = await cached(new URL('index.html', scope).href);
  const online = fetch(scope, { cache: 'no-cache' });
  if (!saved) return online;
  const slow = new Promise(resolve => setTimeout(resolve, 3000));
  const response = await Promise.race([online, slow]).catch(() => undefined);
  return response?.ok && !response.redirected ? response : saved;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  const home = new URL(scope);
  if (request.mode === 'navigate' && url.origin === home.origin &&
      [home.pathname, home.pathname + 'index.html'].includes(url.pathname)) {
    event.respondWith(page());
  } else if (assets.includes(url.href)) {
    event.respondWith(cached(url.href).then(response => response ?? fetch(request)));
  } else if (url.href.startsWith(new URL('assets/', scope).href)) {
    event.respondWith(caches.match(url.href, { ignoreVary: true }).then(response => response ?? fetch(request)));
  }
});
`);
