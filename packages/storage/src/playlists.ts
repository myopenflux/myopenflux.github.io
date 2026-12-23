import { Dexie, type EntityTable } from 'dexie';
import type { SelectionCriteria, SmartPlaylist } from './media-selection';
import { maxCredit, maxDescription, isLibraryColor, normalizeBranding, validateLibraryCover, type Branding, type LibraryColor, type LibraryIdentity } from './library-identity';
import { mediaBookmarkKey, type Media } from '../../player/src/media';
import { blobFallback, canStoreBlobs, copyFileBytes, storableFile } from './blob-storage';

export type PlaylistSummary = { id: string; name: string; count: number; updatedAt: number; libraryId?: string; color?: LibraryColor; cover?: File; branding?: Branding };
export type MediaLibrary = LibraryIdentity & { id: string; name: string; createdAt: number; revision?: string; archived?: boolean };
export type LibraryDetails = LibraryIdentity & { name: string };
export const DEFAULT_LIBRARY = 'general';
type PlaylistBody<T = Media> = { id: string; entries: T[]; autoNext: boolean };
type MediaOccurrence = { key: string; id: string; title: string };
export type CatalogMedia = {
  key: string;
  media: Media;
  description: string;
  tags: string[];
  archived: boolean;
};
export type EditorDraft = { entries: Media[]; autoNext: boolean; name: string; active?: PlaylistSummary };
type DraftRecord = EditorDraft & { key: 'studio' };
export type FollowTarget = { kind?: 'library'; source: string; remoteId: string; name: string; count: number; revision: number };
export type FollowedPlaylist = FollowTarget & { key: string; followedAt: number };
export type WatchLaterItem = { key: string; media: Media; savedAt: number };
export type Vote = -1 | 0 | 1;
export type PlaybackRecord = { key: string; media: Media; position: number; completed: boolean; updatedAt: number };
// `ai` : l'utilisateur a marqué ce média comme généré par IA (étiquette locale, filtrable).
export type MediaPreference = { key: string; vote: Vote; favorite?: { media: Media; savedAt: number }; ai?: true };

const db = new Dexie('myopenflux-local') as Dexie & {
  playlists: EntityTable<PlaylistSummary, 'id'>;
  playlistBodies: EntityTable<PlaylistBody<MediaOccurrence>, 'id'>;
  follows: EntityTable<FollowedPlaylist, 'key'>;
  watchLater: EntityTable<WatchLaterItem, 'key'>;
  preferences: EntityTable<MediaPreference, 'key'>;
  drafts: EntityTable<DraftRecord, 'key'>;
  libraries: EntityTable<MediaLibrary, 'id'>;
  catalog: Dexie.Table<CatalogMedia, string>;
  smartPlaylists: EntityTable<SmartPlaylist, 'id'>;
  playbackHistory: EntityTable<PlaybackRecord, 'key'>;
};

db.use(blobFallback);
void canStoreBlobs();
db.version(1).stores({ playlists: 'id, updatedAt', playlistBodies: 'id' });
db.version(2).stores({ follows: 'key, followedAt' });
db.version(3).stores({ watchLater: 'key, savedAt' });
db.version(4).stores({ preferences: 'key' });
db.version(5).stores({ drafts: 'key' });
db.version(6).stores({ libraries: 'id, createdAt', playlists: 'id, updatedAt, libraryId' });
db.version(7).stores({ catalog: 'key' }).upgrade(async transaction => {
  const bodies = await transaction.table<PlaylistBody>('playlistBodies').toArray();
  const catalog = transaction.table<CatalogMedia, string>('catalog');
  for (const body of bodies) {
    await rememberMedia(catalog, body.entries);
    await transaction.table<PlaylistBody<MediaOccurrence>>('playlistBodies').put({
      ...body, entries: body.entries.map(mediaOccurrence),
    });
  }
});

db.version(8).stores({ smartPlaylists: 'id, updatedAt' });
db.version(9).stores({ playbackHistory: 'key, updatedAt' });

function mediaOccurrence(media: Media): MediaOccurrence {
  return { key: mediaBookmarkKey(media), id: media.id, title: media.title };
}

async function rememberMedia(catalog: Dexie.Table<CatalogMedia, string>, entries: Media[]) {
  const candidates = new Map<string, Media>();
  for (const media of entries) {
    const key = mediaBookmarkKey(media);
    const previous = candidates.get(key);
    if (!previous || (previous.source === 'local' && !previous.file)) candidates.set(key, media);
  }
  const keys = [...candidates.keys()];
  const rows = await catalog.bulkGet(keys);
  const changes: CatalogMedia[] = [];
  for (const [index, key] of keys.entries()) {
    const media = candidates.get(key)!;
    const previous = rows[index];
    if (!previous) changes.push({ key, media, description: '', tags: [], archived: false });
    else if (previous.media.source === 'local' && !previous.media.file && media.source === 'local' && media.file) {
      changes.push({ ...previous, media: { ...previous.media, file: media.file } });
    }
  }
  await catalog.bulkPut(changes);
}

