import { useEffect, useRef, useState, type FormEvent } from 'react';
import { deleteSmartPlaylist, saveSmartPlaylist, type MediaLibrary, type readLibraryIndex } from '../../../packages/storage/src/playlists';
import { filterMedia, type SelectionCriteria, type SmartPlaylist } from '../../../packages/storage/src/media-selection';
import { t } from './i18n';
import { Choices } from './Choices';
import { InfoTip } from './InfoTip';
import { Icon } from './Icon';
import { IconButton } from './IconButton';

type LibraryIndex = Awaited<ReturnType<typeof readLibraryIndex>>;

const shelves = [
  { value: 'favorites', label: 'Favoris', icon: 'star' }, { value: 'later', label: 'Regarder plus tard', icon: 'clock' },
  { value: 'liked', label: 'Votes positifs', icon: 'like' },
] as const;
const progresses = [
  { value: 'unfinished', label: 'À terminer', icon: 'history' }, { value: 'unseen', label: 'Non vus ou non écoutés' },
  { value: 'completed', label: 'Terminés', icon: 'check' },
] as const;
const kinds = [{ value: 'audio', label: 'Audio', icon: 'music' }, { value: 'video', label: 'Vidéo', icon: 'film' }] as const;
const translated = <T extends { label: string }>(items: readonly T[]) => items.map(item => ({ ...item, label: t(item.label) }));

type FieldsProps = { criteria: SelectionCriteria; libraries: MediaLibrary[]; onChange(criteria: SelectionCriteria): void };

function FilterChoices({ criteria, libraries, onChange }: FieldsProps) {
  const knownLibrary = libraries.some(library => library.id === criteria.libraryId);
  return <>
    {(libraries.length > 1 || criteria.libraryId) && <Choices legend={t('Médiathèque')} value={criteria.libraryId ?? ''}
      onChange={libraryId => onChange({ ...criteria, libraryId: libraryId || undefined })}
      options={[{ value: '', label: t('Toutes') },
        ...(criteria.libraryId && !knownLibrary ? [{ value: criteria.libraryId, label: t('Médiathèque indisponible') }] : []),
        ...libraries.map(library => ({ value: library.id, label: t(library.name) }))]} />}
    <Choices legend={t('Type de média')} value={criteria.kind ?? ''} onChange={kind =>
      onChange({ ...criteria, kind: kind === 'audio' || kind === 'video' ? kind : undefined })}
      options={[{ value: '', label: t('Audio et vidéo') }, ...translated(kinds)]} />
    <Choices legend={t('Sélection')} value={criteria.shelf ?? ''} onChange={shelf =>
      onChange({ ...criteria, shelf: shelf === 'favorites' || shelf === 'later' || shelf === 'liked' ? shelf : undefined })}
      options={[{ value: '', label: t('Tous les médias') }, ...translated(shelves)]} />
    <label className="chip chip-toggle"><input type="checkbox" checked={Boolean(criteria.excludeAi)}
      onChange={event => onChange({ ...criteria, excludeAi: event.currentTarget.checked || undefined })} />{t('Sans médias IA')}</label>
    <Choices legend={t('État de lecture')} value={criteria.progress ?? ''} onChange={progress =>
      onChange({ ...criteria, progress: progress === 'unfinished' || progress === 'unseen' || progress === 'completed' ? progress : undefined })}
      options={[{ value: '', label: t('Tous les états') }, ...translated(progresses)]} />
  </>;
}

export function SelectionFields(props: FieldsProps) {
  const { criteria, onChange } = props;
  return <div className="fields browse-filters">
    <label>{t('Rechercher dans ma bibliothèque')}
      <input type="search" maxLength={200} value={criteria.query}
        onChange={event => onChange({ ...criteria, query: event.currentTarget.value })} />
    </label>
    <FilterChoices {...props} />
  </div>;
}

