import { visit } from 'jsonc-parser';
import compiledValidator from 'virtual:mof-validator';
import { mediaProvider, parseMedia, type Media } from '../../player/src/media';
import { publicationFilename } from './publication-name';
import { maxCredit, maxDescription, normalizeBranding, type Branding } from '../../storage/src/library-identity';

export type { Branding };

export const MAX_BYTES = 10 * 1024 * 1024;
const MAX_ARRAY_ENTRIES = 100_000;
// Generated at build time from packages/schemas (see vite.config.ts), so that
// the browser never compiles code at runtime and the content security policy can forbid it.
const validate = compiledValidator as (document: unknown) => document is MofDocument;

type Source = { provider: string; url: string } | { provider: 'local'; fileRef: string; displayName: string };
type RecordMedia = { id: string; type: string; title: string; source: Source };
type Playlist = { id: string; title: string; items: { id: string; mediaId: string }[]; branding?: Branding };
type PrivatePlaylist = Playlist & { mode: 'manual' | 'smart'; filter?: unknown };
type MofDocument = { schemaVersion: '1.0'; id: string; revision: number; media: RecordMedia[] } & (
  { kind: 'playlist'; playlist: Playlist }
  | { kind: 'library'; library: { name: string; description?: string; attribution?: string; branding?: Branding }; playlists: Playlist[] }
  | { kind: 'personal-backup'; libraries: { playlists: PrivatePlaylist[]; mediaIds: string[] }[] }
);
const urlKeys = new Set(['url', 'coverUrl', 'catalogUrl', 'logoUrl', 'backgroundUrl']);
const secretQuery = /(?:^|[-_])(?:token|secret|signature|password|credential|api[-_]?key|sig|authorization)(?:[-_]|$)/i;

function checkUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('Un lien MOF doit utiliser HTTPS et être dépourvu d’identifiants intégrés.');
  }
  for (const key of url.searchParams.keys()) {
    if (secretQuery.test(key) || /^x-(?:amz|goog)-/i.test(key)) {
      throw new Error('Un lien contient un paramètre d’accès sensible. Utilise un lien de partage sans jeton.');
    }
  }
}

export const cleanBranding = normalizeBranding;

function inspect(value: unknown) {
  let total = 0;
  function walk(node: unknown) {
    if (Array.isArray(node)) {
      total += node.length;
      if (total > MAX_ARRAY_ENTRIES) throw new Error('Ce document contient trop d’éléments.');
      node.forEach(walk);
    } else if (node !== null && typeof node === 'object') {
      for (const [key, val] of Object.entries(node)) {
        if (urlKeys.has(key) && typeof val === 'string') checkUrl(val);
        else walk(val);
      }
    }
  }
  walk(value);
}

function decode(bytes: ArrayBuffer): unknown {
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error('Le fichier .mof doit être encodé en UTF-8.');
  }
  const parents: (Set<string> | null)[] = [];
  function enter(parent: Set<string> | null) {
    if (parents.length >= 32) throw new Error('Le document .mof est trop imbriqué.');
    parents.push(parent);
  }
  visit(text, {
    onObjectBegin: () => enter(new Set()),
    onArrayBegin: () => enter(null),
    onObjectEnd: () => { parents.pop(); },
    onArrayEnd: () => { parents.pop(); },
    onObjectProperty(key) {
      const current = parents.at(-1);
      if (current?.has(key)) throw new Error('Le document .mof contient une propriété en double.');
      current?.add(key);
    },
  });
  try {
    return JSON.parse(text);
  } catch {
    throw new Error('Le fichier .mof ne contient pas de JSON valide.');
  }
}

function assertUnique(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new Error('Des identifiants sont en double dans la playlist.');
}

export async function importMof(file: File) {
  if (file.size > MAX_BYTES) throw new Error('Le fichier .mof dépasse 10 Mio.');
  return readMof(await file.arrayBuffer());
}

function readDocument(bytes: ArrayBuffer) {
  if (bytes.byteLength > MAX_BYTES) throw new Error('Le fichier .mof dépasse 10 Mio.');
  const document = decode(bytes);
  if (!document || typeof document !== 'object' || !('schemaVersion' in document) || document.schemaVersion !== '1.0') {
    throw new Error('Cette version du format MOF n’est pas prise en charge.');
  }
  return document;
}

