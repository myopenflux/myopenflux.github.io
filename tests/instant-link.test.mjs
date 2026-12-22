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
