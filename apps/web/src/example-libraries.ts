import { parseMedia, type Media } from '../../../packages/player/src/media';
import type { Branding } from '../../../packages/storage/src/library-identity';
import { getLocale } from './i18n';
import data from './example-libraries.json';

// Médiathèques d'exemple : uniquement des liens vers des contenus publics, rien n'est hébergé par l'app.
// Leurs illustrations sont dans public/examples/covers, au nom de l'identifiant.
type Named = { id: string; name: string; nameEn: string; branding: Branding };
export type ExamplePlaylist = Named & { items: { url: string; title: string; kind: 'audio' | 'video' }[] };
export type ExampleLibrary = Named & { description: string; descriptionEn: string; playlists: ExamplePlaylist[] };

export const exampleLibraries = data as readonly ExampleLibrary[];

export function findExampleLibrary(id: string) {
  return exampleLibraries.find(library => library.id === id);
}

export function findExamplePlaylist(id: string) {
  for (const library of exampleLibraries) {
    const playlist = library.playlists.find(item => item.id === id);
    if (playlist) return { library, playlist };
  }
}

export const exampleName = (item: Named) => getLocale() === 'en' ? item.nameEn : item.name;
export const exampleDescription = (library: ExampleLibrary) => getLocale() === 'en' ? library.descriptionEn : library.description;
export const exampleCover = (item: Named) => `./examples/covers/${item.id}.webp`;
export const exampleCount = (library: ExampleLibrary) => library.playlists.reduce((total, playlist) => total + playlist.items.length, 0);
/** Les sons d'une playlist de radios sont des directs ; tous les autres sont des podcasts. */
export const exampleAudio = (playlist: ExamplePlaylist) => playlist.id.endsWith('-radios') ? 'radio' as const : 'podcast' as const;

export function exampleEntries(playlist: ExamplePlaylist): Media[] {
  return playlist.items.map(({ url, title, kind }, index) =>
    ({ id: `example-${playlist.id}-${index}`, ...parseMedia(url, title, kind) }));
}
