import { ThumbPrompt } from './ThumbPrompt';
import { ShareLibrary } from './ShareLibrary';
import { shuffleHref } from './shuffle';
import { AiBadge, MediaMenu, type MenuContext } from './MediaMenu';
import { ExampleLibraries, ExampleRow } from './ExampleLibraries';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { liveQuery } from 'dexie';
import type { Media } from '../../../packages/player/src/media';
import { DEFAULT_LIBRARY, type LibraryDetails, readLibraryIndex, readPlaylist, saveLibrary } from '../../../packages/storage/src/playlists';
import { FollowedPlaylists, followedHref } from './FollowedPlaylists';
import { Cover, LibraryForm } from './MediaLibraries';
import { useInstallAvailability } from './pwa-install';
import { filterMedia, mediaType, searchText, sourceLabel, type SelectionCriteria } from '../../../packages/storage/src/media-selection';
import { FilterBar, SmartPlaylists, SmartPlaylistForm } from './SmartPlaylists';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { ViewToggle } from './QueueList';
import { MediaThumb, PlaylistCard } from './Thumb';
import { CopyLink } from './CopyLink';
import { CollectionMenu, DeleteDialog, type DeleteTarget } from './DeleteCollection';
import { planShare, type SharePlan } from '../../../packages/sharing/src/share-link';
import { downloadBlob } from './download';
import { t } from './i18n';

type LibraryIndex = Awaited<ReturnType<typeof readLibraryIndex>>;

function useLibraryIndex() {
  const [data, setData] = useState<LibraryIndex>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const subscription = liveQuery(readLibraryIndex).subscribe({
      next: result => { setData(result); setError(false); },
      error: () => setError(true),
    });
    return () => subscription.unsubscribe();
  }, []);
  return { data, error };
}

type View = 'grid' | 'list';
type Sort = 'default' | 'title';
const MEDIA_STEP = 24;
const PLAYLIST_STEP = 12;

function storedView(): View {
  try { return localStorage.getItem('mof-explore-view') === 'list' ? 'list' : 'grid'; } catch { return 'grid'; }
}

function playlistHref(id: string) {
  return '#/studio?' + new URLSearchParams({ playlist: id });
}

function shareHref(params: { playlist: string } | { mediatheque: string }) {
  return '#/partager?' + new URLSearchParams(params);
}

function PlaylistTile({ playlist, catalog, prefix, onDelete }: {
  playlist: LibraryIndex['playlists'][number]; catalog: Map<string, { media: Media }>; prefix?: string; onDelete(target: DeleteTarget): void;
}) {
  return <li className="media-tile">
    <PlaylistCard playlist={playlist} catalog={catalog} href={playlistHref(playlist.id)} prefix={prefix} />
    <CollectionMenu name={playlist.name} shareHref={shareHref({ playlist: playlist.id })}
      deleteLabel={t('Supprimer la playlist {name}', { name: playlist.name })} onDelete={() => onDelete({ playlist })} />
  </li>;
}

