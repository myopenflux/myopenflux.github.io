import { useId, useState, type FormEvent } from 'react';
import { deleteSmartPlaylist, saveSmartPlaylist, type MediaLibrary, type readLibraryIndex } from '../../../packages/storage/src/playlists';
import { filterMedia, type SelectionCriteria, type SmartPlaylist } from '../../../packages/storage/src/media-selection';
import { t } from './i18n';
import { InfoTip } from './InfoTip';
import { Icon } from './Icon';

type LibraryIndex = Awaited<ReturnType<typeof readLibraryIndex>>;

// Filtres en pastilles (comme les « chips » de YouTube et Spotify) : un choix visible d'un coup d'œil.
function Chips({ legend, value, options, onChange }: {
  legend: string; value: string; options: [string, string][]; onChange(value: string): void;
}) {
  const name = useId();
  return <fieldset className="chips">
    <legend>{legend}</legend>
    {options.map(([option, label]) => <label key={option} className="chip">
      <input type="radio" name={name} checked={value === option} onChange={() => onChange(option)} />{label}
    </label>)}
  </fieldset>;
}

export function SelectionFields({ criteria, libraries, onChange, collapsible = false }: {
  criteria: SelectionCriteria;
  libraries: MediaLibrary[];
  onChange(criteria: SelectionCriteria): void;
  collapsible?: boolean;
}) {
  const knownLibrary = libraries.some(library => library.id === criteria.libraryId);
  // Sur petit écran, la recherche reste visible et les autres filtres se replient pour laisser la place aux résultats.
  const [open, setOpen] = useState(() => !collapsible || window.matchMedia('(min-width: 64rem)').matches);
  const active = [criteria.libraryId, criteria.kind, criteria.shelf, criteria.progress, criteria.excludeAi].filter(Boolean).length;
  const fields = <>
    <label>{t('Médiathèque')}<select value={criteria.libraryId ?? ''} onChange={event =>
      onChange({ ...criteria, libraryId: event.currentTarget.value || undefined })}>
      <option value="">{t('Toutes')}</option>
      {criteria.libraryId && !knownLibrary && <option value={criteria.libraryId}>{t('Médiathèque indisponible')}</option>}
      {libraries.map(library => <option value={library.id} key={library.id}>{t(library.name)}</option>)}
    </select></label>
    <Chips legend={t('Type de média')} value={criteria.kind ?? ''} onChange={kind =>
      onChange({ ...criteria, kind: kind === 'audio' || kind === 'video' ? kind : undefined })}
      options={[['', t('Audio et vidéo')], ['audio', t('Audio')], ['video', t('Vidéo')]]} />
    <Chips legend={t('Sélection')} value={criteria.shelf ?? ''} onChange={shelf =>
      onChange({ ...criteria, shelf: shelf === 'favorites' || shelf === 'later' || shelf === 'liked' ? shelf : undefined })}
      options={[['', t('Tous les médias')], ['favorites', t('Favoris')], ['later', t('Regarder plus tard')], ['liked', t('Votes positifs')]]} />
    <label className="chip chip-toggle"><input type="checkbox" checked={Boolean(criteria.excludeAi)}
      onChange={event => onChange({ ...criteria, excludeAi: event.currentTarget.checked || undefined })} />{t('Sans médias IA')}</label>
    <label>{t('État de lecture')}<select value={criteria.progress ?? ''} onChange={event => {
      const progress = event.currentTarget.value;
      onChange({ ...criteria, progress: progress === 'unfinished' || progress === 'unseen' || progress === 'completed' ? progress : undefined });
    }}>
      <option value="">{t('Tous les états')}</option>
      <option value="unfinished">{t('À terminer')}</option><option value="unseen">{t('Non vus ou non écoutés')}</option><option value="completed">{t('Terminés')}</option>
    </select></label>
  </>;
  return <div className="fields browse-filters">
    <label>{t('Rechercher dans ma bibliothèque')}
      <input type="search" maxLength={200} value={criteria.query}
        onChange={event => onChange({ ...criteria, query: event.currentTarget.value })} />
    </label>
    {collapsible
      ? <details className="filters-panel" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
          <summary>{active ? t('Filtres ({count})', { count: active }) : t('Filtres')}</summary>
          <div className="fields">{fields}</div>
        </details>
      : fields}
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
            <button type="button" className="secondary" aria-label={t('Modifier les critères de {name}', { name: item.name })}
              onClick={() => setEditing(item)}>{t('Modifier')}</button>
            <button type="button" className="secondary" aria-label={t('Supprimer la playlist intelligente {name}', { name: item.name })}
              onClick={() => void remove(item)}>{t('Supprimer')}</button>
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
