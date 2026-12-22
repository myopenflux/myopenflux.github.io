import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { readLibraryIndex } from '../../../packages/storage/src/playlists';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { PlaylistCover } from './Thumb';
import { t } from './i18n';

type Index = Awaited<ReturnType<typeof readLibraryIndex>>;

// En-tête d'une playlist ouverte (comme Spotify ou Deezer) : grande pochette et actions principales.
export function PlaylistHero({ id, onPlay, onShuffle, onEdit }: {
  id: string; onPlay(): void; onShuffle(): void; onEdit(): void;
}) {
  const [index, setIndex] = useState<Index>();
  useEffect(() => {
    const subscription = liveQuery(readLibraryIndex).subscribe({ next: setIndex, error: () => setIndex(undefined) });
    return () => subscription.unsubscribe();
  }, []);
  const playlist = index?.playlists.find(item => item.id === id);
  if (!index || !playlist) return null;
  const catalog = new Map(index.catalog.map(item => [item.key, item]));
  const library = index.libraries.find(item => item.id === playlist.libraryId);
  return <section className="playlist-hero" aria-labelledby="playlist-hero-title" data-library-color={playlist.color}>
    <PlaylistCover entries={playlist.entries} catalog={catalog} cover={playlist.cover} />
    <div className="playlist-hero-text">
      <p className="eyebrow">{t('Playlist')}{library ? ' · ' + t(library.name) : ''}</p>
      <h2 id="playlist-hero-title">{playlist.name}</h2>
      <p className="hint">{t('{count, plural, one {# média} other {# médias}}', { count: playlist.count })}</p>
      <div className="playlist-hero-actions">
        <IconButton icon="play" filled className="player-main" label={t('Lire')} tip={t('Lire')} onClick={onPlay} />
        <IconButton icon="shuffle" label={t('Aléatoire')} tip={t('Aléatoire')} onClick={onShuffle} />
        <IconButton icon="pencil" label={t('Modifier')} tip={t('Modifier')} onClick={onEdit} />
        <a className="button-link" href={'#/partager?' + new URLSearchParams({ playlist: id })}><Icon name="share" />{t('Partager')}</a>
      </div>
    </div>
  </section>;
}
