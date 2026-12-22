import type { SmartPlaylist } from './media-selection';
import { isLibraryColor, normalizeBranding, validateLibraryCover } from './library-identity';
import { storableFile } from './blob-storage';
import { mediaBookmarkKey, parseMedia, type Media } from '../../player/src/media';
import {
  DEFAULT_LIBRARY, readWorkspaceBackup, type PlaylistSummary, type Vote, type WorkspaceBackup,
} from './playlists';

const signature = 'MOFBACK1';
const headerSize = 12;
const maxManifestSize = 32 * 1024 * 1024;

export async function exportWorkspace() {
  const snapshot = await readWorkspaceBackup();
  const files: File[] = [];
  const indexes = new Map<File, number>();
  const data = JSON.stringify(snapshot, (_key, value: unknown) => {
    if (!(value instanceof File)) return value;
    let index = indexes.get(value);
    if (index === undefined) {
      index = files.length;
      files.push(value);
      indexes.set(value, index);
    }
    return index;
  });
  const catalogue = JSON.stringify(files.map(file => ({
    name: file.name, size: file.size, type: file.type, lastModified: file.lastModified,
  })));
  const manifest = new TextEncoder().encode(`{"catalogue":${catalogue},"workspace":${data}}`);
  if (manifest.byteLength > maxManifestSize) throw new Error('Cet espace contient trop de données pour un seul fichier de sauvegarde.');
  const header = new Uint8Array(headerSize);
  new TextEncoder().encodeInto(signature, header);
  new DataView(header.buffer).setUint32(signature.length, manifest.byteLength);
  return new Blob([header, manifest, ...files], { type: 'application/octet-stream' });
}

function invalid(): never {
  throw new Error('Cette sauvegarde MyOpenFlux est invalide ou incomplète.');
}

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid();
  return value as Record<string, unknown>;
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : invalid();
}

function text(value: unknown) {
  return typeof value === 'string' ? value : invalid();
}

function nonempty(value: unknown) {
  const content = text(value);
  return content.trim() ? content : invalid();
}

function integer(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : invalid();
}

function number(value: unknown) {
  const count = integer(value);
  return count >= 0 ? count : invalid();
}

function boolean(value: unknown) {
  return typeof value === 'boolean' ? value : invalid();
}

function unique<T>(items: T[], key: (item: T) => string) {
  if (new Set(items.map(key)).size !== items.length) invalid();
  return items;
}

function readBranding(value: unknown) {
  try {
    return normalizeBranding(value);
  } catch {
    return invalid();
  }
}

function readSummary(value: unknown, files: File[]): PlaylistSummary {
  const row = record(value);
  const cover = row.cover === undefined ? undefined : files[number(row.cover)] ?? invalid();
  if (cover) validateLibraryCover(cover);
  const branding = readBranding(row.branding);
  return {
    id: nonempty(row.id), name: nonempty(row.name), updatedAt: number(row.updatedAt), count: number(row.count),
    libraryId: row.libraryId === undefined ? DEFAULT_LIBRARY : nonempty(row.libraryId),
    ...(row.color === undefined ? {} : { color: isLibraryColor(row.color) ? row.color : invalid() }),
    ...(cover ? { cover } : {}),
    ...(branding ? { branding } : {}),
  };
}

function readKind(value: unknown) {
  return value === 'audio' || value === 'video' ? value : invalid();
}

function readMedia(value: unknown, files: File[]): Media {
  const row = record(value);
  const id = nonempty(row.id);
  const title = nonempty(row.title);
  if (row.source === 'local') {
    const file = row.file === undefined ? undefined : files[number(row.file)] ?? invalid();
    const displayName = row.displayName === undefined ? undefined : text(row.displayName);
    const catalogId = row.catalogId === undefined ? undefined : nonempty(row.catalogId);
    return { id, title, source: 'local', kind: readKind(row.kind), file, displayName, catalogId };
  }
  const normalized = parseMedia(nonempty(row.url), title, row.source === 'native' || row.source === 'drive' ? readKind(row.kind) : 'video',
    { keepDirectSource: row.source === 'native' });
  if (normalized.source !== row.source) invalid();
  if (normalized.source === 'social' && normalized.provider !== row.provider) invalid();
  return { ...normalized, id, title };
}

function readQueue(row: Record<string, unknown>, files: File[]) {
  return {
    entries: unique(list(row.entries).map(item => readMedia(item, files)), item => item.id),
    autoNext: boolean(row.autoNext),
  };
}