function resolveOccurrence(item: MediaOccurrence, stored?: CatalogMedia): Media {
  if (!stored) throw new Error('Un média de cette playlist est introuvable dans le catalogue.');
  const source = stored.media;
  if (source.source === 'local') return { ...source, catalogId: source.catalogId ?? source.id, id: item.id, title: item.title };
  return { ...source, id: item.id, title: item.title };
}

export function listCatalog() {
  return db.catalog.toArray();
}

const pendingCatalogWrites = new Set<Promise<void>>();

export function registerCatalogMedia(media: Media) {
  const write = copyDraftEntry(media)
    .then(stored => db.transaction('rw', db.catalog, () => rememberMedia(db.catalog, [stored])))
    .finally(() => { pendingCatalogWrites.delete(write); });
  pendingCatalogWrites.add(write);
  return write;
}

export function editCatalogMedia(key: string, title: string, description: string, tags: string[]) {
  return db.transaction('rw', db.catalog, async () => {
    const existing = await db.catalog.get(key);
    const clean = title.trim();
    if (!existing || !clean || clean.length > 500) throw new Error('Indique un titre de 500 caractères maximum.');
    if (description.length > 2000 || tags.length > 20 || tags.some(tag => tag.length > 40)) {
      throw new Error('La description est limitée à 2 000 caractères et les tags à 20 mots-clés de 40 caractères.');
    }
    await db.catalog.put({ ...existing, media: { ...existing.media, title: clean }, description, tags });
  });
}

export async function archiveCatalogMedia(key: string, archived: boolean) {
  if (!(await db.catalog.update(key, { archived }))) throw new Error('Ce média est introuvable.');
}


export async function mediaLibraries(): Promise<MediaLibrary[]> {
  const personal = await db.libraries.orderBy('createdAt').toArray();
  return [{ id: DEFAULT_LIBRARY, name: 'Général', createdAt: 0 }, ...personal];
}

export function playlistLibraryId(record: PlaylistSummary) {
  return record.libraryId ?? DEFAULT_LIBRARY;
}

export function saveLibrary(details: LibraryDetails, previous?: MediaLibrary) {
  const id = previous?.id;
  const cleanName = details.name.trim();
  if (!cleanName || Array.from(cleanName).length > 80) throw new Error('Choisis un nom de 80 caractères maximum.');
  const description = details.description?.trim();
  const credit = details.credit?.trim();
  if ((description?.length ?? 0) > maxDescription || (credit?.length ?? 0) > maxCredit) {
    throw new Error('La description est limitée à 400 caractères et le crédit à 120 caractères.');
  }
  if (details.color !== undefined && !isLibraryColor(details.color)) throw new Error('Choisis une couleur proposée.');
  if (details.cover) validateLibraryCover(details.cover);
  const branding = normalizeBranding(details.branding);
  const coverReady = details.cover ? storableFile(details.cover) : Promise.resolve(undefined);
  return coverReady.then(cover => db.transaction('rw', db.libraries, async () => {
    const key = libraryNameKey(cleanName);
    const libraries = await mediaLibraries();
    if (libraries.some(item => item.id !== id && libraryNameKey(item.name) === key)) {
      throw new Error('Une médiathèque porte déjà ce nom.');
    }
    const existing = libraries.find(item => item.id === id);
    if (previous && (!existing || existing.archived || id === DEFAULT_LIBRARY)) throw new Error('Cette médiathèque ne peut pas être modifiée.');
    if (previous && previous.revision !== existing?.revision) {
      throw new Error('Cette médiathèque a été modifiée ailleurs. Rouvre sa fiche avant de la modifier.');
    }
    const library: MediaLibrary = {
      id: existing?.id ?? crypto.randomUUID(), name: cleanName, createdAt: existing?.createdAt ?? Date.now(),
      revision: crypto.randomUUID(),
      description: description || undefined, credit: credit || undefined, color: details.color, cover, branding,
    };
    await db.libraries.put(library);
    return library;
  }));
}