function Results({ data, onPlay, menu }: { data: LibraryIndex; onPlay(media: Media): void; menu?: MenuContext }) {
  const [criteria, setCriteria] = useState<SelectionCriteria>({ query: '' });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [deleting, setDeleting] = useState<DeleteTarget>();
  const [deleted, setDeleted] = useState('');
  const [view, setViewState] = useState<View>(storedView);
  const [sort, setSort] = useState<Sort>('default');
  const [mediaLimit, setMediaLimit] = useState(MEDIA_STEP);
  const [playlistLimit, setPlaylistLimit] = useState(PLAYLIST_STEP);
  const { query, libraryId, kind, shelf, progress } = criteria;
  // Les listes repartent du début seulement quand l'utilisateur change vraiment un filtre,
  // pas quand la bibliothèque se rafraîchit en arrière-plan.
  function changeCriteria(next: SelectionCriteria) {
    if (JSON.stringify(next) === JSON.stringify(criteria)) return;
    setCriteria(next);
    setMediaLimit(MEDIA_STEP);
    setPlaylistLimit(PLAYLIST_STEP);
  }
  function setView(next: View) {
    setViewState(next);
    try { localStorage.setItem('mof-explore-view', next); } catch { /* préférence facultative */ }
  }
  const term = searchText(query.trim());
  const filtering = Boolean(term || libraryId || kind || shelf || progress || criteria.excludeAi);
  const libraries = new Map(data.libraries.map(library => [library.id, t(library.name)]));
  const catalog = new Map(data.catalog.map(item => [item.key, item]));
  const scoped = data.playlists.filter(playlist => !libraryId || playlist.libraryId === libraryId);
  const playlists = shelf || progress ? [] : scoped.filter(playlist => {
    const matchesKind = !kind || playlist.entries.some(entry => {
      const item = catalog.get(entry.key);
      return item && mediaType(item.media) === kind;
    });
    return matchesKind && searchText([playlist.name, libraries.get(playlist.libraryId),
      ...playlist.entries.map(entry => entry.title)].join(' ')).includes(term);
  });
  const filtered = filterMedia(data, criteria);
  const media = sort === 'title'
    ? [...filtered].sort((a, b) => a.media.title.localeCompare(b.media.title)) : filtered;
  const sortedPlaylists = sort === 'title'
    ? [...playlists].sort((a, b) => a.name.localeCompare(b.name)) : playlists;

  return <>
    <div className="browse-head">
      <h2 id="explore-title">{t('Explorer')}</h2>
      <CreateLink />
      {media.length > 1 && <a className="icon-button shuffle-icon" href={shuffleHref(criteria, 'explorer')} aria-label={t('Tout lire en aléatoire')}>
        <Icon name="shuffle" /><span className="tip" aria-hidden="true">{t('Tout lire en aléatoire')}</span></a>}
      <IconButton icon="sortAz" label={t('Trier de A à Z')} tip={t('Trier de A à Z')} aria-pressed={sort === 'title'}
        onClick={() => setSort(sort === 'title' ? 'default' : 'title')} />
      <ViewToggle view={view} onView={setView} label={t('Affichage')} />
    </div>
    <FilterBar criteria={criteria} libraries={data.libraries} onChange={changeCriteria}
      onSave={() => { setSaving(true); setSaved(false); }} />
    {saved && <p><a href="#/bibliotheque">{t('Retrouver ma playlist intelligente')}</a></p>}
    {saving && <SmartPlaylistForm criteria={criteria} libraries={data.libraries}
      onClose={() => setSaving(false)} onSaved={() => {
        setSaving(false);
        setSaved(true);
      }} />}
    {!filtering && <ExampleRow />}
    <DeleteDialog target={deleting} onClose={() => setDeleting(undefined)} onDeleted={setDeleted} />
    <p className="playlist-message" aria-live="polite">{deleted}</p>
    {!playlists.length && !media.length && <p aria-live="polite">
      {filtering ? t('Aucun résultat pour cette recherche.') : t('Tes playlists et les médias de ton catalogue s’afficheront ici.')}
    </p>}
    {sortedPlaylists.length > 0 && <>
      <h3>{t('Playlists')}</h3>
      <ul className="browse-grid" data-view={view}>
        {sortedPlaylists.slice(0, playlistLimit).map(playlist => <PlaylistTile key={playlist.id} playlist={playlist} catalog={catalog}
          prefix={libraries.get(playlist.libraryId) + ' · '} onDelete={setDeleting} />)}
      </ul>
      {sortedPlaylists.length > playlistLimit && <button type="button" className="secondary show-more"
        onClick={() => setPlaylistLimit(limit => limit + PLAYLIST_STEP)}>{t('Afficher plus')}</button>}
    </>}
    {media.length > 0 && <>
      <h3>{t('Médias')}</h3>
      <ul className="browse-grid" data-view={view}>
        {media.slice(0, mediaLimit).map(item => <li key={item.key} className="media-tile">
          <button type="button" className="secondary browse-card media-card" disabled={item.media.source === 'local' && !item.media.file}
            onClick={() => onPlay(item.media)}>
            <MediaThumb media={item.media} seed={item.key} />
            <strong>{item.media.title}</strong>
            {item.media.source !== 'native' && item.media.source !== 'local'
              ? <small>{t(sourceLabel(item.media))}</small>
              : <small className="sr-only">{t(sourceLabel(item.media))}</small>}
            <AiBadge preferences={menu?.preferences} media={item.media} />
          </button>
          {menu && <MediaMenu media={item.media} {...menu} />}
        </li>)}
      </ul>
      {media.length > mediaLimit && <button type="button" className="secondary show-more"
        onClick={() => setMediaLimit(limit => limit + MEDIA_STEP)}>{t('Afficher plus')}</button>}
    </>}
  </>;
}

