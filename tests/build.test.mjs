import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { test } from 'node:test';

const dist = new URL('../dist/', import.meta.url);

test('le build accepte un hébergement dans un sous-dossier', async () => {
  for (const entry of ['index.html', 'embed/index.html']) {
    const html = await readFile(new URL(entry, dist), 'utf8');
    for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      assert.match(path, /^\.{1,2}\//);
      await access(new URL(path, new URL(entry, dist)));
    }
  }
  const manifest = JSON.parse(await readFile(new URL('manifest.webmanifest', dist), 'utf8'));
  for (const { src } of manifest.icons) await access(new URL(src, dist));
  await access(new URL('sw.js', dist));
});
