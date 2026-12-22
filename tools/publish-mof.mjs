import { execFileSync } from 'node:child_process';
import { closeSync, constants, fstatSync, mkdtempSync, openSync, readFileSync, rmSync, unwatchFile, watchFile } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const usage = [
  'node tools/publish-mof.mjs <fichier.mof> <dépôt local> <dossier public> [--watch] [--push]',
  'node tools/publish-mof.mjs --config <publications.json> [--watch] [--push]',
].join('\n');
const maxBytes = 10 * 1024 * 1024;
const secretQuery = /(?:^|[-_])(?:token|secret|signature|password|credential|api[-_]?key|sig|authorization)(?:[-_]|$)|^x-(?:amz|goog)-/i;
const ajv = new Ajv2020({ ownProperties: true });
addFormats(ajv);
const schema = JSON.parse(readFileSync(new URL('../packages/schemas/schemas/mof-1.0.schema.json', import.meta.url), 'utf8'));
const validate = ajv.compile(schema);

function onlyKeys(object, keys) {
  return Object.keys(object).every(key => keys.includes(key));
}

function publicDocument(bytes) {
  const document = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!validate(document) || !['playlist', 'library'].includes(document.kind) || !document.id.startsWith('public-')) {
    throw new Error('Choisis le fichier public .mof généré par MyOpenFlux.');
  }
  const library = document.kind === 'library';
  const allowedFields = ['schemaVersion', 'kind', 'id', 'revision', 'updatedAt', 'media',
    ...(library ? ['library', 'playlists'] : ['playlist'])];
  const playlists = library ? document.playlists : [document.playlist];
  if (!onlyKeys(document, allowedFields) || library && !onlyKeys(document.library, ['id', 'name']) ||
    !playlists.length || playlists.some(playlist => !onlyKeys(playlist, ['id', 'title', 'items']) ||
      !playlist.items.length || playlist.items.some(item => !onlyKeys(item, ['id', 'mediaId'])))) {
    throw new Error('Le fichier contient des champs hors de la projection publique MyOpenFlux.');
  }
  for (const entry of document.media) {
    const source = entry.source;
    if (!onlyKeys(entry, ['id', 'type', 'title', 'source']) || !onlyKeys(source, ['provider', 'url']) ||
      !source.url || source.provider === 'local') throw new Error('Le fichier contient une source non publiable.');
    const url = new URL(source.url);
    if (url.protocol !== 'https:' || url.username || url.password || [...url.searchParams.keys()].some(key => secretQuery.test(key))) {
      throw new Error('Au moins un lien contient des paramètres d’accès sensibles ou ne passe pas par HTTPS.');
    }
  }
  return document;
}

function git(directory, args, { input, index } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: directory,
      env: index ? { ...process.env, GIT_INDEX_FILE: index } : process.env,
      input,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: maxBytes + 1024,
    });
  } catch {
    throw new Error(`Git n’a pas pu terminer ${args[0]}. Vérifie le dépôt, tes droits GitHub et la branche distante.`);
  }
}

function gitText(directory, args, options) {
  return git(directory, args, options).toString('utf8').trim();
}

function githubOrigin(directory) {
  const url = gitText(directory, ['config', '--get', 'remote.origin.url']);
  const match = /^(?:https:\/\/github\.com\/|git@github\.com:)([\w-]+\/[\w.-]+)$/.exec(url);
  if (!match) throw new Error('Le dépôt local doit avoir une origine GitHub HTTPS ou SSH standard.');
  return { url, repository: match[1].replace(/\.git$/, '') };
}