export function CreateLink() {
  return <a className="button create-playlist" href="#/?ajouter=1"><Icon name="plus" />{t('Créer ma playlist')}</a>;
}

export function Explore({ onPlay, menu }: { onPlay(media: Media): void; menu?: MenuContext }) {
  const { data, error } = useLibraryIndex();
  const installation = useInstallAvailability();
  const filled = !error && Boolean(data && (data.playlists.length || data.catalog.length));
  return <section className="browse" aria-labelledby="explore-title">
    {!filled && <div className="browse-head"><h2 id="explore-title">{t('Explorer')}</h2><CreateLink /></div>}
    {installation === 'available' && <a href="#/parametres">{t('Installer MyOpenFlux')}</a>}
    {error ? <p role="alert">{t('Impossible de charger la bibliothèque dans ce navigateur.')}</p>
      : data ? (data.playlists.length || data.catalog.length ? <><ThumbPrompt media={data.catalog.map(item => item.media)} /><Results data={data} onPlay={onPlay} menu={menu} /></> : <ExampleLibraries />)
      : <p aria-live="polite">{t('Chargement de la bibliothèque…')}</p>}
  </section>;
}

function isOutside({ target, currentTarget, clientX, clientY }: MouseEvent<HTMLDialogElement>) {
  const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
  return target === currentTarget && (clientX < left || clientX > right || clientY < top || clientY > bottom);
}

