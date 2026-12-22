import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../packages/sharing/src/embed-link.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
}

const page = 'https://example.github.io/myopenflux-app/#/partager';

function playlist(count) {
  const media = Array.from({ length: count }, (_, index) => ({
    id: `media-${index}`, title: `Une vidéo d’exemple au titre assez long numéro ${index}`,
    source: { kind: 'youtube', url: `https://www.youtube.com/watch?v=abcdefghi${String(index).padStart(2, '0')}` },
  }));
  return new TextEncoder().encode(JSON.stringify({ format: 'mof', version: '1.0', name: 'Exemple', media })).buffer;
}

test('an instant link carries a compressed playlist that decodes back to the same bytes', async () => {
  const { makeInstantPlaylistLink, readEmbedOptions, decodeCompressedSnapshot } = await load();
  const bytes = playlist(30);
  const link = await makeInstantPlaylistLink(bytes, page);
  assert.ok(link.startsWith('https://example.github.io/myopenflux-app/embed/#/open?zsnapshot='));
  assert.ok(link.length < bytes.byteLength, 'the link is shorter than the raw playlist');
  const route = readEmbedOptions(new URL(link).hash);
  assert.equal(route.compressed, true);
  assert.deepEqual(new Uint8Array(await decodeCompressedSnapshot(route.snapshot)), new Uint8Array(bytes));
});

test('no instant link without HTTPS or when the playlist is too long', async () => {
  const { makeInstantPlaylistLink } = await load();
  assert.equal(await makeInstantPlaylistLink(playlist(3), 'http://127.0.0.1:4173/'), '');
  const huge = new Uint8Array(200_000).map(() => Math.floor(Math.random() * 256)).buffer;
  assert.equal(await makeInstantPlaylistLink(huge, page), '');
});

test('older uncompressed links still open', async () => {
  const { makeSnapshotLink, readEmbedOptions, decodeSnapshot } = await load();
  const bytes = playlist(2);
  const route = readEmbedOptions(new URL(makeSnapshotLink(bytes, page)).hash);
  assert.equal(route.compressed, false);
  assert.deepEqual(new Uint8Array(decodeSnapshot(route.snapshot)), new Uint8Array(bytes));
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
const encode = document => new TextEncoder().encode(JSON.stringify(document)).buffer;

test('a library link carries every playlist, in order, without a hosted file', async () => {
  const { makeInstantLibraryLink, decodeLibraryLink } = await load();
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
  const { makeInstantLibraryLink } = await load();
  const source = library(10, 40);
  for (const item of source.media) item.title = crypto.randomUUID();
  const { link, size } = await makeInstantLibraryLink(encode(source), page);
  assert.equal(link, '');
  assert.ok(size > 1);
});

test('a library link cut by a messaging app is refused with a clear message', async () => {
  const { makeInstantLibraryLink, decodeLibraryLink } = await load();
  const { link } = await makeInstantLibraryLink(encode(library(2, 10)), page);
  const value = link.split('copie=')[1];
  await assert.rejects(decodeLibraryLink(value.slice(0, 200)), /incomplet/);
  await assert.rejects(decodeLibraryLink(''), /incomplet/);
});
