import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { liveQuery } from 'dexie';
import { mediaBookmarkKey, type Media } from '../../../packages/player/src/media';
import {
  readLibraryIndex, savePlaylist, setAiGenerated, setPlaylistMembership,
} from '../../../packages/storage/src/playlists';
import { Icon } from './Icon';
import { t } from './i18n';
import type { useMediaPreferences } from './MediaPreferences';
import type { useWatchLater } from './WatchLater';

type Preferences = ReturnType<typeof useMediaPreferences>;
type WatchLater = ReturnType<typeof useWatchLater>;
type Index = Awaited<ReturnType<typeof readLibraryIndex>>;

// Actions communes à tous les médias, réunies dans un seul menu « ⋯ » (comme Spotify et YouTube).
export type MediaActions = {
  playNext?(media: Media): void;
  queue?(media: Media): void;
  remove?(): void;
  removeLabel?: string;
  toStart?(): void;
  toEnd?(): void;
};

function playable(media: Media) {
  return media.source !== 'local' || Boolean(media.file);
}

export function MediaMenu({ media, preferences, watchLater, actions, onPickPlaylist, onNotice, children }: {
  media: Media;
  preferences?: Preferences;
  watchLater?: WatchLater;
  actions?: MediaActions;
  onPickPlaylist?(media: Media): void;
  onNotice?(message: string): void;
  children?: ReactNode;
}) {
  const menu = useRef<HTMLDetailsElement>(null);
  const key = mediaBookmarkKey(media);
  const record = preferences?.byKey.get(key);
  const favorite = Boolean(record?.favorite);
  const later = Boolean(watchLater?.keys.has(key));
  const ai = Boolean(record?.ai);
  const canSave = playable(media);

  useEffect(() => {
    function close(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  function run(action: () => void) {
    menu.current?.removeAttribute('open');
    action();
  }

  async function copyLink() {
    if (media.source === 'local') return;
    try {
      await navigator.clipboard.writeText(media.url);
      onNotice?.(t('Lien du média copié.'));
    } catch {
      onNotice?.(t('Copie impossible dans ce navigateur.'));
    }
  }

  return <details ref={menu} className="item-menu" onToggle={event => {
    // Ouvre vers le haut quand le menu dépasserait le bas de l'écran (barre du lecteur comprise).
    const element = event.currentTarget;
    element.removeAttribute('data-up');
    const list = element.querySelector('.item-menu-list');
    if (element.open && list && list.getBoundingClientRect().bottom > window.innerHeight - 96) element.setAttribute('data-up', '');
  }} onKeyDown={event => {
    if (event.key === 'Escape') {
      menu.current?.removeAttribute('open');
      menu.current?.querySelector('summary')?.focus();
    }
  }}>
    <summary aria-label={t('Actions : {title}', { title: media.title })} title={t('Plus d’actions')}><Icon name="more" /></summary>
    <div className="item-menu-list">
      {actions?.playNext && canSave && <button type="button" onClick={() => run(() => actions.playNext!(media))}>
        <Icon name="next" />{t('Lire ensuite')}</button>}
      {actions?.queue && canSave && <button type="button" onClick={() => run(() => actions.queue!(media))}>
        <Icon name="plus" />{t('Ajouter à la file')}</button>}
      {actions?.toStart && <button type="button" onClick={() => run(actions.toStart!)}>
        <Icon name="up" />{t('Placer en tête')}</button>}
      {actions?.toEnd && <button type="button" onClick={() => run(actions.toEnd!)}>
        <Icon name="down" />{t('Placer à la fin')}</button>}
      {onPickPlaylist && canSave && <button type="button" onClick={() => run(() => onPickPlaylist(media))}>
        <Icon name="library" />{t('Ajouter à une playlist')}</button>}
      {preferences && canSave && <button type="button" disabled={!preferences.ready || preferences.busy}
        onClick={() => run(() => { void preferences.changeFavorite(media, !favorite); })}>
        <Icon name="star" filled={favorite} />{favorite ? t('Retirer des favoris') : t('Ajouter aux favoris')}</button>}
      {watchLater && canSave && <button type="button" aria-label={t('Regarder plus tard : {title}', { title: media.title })}
        aria-pressed={later} disabled={!watchLater.items || watchLater.pending !== undefined}
        onClick={() => run(() => { void watchLater.change(media, !later); })}>
        <Icon name="clock" />{later ? t('Retirer de « Plus tard »') : t('Regarder plus tard')}</button>}
      {preferences && <button type="button" aria-pressed={ai} disabled={!preferences.ready}
        onClick={() => run(() => {
          void setAiGenerated(media, !ai).then(
            () => onNotice?.(ai ? t('Étiquette IA retirée.') : t('Média marqué comme généré par IA.')),
            () => onNotice?.(t('Impossible d’enregistrer cette préférence.')));
        })}>
        <Icon name="sparkles" />{ai ? t('Retirer l’étiquette IA') : t('Marquer comme généré par IA')}</button>}
      {media.source !== 'local' && <button type="button" onClick={() => run(() => { void copyLink(); })}>
        <Icon name="link" />{t('Copier le lien du média')}</button>}
      {children}
      {actions?.remove && <button type="button" className="danger" onClick={() => run(actions.remove!)}>
        <Icon name="x" />{actions.removeLabel ?? t('Retirer')}</button>}
    </div>
  </details>;
}

// Ce qu'une liste de médias transmet à chaque menu « ⋯ ».
export type MenuContext = {
  preferences?: Preferences;
  watchLater?: WatchLater;
  actions?: MediaActions;
  onPickPlaylist?(media: Media): void;
  onNotice?(message: string): void;
};

// Petite pastille « IA » affichée sur les médias étiquetés.
export function AiBadge({ preferences, media }: { preferences?: Preferences; media: Media }) {
  if (!preferences?.byKey.get(mediaBookmarkKey(media))?.ai) return null;
  return <span className="ai-badge" title={t('Marqué comme généré par IA')}>{t('IA')}</span>;
}

// « Ajouter à une playlist » : cases à cocher, sans ouvrir la page de création (comme « Enregistrer » sur YouTube).
export function PlaylistPicker({ media, onClose }: { media?: Media; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState<Index>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [name, setName] = useState('');

  useEffect(() => {
    const subscription = liveQuery(readLibraryIndex).subscribe({ next: setIndex, error: () => setMessage(t('Impossible de charger tes playlists.')) });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (media && !element.open) element.showModal();
    if (!media && element.open) element.close();
  }, [media]);

  const key = media ? mediaBookmarkKey(media) : '';
  async function apply(operation: () => Promise<unknown>, success: string) {
    setBusy(true);
    setMessage('');
    try {
      await operation();
      setMessage(success);
    } catch (issue) {
      setMessage(issue instanceof Error && issue.name === 'Error' ? t(issue.message) : t('Impossible de modifier la playlist.'));
    } finally {
      setBusy(false);
    }
  }
  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!media || !name.trim()) return;
    void apply(() => savePlaylist(name, [{ ...media, id: crypto.randomUUID() }], true), t('Playlist « {name} » créée.', { name: name.trim() }))
      .then(() => setName(''));
  }

  return <dialog ref={dialog} className="share-sheet playlist-picker" aria-labelledby="playlist-picker-title" onClose={() => { setMessage(''); onClose(); }}>
    <h2 id="playlist-picker-title">{t('Ajouter à une playlist')}</h2>
    {media && <p className="share-sheet-subtitle">{media.title}</p>}
    {index && (index.playlists.length
      ? <ul className="picker-list">
        {index.playlists.map(playlist => {
          const member = playlist.entries.some(entry => entry.key === key);
          return <li key={playlist.id}><label className="checkbox">
            <input type="checkbox" checked={member} disabled={busy || (member && playlist.entries.length === 1)}
              onChange={event => {
                const checked = event.currentTarget.checked;
                if (media) void apply(() => setPlaylistMembership(media, playlist.id, checked),
                  checked ? t('Ajouté à « {name} ».', { name: playlist.name }) : t('Retiré de « {name} ».', { name: playlist.name }));
              }} />
            {playlist.name} <small>{t('{count, plural, one {# média} other {# médias}}', { count: playlist.entries.length })}</small>
          </label></li>;
        })}
      </ul>
      : <p>{t('Aucune playlist pour le moment.')}</p>)}
    <form className="picker-new" onSubmit={create}>
      <label>{t('Nouvelle playlist')}<input value={name} maxLength={500} onChange={event => setName(event.currentTarget.value)} /></label>
      <button type="submit" className="secondary" disabled={busy || !name.trim()}><Icon name="plus" />{t('Créer')}</button>
    </form>
    <p role="status" className="share-status">{message}</p>
    <form method="dialog"><button type="submit">{t('Fermer')}</button></form>
  </dialog>;
}
