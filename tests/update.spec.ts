import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';

const types: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json' };

// Même durée de cache HTTP que GitHub Pages ; `release` change la page et le service worker, comme une mise en ligne.
async function site() {
  const state = { release: 'v1', stalled: false };
  const server = createServer((request, response) => {
    const path = new URL(request.url!, 'http://localhost').pathname.replace(/\/$/, '/index.html');
    if (state.stalled && path === '/index.html') return;
    if (path === '/assets/ancien.js') {
      response.writeHead(state.release === 'v1' ? 200 : 404, { 'content-type': 'text/javascript' }).end('// v1');
      return;
    }
    void readFile(join('dist', path)).then(body => {
      let content: Buffer | string = body;
      if (path === '/index.html') content = body.toString().replace('<head>', `<head><meta name="release" content="${state.release}">`);
      if (path === '/sw.js') {
        content = body.toString().replace(/(cacheName = prefix \+ ')/, `$1${state.release}-`);
        if (state.release === 'v1') content = content.replace('const assets = [', 'const assets = ["assets/ancien.js",');
      }
      response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(content);
    }, () => response.writeHead(404).end());
  });
  await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', resolve); });
  return { state, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => { server.closeAllConnections(); server.close(); } };
}

test('un rechargement ouvre la nouvelle version, même avec un autre onglet ouvert', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le service worker ne se teste qu’avec Chromium dans Playwright.');
  const { state, url, close } = await site();
  try {
    const release = page.locator('meta[name="release"]');
    await page.goto(url);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    const other = await context.newPage();
    await other.goto(url);
    await expect.poll(() => other.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    state.release = 'v2';
    await page.reload();
    await expect(release).toHaveAttribute('content', 'v2');

    // L'onglet resté sur l'ancienne version garde ses fichiers, retirés du site.
    // Le cache v2 existe dès le début de l'installation : on attend aussi que la v2 soit active.
    await expect.poll(() => page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      return (await caches.keys()).some(key => key.includes(':v2-')) && !registration?.installing && !registration?.waiting && registration?.active?.state;
    }), { timeout: 15000 }).toBe('activated');
    expect(await other.evaluate(async () => (await fetch('./assets/ancien.js')).status)).toBe(200);

    // Un site qui ne répond pas n'empêche pas d'ouvrir l'app.
    state.stalled = true;
    await page.reload();
    await expect(release).toHaveAttribute('content', 'v2');

    await context.setOffline(true);
    await page.reload();
    await expect(release).toHaveAttribute('content', 'v2');
  } finally { close(); }
});