// Supprime une médiathèque et les playlists de `discarded`. Toutes les autres, y compris celles ajoutées ou modifiées
// entre-temps dans un autre onglet, sont rangées dans « Général » : rien ne disparaît sans avoir été montré.
export function deleteLibrary(id: string, discarded: PlaylistSummary[] = []) {
  if (id === DEFAULT_LIBRARY) throw new Error('La médiathèque Général ne peut pas être supprimée.');
  const known = new Map(discarded.map(playlist => [playlist.id, playlist.updatedAt]));
  return db.transaction('rw', db.libraries, db.playlists, db.playlistBodies, async () => {
    for (const playlist of await db.playlists.where('libraryId').equals(id).toArray()) {
      if (known.get(playlist.id) === playlist.updatedAt) {
        await db.playlists.delete(playlist.id);
        await db.playlistBodies.delete(playlist.id);
      } else await db.playlists.update(playlist.id, { libraryId: DEFAULT_LIBRARY });
    }
    await db.libraries.delete(id);
  });
}

export function duplicateLibrary(id: string) {
  return db.transaction('rw', db.libraries, db.playlists, db.playlistBodies, async () => {
    const source = await db.libraries.get(id);
    if (!source || source.archived) throw new Error('Choisis une médiathèque active à dupliquer.');
    const name = await chooseLibraryCopyName(source.name);

    const now = Date.now();
    const library = { ...source, id: crypto.randomUUID(), name, createdAt: now, revision: crypto.randomUUID() };
    const originals = await db.playlists.where('libraryId').equals(id).sortBy('updatedAt');
    const bodies = await db.playlistBodies.bulkGet(originals.map(playlist => playlist.id));
    const summaries: PlaylistSummary[] = [];
    const copies: PlaylistBody<MediaOccurrence>[] = [];
    for (const [index, original] of originals.entries()) {
      const body = bodies[index];
      if (!body) throw new Error('Une playlist de cette médiathèque est incomplète.');
      const playlistId = crypto.randomUUID();
      summaries.push({ ...original, id: playlistId, libraryId: library.id, updatedAt: now - originals.length + index + 1 });
      copies.push({
        ...body, id: playlistId,
        entries: body.entries.map(entry => ({ ...entry, id: crypto.randomUUID() })),
      });
    }
    await db.libraries.add(library);
    await db.playlists.bulkAdd(summaries);
    await db.playlistBodies.bulkAdd(copies);
    return library;
  });
}

async function chooseLibraryCopyName(original: string) {
  const names = new Set((await mediaLibraries()).map(item => libraryNameKey(item.name)));
  const characters = Array.from(original.trim() || 'Médiathèque');
  let copyNumber = 1;
  for (;;) {
    const suffix = copyNumber === 1 ? ' (copie)' : ` (copie ${copyNumber})`;
    const name = characters.slice(0, 80 - suffix.length).join('').trimEnd() + suffix;
    if (!names.has(libraryNameKey(name))) return name;
    copyNumber++;
  }
}

export async function copyPublicLibrary(source: { name: string; description?: string; credit?: string; branding?: Branding; cover?: File; playlists: { name: string; entries: Media[]; branding?: Branding; cover?: File }[] }) {
  const media = source.playlists.flatMap(playlist => playlist.entries);
  if (!source.playlists.length || source.playlists.some(playlist => !playlist.entries.length) ||
    media.some(item => item.source === 'local')) throw new Error('Cette médiathèque publique est incomplète.');
  // Avant la transaction, qui se fermerait pendant la lecture d'un fichier.
  const [cover, ...covers] = await Promise.all([source, ...source.playlists].map(async item => {
    if (!item.cover) return undefined;
    validateLibraryCover(item.cover);
    return storableFile(item.cover);
  }));
  return db.transaction('rw', [db.libraries, db.playlists, db.playlistBodies, db.catalog], async () => {
    const now = Date.now();
    const library: MediaLibrary = {
      id: crypto.randomUUID(), name: await chooseLibraryCopyName(source.name), createdAt: now,
      revision: crypto.randomUUID(), description: source.description, credit: source.credit, branding: normalizeBranding(source.branding),
      ...(cover && { cover }),
    };
    const summaries: PlaylistSummary[] = [];
    const bodies: PlaylistBody<MediaOccurrence>[] = [];
    await rememberMedia(db.catalog, media);
    for (const [index, playlist] of source.playlists.entries()) {
      const id = crypto.randomUUID();
      summaries.push({
        id, name: playlist.name.trim() || 'Playlist', count: playlist.entries.length, updatedAt: now - index, libraryId: library.id,
        branding: normalizeBranding(playlist.branding), ...(covers[index] && { cover: covers[index] }),
      });
      bodies.push({
        id, autoNext: true, entries: playlist.entries.map(media => mediaOccurrence({ ...media, id: crypto.randomUUID() })),
      });
    }
    await db.libraries.add(library);
    await db.playlists.bulkAdd(summaries);
    await db.playlistBodies.bulkAdd(bodies);
    return library;
  });
}

