import { createPortal } from 'react-dom';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { liveQuery } from 'dexie';
import {
  DEFAULT_LIBRARY, duplicateLibrary, mediaLibraries, movePlaylist, playlistLibraryId,
  playlistSummaries, readLibraryForPublication, readPlaylist, saveLibrary, savePlaylist, setLibraryArchived, writeEditorDraft,
  type EditorDraft, type MediaLibrary, type PlaylistSummary,
} from '../../../packages/storage/src/playlists';
import { PublishPlaylist, type Publication } from './PublishPlaylist';
import { PublicationSetup } from './PublicationSetup';
import { Cover, MediaLibraries } from './MediaLibraries';
import { prepareLibraryCover } from './library-cover';
import { coverTypes } from '../../../packages/storage/src/library-identity';
import { downloadBlob } from './download';
import { sameBranding, type Branding, type LibraryColor } from '../../../packages/storage/src/library-identity';
import { BrandingFields } from './BrandingFields';
import { RowMenu } from './RowMenu';
import { Choices, ColorChoices } from './Choices';
import { IconButton } from './IconButton';
import type { Media } from '../../../packages/player/src/media';
import type { importM3u } from './m3u';
import { t } from './i18n';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { DeleteDialog, type DeleteTarget } from './DeleteCollection';

type Props = {
  entries: Media[];
  autoNext: boolean;
  initialDraft?: EditorDraft;
  studioSave?: HTMLDivElement | null;
  studioStep?: 1 | 2 | 3;
  requestedId?: string;
  autoPublish?: boolean;
  requestedLibraryId?: string;
  editAppearance?: boolean;
  onOpen(entries: Media[], autoNext: boolean): void;
};

function errorMessage(issue: unknown) {
  if (issue instanceof Error && (issue.name === 'QuotaExceededError' || issue.cause instanceof DOMException && issue.cause.name === 'QuotaExceededError')) {
    return t('Le stockage du navigateur est plein. Libère de la place et réessaie.');
  }
  if (issue instanceof Error && issue.name === 'Error') return t(issue.message);
  return t('Le navigateur n’a pas pu accéder au stockage des playlists.');
}