export function readMof(bytes: ArrayBuffer, publicOnly = false) {
  const document = readDocument(bytes);
  if (!('kind' in document) || (document.kind !== 'playlist' && document.kind !== 'personal-backup')) {
    throw new Error('Choisis un fichier .mof contenant une playlist.');
  }
  if (publicOnly && document.kind !== 'playlist') throw new Error('Ce lien doit pointer vers une playlist publique MOF.');
  if (!validate(document)) throw new Error('Le fichier ne respecte pas le format MOF 1.0.');
  inspect(document);

  let playlist: Playlist;
  assertUnique(document.media.map(media => media.id));
  const mediaById = new Map(document.media.map(media => [media.id, media]));
  if (document.kind === 'playlist') {
    playlist = document.playlist;
  } else if (document.kind === 'personal-backup') {
    const [library] = document.libraries;
    const candidate = library?.playlists[0];
    if (document.libraries.length !== 1 || library.playlists.length !== 1 || candidate.mode !== 'manual' || candidate.filter !== undefined) {
      throw new Error('Ce mode d’import accepte une seule playlist manuelle par sauvegarde.');
    }
    assertUnique(library.mediaIds);
    const allowed = new Set(library.mediaIds);
    if (library.mediaIds.some(id => !mediaById.has(id)) || candidate.items.some(item => !allowed.has(item.mediaId))) {
      throw new Error('La sauvegarde contient une référence de média invalide.');
    }
    playlist = candidate;
  } else {
    throw new Error('Choisis un fichier .mof contenant une playlist.');
  }
  const entries = readEntries(playlist, mediaById, publicOnly);
  return { name: playlist.title, entries, id: document.id, revision: document.revision, branding: cleanBranding(playlist.branding) };
}

function readEntries(playlist: Playlist, mediaById: Map<string, RecordMedia>, publicOnly: boolean) {
  assertUnique(playlist.items.map(item => item.id));

  const entries = playlist.items.map(({ mediaId }): Media => {
    const media = mediaById.get(mediaId);
    if (!media) throw new Error('Un média référencé dans la playlist est absent du fichier.');
    const { type, source, title } = media;
    if (type !== 'audio' && type !== 'video' && type !== 'link') throw new Error('Cette playlist contient un type de média non pris en charge.');
    const id = crypto.randomUUID();
    if ('fileRef' in source) {
      if (publicOnly) throw new Error('Une playlist publique ne peut pas contenir de fichier local.');
      if (type === 'link') throw new Error('Un fichier local doit être audio ou vidéo.');
      return { id, source: 'local', kind: type, title, displayName: source.displayName };
    }
    const normalized = parseMedia(source.url, title, type === 'audio' ? 'audio' : 'video',
      { keepDirectSource: source.provider === 'direct' });
    if (source.provider !== mediaProvider(normalized) || (type === 'link') !== (normalized.source === 'social')) {
      throw new Error('La playlist contient une source non prise en charge ou incohérente.');
    }
    return { ...normalized, id };
  });
  if (entries.length === 0) throw new Error('La playlist importée est vide.');
  return entries;
}

function truncate(value: string, limit: number) {
  return Array.from(value).slice(0, limit).join('');
}

function transferableMedia(entry: Media, id: string): RecordMedia & { revision: number; visibility: 'private' } {
  const type = 'kind' in entry ? entry.kind : entry.source === 'social' ? 'link' : 'video';
  let source: Source;
  if (entry.source === 'local') {
    source = {
      provider: 'local', fileRef: 'file-' + id,
      displayName: truncate(entry.displayName || entry.file?.name || 'Fichier local', 255),
    };
  } else {
    checkUrl(entry.url);
    source = { provider: mediaProvider(entry), url: entry.url };
  }
  return { id, type, title: truncate(entry.title, 500), source, revision: 1, visibility: 'private' };
}

export function exportMof(name: string, entries: Media[], branding?: Branding) {
  const media = entries.map((entry, index) => transferableMedia(entry, 'm' + (index + 1)));
  const playlist = {
    id: 'playlist', title: name, items: media.map((entry, index) => ({ id: 'i' + (index + 1), mediaId: entry.id })),
    mode: 'manual', visibility: 'private', revision: 1,
    ...(cleanBranding(branding) && { branding: cleanBranding(branding) }),
  };
  const doc = {
    schemaVersion: '1.0', kind: 'personal-backup', id: crypto.randomUUID(), revision: 1,
    updatedAt: new Date().toISOString(),
    libraries: [{ library: { id: 'library', name }, visibility: 'private', revision: 1, mediaIds: media.map(entry => entry.id), playlists: [playlist] }],
    media, history: [], interactions: [], followed: [], themes: [], settings: {},
  };
  if (!validate(doc)) throw new Error('Cette playlist ne peut pas être exportée au format MOF 1.0.');
  inspect(doc);
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  if (blob.size > MAX_BYTES) throw new Error('La playlist est trop volumineuse pour un seul fichier .mof.');
  return blob;
}
function projectPublicMedia(entries: Media[], prefix = 'm') {
  const included: { title: string; url: string }[] = [];
  const excluded: { title: string; reason: string }[] = [];
  const media: RecordMedia[] = [];
  for (const entry of entries) {
    if (entry.source === 'local') {
      excluded.push({ title: entry.title, reason: 'Fichier local' });
      continue;
    }
    const mediaId = prefix + (media.length + 1);
    try {
      checkUrl(entry.url);
      if (entry.url.length > 4096) throw new Error('Lien trop long.');
    } catch (issue) {
      excluded.push({ title: entry.title, reason: issue instanceof Error ? issue.message : 'Lien non publiable.' });
      continue;
    }
    const type = 'kind' in entry ? entry.kind : entry.source === 'social' ? 'link' : 'video';
    const title = truncate(entry.title, 500);
    const provider = mediaProvider(entry);
    media.push({ id: mediaId, type, title, source: { provider, url: entry.url } });
    included.push({ title, url: entry.url });
  }

  return { included, excluded, media };
}