export function ShareHub({ initialId, initialLibraryId }: { initialId?: string; initialLibraryId?: string }) {
  const { data, error } = useLibraryIndex();
  const [sharing, setSharing] = useState<{ id: string; name: string; library?: boolean }>();
  const [opened, setOpened] = useState(false);
  // « Partager » depuis la page d'une playlist : la feuille s'ouvre directement sur elle.
  useEffect(() => {
    if (opened || !data || !(initialId || initialLibraryId)) return;
    const library = !initialId && data.libraries.find(item => item.id === initialLibraryId);
    if (library) setSharing({ id: library.id, name: t(library.name), library: true });
    const playlist = data.playlists.find(item => item.id === initialId);
    if (playlist) setSharing({ id: playlist.id, name: playlist.name });
    setOpened(true);
  }, [data, initialId, initialLibraryId, opened]);
  const [fileError, setFileError] = useState('');
  const [plan, setPlan] = useState<SharePlan>();
  const [linkError, setLinkError] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  // Le geste doit commencer et finir à côté : sélectionner le lien en débordant ne ferme pas la feuille.
  const pressedOutside = useRef(false);
  // Les fichiers locaux restent sur l'appareil : on prévient avant le partage.
  const sharedPlaylist = sharing && data?.playlists.find(item => item.id === sharing.id);
  const localMedia = new Set(data?.catalog.filter(item => item.media.source === 'local').map(item => item.key));
  const localCount = sharedPlaylist ? sharedPlaylist.entries.filter(entry => localMedia.has(entry.key)).length : 0;
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (sharing && !element.open) element.showModal();
    if (!sharing && element.open) element.close();
  }, [sharing]);

  // Les liens possibles sont prêts avant le clic, pour copier sans attendre.
  const playlistId = sharing && !sharing.library ? sharing.id : undefined;
  useEffect(() => {
    if (!playlistId) return;
    let current = true;
    setPlan(undefined);
    setLinkError('');
    void (async () => {
      const saved = await readPlaylist(playlistId);
      const { preparePublication } = await import('../../../packages/sharing/src/mof');
      const { blob } = preparePublication(saved.id, saved.name, saved.updatedAt, saved.entries, saved.branding);
      if (!blob) throw new Error('Rien à partager : cette playlist ne contient que des fichiers de ton appareil.');
      const prepared = await planShare('playlist', await blob.arrayBuffer(), location.href);
      if (!current) return;
      setPlan(prepared);
      if (!prepared.shortable && !prepared.light) setLinkError(t('Cette playlist est trop longue pour un lien. Utilise « Intégrer ou publier ».'));
    })().catch(issue => { if (current) setLinkError(issue instanceof Error ? t(issue.message) : t('Impossible de préparer le lien.')); });
    return () => { current = false; };
  }, [playlistId]);

  async function exportFile(target: { id: string; name: string }) {
    setFileError('');
    try {
      const saved = await readPlaylist(target.id);
      const { exportMof } = await import('../../../packages/sharing/src/mof');
      const filename = saved.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 100);
      // La feuille est modale : on la ferme avant de déclencher le téléchargement.
      dialog.current?.close();
      downloadBlob(exportMof(saved.name, saved.entries, saved.branding), (filename || 'playlist') + '.mof');
    } catch {
      setFileError(t('Impossible de préparer le fichier.'));
    }
  }

  return <section className="browse" aria-labelledby="share-title">
    <h2 id="share-title">{t('Partager')}</h2>
    {error ? <p role="alert">{t('Impossible de charger tes playlists dans ce navigateur.')}</p>
      : !data ? <p aria-live="polite">{t('Chargement de tes playlists…')}</p>
      : data.playlists.length ? <>
      <h3>{t('Médiathèques')}</h3>
      <ul className="browse-grid">
        {data.libraries.filter(library => data.playlists.some(playlist => playlist.libraryId === library.id)).map(library =>
          <li key={library.id} className="share-item">
            <a className="browse-card" data-library-color={library.color} href={'#/bibliotheque?' + new URLSearchParams({ mediatheque: library.id })}>
              {library.cover && <Cover file={library.cover} />}
              <strong>{t(library.name)}</strong>
              <small>{t('{count, plural, one {# playlist} other {# playlists}}', { count: data.playlists.filter(playlist => playlist.libraryId === library.id).length })}</small>
            </a>
            <IconButton icon="share" label={t('Partager la médiathèque {name}', { name: t(library.name) })} tip={t('Partager')}
              onClick={() => setSharing({ id: library.id, name: t(library.name), library: true })} />
          </li>)}
      </ul>
      <h3>{t('Playlists')}</h3>
      <ul className="browse-grid" data-view="grid">
        {data.playlists.map(playlist => <li key={playlist.id} className="share-item">
          <PlaylistCard playlist={playlist} catalog={new Map(data.catalog.map(item => [item.key, item]))}
            href={playlistHref(playlist.id)} />
          <IconButton icon="share" label={t('Partager la playlist {name}', { name: playlist.name })} tip={t('Partager')}
              onClick={() => setSharing({ id: playlist.id, name: playlist.name })} />
        </li>)}
      </ul></> : <p>{t('Tu n’as pas encore de playlist.')} <a href="#/">{t('Crées-en une')}</a> {t('pour pouvoir la partager.')}</p>}
    <dialog ref={dialog} className="share-sheet" aria-labelledby="share-sheet-title" onClose={() => { setSharing(undefined); }}
      onMouseDown={event => { pressedOutside.current = isOutside(event); }} // Safari omet `pointerdown` après un lien glissé
      onClick={event => { if (pressedOutside.current && isOutside(event)) event.currentTarget.close(); }}>
      {sharing && <div className="share-head">
        <IconButton icon="x" label={t('Fermer')} tip={t('Fermer')} onClick={() => dialog.current?.close()} />
        <h3 id="share-sheet-title">{t('Partager « {name} »', { name: sharing.name })}</h3>
      </div>}
      {sharing?.library && <ShareLibrary id={sharing.id} customizable={sharing.id !== DEFAULT_LIBRARY} onClose={() => dialog.current?.close()} />}
      {sharing && !sharing.library && <>
        <CopyLink kind="playlist" name={sharing.name} plan={plan} />
        {linkError && <p role="alert">{linkError}</p>}
        {localCount > 0 && <p className="share-warning"><Icon name="info" />
          {t('{count, plural, one {# fichier de ton appareil ne sera pas partagé.} other {# fichiers de ton appareil ne seront pas partagés.}}', { count: localCount })}
          {' '}{t('Pour les partager, dépose-les sur Google Drive ou Dropbox et ajoute leur lien à la playlist.')}</p>}
        <div className="share-more">
          <a className="button-link" href={playlistHref(sharing.id) + '&apparence=1'}>
            <Icon name="sparkles" /> {t('Couleur, logo et fond')}
          </a>
          <button type="button" className="secondary" onClick={() => { void exportFile(sharing); }}>
            <Icon name="download" /> {t('Télécharger le fichier')}
          </button>
          <a className="button-link" href={playlistHref(sharing.id) + '&partager=1'}>
            <Icon name="globe" /> {t('Intégrer ou publier')}
          </a>
        </div>
        {fileError && <p role="alert">{fileError}</p>}
      </>}
    </dialog>
  </section>;
}

