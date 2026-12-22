import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../dist/', import.meta.url);
const assets = (await readdir(new URL('assets/', root))).sort().map((file) => 'assets/' + file);
const files = ['index.html', 'manifest.webmanifest', 'icons/favicon.ico', 'icons/apple-touch-icon.png', 'examples/signal.wav', 'examples/flux.mp4', ...assets];
const revision = createHash('sha256');
for (const file of files) revision.update(await readFile(new URL(file, root)));
revision.update(await readFile(new URL(import.meta.url)));
const version = revision.digest('hex').slice(0, 20);

await writeFile(new URL('sw.js', root), `
const scope = self.registration.scope;
const prefix = 'myopenflux:' + scope + ':';
const cacheName = prefix + '${version}';
const assets = ${JSON.stringify(files)}.map(path => new URL(path, scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  const home = new URL(scope);
  if (request.mode === 'navigate' && url.origin === home.origin &&
      [home.pathname, home.pathname + 'index.html'].includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache =>
      (await cache.match(new URL('index.html', scope).href, { ignoreVary: true })) ?? fetch(request)
    ));
  } else if (assets.includes(url.href)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.href, { ignoreVary: true })) ?? fetch(request)));
  }
});
`);
