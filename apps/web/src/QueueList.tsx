import { useState } from 'react';
import type { Media } from '../../../packages/player/src/media';
import { sourceLabel } from '../../../packages/storage/src/media-selection';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { MediaThumb } from './Thumb';
import { t } from './i18n';

export type ListView = 'list' | 'grid';
const viewKey = 'mof-queue-view';

export function useQueueView() {
  const [view, setView] = useState<ListView>(() => {
    try { return localStorage.getItem(viewKey) === 'grid' ? 'grid' : 'list'; } catch { return 'list'; }
  });
  return [view, (next: ListView) => {
    setView(next);
    try { localStorage.setItem(viewKey, next); } catch { /* préférence facultative */ }
  }] as const;
}

// Liste ou mosaïque : le même couple d'icônes sur tous les écrans.
export function ViewToggle({ view, onView, label }: { view: ListView; onView(view: ListView): void; label: string }) {
  return <div role="group" aria-label={label} className="view-toggle">
    <IconButton icon="list" label={t('Liste')} tip={t('Liste')} aria-pressed={view === 'list'} onClick={() => onView('list')} />
    <IconButton icon="grid" label={t('Mosaïque')} tip={t('Mosaïque')} aria-pressed={view === 'grid'} onClick={() => onView('grid')} />
  </div>;
}

// Contenu d'une ligne ou d'une tuile de la file : miniature, titre, source. Le média en cours porte des barres animées.
export function QueueItem({ media, current, playing, favorite }: { media: Media; current: boolean; playing: boolean; favorite?: boolean }) {
  return <>
    <span className="queue-thumb" aria-hidden="true">
      <MediaThumb media={media} seed={media.id} />
      {current && <span className="now-playing" data-playing={playing || undefined}><i /><i /><i /></span>}
    </span>
    <span className="queue-text">
      <strong title={media.title}>{media.title}</strong>
      <small>{media.source === 'local' && !media.file ? t('À rattacher') : t(sourceLabel(media))}{favorite && <Icon name="star" filled />}</small>
    </span>
  </>;
}
