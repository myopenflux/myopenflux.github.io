import type { Media } from '../../../packages/player/src/media';
import { sourceLabel } from '../../../packages/storage/src/media-selection';
import { MediaThumb } from './Thumb';
import { t } from './i18n';

// File « À suivre » : toujours visible à droite sur grand écran, hors Studio (qui affiche déjà la file complète).
export function UpNext({ entries, index, onSelect }: { entries: Media[]; index: number; onSelect(index: number): void }) {
  if (!entries.length) return null;
  const upcoming = entries.map((media, position) => ({ media, position })).slice(index + 1, index + 9);
  return <aside className="up-next" aria-label={t('À suivre')}>
    <h2>{t('À suivre')}</h2>
    {upcoming.length ? <ul>
      {upcoming.map(({ media, position }) => <li key={media.id}>
        <button type="button" className="secondary" onClick={() => onSelect(position)}>
          <MediaThumb media={media} seed={media.id} />
          <span><strong>{media.title}</strong><small>{t(sourceLabel(media))}</small></span>
        </button>
      </li>)}
    </ul> : <p>{t('La file est terminée.')}</p>}
  </aside>;
}
