import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../apps/web/src/incoming-link.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
}
const { cleanPageTitle, readIncomingLink } = await load();

test('le nom du site est retiré du titre de la page', () => {
  assert.equal(cleanPageTitle('(3) Ma vidéo - YouTube'), 'Ma vidéo');
});

test('un titre démesuré est traité sans figer la page', () => {
  const started = performance.now();
  const title = cleanPageTitle('a' + ' '.repeat(600_000) + 'b');
  assert.ok(performance.now() - started < 500);
  assert.ok(Array.from(title).length <= 160);
});

test('un lien reçu trop long est ignoré', () => {
  assert.equal(readIncomingLink(new URLSearchParams({ lien: 'https://example.org/' + 'a'.repeat(4000) })), undefined);
});
