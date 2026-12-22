import { catalogUrl, MAX_BYTES, readMof, readPublicLibrary } from './mof';
import { mediaBookmarkKey, type Media } from '../../player/src/media';

async function fetchPublicMof(input: string, signal?: AbortSignal) {
  const url = catalogUrl(input);
  const deadline = AbortSignal.timeout(12_000);
  let response: Response;
  try {
    response = await fetch(url, {
      mode: 'cors', credentials: 'omit', cache: 'no-cache', redirect: 'error',
      referrerPolicy: 'no-referrer', signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    });
  } catch {
    throw new Error('Impossible de joindre le fichier. Vérifie le lien HTTPS direct et l’accès depuis un autre site (CORS).');
  }
  if (!response.ok || !response.body) {
    throw new Error(`Le fichier de la playlist n’est pas accessible (HTTP ${response.status}).`);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const result = await reader.read();
      if (result.done) break;
      size += result.value.byteLength;
      if (size > MAX_BYTES) {
        await reader.cancel();
        throw new Error('Le fichier de la playlist dépasse 10 Mio.');
      }
      chunks.push(result.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes.buffer;
}

export async function fetchPublicPlaylist(input: string, signal?: AbortSignal) {
  return readMof(await fetchPublicMof(input, signal), true);
}

export async function fetchPublicLibrary(input: string, signal?: AbortSignal) {
  return readPublicLibrary(await fetchPublicMof(input, signal));
}

function mediaContent(entries: Media[]) {
  return entries.map(item => [item.title, mediaBookmarkKey(item), 'kind' in item ? item.kind : null]);
}

function describePublication(bytes: ArrayBuffer, isLibrary: boolean) {
  if (isLibrary) {
    const { id, revision, name, description, credit, playlists } = readPublicLibrary(bytes);
    const content = playlists.map(playlist => [playlist.id, playlist.name, mediaContent(playlist.entries)]);
    return { id, revision, name, content: JSON.stringify([description, credit, content]) };
  }
  const { id, revision, name, entries } = readMof(bytes, true);
  return { id, revision, name, content: JSON.stringify(mediaContent(entries)) };
}

export async function verifyPublication(source: URL, publication: Blob, isLibrary: boolean) {
  const [local, remote] = await Promise.all([
    publication.arrayBuffer().then(bytes => describePublication(bytes, isLibrary)),
    fetchPublicMof(source.href).then(bytes => describePublication(bytes, isLibrary)),
  ]);
  if (local.id !== remote.id) {
    throw new Error('Cette adresse pointe vers une autre publication. Vérifie le fichier et son adresse.');
  }
  // A library export gets a new revision whenever its public preview is generated.
  if ((!isLibrary && local.revision !== remote.revision) || local.name !== remote.name || local.content !== remote.content) {
    throw new Error('Cette adresse ne renvoie pas la version téléchargée. Publie le dernier fichier public à cette adresse.');
  }
  return remote;
}

export function makeLibraryLink(source: URL, id: string) {
  const target = new URL(location.pathname, location.origin);
  target.hash = '/mediatheque?' + new URLSearchParams({ src: source.href, follow: id });
  return target.href;
}

export function makePlayerLink(source: URL) {
  const target = new URL(location.pathname, location.origin);
  target.hash = '/open?' + new URLSearchParams({ src: source.href });
  return target.href;
}