function readWorkspace(value: unknown, files: File[]): WorkspaceBackup {
  const data = record(value);
  const catalog = unique(list(data.catalog ?? []).map(value => {
    const row = record(value);
    const media = readMedia(row.media, files);
    return {
      key: mediaBookmarkKey(media), media, description: text(row.description),
      tags: list(row.tags).map(text), archived: boolean(row.archived),
    };
  }), item => item.key);
  const libraries = unique(list(data.libraries).map(value => {
    const row = record(value);
    const id = nonempty(row.id);
    if (id === DEFAULT_LIBRARY || id === 'all') invalid();
    const color = row.color;
    if (color !== undefined && !isLibraryColor(color)) invalid();
    const cover = row.cover === undefined ? undefined : files[number(row.cover)] ?? invalid();
    if (cover) validateLibraryCover(cover);
    const branding = readBranding(row.branding);
    const description = row.description === undefined ? undefined : text(row.description);
    const credit = row.credit === undefined ? undefined : text(row.credit);
    if ((description?.length ?? 0) > 400 || (credit?.length ?? 0) > 120) invalid();
    const revision = row.revision === undefined ? undefined : nonempty(row.revision);
    const archived = row.archived === undefined ? undefined : boolean(row.archived);
    return { id, name: nonempty(row.name), createdAt: number(row.createdAt), color, cover, branding, description, credit, revision, archived };
  }), item => item.id);
  const ids = new Set([DEFAULT_LIBRARY, ...libraries.map(item => item.id)]);
  const playlists = unique(list(data.playlists).map(value => {
    const row = record(value);
    const summary = readSummary(row, files);
    const queue = readQueue(row, files);
    if (!ids.has(summary.libraryId ?? DEFAULT_LIBRARY) || queue.entries.length === 0 || queue.entries.length !== summary.count) invalid();
    return { ...summary, ...queue };
  }), item => item.id);
  const smartPlaylists = unique(list(data.smartPlaylists ?? []).map((value): SmartPlaylist => {
    const row = record(value);
    const criteria = record(row.criteria);
    const name = nonempty(row.name);
    const query = text(criteria.query);
    const kind = criteria.kind;
    const shelf = criteria.shelf;
    const progress = criteria.progress;
    if (criteria.excludeAi !== undefined && typeof criteria.excludeAi !== 'boolean') invalid();
    if (name.length > 120 || query.length > 200 ||
      (kind !== undefined && kind !== 'audio' && kind !== 'video') ||
      (shelf !== undefined && shelf !== 'favorites' && shelf !== 'later' && shelf !== 'liked') ||
      (progress !== undefined && progress !== 'unfinished' && progress !== 'unseen' && progress !== 'completed')) invalid();
    const libraryId = criteria.libraryId === undefined ? undefined : nonempty(criteria.libraryId);
    return {
      id: nonempty(row.id), name, updatedAt: number(row.updatedAt),
      criteria: { query, libraryId, kind, shelf, progress, ...(criteria.excludeAi ? { excludeAi: true } : {}) },
    };
  }), item => item.id);
  const follows = unique(list(data.follows).map(value => {
    const row = record(value);
    const source = new URL(nonempty(row.source));
    const remoteId = nonempty(row.remoteId);
    if (source.protocol !== 'https:' || source.username || source.password || source.hash) invalid();
    return {
      key: JSON.stringify([source.href, remoteId]), kind: row.kind === 'library' ? 'library' as const : undefined, source: source.href, remoteId, name: nonempty(row.name),
      count: number(row.count), revision: number(row.revision), followedAt: number(row.followedAt),
    };
  }), item => item.key);
  const watchLater = unique(list(data.watchLater).map(value => {
    const row = record(value);
    const media = readMedia(row.media, files);
    if (media.source === 'local' && !media.file) invalid();
    return { key: mediaBookmarkKey(media), media, savedAt: number(row.savedAt) };
  }), item => item.key);
  const preferences = unique(list(data.preferences).map(value => {
    const row = record(value);
    const vote: Vote = row.vote === -1 || row.vote === 0 || row.vote === 1 ? row.vote : invalid();
    const key = nonempty(row.key);
    if (row.ai !== undefined && row.ai !== true) invalid();
    const ai = row.ai === true ? { ai: true as const } : {};
    if (row.favorite === undefined) return { vote, key, ...ai };
    const saved = record(row.favorite);
    const media = readMedia(saved.media, files);
    if (mediaBookmarkKey(media) !== key || (media.source === 'local' && !media.file)) invalid();
    return { vote, key, ...ai, favorite: { media, savedAt: number(saved.savedAt) } };
  }), item => item.key);
  const history = unique(list(data.history ?? []).map(value => {
    const row = record(value);
    const media = readMedia(row.media, files);
    if (media.source === 'local' && !media.file) invalid();
    const completed = boolean(row.completed);
    return { key: mediaBookmarkKey(media), media, completed, position: completed ? 0 : number(row.position), updatedAt: number(row.updatedAt) };
  }), item => item.key);
  const row = data.draft === undefined ? undefined : record(data.draft);
  const draft = row && {
    ...readQueue(row, files), name: text(row.name),
    active: row.active === undefined ? undefined : readSummary(row.active, files),
  };
  return { catalog, smartPlaylists, history, libraries, playlists, follows, watchLater, preferences, draft };
}

export async function importWorkspace(file: Blob): Promise<WorkspaceBackup> {
  const header = await file.slice(0, headerSize).arrayBuffer();
  if (header.byteLength !== headerSize || new TextDecoder().decode(header.slice(0, signature.length)) !== signature) {
    throw new Error('Choisis un fichier de sauvegarde MyOpenFlux (.mof-backup).');
  }
  const length = new DataView(header).getUint32(signature.length);
  if (!length || length > maxManifestSize || headerSize + length > file.size) invalid();
  try {
    let offset = headerSize + length;
    const manifest = record(JSON.parse(await file.slice(headerSize, offset).text()));
    const files = list(manifest.catalogue).map(value => {
      const row = record(value);
      const size = number(row.size);
      if (!size || size > file.size - offset) invalid();
      const contents = file.slice(offset, offset + size);
      offset += size;
      return new File([contents], nonempty(row.name), { type: text(row.type), lastModified: integer(row.lastModified) });
    });
    if (offset !== file.size) invalid();
    return readWorkspace(manifest.workspace, await Promise.all(files.map(storableFile)));
  } catch {
    return invalid();
  }
}
