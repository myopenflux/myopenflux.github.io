import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { coverTypes, maxCredit, maxDescription, type Branding, type LibraryColor } from '../../../packages/storage/src/library-identity';
import { ColorChoices } from './Choices';
import { Icon } from './Icon';
import { BrandingFields } from './BrandingFields';
import {
  DEFAULT_LIBRARY, type LibraryDetails, type MediaLibrary, type PlaylistSummary, playlistLibraryId,
} from '../../../packages/storage/src/playlists';
import { prepareLibraryCover } from './library-cover';
import { IconButton } from './IconButton';
import { t } from './i18n';
import { InfoTip } from './InfoTip';

type Props = {
  libraries: MediaLibrary[];
  playlists: PlaylistSummary[];
  selected: string;
  /** Médiathèque dont l'apparence doit s'ouvrir tout de suite (lien venu de Partager). */
  editId?: string;
  busy: boolean;
  onSelect(id: string): void;
  onSave(details: LibraryDetails, previous?: MediaLibrary): Promise<boolean>;
  onDuplicate(id: string): void;
  onArchive(id: string, archived: boolean): void;
  onDelete(id: string): void;
};

export function Cover({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return url && <img className="library-cover" src={url} alt={t('')} onError={() => setUrl('')} />;
}

export function LibraryForm({ previous, busy, onSave, onClose }: {
  previous?: MediaLibrary;
  busy: boolean;
  onSave: Props['onSave'];
  onClose(): void;
}) {
  const [name, setName] = useState(previous?.name ?? '');
  const [color, setColor] = useState<LibraryColor>(previous?.color ?? 'mint');
  const [cover, setCover] = useState(previous?.cover);
  const [branding, setBranding] = useState<Branding>(previous?.branding ?? {});
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState('');
  const pending = busy || preparing;

  async function pickCover(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setError('');
    setPreparing(true);
    try {
      setCover(await prepareLibraryCover(file));
    } catch (issue) {
      setError(issue instanceof Error ? t(issue.message) : t('La couverture ne peut pas être ouverte.'));
    } finally {
      setPreparing(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    const description = String(data.get('description') ?? '');
    const credit = String(data.get('credit') ?? '');
    if (await onSave({ name, description, credit, color, cover, branding }, previous)) onClose();
  }

  return <form className="playlist-form library-form" onSubmit={submit}>
    <label>{t('Nom de la médiathèque')}<input required autoFocus={!previous} maxLength={80} readOnly={busy}
      value={name} onChange={event => setName(event.currentTarget.value)} /></label>
    <details className="library-identity" open={Boolean(previous)}>
      <summary><Icon name="sparkles" />{t('Apparence et description')}</summary>
      <label>{t('Description de la médiathèque')}
        <textarea name="description" rows={3} maxLength={maxDescription} defaultValue={previous?.description} readOnly={busy}
          aria-describedby="library-about-hint" />
      </label>
      <label>{t('Crédit ou signature')}<input name="credit" maxLength={maxCredit} defaultValue={previous?.credit} readOnly={busy} /></label>
      <p id="library-about-hint" className="hint">{t('Visibles par toute personne à qui tu partages cette médiathèque.')}</p>
      <ColorChoices legend={t('Couleur de la médiathèque')} value={color} disabled={busy} onChange={value => { if (value) setColor(value); }} />
      <label>{t('Image de couverture')}<input type="file" accept={coverTypes.join(',')} disabled={pending}
        aria-describedby="library-cover-hint" onChange={event => void pickCover(event)} /></label>
      <p id="library-cover-hint">{t('JPEG, PNG ou WebP, 8 Mo maximum. L’image reste dans ce navigateur : la page partagée affiche une couverture à tes couleurs, avec ton logo.')}</p>
      {preparing && <p aria-live="polite">{t('Préparation de l’image…')}</p>}
      {error && <p role="alert">{error}</p>}
      <BrandingFields value={branding} name={name} idPrefix="library" disabled={busy} onChange={setBranding} />
      <div className="library-preview" data-library-color={color}>
        {cover && <Cover file={cover} />}
        <strong>{name.trim() || t('Aperçu de la médiathèque')}</strong>
      </div>
      {cover && <IconButton icon="trash" disabled={pending} label={t('Retirer la couverture')} tip={t('Retirer la couverture')} onClick={() => {
        setCover(undefined);
        setError('');
      }} />}
    </details>
    <div className="controls">
      <button type="submit" disabled={pending || !name.trim()}>{previous ? t('Enregistrer la médiathèque') : t('Créer la médiathèque')}</button>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>{t('Annuler')}</button>
    </div>
  </form>;
}

export function MediaLibraries({ libraries, playlists, selected, editId, busy, onSelect, onSave, onDuplicate, onArchive, onDelete }: Props) {
  const [form, setForm] = useState<{ previous?: MediaLibrary }>();
  const editable = editId === DEFAULT_LIBRARY ? undefined : libraries.find(item => item.id === editId && !item.archived);
  const [edited, setEdited] = useState(false);
  useEffect(() => {
    if (edited || !editable) return;
    setEdited(true);
    setForm({ previous: editable });
  }, [edited, editable]);
  const active = libraries.filter(item => !item.archived);
  const archives = libraries.filter(item => item.archived);
  const archivedIds = new Set(archives.map(item => item.id));
  const activePlaylistCount = playlists.filter(playlist => !archivedIds.has(playlistLibraryId(playlist))).length;
  const current = active.find(item => item.id === selected);
  const counts = new Map<string, number>();
  for (const playlist of playlists) {
    const id = playlistLibraryId(playlist);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  return (
    <div className="media-libraries">
      <div className="queue-heading">
        <h3 id="media-libraries-title">{t('Médiathèques')} <InfoTip topic={t('Médiathèques')}>{t('Une médiathèque regroupe plusieurs playlists, comme un dossier. Tu peux la publier d’un seul coup.')}</InfoTip></h3>
        <IconButton icon="plus" disabled={busy} label={t('Nouvelle médiathèque')} tip={t('Nouvelle médiathèque')} onClick={() => setForm({})} />
      </div>
      <div className="library-filters" role="group" aria-labelledby="media-libraries-title">
        <button type="button" className="secondary" aria-pressed={selected === 'all'}
          disabled={busy} onClick={() => { setForm(undefined); onSelect('all'); }}>
          <span>{t('Toutes les playlists')}</span><small>{t('{count, plural, one {# playlist} other {# playlists}}', { count: activePlaylistCount })}</small>
        </button>
        {active.map(item => {
          const count = counts.get(item.id) ?? 0;
          return <button key={item.id} type="button" className="secondary" aria-pressed={selected === item.id}
            data-library-color={item.color} disabled={busy} onClick={() => { setForm(undefined); onSelect(item.id); }}>
            {item.cover && <Cover file={item.cover} />}
            <span>{t(item.name)}</span><small>{t('{count, plural, one {# playlist} other {# playlists}}', { count: count })}</small>
          </button>;
        })}
      </div>
      {current && (current.description || current.credit) && !form && <div className="library-description">
        {current.description && <p>{current.description}</p>}
        {current.credit && <small>{current.credit}</small>}
      </div>}
      {current && current.id !== DEFAULT_LIBRARY && !form && <div className="controls">
        <IconButton icon="pencil" disabled={busy} label={t('Personnaliser la médiathèque')} tip={t('Personnaliser')}
          onClick={() => setForm({ previous: current })} />
        <IconButton icon="copy" disabled={busy} label={t('Dupliquer la médiathèque')} tip={t('Dupliquer')}
          onClick={() => onDuplicate(current.id)} />
        <IconButton icon="archive" disabled={busy} label={t('Archiver la médiathèque')} tip={t('Archiver')}
          onClick={() => onArchive(current.id, true)} />
        {!counts.get(current.id) && <IconButton icon="trash" className="danger" disabled={busy} label={t('Supprimer la médiathèque vide')} tip={t('Supprimer')}
          onClick={() => onDelete(current.id)} />}
      </div>}
      {archives.length > 0 && <details className="library-archives">
        <summary>{t('Médiathèques archivées (')}{archives.length})</summary>
        <ul className="saved-playlists">
          {archives.map(item => {
            const count = counts.get(item.id) ?? 0;
            return <li key={item.id}>
              <span>{item.name} <small>· {t('{count, plural, one {# playlist} other {# playlists}}', { count: count })}</small></span>
              <IconButton icon="history" disabled={busy} label={t('Restaurer la médiathèque {name}', { name: item.name })} tip={t('Restaurer')}
                onClick={() => onArchive(item.id, false)} />
            </li>;
          })}
        </ul>
      </details>}
      {form && <LibraryForm key={form.previous?.id ?? 'new'} previous={form.previous} busy={busy}
        onSave={async (details, previous) => {
          const saved = await onSave(details, previous);
          // Venu de Partager : on y retourne, il ne reste qu'à copier le lien.
          if (saved && previous && previous.id === editId) location.hash = '#/partager?' + new URLSearchParams({ mediatheque: editId });
          return saved;
        }} onClose={() => setForm(undefined)} />}
    </div>
  );
}