export function setLibraryArchived(id: string, archived: boolean) {
  return db.transaction('rw', db.libraries, async () => {
    const current = await db.libraries.get(id);
    if (!current) throw new Error('Cette médiathèque n’est plus disponible.');
    if (Boolean(current.archived) === archived) return;
    await db.libraries.put({ ...current, archived, revision: crypto.randomUUID() });
  });
}

async function ensureLibrary(id: string) {
  if (id === DEFAULT_LIBRARY) return;
  const library = await db.libraries.get(id);
  if (!library) throw new Error('Cette médiathèque n’existe plus. Choisis une autre destination.');
  if (library.archived) throw new Error('Restaure cette médiathèque avant d’y enregistrer une playlist.');
}

export function movePlaylist(playlistId: string, libraryId: string) {
  return db.transaction('rw', db.playlists, db.libraries, async () => {
    const current = await db.playlists.get(playlistId);
    if (!current) throw new Error('Cette playlist n’est plus disponible.');
    await ensureLibrary(playlistLibraryId(current));
    await ensureLibrary(libraryId);
    await db.playlists.update(playlistId, { libraryId });
  });
}

function followKey(source: string, remoteId: string) {
  return JSON.stringify([source, remoteId]);
}

export function followedPlaylists() {
  return db.follows.orderBy('followedAt').reverse().toArray();
}

export function readFollow(source: string, remoteId: string) {
  return db.follows.get(followKey(source, remoteId));
}

export function setFollowing(target: FollowTarget, following: boolean) {
  const key = followKey(target.source, target.remoteId);
  return db.transaction('rw', db.follows, async () => {
    if (!following) {
      await db.follows.delete(key);
    } else if (!(await db.follows.get(key))) {
      await db.follows.add({ ...target, key, followedAt: Date.now() });
    }
  });
}

export function updateFollowMetadata(target: FollowTarget) {
  const key = followKey(target.source, target.remoteId);
  return db.transaction('rw', db.follows, async () => {
    const current = await db.follows.get(key);
    if (!current || current.revision > target.revision) return;
    if (current.revision === target.revision && current.name === target.name && current.count === target.count) return;
    await db.follows.update(key, { name: target.name, count: target.count, revision: target.revision });
  });
}

// Supprime toute la base locale (playlists, catalogue, historique, fichiers). Irréversible.
export async function eraseLocalDatabase() {
  await db.delete();
}

export function playlistSummaries() {
  return db.playlists.orderBy('updatedAt').reverse().toArray();
}

export function readPlaylist(id: string) {
  return db.transaction('r', db.playlists, db.playlistBodies, db.catalog, async () => {
    const summary = await db.playlists.get(id);
    const body = await db.playlistBodies.get(id);
    if (!summary || !body) throw new Error('Cette playlist n’est plus disponible.');
    const catalog = await db.catalog.bulkGet(body.entries.map(item => item.key));
    return { ...summary, autoNext: body.autoNext, entries: body.entries.map((item, index) => resolveOccurrence(item, catalog[index])) };
  });
}

export function readLibraryForPublication(id: string) {
  return db.transaction('r', [db.libraries, db.playlists, db.playlistBodies, db.catalog], async () => {
    const library = (await mediaLibraries()).find(item => item.id === id && !item.archived);
    if (!library) throw new Error('Cette médiathèque n’est plus disponible.');
    const summaries = (await playlistSummaries()).filter(item => playlistLibraryId(item) === id);
    const playlists = await Promise.all(summaries.map(item => readPlaylist(item.id)));
    return { id, name: library.name, description: library.description, credit: library.credit, branding: library.branding, playlists: playlists.map((playlist, index) => ({ ...playlist, branding: summaries[index].branding })) };
  });
}

