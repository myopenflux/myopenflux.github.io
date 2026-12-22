import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

const root = new URL('../', import.meta.url);

async function sources(dir) {
  const found = [];
  for (const entry of await readdir(new URL(dir, root), { withFileTypes: true })) {
    const path = dir + entry.name;
    if (entry.isDirectory()) { if (entry.name !== 'i18n') found.push(...await sources(path + '/')); }
    else if (/\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts')) found.push(path);
  }
  return found;
}

async function dictionary() {
  const file = new URL('apps/web/src/i18n/en.ts', root);
  const sf = ts.createSourceFile('en.ts', await readFile(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const entries = new Map();
  (function visit(node) {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name) && ts.isStringLiteral(node.initializer)) entries.set(node.name.text, node.initializer.text);
    ts.forEachChild(node, visit);
  })(sf);
  return entries;
}

function templateText(node) {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map(span => '{}' + span.literal.text).join('');
}

// Textes passés à t('…') dans l'interface, et messages d'erreur écrits en français dans les paquets.
async function wanted() {
  const keys = new Map();
  for (const dir of ['apps/web/src/', 'apps/embed/src/']) {
    for (const file of await sources(dir)) {
      const sf = ts.createSourceFile(file, await readFile(new URL(file, root), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      (function visit(node) {
        if (ts.isCallExpression(node) && node.expression.getText() === 't' && node.arguments[0]) {
          const text = templateText(node.arguments[0]);
          if (text) keys.set(text, file);
        }
        ts.forEachChild(node, visit);
      })(sf);
    }
  }
  for (const file of await sources('packages/')) {
    if (!/\/src\//.test(file) || /html-playlist|\.d\.ts/.test(file)) continue;
    const sf = ts.createSourceFile(file, await readFile(new URL(file, root), 'utf8'), ts.ScriptTarget.Latest, true);
    (function visit(node) {
      if (ts.isNewExpression(node) && /^(Error|TypeError|RangeError)$/.test(node.expression.getText()) && node.arguments?.[0]) {
        const text = templateText(node.arguments[0]);
        if (text && /[À-ÿ’]|\s/.test(text) && !text.includes('{}')) keys.set(text, file);
      }
      if (ts.isCallExpression(node) && node.expression.getText() === 'playerText' && node.arguments[0]) {
        const text = templateText(node.arguments[0]);
        if (text) keys.set(text, file);
      }
      ts.forEachChild(node, visit);
    })(sf);
  }
  return keys;
}

test('chaque texte de l’interface a sa traduction anglaise', async () => {
  const en = await dictionary();
  const missing = [...await wanted()].filter(([text]) => text && !en.has(text)).map(([text, file]) => `${file}: ${text}`);
  assert.deepEqual(missing, []);
});

test('les traductions gardent les mêmes valeurs à insérer', async () => {
  const names = text => [...text.matchAll(/\{(\w+)(?:,|\})/g)].map(match => match[1]).sort().join();
  const broken = [...await dictionary()].filter(([key, value]) => names(key) !== names(value)).map(([key]) => key);
  assert.deepEqual(broken, []);
});
