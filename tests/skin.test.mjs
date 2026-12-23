import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import ts from 'typescript';

async function load() {
  const source = await readFile(new URL('../packages/sharing/src/skin.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } });
  return import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));
}
const skin = await load();
const levels = ['00', '33', '66', '80', '99', 'cc', 'ff'];
const colors = levels.flatMap(r => levels.flatMap(g => levels.map(b => '#' + r + g + b)));

function check(tokens, label) {
  const under = [tokens['--mof-background'], tokens['--mof-surface'], tokens['--mof-skin-tint']];
  for (const name of ['text', 'text-muted', 'accent', 'error', 'warning', 'success']) {
    for (const color of under) {
      const ratio = skin.contrast(tokens['--mof-' + name], color);
      assert.ok(ratio >= 4.5, `${label} : ${name} à ${ratio.toFixed(2)} sur ${color}`);
    }
  }
  assert.ok(skin.contrast(tokens['--mof-accent-ink'], tokens['--mof-accent']) >= 4.5, label + ' : texte des boutons');
  assert.ok(under.every(color => skin.contrast(tokens['--mof-border-interactive'], color) >= 3), label + ' : bordures');
}

test('every background and accent pair keeps readable text', () => {
  const accents = ['#000000', '#ffffff', '#808080', '#ff0000', '#ffff00', '#0000ff', '#336699'];
  for (const background of colors) for (const accent of [...accents, background]) for (const effect of [undefined, 'gradient', 'plain']) {
    const look = skin.skinLook({ background, accent, effect }, 'dark');
    assert.equal(look.tokens['--mof-background'], background);
    check(look.tokens, `${background} + ${accent} + ${effect}`);
  }
});

test('an accent alone keeps the visitor theme and stays readable on it', () => {
  for (const [theme, under] of [['dark', ['#0d0e12', '#151823']], ['light', ['#eef0fb', '#ffffff']]]) {
    for (const accent of colors) {
      const look = skin.skinLook({ accent }, theme);
      assert.equal(look.theme, undefined);
      for (const color of under) assert.ok(skin.contrast(look.tokens['--mof-accent'], color) >= 4.5, accent + ' ' + theme);
    }
  }
  assert.equal(skin.skinLook({ accent: '#336699' }, 'light').tokens['--mof-accent'], '#336699');
  assert.equal(skin.skinLook({}, 'dark'), undefined);
});

test('ready-made skins keep their exact accent color', () => {
  assert.equal(skin.skins.length, 8);
  for (const item of skin.skins) assert.equal(skin.skinLook(item, 'dark').tokens['--mof-accent'], item.accent, item.name);
});

test('a skin file round-trips and anything unknown is dropped', async () => {
  const file = { format: 'myopenflux-skin', name: ' Mer ', background: '#0B1026', accent: '#8FA8FF', effect: 'glow', css: 'body{display:none}', logoUrl: 'https://x.test' };
  assert.deepEqual(skin.readSkin('\uFEFF' + JSON.stringify(file)), { name: 'Mer', background: '#0b1026', accent: '#8fa8ff' });
  const source = { name: 'Mer', background: '#0b1026', accent: '#8fa8ff', effect: 'gradient' };
  assert.deepEqual(skin.readSkin(await skin.skinFile(source).text()), source);
});

test('a wrong skin file names the line to fix', () => {
  const good = { format: 'myopenflux-skin', name: 'Mer', background: '#0b1026', accent: '#8fa8ff' };
  const read = patch => () => skin.readSkin(JSON.stringify({ ...good, ...patch }));
  assert.throws(() => skin.readSkin('{'), /JSON valide/);
  assert.throws(() => skin.readSkin('[]'), /skin MyOpenFlux/);
  assert.throws(read({ format: 'theme' }), /skin MyOpenFlux/);
  assert.throws(read({ name: '' }), /« name »/);
  assert.throws(read({ background: 'red;} body{' }), /« background »/);
  assert.throws(read({ accent: 'url(https://x.test)' }), /« accent »/);
  assert.throws(read({ effect: 'blink' }), /« effect »/);
});