// `clearDraft` : la file de l'éditeur vient d'être enregistrée, son brouillon devient inutile. Il est supprimé dans la même
// transaction, pour qu'un rechargement juste après l'enregistrement ne retrouve pas un brouillon périmé.
export async function savePlaylist(
  name: string, entries: Media[], autoNext: boolean, existing?: PlaylistSummary, destination = DEFAULT_LIBRARY, options: { clearDraft?: boolean; color?: LibraryColor; cover?: File; branding?: Branding } = {},
) {
  const { clearDraft = false, color } = options;
  if (options.cover) validateLibraryCover(options.cover);
  const branding = normalizeBranding(options.branding);
  const coverReady = options.cover ? storableFile(options.cover) : Promise.resolve(undefined);
  const cleanName = name.trim();
  if (!cleanName || Array.from(cleanName).length > 500) throw new Error('Donne un nom de 500 caractères maximum à ta playlist.');
  if (entries.length === 0) throw new Error('Ajoute au moins un média.');

  const storedEntries: Media[] = [];
  for (const media of entries) storedEntries.push(await copyDraftEntry(media));
  const cover = await coverReady;

  if (clearDraft) latestDraftWrite++; // une écriture de brouillon plus ancienne ne doit pas le recréer
  return db.transaction('rw', db.playlists, db.playlistBodies, db.libraries, db.catalog, db.drafts, async () => {
    const current = existing && await db.playlists.get(existing.id);
    if (existing && (!current || current.updatedAt !== existing.updatedAt)) {
      throw new Error('Cette playlist a changé. Rouvre-la avant de la modifier, ou enregistre une copie.');
    }
    const libraryId = current ? playlistLibraryId(current) : destination;
    await ensureLibrary(libraryId);
    const id = existing?.id ?? crypto.randomUUID();
    const updatedAt = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
    const summary: PlaylistSummary = { id, name: cleanName, count: entries.length, updatedAt, libraryId, ...(color ? { color } : {}), ...(cover ? { cover } : {}), ...(branding ? { branding } : {}) };
    await db.playlists.put(summary);
    await rememberMedia(db.catalog, storedEntries);
    await db.playlistBodies.put({ id, entries: storedEntries.map(mediaOccurrence), autoNext });
    if (clearDraft) await db.drafts.delete('studio');
    return summary;
  });
}

export function deletePlaylist(summary: PlaylistSummary) {
  return db.transaction('rw', db.playlists, db.playlistBodies, db.libraries, async () => {
    const current = await db.playlists.get(summary.id);
    if (current && current.updatedAt !== summary.updatedAt) {
      throw new Error('Cette playlist a changé. Recharge la liste avant de la supprimer.');
    }
    if (current) await ensureLibrary(playlistLibraryId(current));
    await db.playlists.delete(summary.id);
    await db.playlistBodies.delete(summary.id);
  });
}


async function copyMediaForStorage(media: Media): Promise<Media> {
  if (media.source !== 'local' || !media.file) return media;
  try {
    // Capture the bytes so the local copy survives changes to the Finder file.
    return { ...media, file: await copyFileBytes(media.file) };
  } catch {
    throw new Error(`Le fichier « ${media.title} » n’est plus lisible. Sélectionne à nouveau ton média.`);
  }
}

export function watchLaterItems() {
  return db.watchLater.orderBy('savedAt').reverse().toArray();
}

export async function setWatchLater(media: Media, saved: boolean) {
  const key = mediaBookmarkKey(media);
  if (!saved) {
    await db.watchLater.delete(key);
    return;
  }
  if (media.source === 'local' && !media.file) throw new Error('Rattache d’abord le fichier local.');
  if (await db.watchLater.get(key)) return;
  const stored = await copyMediaForStorage(media);
  await db.transaction('rw', db.watchLater, async () => {
    if (!(await db.watchLater.get(key))) await db.watchLater.add({ key, media: stored, savedAt: Date.now() });
  });
}

export function mediaPreferences() {
  return db.preferences.toArray();
}

async function changePreference(key: string, change: (previous: MediaPreference) => MediaPreference) {
  return db.transaction('rw', db.preferences, async () => {
    const current = await db.preferences.get(key) ?? { key, vote: 0 };
    const next = change(current);
    if (!next.favorite && next.vote === 0 && !next.ai) await db.preferences.delete(key);
    else await db.preferences.put(next);
  });
}

export async function setFavorite(media: Media, saved: boolean) {
  const key = mediaBookmarkKey(media);
  if (!saved) return changePreference(key, current => ({ key, vote: current.vote }));
  if (media.source === 'local' && !media.file) throw new Error('Rattache d’abord le fichier local.');
  const stored = await copyMediaForStorage(media);
  return changePreference(key, current => current.favorite ? current : {
    ...current, favorite: { media: stored, savedAt: Date.now() },
  });
}

export function setMediaVote(media: Media, vote: Vote) {
  const key = mediaBookmarkKey(media);
  return changePreference(key, current => ({ ...current, vote }));
}

export function setAiGenerated(media: Media, ai: boolean) {
  const key = mediaBookmarkKey(media);
  return changePreference(key, current => {
    const rest = { ...current };
    delete rest.ai;
    return ai ? { ...rest, ai: true } : rest;
  });
}

