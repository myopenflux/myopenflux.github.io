import { embeddedSourceNames, type Media } from '../../player/src/media';
import { socialSourceNames } from '../../player/src/social-link';
import { isDropboxFileLink } from '../../player/src/dropbox';
import type { CatalogMedia, MediaPreference, PlaybackRecord, WatchLaterItem } from './playlists';

export type SelectionCriteria = {
  query: string;
  libraryId?: string;
  kind?: 'audio' | 'video';
  shelf?: 'favorites' | 'later' | 'liked';
  progress?: 'unfinished' | 'unseen' | 'completed';
  excludeAi?: boolean;
};

export type SmartPlaylist = {
  id: string;
  name: string;
  criteria: SelectionCriteria;
  updatedAt: number;
};

type SelectionIndex = {
  libraries: { id: string }[];
  playlists: { libraryId: string; entries: { key: string; title: string }[] }[];
  catalog: CatalogMedia[];
  preferences: MediaPreference[];
  watchLater: WatchLaterItem[];
  history: PlaybackRecord[];
};

export function searchText(text: string) {
  return text.toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
}

export function sourceLabel(media: Media) {
  if (media.source === 'local') return media.file ? 'Fichier local' : 'Fichier à rattacher';
  if (media.source === 'native') {
    const audio = media.kind === 'audio';
    if (isDropboxFileLink(new URL(media.url))) return audio ? 'Audio Dropbox' : 'Vidéo Dropbox';
    return audio ? 'Audio direct' : 'Vidéo directe';
  }
  if (media.source === 'social') return socialSourceNames[media.provider];
  if (media.source === 'drive') return media.kind === 'audio' ? 'Audio Google Drive' : 'Vidéo Google Drive';
  return embeddedSourceNames[media.source];
}

export function mediaType(media: Media) {
  return 'kind' in media ? media.kind : media.source === 'social' && media.provider !== 'peertube' ? 'link' : 'video';
}

export function filterMedia(index: SelectionIndex, criteria: SelectionCriteria) {
  if (criteria.libraryId && !index.libraries.some(library => library.id === criteria.libraryId)) return [];
  const term = searchText(criteria.query.trim());
  const titles = new Map<string, string[]>();
  for (const playlist of index.playlists) {
    if (criteria.libraryId && criteria.libraryId !== playlist.libraryId) continue;
    for (const entry of playlist.entries) {
      const current = titles.get(entry.key) ?? [];
      current.push(entry.title);
      titles.set(entry.key, current);
    }
  }

  const items = new Map(index.catalog.map(item => [item.key, item]));
  const selected = new Set<string>();
  function includeSaved(key: string, media: Media) {
    selected.add(key);
    if (!items.has(key)) items.set(key, { key, media, description: '', tags: [], archived: false });
  }
  if (criteria.shelf === 'favorites') {
    for (const item of index.preferences) {
      if (item.favorite) includeSaved(item.key, item.favorite.media);
    }
  }
  if (criteria.shelf === 'later') {
    for (const item of index.watchLater) includeSaved(item.key, item.media);
  }
  if (criteria.shelf === 'liked') {
    for (const item of index.preferences) {
      if (item.vote === 1) selected.add(item.key);
    }
  }

  const progress = new Map(index.history.map(item => [item.key, item]));
  if (criteria.progress === 'unfinished' || criteria.progress === 'completed') {
    for (const item of index.history) {
      if (!items.has(item.key)) {
        items.set(item.key, { key: item.key, media: item.media, description: '', tags: [], archived: false });
      }
    }
  }

  function matchesProgress(key: string) {
    const item = progress.get(key);
    if (criteria.progress === 'unseen') return !item;
    if (criteria.progress === 'completed') return Boolean(item?.completed);
    if (criteria.progress === 'unfinished') return Boolean(item && !item.completed && item.position > 0);
    return true;
  }
  const aiKeys = criteria.excludeAi ? new Set(index.preferences.filter(item => item.ai).map(item => item.key)) : undefined;
  return [...items.values()].filter(item => !item.archived && matchesProgress(item.key) &&
    !aiKeys?.has(item.key) &&
    (!criteria.libraryId || titles.has(item.key)) &&
    (!criteria.kind || mediaType(item.media) === criteria.kind) &&
    (!criteria.shelf || selected.has(item.key)) &&
    searchText([item.media.title, sourceLabel(item.media), item.description,
      ...item.tags, ...(titles.get(item.key) ?? [])].join(' ')).includes(term));
}