// Explorer : la recherche et un seul bouton. Les filtres s'ouvrent par-dessus les résultats, sans les repousser ;
// ceux qui sont actifs restent visibles sous la recherche et se retirent en un clic.
export function FilterBar({ criteria, libraries, onChange, onSave }: FieldsProps & { onSave(): void }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDetailsElement>(null);
  const summary = useRef<HTMLElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  function close() {
    setOpen(false);
    summary.current?.focus();
  }
  useEffect(() => {
    if (!open) return;
    // Bouton en bas d'écran (lecteur au-dessus) : on fait défiler juste ce qu'il faut pour voir tout le panneau.
    popover.current?.scrollIntoView({ block: 'nearest' });
    function outside(event: PointerEvent) {
      // Sur téléphone, le voile sombre appartient au panneau : le toucher ferme sans rien déclencher dessous.
      if (event.target === panel.current || !panel.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  const library = libraries.find(item => item.id === criteria.libraryId);
  const active: { key: keyof SelectionCriteria; label: string }[] = [];
  if (criteria.libraryId) active.push({ key: 'libraryId', label: library ? t(library.name) : t('Médiathèque indisponible') });
  for (const [key, options] of [['kind', kinds], ['shelf', shelves], ['progress', progresses]] as const) {
    const option = options.find(item => item.value === criteria[key]);
    if (option) active.push({ key, label: t(option.label) });
  }
  if (criteria.excludeAi) active.push({ key: 'excludeAi', label: t('Sans médias IA') });
  const clear = () => onChange({ query: criteria.query });
  const label = active.length ? t('Filtres ({count})', { count: active.length }) : t('Filtres');

  return <div className="filter-bar">
    <div className="filter-row">
      <label className="filter-search"><span className="sr-only">{t('Rechercher dans ma bibliothèque')}</span>
        <Icon name="search" />
        <input type="search" maxLength={200} value={criteria.query} placeholder={t('Rechercher')}
          onChange={event => onChange({ ...criteria, query: event.currentTarget.value })} />
      </label>
      <details ref={panel} className="filters-panel" open={open}>
        <summary ref={summary} className="icon-button" aria-label={label} data-count={active.length || undefined}
          onClick={event => { event.preventDefault(); setOpen(value => !value); }}>
          <Icon name="filter" />
          <span className="tip" aria-hidden="true">{t('Filtres')}</span>
        </summary>
        <div ref={popover} className="filters-popover" role="group" aria-label={t('Filtres')}>
          <div className="filters-head">
            <strong>{t('Filtres')}</strong>
            {active.length > 0 && <button type="button" className="secondary" onClick={clear}>{t('Tout effacer')}</button>}
            <IconButton icon="x" label={t('Fermer les filtres')} tip={t('Fermer')} onClick={close} />
          </div>
          <FilterChoices criteria={criteria} libraries={libraries} onChange={onChange} />
          <div className="filters-foot">
            <button type="button" className="secondary" onClick={() => { setOpen(false); onSave(); }}><Icon name="sparkles" />{t('Créer une playlist intelligente')}</button>
            <InfoTip topic={t('Playlist intelligente')}>{t('Une sélection qui se remplit toute seule selon des critères (favoris, type, source…) et se met à jour quand ta bibliothèque change.')}</InfoTip>
          </div>
        </div>
      </details>
    </div>
    {active.length > 0 && <ul className="active-filters" aria-label={t('Filtres actifs')}>
      {active.map(item => <li key={item.key}><button type="button" className="secondary" aria-label={t('Retirer le filtre : {name}', { name: item.label })}
        onClick={() => onChange({ ...criteria, [item.key]: undefined })}>{item.label}<Icon name="x" /></button></li>)}
    </ul>}
  </div>;
}

export function SmartPlaylistForm({ criteria, existing, libraries, onClose, onSaved }: {
  criteria: SelectionCriteria;
  existing?: SmartPlaylist;
  libraries: MediaLibrary[];
  onClose(): void;
  onSaved(): void;
}) {
  const [name, setName] = useState(existing?.name ?? '');
  const [filters, setFilters] = useState(criteria);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await saveSmartPlaylist(name, existing ? filters : criteria, existing);
      onSaved();
    } catch (issue) {
      setError(issue instanceof Error ? t(issue.message) : t('Impossible d’enregistrer cette playlist.'));
    } finally {
      setBusy(false);
    }
  }

  return <form className="smart-playlist-form" onSubmit={event => void save(event)}>
    <label>{t('Nom de la playlist intelligente')}
      <input type="text" maxLength={120} required value={name} onChange={event => setName(event.currentTarget.value)} />
    </label>
    {existing && <SelectionFields criteria={filters} onChange={setFilters} libraries={libraries} />}
    <div className="controls">
      <button type="submit" disabled={busy || !name.trim()}>{existing ? t('Enregistrer les critères') : t('Enregistrer la playlist intelligente')}</button>
      <button type="button" className="secondary" disabled={busy} onClick={onClose}>{t('Annuler')}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function SmartPlaylists({ data }: { data: LibraryIndex }) {
  const [editing, setEditing] = useState<SmartPlaylist>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function remove(item: SmartPlaylist) {
    if (!window.confirm(t('Supprimer la playlist intelligente « {name} » ?', { name: item.name }))) return;
    setError('');
    try {
      await deleteSmartPlaylist(item.id);
      setEditing(previous => previous?.id === item.id ? undefined : previous);
      setMessage(t('Playlist intelligente supprimée.'));
    } catch {
      setError(t('Impossible de supprimer cette playlist.'));
    }
  }
  return <div className="smart-playlists">
    <h3><Icon name="sparkles" /> {t('Playlists intelligentes')} <InfoTip topic={t('Playlist intelligente')}>{t('Une sélection qui se remplit toute seule selon des critères (favoris, type, source…) et se met à jour quand ta bibliothèque change.')}</InfoTip></h3>
    {data.smartPlaylists.length === 0 && <p>{t('Enregistre une recherche dans')} <a href="#/explorer">{t('Explorer')}</a> {t('pour créer ta première playlist intelligente.')}</p>}
    {data.smartPlaylists.length > 0 && <ul className="browse-grid">
      {data.smartPlaylists.map(item => {
        const count = filterMedia(data, item.criteria).length;
        return <li key={item.id} className="smart-playlist">
          <a className="browse-card" href={'#/selection?' + new URLSearchParams({ playlist: item.id })}>
            <strong>{item.name}</strong><small>{t('{count, plural, one {# média} other {# médias}}', { count: count })}</small>
          </a>
          <div className="controls">
            <IconButton icon="pencil" label={t('Modifier les critères de {name}', { name: item.name })} tip={t('Modifier')} onClick={() => setEditing(item)} />
            <IconButton icon="trash" className="danger" label={t('Supprimer la playlist intelligente {name}', { name: item.name })} tip={t('Supprimer')}
              onClick={() => void remove(item)} />
          </div>
        </li>;
      })}
    </ul>}
    {editing && <SmartPlaylistForm key={editing.id} existing={editing} criteria={editing.criteria} libraries={data.libraries}
      onClose={() => setEditing(undefined)} onSaved={() => {
        setEditing(undefined);
        setMessage(t('Critères enregistrés.'));
      }} />}
    {error && <p role="alert">{error}</p>}
    <p className="playlist-message" aria-live="polite">{message}</p>
  </div>;
}