function publish(directory, origin, branch, path, document, bytes) {
  const ref = `refs/heads/${branch}`;
  const heads = gitText(directory, ['ls-remote', '--exit-code', origin, ref]);
  const base = heads.split(/\s+/)[0];
  gitText(directory, ['fetch', '--no-write-fetch-head', '--no-tags', origin, base]);
  const existing = gitText(directory, ['ls-tree', base, '--', path]);
  if (existing) {
    if (!/^100644 blob /.test(existing)) throw new Error('La destination GitHub n’est pas un fichier de publication ordinaire.');
    const previousBytes = git(directory, ['show', `${base}:${path}`]);
    if (previousBytes.equals(bytes)) {
      console.log(`Le fichier est déjà en ligne · ${path}.`);
      return;
    }
    const previous = publicDocument(previousBytes);
    if (previous.id !== document.id || previous.kind !== document.kind || previous.revision >= document.revision) {
      throw new Error('La destination contient une autre publication ou une version de révision égale ou supérieure.');
    }
  }
  const scratch = mkdtempSync(join(tmpdir(), 'myopenflux-publish-'));
  try {
    const options = { index: join(scratch, 'index') };
    git(directory, ['read-tree', base], options);
    const blob = gitText(directory, ['hash-object', '-w', '--stdin'], { input: bytes });
    git(directory, ['update-index', '--add', '--cacheinfo', '100644', blob, path], options);
    const tree = gitText(directory, ['write-tree'], options);
    if (gitText(directory, ['diff-tree', '-r', '--name-only', base, tree]) !== path) {
      throw new Error('Un conflit empêche de publier uniquement le fichier sélectionné.');
    }
    const commit = gitText(directory, ['commit-tree', tree, '-p', base, '-m', `Publie ${basename(path)}`]);
    git(directory, ['push', origin, `${commit}:${ref}`]);
    console.log(`Publication envoyée sur GitHub · ${path} · ${commit.slice(0, 7)}.`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function readPublicFile(file, fileLabel) {
  let descriptor;
  try {
    descriptor = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch {
    throw new Error('Le fichier public est absent ou inaccessible. Sélectionne un fichier ordinaire.');
  }
  let input;
  try {
    const info = fstatSync(descriptor);
    if (!info.isFile() || info.size > maxBytes) throw new Error('Choisis un fichier public de 10 Mio maximum.');
    input = readFileSync(descriptor);
  } finally {
    closeSync(descriptor);
  }
  if (input.length > maxBytes) throw new Error('Choisis un fichier public de 10 Mio maximum.');
  const document = publicDocument(input);
  const library = document.kind === 'library';
  const expected = (library ? 'public-library-' : 'public-') + fileLabel[2];
  if (expected !== document.id || fileLabel[1] !== (library ? 'mediatheque' : 'playlist')) {
    throw new Error('Le nom du fichier doit rester celui généré par MyOpenFlux.');
  }
  const bytes = Buffer.from(JSON.stringify(document, null, 2));
  if (bytes.length > maxBytes) throw new Error('Choisis un fichier public de 10 Mio maximum.');
  return { document, bytes };
}

function message(issue) {
  return issue instanceof SyntaxError ? 'Le fichier contient un document JSON invalide.' : issue.message;
}

function watchPublication(file, update) {
  let timer;
  const listener = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try {
        update();
      } catch (issue) {
        console.error(`Envoi suspendu · ${basename(file)} · ${message(issue)} La surveillance continue.`);
      }
    }, 500);
  };
  watchFile(file, { interval: 500 }, listener);
  console.log(`Surveillance active · ${basename(file)}. Ctrl+C pour arrêter.`);
  return () => {
    clearTimeout(timer);
    unwatchFile(file, listener);
  };
}

function readConfig(path) {
  if (!path) throw new Error(usage);
  const configPath = resolve(path);
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  if (!config || !onlyKeys(config, ['publications']) || !Array.isArray(config.publications) || !config.publications.length) {
    throw new Error('Le fichier de configuration doit contenir une liste « publications ».');
  }
  const base = dirname(configPath);
  return config.publications.map((entry, index) => {
    if (!entry || !onlyKeys(entry, ['file', 'repository', 'folder']) ||
      ![entry.file, entry.repository, entry.folder].every(value => typeof value === 'string' && value.trim())) {
      throw new Error(`Publication ${index + 1}. Indique file, repository et folder.`);
    }
    return [resolve(base, entry.file), resolve(base, entry.repository), entry.folder];
  });
}

function publicationTarget(input, directory, folder) {
  const file = resolve(input);
  const filename = basename(file);
  const fileLabel = /^(playlist|mediatheque)-([\w-]+)\.mof$/.exec(filename);
  if (!fileLabel ||
      !folder.split('/').every(segment => /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(segment))) {
    throw new Error('Choisis un fichier public MyOpenFlux et un chemin de dossier public relatif au dépôt.');
  }
  const { url, repository } = githubOrigin(directory);
  const branch = gitText(directory, ['symbolic-ref', '--short', 'HEAD']);
  const destination = `${folder}/${filename}`;
  return { file, filename, fileLabel, directory, url, repository, branch, destination };
}

function prepareUpdate(target, push) {
  const { file, fileLabel, directory, url, repository, branch, destination } = target;
  const initial = readPublicFile(file, fileLabel);
  let lastProcessed;
  function update({ document, bytes } = readPublicFile(file, fileLabel)) {
    if (lastProcessed?.equals(bytes)) return;
    if (push) {
      const current = githubOrigin(directory);
      if (current.url !== url) throw new Error('L’origine GitHub a changé. Vérifie la destination avant de relancer.');
      publish(directory, url, branch, destination, document, bytes);
    } else console.log(`Simulation · ${destination} · révision ${document.revision}. Ajoute --push pour envoyer ce fichier.`);
    lastProcessed = bytes;
  }
  return { file, label: `${repository} · ${branch} · ${destination}`, update, initial };
}

function main(args) {
  if (args.length === 0 || args.includes('--help')) return console.log(usage);
  const fromConfig = args[0] === '--config';
  const argumentCount = fromConfig ? 2 : 3;
  const flags = args.slice(argumentCount);
  if (args.length < argumentCount || new Set(flags).size !== flags.length ||
    flags.some(flag => flag !== '--push' && flag !== '--watch')) throw new Error(usage);
  const push = flags.includes('--push');
  const watch = flags.includes('--watch');
  const selections = fromConfig ? readConfig(args[1]) : [args.slice(0, argumentCount)];
  const destinations = new Set();
  const jobs = selections.map(selection => {
    const target = publicationTarget(...selection);
    const key = JSON.stringify([target.repository.toLowerCase(), target.branch, target.destination]);
    if (destinations.has(key)) throw new Error('Deux fichiers visent la même destination GitHub.');
    destinations.add(key);
    return prepareUpdate(target, push);
  });

  for (const job of jobs) console.log(`Destination · ${job.label}`);
  if (watch) {
    const stopAll = jobs.map(job => watchPublication(job.file, job.update));
    function stop() {
      for (const cancel of stopAll) cancel();
      console.log('Surveillance arrêtée.');
    }
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
  for (const job of jobs) {
    try {
      job.update(watch ? undefined : job.initial);
    } catch (issue) {
      if (jobs.length === 1 && !watch) throw issue;
      console.error(`Envoi suspendu · ${basename(job.file)} · ${message(issue)}`);
      if (!watch) process.exitCode = 1;
    }
  }
}

try {
  main(process.argv.slice(2));
} catch (issue) {
  console.error(message(issue));
  process.exitCode = 1;
}