// Ajoute un média à une playlist enregistrée, ou l'en retire (cases à cocher « Ajouter à une playlist »).
export async function setPlaylistMembership(media: Media, playlistId: string, member: boolean) {
  if (member && media.source === 'local' && !media.file) throw new Error('Rattache d’abord le fichier local.');
  const stored = member ? await copyMediaForStorage(media) : media;
  return db.transaction('rw', db.playlists, db.playlistBodies, db.catalog, async () => {
    const summary = await db.playlists.get(playlistId);
    const body = await db.playlistBodies.get(playlistId);
    if (!summary || !body) throw new Error('Cette playlist n’est plus disponible.');
    const key = mediaBookmarkKey(media);
    const present = body.entries.some(entry => entry.key === key);
    if (present === member) return;
    const entries = member
      ? [...body.entries, mediaOccurrence({ ...stored, id: crypto.randomUUID() })]
      : body.entries.filter(entry => entry.key !== key);
    if (entries.length === 0) throw new Error('Une playlist garde au moins un média.');
    if (member) await rememberMedia(db.catalog, [stored]);
    await db.playlistBodies.put({ ...body, entries });
    await db.playlists.put({ ...summary, count: entries.length, updatedAt: Math.max(Date.now(), summary.updatedAt + 1) });
  });
}

let latestDraftWrite = 0;
let pendingDraftWrite = Promise.resolve();
const draftFileCopies = new WeakMap<File, Promise<Media>>();

export async function readEditorDraft(): Promise<EditorDraft | undefined> {
  const draft = await db.drafts.get('studio');
  for (const media of draft?.entries ?? []) {
    if (media.source === 'local' && media.file) draftFileCopies.set(media.file, Promise.resolve(media));
  }
  return draft;
}

async function copyDraftEntry(media: Media): Promise<Media> {
  if (media.source !== 'local' || !media.file) return media;
  const file = media.file;
  let copy = draftFileCopies.get(file);
  if (!copy) {
    copy = copyMediaForStorage(media);
    draftFileCopies.set(file, copy);
  }
  try {
    const stored = await copy;
    return stored.source === 'local' ? { ...media, file: stored.file } : media;
  } catch (issue) {
    if (draftFileCopies.get(file) === copy) draftFileCopies.delete(file);
    throw issue;
  }
}

export function writeEditorDraft(draft?: EditorDraft) {
  const write = storeEditorDraft(draft);
  pendingDraftWrite = write.catch(() => undefined);
  return write;
}

async function storeEditorDraft(draft?: EditorDraft) {
  const write = ++latestDraftWrite;
  if (!draft) {
    await db.drafts.delete('studio');
    return;
  }
  const entries = await Promise.all(draft.entries.map(copyDraftEntry));
  if (write !== latestDraftWrite) return;
  const active = draft.active;
  const summary = active && { id: active.id, name: active.name, count: active.count, updatedAt: active.updatedAt, libraryId: active.libraryId };
  await db.drafts.put({ key: 'studio', entries, autoNext: draft.autoNext, name: draft.name, active: summary });
}

const pendingHistoryWrites = new Set<Promise<void>>();
let historyEpoch = 0;

export function playbackHistory() {
  return db.playbackHistory.orderBy('updatedAt').reverse().toArray();
}

export function createHistoryRecorder(onError: () => void) {
  const epoch = historyEpoch;
  return (media: Media, position: number, completed: boolean) => {
    if (epoch !== historyEpoch) return;
    const updatedAt = Date.now();
    const key = mediaBookmarkKey(media);
    const write = (async () => {
      const known = await db.playbackHistory.get(key);
      const stored = known?.media ?? await copyDraftEntry(media);
      await db.transaction('rw', db.playbackHistory, async () => {
        if (epoch !== historyEpoch) return;
        const previous = await db.playbackHistory.get(key);
        if (previous && previous.updatedAt > updatedAt && !completed) return;
        const finished = Boolean(previous?.completed || completed);
        await db.playbackHistory.put({
          key, media: previous?.media ?? stored, completed: finished,
          updatedAt: Math.max(updatedAt, previous?.updatedAt ?? 0),
          position: finished ? 0 : position || previous?.position || 0,
        });
      });
    })().catch(onError).finally(() => { pendingHistoryWrites.delete(write); });
    pendingHistoryWrites.add(write);
  };
}

export async function removePlaybackRecord(key: string) {
  await Promise.allSettled([...pendingHistoryWrites]);
  await db.playbackHistory.delete(key);
}

export type WorkspaceBackup = {
  catalog: CatalogMedia[];
  smartPlaylists: SmartPlaylist[];
  history: PlaybackRecord[];
  libraries: MediaLibrary[];
  playlists: (PlaylistSummary & PlaylistBody)[];
  follows: FollowedPlaylist[];
  watchLater: WatchLaterItem[];
  preferences: MediaPreference[];
  draft?: EditorDraft;
};

