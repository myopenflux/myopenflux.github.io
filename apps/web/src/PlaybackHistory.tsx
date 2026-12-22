import { useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { formatPosition, type Media } from '../../../packages/player/src/media';
import { playbackHistory, type PlaybackRecord } from '../../../packages/storage/src/playlists';
import { IconButton } from './IconButton';
import { MediaThumb } from './Thumb';
import { t } from './i18n';

export function usePlaybackHistory(enabled: boolean, onError: () => void) {
  const [history, setHistory] = useState<PlaybackRecord[]>([]);
  useEffect(() => {
    if (!enabled) return;
    // Réutilise les lignes inchangées et ignore les émissions identiques pour éviter des rendus inutiles.
    const subscription = liveQuery(playbackHistory).subscribe({
      next: next => setHistory(previous => {
        const known = new Map(previous.map(item => [item.key, item]));
        const merged = next.map(item => {
          const old = known.get(item.key);
          return old && old.updatedAt === item.updatedAt && old.position === item.position && old.completed === item.completed ? old : item;
        });
        return merged.length === previous.length && merged.every((item, index) => item === previous[index]) ? previous : merged;
      }),
      error: onError,
    });
    return () => subscription.unsubscribe();
  }, [enabled, onError]);
  return history;
}

export function PlaybackHistory({ items, onPlay, onRemove }: {
  items: PlaybackRecord[];
  onPlay(media: Media, position?: number): void;
  onRemove(key: string): void;
}) {
  return <section aria-labelledby="history-title">
    <h2 id="history-title">{t('Historique de lecture')}</h2>
    {items.length === 0 && <p>{t('Tes lectures récentes s’afficheront ici.')}</p>}
    {items.length > 0 && <ul className="saved-playlists media-rows">
      {items.map(item => {
        const resume = !item.completed && item.position > 0;
        const action = resume ? t('Reprendre') : item.completed ? t('Relire') : t('Lire');
        return <li key={item.key}>
          <button type="button" className="secondary playlist-open" aria-label={t('{action} {title}', { action, title: item.media.title })}
            onClick={() => onPlay(item.media, resume ? item.position : undefined)}>
            <MediaThumb media={item.media} seed={item.key} /><span>{item.media.title}</span><small>{resume ? t('Reprendre à {value}', { value: formatPosition(item.position) }) : item.completed ? t('Terminé') : t('Commencé')}</small>
          </button>
          <IconButton icon="x" label={t('Retirer {title} de l’historique', { title: item.media.title })} tip={t('Retirer')}
            onClick={() => onRemove(item.key)} />
        </li>;
      })}
    </ul>}
  </section>;
}