export type LibraryShelf = 'favorites' | 'later' | 'history';

export function LibraryOverview({ favorites, waiting, history, shelf, selectedId }: {
  favorites: number; waiting: number; history: number; shelf?: LibraryShelf; selectedId?: string;
}) {
  const { data, error } = useLibraryIndex();
  const [selected, setSelected] = useState(selectedId);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState('');
  const [deleting, setDeleting] = useState<DeleteTarget>();
  const [deleted, setDeleted] = useState('');
  async function createLibrary(details: LibraryDetails) {
    setBusy(true);
    setCreateError('');
    try {
      setSelected((await saveLibrary(details)).id);
      return true;
    } catch (issue) {
      setCreateError(issue instanceof Error ? t(issue.message) : t('Impossible d’enregistrer cette médiathèque.'));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const current = data?.libraries.find(library => library.id === selected);
  const playlists = data?.playlists.filter(playlist => playlist.libraryId === current?.id) ?? [];
  const counts = new Map<string, number>();
  for (const playlist of data?.playlists ?? []) counts.set(playlist.libraryId, (counts.get(playlist.libraryId) ?? 0) + 1);

  return <section className="browse" aria-labelledby="library-title">
    <div className="queue-heading">
      <h2 id="library-title">{t('Ma bibliothèque')}</h2>
      {shelf !== 'history' && <a className="button shuffle-all" href={shuffleHref({ query: '', shelf: shelf === 'favorites' || shelf === 'later' ? shelf : undefined }, 'library')}>
        <Icon name="shuffle" />{shelf === 'favorites' ? t('Favoris en aléatoire') : shelf === 'later' ? t('« Plus tard » en aléatoire') : t('Tout lire en aléatoire')}</a>}
      <a href="#/">{t('Créer une playlist')}</a>
    </div>
    <div className="browse-shortcuts">
      <a href="#/bibliotheque?section=favoris" aria-current={shelf === 'favorites' ? 'page' : undefined}><Icon name="star" />{t('Favoris')} <span>{favorites}</span></a>
      <a href="#/bibliotheque?section=plus-tard" aria-current={shelf === 'later' ? 'page' : undefined}><Icon name="clock" />{t('Regarder plus tard')} <span>{waiting}</span></a>
      <a href="#/bibliotheque?section=historique" aria-current={shelf === 'history' ? 'page' : undefined}><Icon name="history" />{t('Historique')} <span>{history}</span></a>
      {shelf && <a href="#/bibliotheque">{t('Toutes mes collections')}</a>}
    </div>
    {!shelf && (error ? <p role="alert">{t('Impossible de charger les collections dans ce navigateur.')}</p>
      : data ? <>
        <DeleteDialog target={deleting} onClose={() => setDeleting(undefined)} onDeleted={setDeleted} />
        <h3>{t('Mes médiathèques')}</h3>
        <p className="hint">{t('Une médiathèque regroupe tes playlists par thème.')}</p>
        {creating && <LibraryForm busy={busy} onSave={createLibrary} onClose={() => { setCreating(false); setCreateError(''); }} />}
        {createError && <p role="alert">{createError}</p>}
        <p className="playlist-message" aria-live="polite">{deleted}</p>
        <ul className="browse-grid">
          <li><button type="button" className="secondary browse-card new-library" aria-expanded={creating}
            onClick={() => { setCreateError(''); setCreating(value => !value); }}><Icon name="plus" /><strong>{t('Nouvelle médiathèque')}</strong></button></li>
          {data.libraries.map(library => {
            const count = counts.get(library.id) ?? 0;
            return <li key={library.id} className="media-tile library-tile">
              <button type="button" className="secondary browse-card" data-library-color={library.color}
                aria-pressed={library.id === selected} onClick={() => setSelected(library.id)}>
                {library.cover && <Cover file={library.cover} />}
                <strong>{t(library.name)}</strong><small>{t('{count, plural, one {# playlist} other {# playlists}}', { count: count })}</small>
              </button>
              {library.id !== DEFAULT_LIBRARY && <CollectionMenu name={library.name}
                shareHref={count > 0 ? shareHref({ mediatheque: library.id }) : undefined}
                deleteLabel={t('Supprimer la médiathèque {name}', { name: library.name })}
                onDelete={() => setDeleting({ library, playlists: data.playlists.filter(playlist => playlist.libraryId === library.id) })} />}
            </li>;
          })}
        </ul>
        {!creating && current && <div className="library-context">
          <h3>{t(current.name)}</h3>
          {current.description && <p>{current.description}</p>}
          {current.credit && <small>{current.credit}</small>}
          {playlists.length > 0 && <p><a className="button-link" href={'#/partager?' + new URLSearchParams({ mediatheque: current.id })}>
            <Icon name="share" /> {t('Partager la médiathèque')}</a></p>}
          {playlists.length ? <ul className="browse-grid" data-view="grid">
            {playlists.map(playlist => <PlaylistTile key={playlist.id} playlist={playlist}
              catalog={new Map(data.catalog.map(item => [item.key, item]))} onDelete={setDeleting} />)}
          </ul> : <p>{t('Cette médiathèque est vide.')} <a href={'#/studio?' + new URLSearchParams({ mediatheque: current.id })}>{t('Y ranger des playlists')}</a></p>}
        </div>}
        <SmartPlaylists data={data} />
        {data.follows.some(item => item.kind === 'library') && <>
          <h3>{t('Médiathèques suivies')}</h3>
          <ul className="browse-grid">{data.follows.filter(item => item.kind === 'library').map(item =>
            <li key={item.key}><a className="browse-card" href={followedHref(item)}><strong>{item.name}</strong>
              <small>{t('{count, plural, one {# playlist} other {# playlists}}', { count: item.count })}</small></a></li>)}</ul>
        </>}
        <FollowedPlaylists playlistsOnly />
      </> : <p aria-live="polite">{t('Chargement des collections…')}</p>)}
  </section>;
}

export function demoMedia(): Media[] {
  return [
    { id: 'demo-audio', source: 'native', kind: 'audio', title: t('Signal audio de démonstration'),
      url: new URL('./examples/signal.wav', document.baseURI).href },
    { id: 'demo-video', source: 'native', kind: 'video', title: t('Visualisation du signal'),
      url: new URL('./examples/flux.mp4', document.baseURI).href },
  ];
}
