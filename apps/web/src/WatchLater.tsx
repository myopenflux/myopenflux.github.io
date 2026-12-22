import { useEffect, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { setWatchLater, watchLaterItems, type WatchLaterItem } from '../../../packages/storage/src/playlists';
import { mediaBookmarkKey, type Media } from '../../../packages/player/src/media';
import { IconButton } from './IconButton';
import { MediaThumb } from './Thumb';
import { t } from './i18n';

export function useWatchLater() {
  const [items, setItems] = useState<WatchLaterItem[]>();
  const [pending, setPending] = useState<string>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const writing = useRef(false);

  useEffect(() => {
    const subscription = liveQuery(watchLaterItems).subscribe({
      next: setItems,
      error: () => setError(t('La liste Regarder plus tard est inaccessible dans ce navigateur.')),
    });
    return () => subscription.unsubscribe();
  }, []);

  async function change(media: Media, save: boolean) {
    if (writing.current) return;
    writing.current = true;
    setPending(mediaBookmarkKey(media));
    setMessage('');
    setError('');
    try {
      await setWatchLater(media, save);
      setMessage(save ? t('Média ajouté à Regarder plus tard.') : t('Média retiré de Regarder plus tard.'));
    } catch (issue) {
      setError(issue instanceof Error && issue.name === 'QuotaExceededError'
        ? t('L’espace de stockage du navigateur est plein.')
        : issue instanceof Error && issue.name === 'Error' ? t(issue.message)
        : t('Impossible de modifier la liste Regarder plus tard.'));
    } finally {
      writing.current = false;
      setPending(undefined);
    }
  }

  return { items, keys: new Set(items?.map(item => item.key)), pending, message, error, change };
}

export function SavedMediaShelf({ items, busy, onPlay, onRemove, title, id, emptyText }: {
  items?: Pick<WatchLaterItem, 'key' | 'media'>[];
  title: string;
  id: string;
  emptyText: string;
  busy: boolean;
  onPlay(media: Media): void;
  onRemove(media: Media): void;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {items?.length === 0 && <p>{emptyText}</p>}
      {items && items.length > 0 && <ul className="saved-playlists media-rows">
        {items.map(({ key, media }) => (
          <li key={key}>
            <button type="button" className="secondary playlist-open" aria-label={t('Lire {title}', { title: media.title })}
              onClick={() => onPlay(media)}><MediaThumb media={media} seed={key} /><span>{media.title}</span></button>
            <IconButton icon="x" disabled={busy} tip={t('Retirer')}
              label={t('Retirer {title} de {title2}', { title: media.title, title2: title })} onClick={() => onRemove(media)} />
          </li>
        ))}
      </ul>}
    </section>
  );
}