export async function readWorkspaceBackup(): Promise<WorkspaceBackup> {
  await Promise.allSettled([pendingDraftWrite, ...pendingCatalogWrites, ...pendingHistoryWrites]);
  return db.transaction('r', db.tables, async () => {
    const [libraries, summaries, bodies, follows, watchLater, preferences, draft, catalog, smartPlaylists, history] = await Promise.all([
      db.libraries.toArray(), db.playlists.toArray(), db.playlistBodies.toArray(), db.follows.toArray(),
      db.watchLater.toArray(), db.preferences.toArray(), db.drafts.get('studio'), db.catalog.toArray(), db.smartPlaylists.toArray(), playbackHistory(),
    ]);
    const byId = new Map(bodies.map(body => [body.id, body]));
    const mediaByKey = new Map(catalog.map(item => [item.key, item]));
    const playlists = summaries.map(summary => {
      const body = byId.get(summary.id);
      if (!body) throw new Error('Une playlist enregistrée est incomplète.');
      return { ...summary, autoNext: body.autoNext, entries: body.entries.map(item => resolveOccurrence(item, mediaByKey.get(item.key))) };
    });
    return { catalog, smartPlaylists, history, libraries, playlists, follows, watchLater, preferences, draft };
  });
}

function libraryNameKey(name: string) {
  return name.normalize('NFC').toLocaleLowerCase('fr');
}

export type BackupConflict = { id: string; name: string; local: PlaylistSummary; incoming: PlaylistSummary };
export type ConflictChoice = 'keep-local' | 'keep-both' | 'use-backup';

function sameContent(local: PlaylistSummary, localBody: PlaylistBody<MediaOccurrence> | undefined,
  incoming: PlaylistSummary & PlaylistBody) {
  if (local.name !== incoming.name || !localBody || localBody.autoNext !== incoming.autoNext) return false;
  if (localBody.entries.length !== incoming.entries.length) return false;
  return incoming.entries.every((media, index) => mediaBookmarkKey(media) === localBody.entries[index].key);
}

// Playlists dont l'identifiant existe déjà ici avec un contenu différent : la fusion ne doit jamais en perdre une en silence.
export async function findBackupConflicts(backup: WorkspaceBackup): Promise<BackupConflict[]> {
  const conflicts: BackupConflict[] = [];
  for (const incoming of backup.playlists) {
    const local = await db.playlists.get(incoming.id);
    if (!local) continue;
    if (sameContent(local, await db.playlistBodies.get(incoming.id), incoming)) continue;
    conflicts.push({ id: incoming.id, name: local.name, local, incoming: { id: incoming.id, name: incoming.name, count: incoming.count, updatedAt: incoming.updatedAt } });
  }
  return conflicts;
}