export function Playlists({ entries, autoNext, onOpen, initialDraft, studioSave, studioStep, requestedId, autoPublish, requestedLibraryId, editAppearance }: Props) {
  const [library, setLibrary] = useState<PlaylistSummary[]>([]);
  const [libraries, setLibraries] = useState<MediaLibrary[]>([]);
  const [filter, setFilter] = useState('all');
  const [name, setName] = useState(initialDraft?.name ?? '');
  const [active, setActive] = useState(initialDraft?.active);
  const [color, setColor] = useState<LibraryColor | ''>(initialDraft?.active?.color ?? '');
  const [cover, setCover] = useState<File | undefined>(initialDraft?.active?.cover);
  const [coverError, setCoverError] = useState('');
  const [branding, setBranding] = useState<Branding>(initialDraft?.active?.branding ?? {});
  const [preparingCover, setPreparingCover] = useState(false);
  const [savedQueue, setSavedQueue] = useState<{ entries: Media[]; autoNext: boolean }>();
  const [publication, setPublication] = useState<Publication>();
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [editorFeedback, setEditorFeedback] = useState(false);
  const [error, setError] = useState('');
  const [deleting, setDeleting] = useState<DeleteTarget>();
  const running = useRef(false);
  const draftExists = useRef(Boolean(initialDraft));
  const [draftResult, setDraftResult] = useState<{ snapshot: EditorDraft | undefined; state: 'saved' | 'error' }>();
  const [draftRetry, setDraftRetry] = useState(0);
  const [openedRequest, setOpenedRequest] = useState<string>();
  const importPicker = useRef<HTMLInputElement>(null);
  const importReview = useRef<HTMLDialogElement>(null);
  const [m3u, setM3u] = useState<Awaited<ReturnType<typeof importM3u>>>();
  const [m3uName, setM3uName] = useState('');
  const [feedUrl, setFeedUrl] = useState('');
  const [m3uDestination, setM3uDestination] = useState(DEFAULT_LIBRARY);

  useEffect(() => {
    let known = new Set<string>();
    const subscription = liveQuery(() => Promise.all([playlistSummaries(), mediaLibraries()])).subscribe({
      next: ([playlists, spaces]) => {
        setLibrary(playlists);
        setLibraries(spaces);
        // La playlist ouverte vient d'être supprimée (ici, dans Ma bibliothèque ou dans un autre onglet) :
        // sa file reste en place, à enregistrer comme une nouvelle playlist.
        const ids = new Set(playlists.map(playlist => playlist.id));
        const previous = known;
        setActive(current => current && previous.has(current.id) && !ids.has(current.id) ? undefined : current);
        known = ids;
      },
      error: () => setError(t('Le navigateur n’a pas pu charger les playlists enregistrées.')),
    });
    return () => subscription.unsubscribe();
  }, []);

  const archivedIds = new Set(libraries.filter(item => item.archived).map(item => item.id));
  const openLibraries = libraries.filter(item => !item.archived);
  const currentLibrary = openLibraries.find(item => item.id === filter);
  const selected = currentLibrary?.id ?? 'all';
  const destination = currentLibrary?.id ?? DEFAULT_LIBRARY;
  const openPlaylists = library.filter(playlist => !archivedIds.has(playlistLibraryId(playlist)));
  const visiblePlaylists = selected === 'all' ? openPlaylists
    : openPlaylists.filter(playlist => playlistLibraryId(playlist) === selected);
  const activeRecord = library.find(playlist => playlist.id === active?.id);
  const activeArchived = Boolean(activeRecord && archivedIds.has(playlistLibraryId(activeRecord)));

  const changed = (entries.length > 0 || active !== undefined || name.trim().length > 0) && (
    savedQueue?.entries !== entries || savedQueue.autoNext !== autoNext || active?.name !== name.trim() || (active?.color ?? '') !== color || active?.cover !== cover || !sameBranding(active?.branding, branding)
  );
  const snapshot = useMemo(() => changed ? { entries, autoNext, name, active } : undefined,
    [active, autoNext, changed, entries, name]);
  const draftState = draftResult && draftResult.snapshot === snapshot ? draftResult.state
    : snapshot ? 'pending' : undefined;
  const loadingPlaylist = Boolean(requestedId && requestedId !== openedRequest);

  useEffect(() => {
    if (!snapshot && !draftExists.current) return;
    let current = true;
    if (snapshot) draftExists.current = true;
    void writeEditorDraft(snapshot).then(() => {
      if (!current) return;
      if (!snapshot) draftExists.current = false;
      setDraftResult(snapshot ? { state: 'saved', snapshot } : undefined);
    }).catch(() => {
      if (current) setDraftResult({ state: 'error', snapshot });
    });
    return () => { current = false; };
  }, [draftRetry, snapshot]);

  async function run(action: () => Promise<void>, inEditor = false) {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setEditorFeedback(inEditor);
    setError('');
    setMessage('');
    try {
      await action();
      return true;
    } catch (issue) {
      setError(errorMessage(issue));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function pickCover(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setCoverError('');
    setPreparingCover(true);
    try {
      setCover(await prepareLibraryCover(file));
    } catch (issue) {
      setCoverError(issue instanceof Error ? t(issue.message) : t('La couverture ne peut pas être ouverte.'));
    } finally {
      setPreparingCover(false);
    }
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const button = (event.nativeEvent as SubmitEvent).submitter;
    const existing = button instanceof HTMLButtonElement && button.value === 'copy' ? undefined : active;
    void run(async () => {
      const result = await savePlaylist(name, entries, autoNext, existing, destination, { clearDraft: true, color: color || undefined, cover, branding });
      setName(result.name);
      setColor(result.color ?? '');
      setCover(result.cover);
      setBranding(result.branding ?? {});
      setActive(result);
      setPublication(undefined);
      setSavedQueue({ entries, autoNext });
      setMessage(t('Playlist enregistrée.'));
    }, true);
  }

  async function open(id: string) {
    if (changed && !window.confirm(t('Ouvrir cette playlist et remplacer la file actuelle ? Les modifications non enregistrées de la file seront perdues.'))) return;
    await run(async () => {
      const playlist = await readPlaylist(id);
      onOpen(playlist.entries, playlist.autoNext);
      setName(playlist.name);
      setColor(playlist.color ?? '');
      setCover(playlist.cover);
      setBranding(playlist.branding ?? {});
      setCoverError('');
      setPublication(undefined);
      setActive(playlist);
      setSavedQueue({ entries: playlist.entries, autoNext: playlist.autoNext });
      setMessage(t('Playlist « {name} » ouverte.', { name: playlist.name }));
    });
  }

  const openRequested = useEffectEvent(open);
  const publishRequested = useEffectEvent((id: string) => { if (autoPublish) publish(id); });
  useEffect(() => {
    if (!requestedId) {
      setOpenedRequest(undefined);
      return;
    }
    let current = true;
    void openRequested(requestedId).finally(() => {
      if (!current) return;
      setOpenedRequest(requestedId);
      publishRequested(requestedId);
    });
    return () => { current = false; };
  }, [requestedId]);

  // Depuis Partager : la médiathèque demandée est sélectionnée et amenée à l'écran.
  const libraryReady = requestedLibraryId !== undefined && libraries.some(item => item.id === requestedLibraryId && !item.archived);
  useEffect(() => {
    if (!libraryReady || !requestedLibraryId) return;
    setFilter(requestedLibraryId);
    requestAnimationFrame(() => document.getElementById('media-libraries-title')?.scrollIntoView({ block: 'start' }));
  }, [libraryReady, requestedLibraryId]);

  // « Couleur, logo et fond » : la partie à remplir arrive à l'écran une fois la playlist chargée.
  const showAppearance = Boolean(editAppearance && requestedId && !loadingPlaylist);
  useEffect(() => {
    if (showAppearance) requestAnimationFrame(() => document.querySelector('.playlist-appearance')?.scrollIntoView({ block: 'start' }));
  }, [showAppearance]);

  function importPlaylist(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    void run(async () => {
      if (/\.m3u8?$/i.test(file.name)) {
        const { importM3u } = await import('./m3u');
        const preview = await importM3u(file);
        setM3u(preview);
        setM3uName(preview.name);
        setM3uDestination(destination);
        importReview.current?.showModal();
        return;
      }
      if (/\.(?:rss|xml|atom)$/i.test(file.name)) {
        const { importFeed } = await import('./rss');
        const preview = await importFeed(file);
        setM3u(preview);
        setM3uName(preview.name);
        setM3uDestination(destination);
        importReview.current?.showModal();
        return;
      }
      const { importMof } = await import('../../../packages/sharing/src/mof');
      const imported = await importMof(file);
      await savePlaylist(imported.name, imported.entries, false, undefined, destination, { branding: imported.branding });
      setMessage(t('Playlist « {name} » importée dans Mes playlists.', { name: imported.name }));
    });
  }

  function importFeedLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const { fetchFeed } = await import('./rss');
      const preview = await fetchFeed(feedUrl);
      setM3u(preview);
      setM3uName(preview.name);
      setM3uDestination(destination);
      setFeedUrl('');
      importReview.current?.showModal();
    });
  }

  function saveImportedPlaylist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!m3u) return;
    void run(async () => {
      const imported = await savePlaylist(m3uName, m3u.entries, false, undefined, m3uDestination);
      setFilter(m3uDestination);
      setMessage(t('Playlist « {name} » importée dans Mes playlists.', { name: imported.name }));
      importReview.current?.close();
    });
  }

  function download(playlist: PlaylistSummary) {
    void run(async () => {
      const saved = await readPlaylist(playlist.id);
      const { exportMof } = await import('../../../packages/sharing/src/mof');
      const filename = saved.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 100);
      downloadBlob(exportMof(saved.name, saved.entries, saved.branding), (filename || 'playlist') + '.mof');
    });
  }

  function publishLibrary(id: string) {
    setPublication(undefined);
    void run(async () => {
      const current = await readLibraryForPublication(id);
      const { prepareLibraryPublication } = await import('../../../packages/sharing/src/mof');
      // Seules les playlists cochées sont publiées ; la médiathèque elle-même ne change pas.
      const chosen = current.playlists.filter(playlist => !leftOut.has(playlist.id));
      setPublication(prepareLibraryPublication(id, current.name, chosen, current.branding, current));
    });
  }

  function publish(id: string) {
    if (active?.id === id && changed) return;
    setPublication(undefined);
    void run(async () => {
      const playlist = await readPlaylist(id);
      const { preparePublication } = await import('../../../packages/sharing/src/mof');
      const draft = preparePublication(playlist.id, playlist.name, playlist.updatedAt, playlist.entries, playlist.branding);
      setPublication({ ...draft, name: playlist.name });
    });
  }

  const feedback = <>
    {error && <p role="alert">{error}</p>}
    <p aria-live="polite" className="playlist-message">{busy ? t('Opération en cours…') : message}</p>
  </>;

  const playlistForm = <>
      <form className="playlist-form" onSubmit={save} aria-label={t('Enregistrer une playlist')}>
        <div hidden={studioStep === 1 || studioStep === 3} className="studio-step-fields">
        <label>{t('Nom de la playlist')}<input value={name} onChange={event => setName(event.currentTarget.value)}
          maxLength={500} disabled={busy || loadingPlaylist} required /></label>
        <details className="playlist-appearance" open={showAppearance}>
          <summary><Icon name="sparkles" />{t('Apparence de la playlist')}</summary>
          <ColorChoices legend={t('Couleur de la playlist')} automatic value={color} disabled={busy || loadingPlaylist} onChange={setColor} />
          <label>{t('Couverture de la playlist')}<input type="file" accept={coverTypes.join(',')} disabled={busy || loadingPlaylist || preparingCover}
            aria-describedby="playlist-cover-hint" onChange={event => void pickCover(event)} /></label>
          <p id="playlist-cover-hint">{t('JPEG, PNG ou WebP, 8 Mo maximum. L’image est stockée dans ce navigateur.')}</p>
          {preparingCover && <p aria-live="polite">{t('Préparation de l’image…')}</p>}
          {coverError && <p role="alert">{coverError}</p>}
          {cover && <div className="library-preview"><Cover file={cover} /><IconButton icon="trash" disabled={busy}
            label={t('Retirer la couverture de la playlist')} tip={t('Retirer la couverture')} onClick={() => { setCover(undefined); setCoverError(''); }} /></div>}
          <BrandingFields value={branding} name={name} idPrefix="playlist" disabled={busy || loadingPlaylist} onChange={setBranding} />
        </details>
        </div>
        {!active && openLibraries.length > 1 && <p>{t('Enregistrement dans «')} {t(currentLibrary?.name ?? 'Général')} ».</p>}
        <div className="controls" hidden={studioStep === 1 || studioStep === 2}>
          {activeArchived && <p>{t('Cette playlist est dans une médiathèque archivée. Tu peux restaurer la médiathèque ou enregistrer une copie.')}</p>}
          <button type="submit" disabled={busy || loadingPlaylist || activeArchived || entries.length === 0 || !name.trim()}>
            <Icon name="check" />{active ? t('Mettre à jour la playlist') : t('Enregistrer la playlist')}
          </button>
          {active && <button type="submit" className="secondary" value="copy"
            disabled={busy || loadingPlaylist || entries.length === 0 || !name.trim()}>{t('Enregistrer une copie')}</button>}
          {studioStep === 3 && active && <a className="button-link" href={'#/partager?' + new URLSearchParams({ playlist: active.id })}><Icon name="share" /> {t('Partager')}</a>}
        </div>
      </form>
      {changed && <p className="draft-state" aria-live="polite">
        {active ? t('Modifications non enregistrées. Mets à jour la playlist avant de la republier.') : t('File non enregistrée.')}
      </p>}
      {draftState && <div className="draft-feedback" aria-live="polite">
        {draftState === 'pending' && <p>{t('Enregistrement du brouillon…')}</p>}
        {draftState === 'saved' && <p>{t('Brouillon enregistré dans ce navigateur.')}</p>}
        {draftState === 'error' && <>
          <p>{t('Le navigateur n’a pas pu enregistrer le brouillon. Garde cet onglet ouvert pour conserver tes changements.')}</p>
          <button type="button" className="secondary" onClick={() => setDraftRetry(value => value + 1)}>{t('Réessayer la sauvegarde')}</button>
        </>}
      </div>}
    {editorFeedback && feedback}
  </>;

  return (
    <section aria-labelledby="playlist-title">
      <div className="queue-heading">
        <h2 id="playlist-title">{t('Mes playlists')}</h2>
        <button type="button" className="secondary playlist-import" disabled={busy}
          onClick={() => importPicker.current?.click()}><Icon name="download" />{t('Importer une playlist')}</button>
        <input ref={importPicker} type="file" aria-label={t('Fichier de playlist')} accept=".mof,.m3u,.m3u8,.rss,.xml,.atom" hidden
          onChange={importPlaylist} />
        <details className="feed-import-toggle">
        <summary><Icon name="link" />{t('Flux RSS')}</summary>
        <form className="feed-import" onSubmit={importFeedLink}>
          <label>{t('Flux RSS ou Atom (lien)')}<input type="url" inputMode="url" placeholder="https://…" value={feedUrl}
            disabled={busy} onChange={event => setFeedUrl(event.currentTarget.value)} /></label>
          <button type="submit" className="secondary" disabled={busy || !feedUrl.trim()}><Icon name="plus" />{t('Importer le flux')}</button>
          <InfoTip topic={t('Flux RSS ou Atom')}>{t('Un flux RSS ou Atom liste les épisodes d’un podcast ou d’un site. Colle son adresse pour les importer comme playlist.')}</InfoTip>
        </form>
        </details>
        {openPlaylists.length > 0 && <PublicationSetup playlists={openPlaylists} libraries={openLibraries} />}
      </div>
      <dialog ref={importReview} className="workspace-backup" aria-labelledby="playlist-import-title"
        onClose={() => setM3u(undefined)} onCancel={event => { if (busy) event.preventDefault(); }}>
        <h3 id="playlist-import-title">{t('Aperçu de la playlist')}</h3>
        {m3u && <form className="playlist-form" onSubmit={saveImportedPlaylist}>
          <label>{t('Nom de la playlist importée')}<input value={m3uName} required maxLength={500} disabled={busy}
            onChange={event => setM3uName(event.currentTarget.value)} /></label>
          {openLibraries.length > 1 && <Choices legend={t('Médiathèque de destination')} value={m3uDestination} disabled={busy} onChange={setM3uDestination}
            options={openLibraries.map(item => ({ value: item.id, label: t(item.name) }))} />}
          <ol className="publication-sources" aria-label={t('Médias à importer')}>
            {m3u.entries.map(entry => <li key={entry.id}>{entry.title}</li>)}
          </ol>
          {m3u.ignored.length > 0 && <details>
            <summary>{t('{count, plural, one {# entrée ignorée} other {# entrées ignorées}}', { count: m3u.ignored.length })}</summary>
            <p>{t('Les chemins locaux, liens relatifs et adresses incompatibles sont ignorés.')}</p>
            <p>{t('Lignes concernées ·')} {m3u.ignored.join(', ')}</p>
          </details>}
          {error && <p role="alert">{error}</p>}
          <div className="backup-actions">
            <button type="submit" disabled={busy || !m3uName.trim()}>{t('Enregistrer la playlist importée')}</button>
            <button type="button" className="secondary" disabled={busy} onClick={() => importReview.current?.close()}>{t('Annuler')}</button>
          </div>
        </form>}
      </dialog>
      <MediaLibraries key={requestedLibraryId} editId={editAppearance ? requestedLibraryId : undefined} libraries={libraries} playlists={library} selected={selected} busy={busy}
        onSelect={id => { setFilter(id); if (publication && 'playlists' in publication) setPublication(undefined); }}
        onSave={(details, previous) => run(async () => {
          const record = await saveLibrary(details, previous);
          setFilter(record.id);
          setMessage(previous ? t('Médiathèque mise à jour.') : t('Médiathèque créée.'));
        })}
        onDuplicate={id => { void run(async () => {
          const copy = await duplicateLibrary(id);
          setFilter(copy.id);
          setPublication(undefined);
          setMessage(t('Médiathèque « {name} » créée.', { name: copy.name }));
        }); }}
        onArchive={(id, archived) => { void run(async () => {
          await setLibraryArchived(id, archived);
          setFilter(archived ? 'all' : id);
          setPublication(undefined);
          setMessage(archived ? t('Médiathèque archivée.') : t('Médiathèque restaurée.'));
        }); }}
        onDelete={item => setDeleting({ library: item, playlists: library.filter(playlist => playlistLibraryId(playlist) === item.id) })} />
      <DeleteDialog target={deleting} onClose={() => setDeleting(undefined)}
        onDeleted={text => { setError(''); setEditorFeedback(false); setMessage(text); }} />
      {currentLibrary && visiblePlaylists.length > 0 && <fieldset className="publication-options library-pick">
        <legend>{t('Playlists à publier')}</legend>
        {visiblePlaylists.map(playlist => <label className="checkbox" key={playlist.id}>
          <input type="checkbox" checked={!leftOut.has(playlist.id)} disabled={busy} onChange={event => {
            const checked = event.currentTarget.checked;
            setLeftOut(current => {
              const next = new Set(current);
              if (checked) next.delete(playlist.id); else next.add(playlist.id);
              return next;
            });
            setPublication(undefined);
          }} /><span>{playlist.name}</span>
        </label>)}
      </fieldset>}
      {currentLibrary && <div className="controls">
        {visiblePlaylists.length > 0 && <a className="button-link" href={'#/partager?' + new URLSearchParams({ mediatheque: currentLibrary.id })}>
          <Icon name="share" /> {t('Partager la médiathèque')}</a>}
        <button type="button" className="secondary" disabled={busy || !visiblePlaylists.some(playlist => !leftOut.has(playlist.id))}
          onClick={() => publishLibrary(currentLibrary.id)}>{t('Publier la médiathèque')}</button>
      </div>}
      {currentLibrary && visiblePlaylists.length === 0 && <p>{t('Cette médiathèque ne contient aucune playlist.')}</p>}
      {visiblePlaylists.length > 0 && <ul className="saved-playlists">
        {visiblePlaylists.map(playlist => (
          <li key={playlist.id}>
            <button type="button" className="secondary playlist-open" disabled={busy}
              aria-current={playlist.id === active?.id ? 'true' : undefined}
              onClick={() => open(playlist.id)}>
              <span>{playlist.name}</span><small>{t('{count, plural, one {# média} other {# médias}}', { count: playlist.count })}</small>
            </button>
            {!currentLibrary && openLibraries.length > 1 && <small className="playlist-place"><Icon name="library" />
              {t(openLibraries.find(item => item.id === playlistLibraryId(playlist))?.name ?? 'Général')}</small>}
            <IconButton icon="globe" tip={t('Publier')} disabled={busy || (active?.id === playlist.id && changed)}
              label={t('Publier la playlist {name}', { name: playlist.name })} onClick={() => publish(playlist.id)} />
            <RowMenu name={playlist.name} items={[
              { icon: 'download', tip: t('Exporter'), label: t('Exporter la playlist {name}', { name: playlist.name }), disabled: busy, onSelect: () => download(playlist) },
              ...openLibraries.filter(item => item.id !== playlistLibraryId(playlist)).map(item => ({
                icon: 'library' as const, tip: t('Déplacer vers « {name} »', { name: t(item.name) }),
                label: t('Déplacer {playlist} vers « {name} »', { playlist: playlist.name, name: t(item.name) }), disabled: busy,
                onSelect: () => { void run(async () => {
                  await movePlaylist(playlist.id, item.id);
                  setMessage(t('Playlist déplacée.'));
                }); },
              })),
              { icon: 'trash', tip: t('Supprimer'), danger: true, label: t('Supprimer la playlist {name}', { name: playlist.name }), disabled: busy, onSelect: () => setDeleting({ playlist }) },
            ]} />
          </li>
        ))}
      </ul>}
      {/* File vide et aucune playlist ouverte : rien à enregistrer, on n'affiche pas le formulaire. */}
      {studioSave ? createPortal(playlistForm, studioSave) : entries.length > 0 || active ? playlistForm : editorFeedback && feedback}
      {publication && ('playlists' in publication
        ? publication.id === 'public-library-' + currentLibrary?.id
        : openPlaylists.some(playlist => 'public-' + playlist.id === publication.id) && (!changed || publication.id !== 'public-' + active?.id)) && <PublishPlaylist key={publication.id + ':' + publication.revision}
        publication={publication} onClose={() => setPublication(undefined)} />}
      {!editorFeedback && feedback}
    </section>
  );
}