export function preparePublication(id: string, name: string, updatedAt: number, entries: Media[], branding?: Branding) {
  const { included, excluded, media } = projectPublicMedia(entries);
  const filename = publicationFilename('playlist', id);
  const publicId = 'public-' + id;
  if (media.length === 0) return { filename, included, excluded, blob: undefined, id: publicId, revision: updatedAt };

  const document = {
    schemaVersion: '1.0', kind: 'playlist', id: publicId,
    revision: updatedAt, updatedAt: new Date(updatedAt).toISOString(),
    playlist: {
      id: 'playlist-' + id, title: name, items: media.map((entry, index) => ({ id: 'i' + (index + 1), mediaId: entry.id })),
      ...(cleanBranding(branding) && { branding: cleanBranding(branding) }),
    },
    media,
  };
  if (!validate(document)) throw new Error('Cette version publique ne respecte pas le format MOF 1.0.');
  inspect(document);
  const blob = new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' });
  if (blob.size > MAX_BYTES) throw new Error('La playlist est trop volumineuse pour un seul fichier .mof.');
  return { filename, included, excluded, blob, id: publicId, revision: updatedAt };
}

export function prepareLibraryPublication(
  id: string, name: string, playlists: { id: string; name: string; entries: Media[]; branding?: Branding }[], branding?: Branding,
  about: { description?: string; credit?: string } = {},
) {
  const projection = playlists.map((playlist, index) => {
    const data = projectPublicMedia(playlist.entries, `p${index + 1}-m`);
    return { ...data, id: 'playlist-' + playlist.id, name: playlist.name, branding: cleanBranding(playlist.branding) };
  });
  const published = projection.filter(playlist => playlist.media.length > 0);
  const revision = Date.now();
  const result = {
    kind: 'library' as const, id: 'public-library-' + id, name, revision, filename: publicationFilename('library', id),
    playlists: projection.map(({ name, included, excluded }) => ({ name, included, excluded })),
    included: projection.flatMap(item => item.included), excluded: projection.flatMap(item => item.excluded),
  };
  if (!published.length) return { ...result, blob: undefined };

  const document = {
    schemaVersion: '1.0', kind: 'library', id: result.id, revision, updatedAt: new Date(revision).toISOString(),
    library: {
      id, name, ...(about.description && { description: about.description }), ...(about.credit && { attribution: about.credit }),
      ...(cleanBranding(branding) && { branding: cleanBranding(branding) }),
    },
    playlists: published.map(item => ({
      id: item.id, title: item.name, items: item.media.map((media, index) => ({ id: 'i' + (index + 1), mediaId: media.id })),
      ...(item.branding && { branding: item.branding }),
    })),
    media: published.flatMap(item => item.media),
  };
  if (!validate(document)) throw new Error('Cette médiathèque publique ne respecte pas le format MOF 1.0.');
  inspect(document);
  const blob = new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' });
  if (blob.size > MAX_BYTES) throw new Error('La médiathèque dépasse 10 Mio.');
  return { ...result, blob };
}

// Mêmes limites que la fiche d'une médiathèque : un fichier écrit ailleurs peut en contenir davantage.
function shorten(value: string | undefined, limit: number) {
  return value?.trim().slice(0, limit).replace(/[\ud800-\udbff]$/, '') || undefined;
}

export type PublicLibrary = ReturnType<typeof readPublicLibrary>;

export function readPublicLibrary(bytes: ArrayBuffer) {
  const document = readDocument(bytes);
  if (!validate(document) || document.kind !== 'library') throw new Error('Ce lien doit pointer vers une médiathèque publique MOF.');
  inspect(document);
  assertUnique(document.media.map(media => media.id));
  assertUnique(document.playlists.map(playlist => playlist.id));
  if (!document.playlists.length || document.media.some(media => 'fileRef' in media.source)) {
    throw new Error('La médiathèque doit contenir au moins une playlist publique et uniquement des liens distants.');
  }
  const mediaById = new Map(document.media.map(media => [media.id, media]));
  const playlists = document.playlists.map(playlist => ({
    id: playlist.id, name: playlist.title, entries: readEntries(playlist, mediaById, true), branding: cleanBranding(playlist.branding),
  }));
  const { name, description, attribution, branding } = document.library;
  return {
    id: document.id, revision: document.revision, name, branding: cleanBranding(branding), playlists,
    description: shorten(description, maxDescription), credit: shorten(attribution, maxCredit),
  };
}

export function catalogUrl(input: string) {
  const raw = input.trim();
  if (raw.length > 4096) throw new Error('L’adresse du fichier est trop longue.');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Colle l’adresse HTTPS du fichier MOF publié.');
  }
  checkUrl(raw);
  if (url.hash) throw new Error('Utilise l’adresse directe du fichier, sans fragment.');
  return url;
}