export async function restoreWorkspaceBackup(backup: WorkspaceBackup, mode: 'merge' | 'replace',
  choices: Record<string, ConflictChoice> = {}) {
  await Promise.allSettled([pendingDraftWrite, ...pendingCatalogWrites, ...pendingHistoryWrites]);
  const restored = await db.transaction('rw', db.tables, async () => {
    if (mode === 'replace') await Promise.all(db.tables.map(table => table.clear()));

    const libraries = await mediaLibraries();
    const libraryIds = new Map([[DEFAULT_LIBRARY, DEFAULT_LIBRARY]]);
    const byId = new Map(libraries.map(item => [item.id, item]));
    const byName = new Map(libraries.map(item => [libraryNameKey(item.name), item]));
    for (const item of backup.libraries) {
      const name = libraryNameKey(item.name);
      const existing = byId.get(item.id) ?? byName.get(name);
      libraryIds.set(item.id, existing?.id ?? item.id);
      if (!existing) {
        await db.libraries.add(item);
        byId.set(item.id, item);
        byName.set(name, item);
      }
    }

    const rules = new Set(await db.smartPlaylists.toCollection().primaryKeys());
    await db.smartPlaylists.bulkAdd(backup.smartPlaylists.filter(item => !rules.has(item.id)).map(item => {
      const libraryId = item.criteria.libraryId;
      return { ...item, criteria: { ...item.criteria, libraryId: libraryId && (libraryIds.get(libraryId) ?? libraryId) } };
    }));

    const catalog = new Set(await db.catalog.toCollection().primaryKeys());
    await db.catalog.bulkAdd(backup.catalog.filter(item => !catalog.has(item.key)));
    const existing = new Set(await db.playlists.toCollection().primaryKeys());
    for (const { entries, autoNext, ...summary } of backup.playlists) {
      const libraryId = libraryIds.get(playlistLibraryId(summary)) ?? DEFAULT_LIBRARY;
      if (existing.has(summary.id)) {
        const choice = choices[summary.id] ?? 'keep-local';
        const local = await db.playlists.get(summary.id);
        if (choice === 'keep-local' || !local || sameContent(local, await db.playlistBodies.get(summary.id), { ...summary, entries, autoNext })) continue;
        await rememberMedia(db.catalog, entries);
        if (choice === 'use-backup') {
          await db.playlists.put({ ...summary, libraryId });
          await db.playlistBodies.put({ id: summary.id, entries: entries.map(mediaOccurrence), autoNext });
        } else {
          const id = crypto.randomUUID();
          const name = Array.from(summary.name + ' (sauvegarde)').slice(0, 80).join('');
          await db.playlists.add({ ...summary, id, name, libraryId });
          await db.playlistBodies.add({ id, entries: entries.map(mediaOccurrence), autoNext });
        }
        continue;
      }
      await db.playlists.add({ ...summary, libraryId });
      await rememberMedia(db.catalog, entries);
      await db.playlistBodies.add({ id: summary.id, entries: entries.map(mediaOccurrence), autoNext });
    }

    const followed = new Set(await db.follows.toCollection().primaryKeys());
    const waiting = new Set(await db.watchLater.toCollection().primaryKeys());
    await db.follows.bulkAdd(backup.follows.filter(item => !followed.has(item.key)));
    await db.watchLater.bulkAdd(backup.watchLater.filter(item => !waiting.has(item.key)));

    const preferences = new Map((await db.preferences.toArray()).map(item => [item.key, item]));
    await db.preferences.bulkPut(backup.preferences.map(item => {
      const current = preferences.get(item.key);
      return current ? { key: item.key, vote: current.vote || item.vote, favorite: current.favorite ?? item.favorite } : item;
    }));

    const history = new Set(await db.playbackHistory.toCollection().primaryKeys());
    await db.playbackHistory.bulkAdd(backup.history.filter(item => !history.has(item.key)));

    const currentDraft = await db.drafts.get('studio');
    if (currentDraft || !backup.draft) return currentDraft;
    const { entries, autoNext, name, active } = backup.draft;
    const target = active && await db.playlists.get(active.id);
    const draft: DraftRecord = {
      key: 'studio', entries, autoNext, name,
      active: target?.updatedAt === active?.updatedAt ? target : undefined,
    };
    await db.drafts.put(draft);
    return draft;
  });
  if (mode === 'replace') historyEpoch++;
  return restored;
}

export function readLibraryIndex() {
  const tables = [db.libraries, db.playlists, db.playlistBodies, db.catalog, db.follows,
    db.preferences, db.watchLater, db.smartPlaylists, db.playbackHistory];
  return db.transaction('r', tables, async () => {
    const [libraries, playlists, bodies, catalog, follows, preferences, watchLater, smartPlaylists, history] = await Promise.all([
      mediaLibraries(), playlistSummaries(), db.playlistBodies.toArray(), listCatalog(), followedPlaylists(),
      mediaPreferences(), watchLaterItems(), db.smartPlaylists.orderBy('updatedAt').reverse().toArray(), playbackHistory(),
    ]);
    const active = libraries.filter(library => !library.archived);
    const allowed = new Set(active.map(library => library.id));
    const entries = new Map(bodies.map(body => [body.id, body.entries]));
    return {
      libraries: active,
      playlists: playlists.filter(playlist => allowed.has(playlistLibraryId(playlist))).map(playlist => ({
        ...playlist, libraryId: playlistLibraryId(playlist), entries: entries.get(playlist.id) ?? [],
      })),
      catalog, follows, preferences, watchLater, smartPlaylists, history,
    };
  });
}


export function saveSmartPlaylist(name: string, criteria: SelectionCriteria, previous?: SmartPlaylist) {
  const cleanName = name.trim();
  const query = criteria.query.trim();
  if (!cleanName || cleanName.length > 120 || query.length > 200) {
    throw new Error('Choisis un nom de 120 caractères maximum et une recherche de 200 caractères maximum.');
  }
  return db.transaction('rw', db.smartPlaylists, async () => {
    const current = previous && await db.smartPlaylists.get(previous.id);
    if (previous && (!current || current.updatedAt !== previous.updatedAt)) {
      throw new Error('Cette playlist a changé. Rouvre ses critères avant de les modifier.');
    }
    const result = {
      id: current?.id ?? crypto.randomUUID(), name: cleanName, criteria: { ...criteria, query },
      updatedAt: Math.max(Date.now(), (current?.updatedAt ?? 0) + 1),
    };
    await db.smartPlaylists.put(result);
    return result;
  });
}

export function deleteSmartPlaylist(id: string) {
  return db.smartPlaylists.delete(id);
}
