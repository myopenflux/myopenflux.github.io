import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const root = new URL('../', import.meta.url);
const libraries = JSON.parse(await readFile(new URL('apps/web/src/example-libraries.json', root), 'utf8'));
const playlists = libraries.flatMap(library => library.playlists);
const items = playlists.flatMap(playlist => playlist.items);

const server = await createServer({
  configFile: false, root: root.pathname, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, ws: false, watch: null }, optimizeDeps: { noDiscovery: true },
});
after(() => server.close());

test('4 médiathèques, IA en premier, 16 playlists et 119 médias', () => {
  assert.deepEqual(libraries.map(library => library.id), ['ia', 'reunion', 'ocean', 'anglais']);
  assert.equal(playlists.length, 16);
  assert.equal(items.length, 119);
});

test('chaque lien est lisible par l’app et garde son titre', async () => {
  const { parseMedia } = await server.ssrLoadModule('/packages/player/src/media.ts');
  for (const { url, title, kind } of items) {
    const media = parseMedia(url, title, kind);
    assert.equal(media.title, title);
  }
  assert.equal(new Set(items.map(item => item.url)).size, items.length);
});

test('identifiants uniques, textes dans les deux langues, une illustration chacun', async () => {
  const { maxDescription, normalizeBranding } = await server.ssrLoadModule('/packages/storage/src/library-identity.ts');
  const all = [...libraries, ...playlists];
  assert.equal(new Set(all.map(item => item.id)).size, all.length);
  for (const item of all) {
    assert.ok(item.name && item.nameEn, item.id);
    assert.ok(normalizeBranding(item.branding), item.id);
    await access(new URL(`apps/web/public/examples/covers/${item.id}.webp`, root));
  }
  for (const { id, description, descriptionEn } of libraries) {
    assert.ok(description && descriptionEn && description.length <= maxDescription && descriptionEn.length <= maxDescription, id);
  }
  assert.equal((await readdir(new URL('apps/web/public/examples/covers/', root))).filter(file => file.endsWith('.webp')).length, all.length);
});

test('une playlist « -radios » ne contient que des sons : son visuel est celui d’un direct', () => {
  for (const { id, items: list } of playlists.filter(playlist => playlist.id.endsWith('-radios'))) {
    assert.ok(list.every(item => item.kind === 'audio'), id);
  }
});
