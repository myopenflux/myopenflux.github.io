import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

async function bundle(name) {
  const source = await readFile(new URL(`../packages/sharing/src/${name}.ts`, import.meta.url), 'utf8');
  let { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
  for (const [statement, path] of outputText.matchAll(/from '\.\/([\w-]+)'/g)) outputText = outputText.replace(statement, `from '${await bundle(path)}'`);
  return 'data:text/javascript;base64,' + Buffer.from(outputText).toString('base64');
}
const load = async (name = 'embed-link') => import(await bundle(name));

const page = 'https://example.github.io/myopenflux-app/#/partager';

function playlist(count) {
  const media = Array.from({ length: count }, (_, index) => ({
    id: `media-${index}`, title: `Une vidéo d’exemple au titre assez long numéro ${index}`,
    source: { kind: 'youtube', url: `https://www.youtube.com/watch?v=abcdefghi${String(index).padStart(2, '0')}` },
  }));
  return new TextEncoder().encode(JSON.stringify({ format: 'mof', version: '1.0', name: 'Exemple', media })).buffer;
}

test('older uncompressed links still open', async () => {
  const { makeSnapshotLink, readEmbedOptions, decodeSnapshot } = await load();
  const bytes = playlist(2);
  const route = readEmbedOptions(new URL(makeSnapshotLink(bytes, page)).hash);
  assert.equal(route.compressed, false);
  assert.deepEqual(new Uint8Array(decodeSnapshot(route.snapshot)), new Uint8Array(bytes));
});

const deflate = async text => Buffer.from(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()).toString('base64url');

test('compressed playlist links made before the compact form still open', async () => {
  const { readEmbedOptions, decodePlaylistLink } = await load();
  const bytes = playlist(2);
  const route = readEmbedOptions('#/open?zsnapshot=' + await deflate(Buffer.from(bytes)));
  assert.equal(route.compressed, true);
  assert.deepEqual(new Uint8Array(await decodePlaylistLink(route.snapshot, route.compressed)), new Uint8Array(bytes));
});

function library(playlists, count) {
  const media = [];
  const records = Array.from({ length: playlists }, (_, p) => ({
    id: `playlist-${p}`, title: `Playlist ${p}`, ...(p === 0 && { branding: { accent: '#336699' } }),
    items: Array.from({ length: count }, (_, index) => {
      const id = `p${p + 1}-m${index + 1}`;
      media.push(index % 5 === 4
        ? { id, type: 'audio', title: `Épisode ${p}-${index}`, source: { provider: 'direct', url: `https://media.example.test/${p}/${index}.mp3` } }
        : { id, type: 'video', title: `Une vidéo ${p}-${index}`, source: { provider: 'youtube', url: `https://www.youtube.com/watch?v=abcdefg${p}-${String(index).padStart(2, '0')}` } });
      return { id: `i${index + 1}`, mediaId: id };
    }),
  }));
  return { schemaVersion: '1.0', kind: 'library', id: 'public-library-x', revision: 1766400000000, updatedAt: '2025-12-22T10:40:00.000Z',
    library: { id: 'x', name: 'Ma médiathèque', branding: { logoUrl: 'https://brand.example.test/logo.png' } }, playlists: records, media };
}
const makeInstantLibraryLink = async (bytes, address) => {
  const { packShared, shareAddress } = await load();
  return shareAddress('library', await packShared(bytes), address);
};
const encode = document => new TextEncoder().encode(JSON.stringify(document)).buffer;

test('a library link carries every playlist, in order, without a hosted file', async () => {
  const { decodeLibraryLink } = await load();
  const source = library(3, 10);
  const { link, size } = await makeInstantLibraryLink(encode(source), page);
  assert.ok(link.startsWith('https://example.github.io/myopenflux-app/#/mediatheque?copie='));
  assert.ok(size < 1);
  const copy = JSON.parse(new TextDecoder().decode(await decodeLibraryLink(new URLSearchParams(link.split('?')[1]).get('copie'))));
  const content = ({ library, playlists, media }) => [library.name, library.branding, playlists.map(({ title, branding, items }) =>
    [title, branding, items.map(({ mediaId }) => { const { type, title, source } = media.find(item => item.id === mediaId); return { type, title, source }; })])];
  assert.deepEqual(content(copy), content(source));
});

test('a library that is too long gives its size instead of a link', async () => {
    const source = library(10, 40);
  for (const item of source.media) item.title = crypto.randomUUID();
  const { link, size } = await makeInstantLibraryLink(encode(source), page);
  assert.equal(link, '');
  assert.ok(size > 1);
});

test('a library link cut by a messaging app is refused with a clear message', async () => {
  const { decodeLibraryLink } = await load();
  const { link } = await makeInstantLibraryLink(encode(library(2, 10)), page);
  const value = link.split('copie=')[1];
  await assert.rejects(decodeLibraryLink(value.slice(0, 200)), /incomplet/);
  await assert.rejects(decodeLibraryLink(''), /incomplet/);
});

test('a library link carries the description and credit, and older links without them still open', async () => {
  const { decodeLibraryLink } = await load();
  const open = async link => JSON.parse(new TextDecoder().decode(await decodeLibraryLink(link.split('copie=')[1]))).library;
  const plain = library(2, 10);
  const before = await makeInstantLibraryLink(encode(plain), page);
  assert.deepEqual(Object.keys(await open(before.link)), ['id', 'name', 'branding']);
  const about = { description: 'Sélection de l’équipe.\nÀ garder « en interne ».', attribution: 'Studio Marée' };
  const after = await makeInstantLibraryLink(encode({ ...plain, library: { ...plain.library, ...about } }), page);
  const { description, attribution } = await open(after.link);
  assert.deepEqual({ description, attribution }, about);
  await assert.rejects(decodeLibraryLink(after.link.split('copie=')[1].slice(0, -20)), /incomplet/);
});

test('a link made before descriptions existed still opens', async () => {
  const { decodeLibraryLink } = await load();
  const old = [1, 1766400000000, 'Ancienne', 0, [['Vidéos', 0, 1]], ['Un titre'], ['abcdefghijk']];
  const copy = JSON.parse(new TextDecoder().decode(await decodeLibraryLink(await deflate(JSON.stringify(old)))));
  assert.deepEqual(copy.library, { id: 'shared-copy', name: 'Ancienne' });
  assert.equal(copy.media[0].source.url, 'https://www.youtube.com/watch?v=abcdefghijk');
});

test('identifiers survive the compact form, canonical or not', async () => {
  const { packShared, decodeLibraryLink } = await load();
  const source = library(1, 3);
  const urls = ['ujkD4SxPKOI', 'abcdefghijk', 'abcdefghijl'].map(id => 'https://www.youtube.com/watch?v=' + id);
  source.media.forEach((item, index) => { item.source.url = urls[index]; });
  const copy = JSON.parse(new TextDecoder().decode(await decodeLibraryLink(await packShared(encode(source)))));
  assert.deepEqual(copy.media.map(item => item.source.url), urls);
});

test('the light form only shortens long titles', async () => {
  const { packShared, decodeLibraryLink } = await load();
  const source = library(1, 2);
  source.media[0].title = 'Un titre vraiment très long qui dépasse trente caractères';
  const copy = JSON.parse(new TextDecoder().decode(await decodeLibraryLink(await packShared(encode(source), true))));
  assert.deepEqual(copy.media.map(item => item.title), ['Un titre vraiment très long q…', 'Une vidéo 0-1']);
});

// Faux is.gd : garde les adresses reçues, avec la limite de longueur du vrai service.
function fakeService() {
  const stored = new Map();
  globalThis.fetch = async input => {
    const url = new URL(input);
    const answer = body => new Response(JSON.stringify(body));
    if (url.pathname === '/forward.php') return answer({ url: stored.get(url.searchParams.get('shorturl')) });
    const target = url.searchParams.get('url');
    if (target.length > 5000) return answer({ errorcode: 1 });
    stored.set('code' + stored.size, target);
    return answer({ shorturl: 'https://is.gd/code' + (stored.size - 1) });
  };
  return stored;
}

test('a short link hides its content from the service and gives it back', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  const { planShare, chooseLink } = await load('share-link');
  const { openShortLink } = await load('short-link');
  for (const [count, parts] of [[10, 1], [90, 2]]) {
    const stored = fakeService();
    const source = library(2, count);
    for (const item of source.media) item.title += ' ' + crypto.randomUUID();
    const plan = await planShare('library', encode(source), page);
    const { link, form } = await chooseLink('library', plan, page);
    assert.equal(form, 'short');
    assert.ok(link.length < 110, link);
    assert.equal(stored.size, parts);
    const [, codes, key] = /#\/l\/([\w-]+)\.([\w-]{22})$/.exec(link);
    assert.ok([...stored.values()].every(address => address.length <= 4900 && !address.includes(key)));
    assert.equal(await openShortLink(`${codes}.${key}`), plan.copy);
    await assert.rejects(openShortLink(`${codes}.${key.slice(0, -1)}`), /incomplet/);
    await assert.rejects(openShortLink(`${codes}.${'A'.repeat(22)}`), /incomplet/);
  }
});

test('without the service, a full link when it is short enough, else a light one', async t => {
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; });
  const { planShare, chooseLink } = await load('share-link');
  const big = library(4, 40);
  for (const item of big.media) item.title += ' ' + crypto.randomUUID();
  const huge = library(4, 40);
  for (const item of huge.media) item.source = { provider: 'direct', url: 'https://media.example.test/' + crypto.randomUUID() + crypto.randomUUID() };
  for (const broken of [async () => { throw new TypeError('offline'); }, async () => new Response('{"errorcode":3}'), async () => new Response('<html>', { status: 502 })]) {
    globalThis.fetch = broken;
    const small = await planShare('playlist', encode({ ...library(1, 3), kind: 'playlist' }), page);
    assert.deepEqual(await chooseLink('playlist', small, page), { link: small.full, form: 'full' });
    const plan = await planShare('library', encode(big), page);
    assert.deepEqual(await chooseLink('library', plan, page), { link: plan.light, form: 'light' });
    const none = await planShare('library', encode(huge), page);
    if (none.shortable && !none.light) await assert.rejects(chooseLink('library', none, page), /is\.gd ne répond pas/);
  }
});
