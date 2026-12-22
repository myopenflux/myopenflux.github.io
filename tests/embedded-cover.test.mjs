import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

async function load() {
  const source = (await readFile(new URL('../apps/web/src/embedded-cover.ts', import.meta.url), 'utf8'))
    .replace(/^import .*$/gm, '').replace(/export function useEmbeddedCover[\s\S]*$/, '');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
}

function synchsafe(value) { return [(value >> 21) & 127, (value >> 14) & 127, (value >> 7) & 127, value & 127]; }
function tag(version, picture, mime = 'image/png') {
  const body = [0, ...Buffer.from(mime), 0, 3, 0, ...picture];
  const size = version === 4 ? synchsafe(body.length) : [0, 0, (body.length >> 8) & 255, body.length & 255];
  const frames = [...Buffer.from('APIC'), ...size, 0, 0, ...body];
  return Uint8Array.from([0x49, 0x44, 0x33, version, 0, 0, ...synchsafe(frames.length), ...frames]);
}

test('lit la pochette intégrée d’un MP3 (ID3v2.3 et 2.4)', async () => {
  const { findId3Picture, id3TagLength } = await load();
  const picture = [137, 80, 78, 71, 1, 2, 3];
  for (const version of [3, 4]) {
    const bytes = tag(version, picture);
    assert.equal(id3TagLength(bytes), bytes.length);
    const found = findId3Picture(bytes);
    assert.equal(found?.mime, 'image/png');
    assert.deepEqual([...found.data], picture);
  }
});

test('ignore un fichier sans pochette, une balise tronquée ou un type d’image inconnu', async () => {
  const { findId3Picture } = await load();
  assert.equal(findId3Picture(new Uint8Array(20)), undefined);
  assert.equal(findId3Picture(tag(4, [1, 2, 3]).subarray(0, 18)), undefined);
  assert.equal(findId3Picture(tag(4, [1, 2, 3], 'text/html')), undefined);
});

const u32 = value => [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const box = (type, ...children) => { const body = children.flat(); return [...u32(body.length + 8), ...Buffer.from(type), ...body]; };

test('lit la pochette intégrée d’un FLAC', async () => {
  const { findFlacPicture } = await load();
  const picture = [255, 216, 255, 9, 9];
  const mime = Buffer.from('image/jpeg');
  const body = [...u32(3), ...u32(mime.length), ...mime, ...u32(0), ...u32(1), ...u32(1), ...u32(24), ...u32(0), ...u32(picture.length), ...picture];
  const streaminfo = [0, 0, 0, 34, ...new Array(34).fill(0)];
  const block = [0x86, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255, ...body];
  const bytes = Uint8Array.from([...Buffer.from('fLaC'), ...streaminfo, ...block]);
  const found = findFlacPicture(bytes);
  assert.equal(found?.mime, 'image/jpeg');
  assert.deepEqual([...found.data], picture);
  assert.equal(findFlacPicture(bytes.subarray(0, 60)), undefined);
  assert.equal(findFlacPicture(Uint8Array.from(Buffer.from('RIFFxxxxxxxx'))), undefined);
});

test('lit la pochette intégrée d’un M4A', async () => {
  const { findMp4Cover } = await load();
  const picture = [137, 80, 78, 71, 7, 7];
  const data = box('data', u32(14), u32(0), picture);
  const moov = Uint8Array.from(box('moov', box('trak'), box('udta', box('meta', u32(0), box('hdlr'), box('ilst', box('covr', data))))));
  const found = findMp4Cover(moov);
  assert.equal(found?.mime, 'image/png');
  assert.deepEqual([...found.data], picture);
  assert.equal(findMp4Cover(Uint8Array.from(box('moov', box('trak')))), undefined);
  const unknownType = box('data', u32(99), u32(0), picture);
  assert.equal(findMp4Cover(Uint8Array.from(box('moov', box('udta', box('meta', u32(0), box('ilst', box('covr', unknownType))))))), undefined);
});
