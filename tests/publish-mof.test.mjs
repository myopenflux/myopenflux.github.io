import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../tools/publish-mof.mjs', import.meta.url));

test('prévisualise, publie et surveille uniquement le fichier public sélectionné', async t => {
  const tmp = mkdtempSync(join(tmpdir(), 'myopenflux-git-test-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const remote = join(tmp, 'remote.git');
  const work = join(tmp, 'work');
  const github = 'https://github.com/exemple/catalogue.git';
  const env = {
    ...process.env,
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.${remote}.insteadOf`,
    GIT_CONFIG_VALUE_0: github,
  };
  const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git(tmp, 'init', '--bare', '--initial-branch=main', remote);
  git(tmp, 'clone', github, work);
  git(work, 'config', 'user.name', 'Test MyOpenFlux');
  git(work, 'config', 'user.email', 'test@example.test');
  writeFileSync(join(work, 'README.md'), 'Publications');
  git(work, 'add', 'README.md');
  git(work, 'commit', '-m', 'Initialisation');
  git(work, 'push', 'origin', 'main');
  const base = git(work, 'rev-parse', 'HEAD');
  writeFileSync(join(work, 'README.md'), 'Modification locale');
  git(work, 'add', 'README.md');

  const file = join(tmp, 'playlist-sorties.mof');
  const document = {
    schemaVersion: '1.0', kind: 'playlist', id: 'public-sorties', revision: 1,
    updatedAt: '2026-01-01T00:00:00Z', playlist: { id: 'playlist-sorties', title: 'Sorties', items: [{ id: 'i1', mediaId: 'm1' }] },
    media: [{ id: 'm1', type: 'audio', title: 'Côte', source: { provider: 'direct', url: 'https://media.example.test/play.wav' } }],
  };
  writeFileSync(file, JSON.stringify(document));
  const run = (...options) => spawnSync(process.execPath, [script, file, work, 'playlists', ...options], { env, encoding: 'utf8' });
  const dryRun = run();
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.match(dryRun.stdout, /Simulation/);
  assert.equal(git(remote, 'rev-parse', 'main'), base);

  const push = run('--push');
  assert.equal(push.status, 0, push.stderr);
  assert.deepEqual(git(remote, 'diff', '--name-only', base, 'main').split('\n'), ['playlists/playlist-sorties.mof']);
  assert.equal(git(work, 'rev-parse', 'HEAD'), base);
  assert.equal(git(work, 'diff', '--cached', '--name-only'), 'README.md');
  assert.equal(readFileSync(join(work, 'README.md'), 'utf8'), 'Modification locale');
  assert.match(run('--push').stdout, /déjà en ligne/);

  writeFileSync(file, JSON.stringify({ ...document, playlist: { ...document.playlist, title: 'Autre version' } }));
  assert.match(run('--push').stderr, /révision égale ou supérieure/);
  writeFileSync(file, JSON.stringify({
    ...document, revision: 2,
    media: [{ ...document.media[0], source: { provider: 'direct', url: 'https://media.example.test/private.wav?access_token=test' } }],
  }));
  assert.match(run('--push').stderr, /paramètres d’accès sensibles/);
  assert.equal(JSON.parse(git(remote, 'show', 'main:playlists/playlist-sorties.mof')).revision, 1);
  const updated = { ...document, revision: 2, playlist: { ...document.playlist, title: 'Sorties actualisées' } };
  writeFileSync(file, JSON.stringify(updated));
  const update = run('--push');
  assert.equal(update.status, 0, update.stderr);
  assert.deepEqual(JSON.parse(git(remote, 'show', 'main:playlists/playlist-sorties.mof')), updated);

  const secondFile = join(tmp, 'playlist-entretiens.mof');
  const second = { ...document, id: 'public-entretiens', playlist: { ...document.playlist, title: 'Entretiens' } };
  writeFileSync(secondFile, JSON.stringify(second));
  const config = join(tmp, 'publications.json');
  const firstMapping = { file: 'playlist-sorties.mof', repository: 'work', folder: 'playlists' };
  const secondMapping = { file: 'playlist-entretiens.mof', repository: 'work', folder: 'series' };
  const configured = (...options) => spawnSync(process.execPath, [script, '--config', config, ...options], { env, encoding: 'utf8' });
  writeFileSync(config, JSON.stringify({ publications: [firstMapping, firstMapping] }));
  assert.match(configured('--push').stderr, /même destination GitHub/);
  writeFileSync(config, JSON.stringify({ publications: [firstMapping, secondMapping] }));
  const beforeWatch = git(remote, 'rev-parse', 'main');
  const simulation = configured();
  assert.equal(simulation.status, 0, simulation.stderr);
  assert.match(simulation.stdout, /playlists\/playlist-sorties\.mof/);
  assert.match(simulation.stdout, /series\/playlist-entretiens\.mof/);
  assert.equal(git(remote, 'rev-parse', 'main'), beforeWatch);
  const watcher = spawn(process.execPath, [script, '--config', config, '--watch', '--push'], { env });
  let log = '';
  watcher.stdout.on('data', chunk => { log += chunk; });
  watcher.stderr.on('data', chunk => { log += chunk; });
  async function waitFor(text, occurrences = 1) {
    const deadline = Date.now() + 10_000;
    const observed = () => log.split(text).length > occurrences;
    while (!observed() && watcher.exitCode === null && Date.now() < deadline) await delay(50);
    assert.ok(observed(), log);
  }
  try {
    await waitFor('Surveillance active', 2);
    await waitFor('Publication envoyée sur GitHub');
    writeFileSync(file, '{');
    await waitFor('La surveillance continue.');
    assert.equal(JSON.parse(git(remote, 'show', 'main:playlists/playlist-sorties.mof')).revision, 2);
    const secondUpdate = { ...second, revision: 2 };
    writeFileSync(secondFile, JSON.stringify(secondUpdate));
    await waitFor('Publication envoyée sur GitHub', 2);
    assert.deepEqual(JSON.parse(git(remote, 'show', 'main:series/playlist-entretiens.mof')), secondUpdate);
    const third = { ...updated, revision: 3, playlist: { ...updated.playlist, title: 'Nouvelle version' } };
    writeFileSync(join(tmp, 'temp.mof'), JSON.stringify(third));
    renameSync(join(tmp, 'temp.mof'), file);
    await waitFor('Publication envoyée sur GitHub', 3);
    assert.deepEqual(JSON.parse(git(remote, 'show', 'main:playlists/playlist-sorties.mof')), third);
  } finally {
    if (watcher.exitCode === null && watcher.signalCode === null) {
      const exited = once(watcher, 'exit');
      watcher.kill('SIGINT');
      await exited;
    }
  }
  assert.match(log, /Surveillance arrêtée/);
});
