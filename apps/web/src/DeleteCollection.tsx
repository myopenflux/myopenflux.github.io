import { useEffect, useRef, useState } from 'react';
import {
  deleteLibrary, deletePlaylist, type MediaLibrary, type PlaylistSummary,
} from '../../../packages/storage/src/playlists';
import { Choices } from './Choices';
import { Icon } from './Icon';
import { ItemMenu } from './ItemMenu';
import { t } from './i18n';

export type DeleteTarget = { playlist: PlaylistSummary } | { library: MediaLibrary; playlists: PlaylistSummary[] };

// Menu « ⋯ » d'une playlist ou d'une médiathèque : les mêmes gestes que sur un média.
export function CollectionMenu({ name, shareHref, deleteLabel, onDelete }: {
  name: string; shareHref?: string; deleteLabel: string; onDelete(): void;
}) {
  return <ItemMenu label={t('Actions : {title}', { title: name })}>
    {run => <>
      {shareHref && <button type="button" onClick={() => run(() => { location.hash = shareHref; })}><Icon name="share" />{t('Partager')}</button>}
      <button type="button" className="danger" aria-label={deleteLabel} onClick={() => run(onDelete)}><Icon name="trash" />{t('Supprimer')}</button>
    </>}
  </ItemMenu>;
}

/** Confirmation de suppression. Pour une médiathèque remplie, ses playlists sont gardées sauf choix contraire. */
export function DeleteDialog({ target, onClose, onDeleted }: {
  target?: DeleteTarget; onClose(): void; onDeleted(message: string): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [withPlaylists, setWithPlaylists] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (target && !element.open) {
      setWithPlaylists(false);
      setError('');
      element.showModal();
    }
    if (!target && element.open) element.close();
  }, [target]);

  const library = target && 'library' in target ? target : undefined;
  const count = library?.playlists.length ?? 0;
  const name = library?.library.name ?? (target && 'playlist' in target ? target.playlist.name : '');

  async function confirm() {
    if (!target) return;
    setBusy(true);
    setError('');
    try {
      if ('library' in target) await deleteLibrary(target.library.id, withPlaylists ? target.playlists : []);
      else await deletePlaylist(target.playlist);
      onDeleted('library' in target ? t('Médiathèque supprimée.') : t('Playlist supprimée.'));
      onClose();
    } catch (issue) {
      setError(issue instanceof Error && issue.name === 'Error' ? t(issue.message) : t('La suppression n’a pas abouti. Réessaie.'));
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className="share-sheet delete-sheet" aria-labelledby="delete-title"
    onClose={onClose} onCancel={event => { if (busy) event.preventDefault(); }}>
    {target && <>
      <h3 id="delete-title">{t('Supprimer « {name} » ?', { name })}</h3>
      {count > 0 && <Choices legend={t('Que faire de ses playlists ?')} value={withPlaylists ? 'delete' : 'keep'} disabled={busy}
        onChange={value => setWithPlaylists(value === 'delete')} options={[
          { value: 'keep', label: t('Les garder'), icon: 'library' }, { value: 'delete', label: t('Les supprimer aussi'), icon: 'trash' },
        ]} />}
      {(!library || count > 0) && <p aria-live="polite">{!library ? t('Ses médias restent dans Explorer.')
        : withPlaylists ? t('{count, plural, one {# playlist sera supprimée. Ses médias restent dans Explorer.} other {# playlists seront supprimées. Leurs médias restent dans Explorer.}}', { count })
        : t('{count, plural, one {# playlist sera rangée dans « Général ».} other {# playlists seront rangées dans « Général ».}}', { count })}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="controls">
        <button type="button" className="danger" disabled={busy} onClick={() => { void confirm(); }}><Icon name="trash" />
          {!library ? t('Supprimer la playlist') : withPlaylists ? t('Tout supprimer') : t('Supprimer la médiathèque')}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => dialog.current?.close()}>{t('Annuler')}</button>
      </div>
    </>}
  </dialog>;
}
