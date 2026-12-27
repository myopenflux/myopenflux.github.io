import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type WheelEvent as ReactWheelEvent } from 'react';
import { Brand } from './Brand';
import { createPlayer } from '../../../packages/player/src/controller';
import { mediaBookmarkKey, parseLocalFile, type Media } from '../../../packages/player/src/media';
import '../../../packages/design/design/tokens.css';
import './style.css';
import './player.css';
import './film.css';
import { registerOffline } from './offline';
import { Playlists } from './Playlists';
import { MediaCatalog } from './MediaCatalog';
import { QueueStudio, type StudioStep } from './QueueStudio';
import { PlaybackPanel } from './PlaybackPanel';
import { usePlaybackModes } from './PlaybackModes';
import { QueueItem, useQueueView, ViewToggle } from './QueueList';
import { ThumbPrompt, ThumbRecall } from './ThumbPrompt';
import { useSingleActivePlayer } from './tab-coordination';
import { PlaybackHistory, usePlaybackHistory } from './PlaybackHistory';
import { EmbedBuilder } from './EmbedBuilder';
import { useWatchLater, SavedMediaShelf } from './WatchLater';
import { PlaylistHero } from './PlaylistHero';
import { GestureRow } from './GestureRow';
import { MediaMenu, PlaylistPicker, type MenuContext } from './MediaMenu';
import { Tour } from './Tour';
import { Welcome } from './Welcome';
import { PersonalVote, useMediaPreferences } from './MediaPreferences';
import { AddZone } from './AddZone';
import { Icon } from './Icon';
import { exampleAudio, exampleEntries, exampleName, findExampleLibrary, findExamplePlaylist } from './example-libraries';
import { ExamplePage, ExamplePlaylistHero } from './ExampleLibraries';
import { AudioLook } from './Thumb';
import { Explore, LibraryOverview, ShareHub, demoMedia, type LibraryShelf } from './BrowseMedia';
import { PublicLibrary } from './PublicLibrary';
import { BrandingLayer } from './BrandingLayer';
import type { Branding } from '../../../packages/storage/src/library-identity';
import { WorkspaceBackup } from './WorkspaceBackup';
import { WorkspaceSettings } from './WorkspaceSettings';
import { getWorkspaceSettings, useWorkspaceSettings } from './workspace-settings';
import { mobileDockQuery, WorkspaceDock } from './WorkspaceDock';
import { FollowButton } from './FollowedPlaylists';
import { filterMedia, type SelectionCriteria } from '../../../packages/storage/src/media-selection';
import { createHistoryRecorder, readEditorDraft, readLibraryIndex, registerCatalogMedia, removePlaybackRecord, updateFollowMetadata, type EditorDraft, type FollowTarget } from '../../../packages/storage/src/playlists';
import { t, useLocale } from './i18n';
import { thumbCategory } from './Thumb';
import { UpNext } from './UpNext';
import { IconButton } from './IconButton';
import { useRowDrag } from './row-drag';
import { UndoNotice, useUndoableRemoval } from './UndoRemoval';
import { LinkCheck } from './LinkCheck';
import { readIncomingLink, type IncomingLink } from './incoming-link';

type WorkspaceView = 'studio' | 'explorer' | 'library' | 'share' | 'settings';
type WorkspaceRoute = { view: WorkspaceView; shelf?: LibraryShelf; libraryId?: string; requestedId?: string; autoPublish?: boolean; appearance?: boolean; panel?: "backup"; create?: boolean; incoming?: IncomingLink };
type ReadOnlySelection = { title: string; entries: Media[]; origin: "explorer" | "library"; example?: ReturnType<typeof findExamplePlaylist> };
type RestoredWorkspace = (draft: EditorDraft | undefined, mode: 'merge' | 'replace') => void;

function App({ sharedSource, expectedId, initialDraft, onRestore, restoreResult, route, selection }: {
  sharedSource?: string; expectedId?: string; initialDraft?: EditorDraft;
  onRestore?: RestoredWorkspace; restoreResult?: string; route?: WorkspaceRoute; selection?: ReadOnlySelection;
}) {
  const host = useRef<HTMLDivElement>(null);
  const reader = useRef<HTMLElement>(null);
  const localPicker = useRef<HTMLInputElement>(null);
  const attachmentId = useRef<string | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [resumeError, setResumeError] = useState('');
  const [skipped, setSkipped] = useState<Media>();
  const settings = useWorkspaceSettings();
  const tracking = selection?.origin !== 'explorer';
  const historyFailed = useCallback(() => setHistoryError(t('L’historique de lecture est indisponible dans ce navigateur.')), []);
  const resumeFailed = () => setResumeError(t('La source ne permet pas de reprendre à cette position.'));
  const history = usePlaybackHistory(tracking, historyFailed);
  const [player] = useState(() => {
    const record = createHistoryRecorder(historyFailed);
    return createPlayer(
      () => host.current!, selection ? { entries: selection.entries, autoNext: true } : initialDraft,
      {
        autoSkip: settings.autoSkip, onResumeUnavailable: resumeFailed, onSkip: setSkipped,
        onProgress: tracking ? (...args) => { if (getWorkspaceSettings().recordHistory) record(...args); } : undefined,
      },
    );
  });
  useEffect(() => { player.setAutoSkip(settings.autoSkip); }, [player, settings.autoSkip]);
  const queue = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const modes = usePlaybackModes(player, queue);
  const [queueView, setQueueView] = useQueueView();
  const pausedByOtherTab = useSingleActivePlayer(player, queue.state === 'playing');
  const [error, setError] = useState('');
  const [organizing, setOrganizing] = useState(Boolean(initialDraft?.entries.length) && !restoreResult); // après une restauration : on affiche la bibliothèque et le résultat, pas le parcours de création
  const [studioStep, setStudioStep] = useState<StudioStep>(1);
  const [studioSave, setStudioSave] = useState<HTMLDivElement | null>(null);
  const watchLater = useWatchLater();
  const preferences = useMediaPreferences();
  const [pickerMedia, setPickerMedia] = useState<Media>();
  const [notice, setNotice] = useState('');
  const [incoming, setIncoming] = useState<IncomingLink>();
  const [shared, setShared] = useState<FollowTarget>();
  const [sharedBranding, setSharedBranding] = useState<Branding>();
  const [fetchError, setFetchError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const isShared = Boolean(selection) || sharedSource !== undefined;
  const view = route?.view ?? 'studio';
  // Mode découverte (comme TikTok ou YouTube Shorts) : plein écran, un geste vertical pour passer au suivant.
  const [discover, setDiscover] = useState(false);
  const inStudio = !isShared && view === 'studio';
  const studioOpen = inStudio && organizing;
  // Rien à lire : on n'affiche pas un lecteur vide, la zone d'ajout prend la place.
  const readerHidden = queue.entries.length === 0 && (view !== 'studio' || inStudio);
  // Explorer montre d'abord les médias : le lecteur y tient dans la barre du bas, son titre le rouvre en grand.
  // Une vidéo lancée se regarde dans la fenêtre flottante. Le lecteur reste monté : la lecture continue.
  const [readerOpened, setReaderOpened] = useState(false);
  useEffect(() => { setReaderOpened(false); }, [view]);
  // Un lecteur Drive ou PeerTube ouvert reste visible : réduit, il jouerait sans qu'on puisse l'arrêter.
  const [embedded, setEmbedded] = useState<string>();
  const embedOpen = embedded !== undefined && embedded === queue.entries[queue.index]?.id;
  const docked = !isShared && view === 'explorer' && !readerOpened && !embedOpen && !discover && !readerHidden;
  const started = queue.confirmed || queue.requestPlay || queue.state === 'playing' || queue.state === 'buffering' || queue.state === 'blocked-autoplay';
  const dockState = useRef({ docked, started });
  const addZone = (title: string) => <AddZone title={title} onFiles={addFiles} onChoose={() => chooseFile()} onAdd={addMedia} incoming={incoming} error={error} />;
  const pageTitle = selection?.title ?? (isShared ? shared?.name ?? t('Playlist partagée')
    : view === 'explorer' ? t('Explorer') : view === 'library' ? t('Ma bibliothèque') : view === 'share' ? t('Partager') : view === 'settings' ? t('Paramètres') : t('Créer'));
  useEffect(() => { document.title = `${pageTitle} · MyOpenFlux`; }, [pageTitle]);

  const shelf = route?.shelf;
  const panel = route?.panel;
  useEffect(() => { if (panel === 'backup') setOrganizing(false); }, [panel]);
  // Bouton « Ajouter » de la navigation : ouvre la création à l'étape 1, puis rend l'adresse propre
  // pour qu'un nouveau clic sur ce bouton soit de nouveau entendu.
  const createRequested = route?.create;
  useEffect(() => {
    if (!createRequested) return;
    setIncoming(route?.incoming);
    setOrganizing(true);
    setStudioStep(1);
    window.history.replaceState(window.history.state, '', '#/');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    requestAnimationFrame(() => document.getElementById('queue-title')?.scrollIntoView({ block: 'start' }));
  }, [createRequested]);
  // « Couleur, logo et fond » depuis Partager : ouvre la playlist directement à l'étape de son apparence.
  const editAppearance = Boolean(route?.appearance && route.requestedId);
  useEffect(() => {
    if (!editAppearance) return;
    setOrganizing(true);
    setStudioStep(2);
  }, [editAppearance]);
  useEffect(() => {
    if (panel === 'backup') {
      if (studioOpen) return; // la section de sauvegarde est masquée pendant la création : on attend la fermeture
      const target = document.getElementById('workspace-backup');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'start' });
    } else if (window.matchMedia(mobileDockQuery).matches) {
      window.scrollTo({ top: 0 });
    }
  }, [view, shelf, panel, studioOpen]);

  useEffect(() => {
    if (sharedSource === undefined) return;
    if (!sharedSource) {
      setFetchError(t('Il manque l’adresse de la playlist publique dans ce lien.'));
      return;
    }
    const controller = new AbortController();
    setFetchError('');
    void import('../../../packages/sharing/src/public-reader').then(({ fetchPublicPlaylist }) =>
      fetchPublicPlaylist(sharedSource, controller.signal),
    ).then(playlist => {
      if (controller.signal.aborted) return;
      if (expectedId !== undefined && expectedId !== playlist.id) {
        throw new Error(t('Cette adresse pointe désormais vers une autre playlist. Le suivi existant est conservé.'));
      }
      const target = {
        source: new URL(sharedSource).href, remoteId: playlist.id,
        name: playlist.name, count: playlist.entries.length, revision: playlist.revision,
      };
      setShared(target);
      setSharedBranding(playlist.branding);
      void updateFollowMetadata(target).catch(() => undefined);
      player.replaceQueue(playlist.entries, true, false);
    }).catch(issue => {
      if (!controller.signal.aborted) setFetchError(issue instanceof Error ? t(issue.message) : t('La playlist est indisponible.'));
    });
    return () => controller.abort();
  }, [sharedSource, expectedId, attempt, player]);

  useEffect(() => () => { player.dispatch({ type: 'stop' }); }, [player]);
  const current = queue.entries[queue.index];
  // La lueur de fond reprend la couleur de la source du média lu (même code couleur que les vignettes).
  // Lecteur flottant : quand la vidéo sort de l'écran, elle se détache en petite fenêtre (même iframe : la lecture continue).
  const [floating, setFloating] = useState(false);
  const dismissed = useRef(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const floatTools = useRef<HTMLDivElement>(null);
  const placeFloating = useRef<() => void>(() => undefined);
  const applyFloating = useRef<() => void>(() => undefined);
  // Pendant la création, la fenêtre flottante cacherait les étapes ou la liste : la barre de lecture du bas suffit.
  const creating = useRef(false);
  // Un média illisible n'a rien à montrer : sa fenêtre cacherait seulement les boutons de la file.
  const failed = useRef(false);
  useEffect(() => {
    const element = host.current;
    if (!element || !('IntersectionObserver' in window)) return;
    let visible = true;
    // Place le bouton de fermeture dans l'angle de la fenêtre flottante (position lue après la mise en page).
    function placeClose() {
      const frame = host.current?.querySelector('iframe, video');
      const button = closeButton.current;
      if (!frame || !button) return;
      const box = frame.getBoundingClientRect();
      button.style.setProperty('--close-top', `${Math.max(0, box.top) + 6}px`);
      button.style.setProperty('--close-left', `${box.right - 6 - 32}px`);
      floatTools.current?.style.setProperty('--close-top', `${Math.max(0, box.top) + 6}px`);
      floatTools.current?.style.setProperty('--close-left', `${box.left + 6}px`);
    }
    placeFloating.current = placeClose;
    function apply() {
      const el = host.current;
      if (!el) return;
      const dock = dockState.current;
      const shown = visible && !dock.docked;
      if (shown) dismissed.current = false;
      const shouldFloat = !shown && (!dock.docked || dock.started) && !dismissed.current && !creating.current && !failed.current && Boolean(el.querySelector('iframe, video'));
      if (shouldFloat && !el.hasAttribute('data-floating')) {
        // La place du lecteur est conservée pour éviter un saut de page.
        el.style.minHeight = el.getBoundingClientRect().height + 'px';
        el.setAttribute('data-floating', '');
      } else if (!shouldFloat && el.hasAttribute('data-floating')) {
        el.removeAttribute('data-floating');
        el.style.minHeight = '';
      }
      setFloating(shouldFloat);
      if (shouldFloat) requestAnimationFrame(placeClose);
    }
    const intersections = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; apply(); });
    intersections.observe(element);
    const changes = new MutationObserver(apply);
    changes.observe(element, { childList: true });
    applyFloating.current = apply;
    window.addEventListener('resize', placeClose);
    return () => {
      intersections.disconnect(); changes.disconnect(); window.removeEventListener('resize', placeClose);
      element.removeAttribute('data-floating'); element.style.minHeight = '';
    };
  }, [isShared]);
  function openReader() {
    flushSync(() => setReaderOpened(true));
    reader.current?.focus({ preventScroll: true });
    reader.current?.scrollIntoView({ block: 'start' });
  }
  function playFromExplorer(media: Media) {
    dismissed.current = false;
    player.playSaved(media);
    // Drive et PeerTube se commandent dans leur propre lecteur, sans fenêtre flottante : on l'ouvre en grand.
    if (media.source === 'drive' || media.source === 'social' && media.provider === 'peertube') openReader();
  }
  function closeFloating() { dismissed.current = true; applyFloating.current(); }
  // Fenêtre flottante déplaçable (poignée, ou flèches du clavier) et agrandissable.
  function moveFloating(x: number, y: number) {
    const el = host.current;
    const frame = el?.querySelector<HTMLElement>('iframe, video');
    if (!el || !frame) return;
    const box = frame.getBoundingClientRect();
    const left = Math.min(Math.max(0, x), window.innerWidth - box.width);
    const top = Math.min(Math.max(0, y), window.innerHeight - box.height);
    el.style.setProperty('--float-left', left + 'px');
    el.style.setProperty('--float-top', top + 'px');
    el.setAttribute('data-moved', '');
    requestAnimationFrame(placeFloating.current);
  }
  function startDrag(event: ReactPointerEvent<HTMLButtonElement>) {
    const frame = host.current?.querySelector<HTMLElement>('iframe, video');
    if (!frame) return;
    const box = frame.getBoundingClientRect();
    const offsetX = event.clientX - box.left, offsetY = event.clientY - box.top;
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const onMove = (move: PointerEvent) => moveFloating(move.clientX - offsetX, move.clientY - offsetY);
    const onUp = () => { handle.removeEventListener('pointermove', onMove); handle.removeEventListener('pointerup', onUp); };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
  }
  function nudgeFloating(event: ReactKeyboardEvent<HTMLButtonElement>) {
    const steps: Record<string, [number, number]> = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] };
    const step = steps[event.key];
    const frame = host.current?.querySelector<HTMLElement>('iframe, video');
    if (!step || !frame) return;
    event.preventDefault();
    const box = frame.getBoundingClientRect();
    moveFloating(box.left + step[0], box.top + step[1]);
  }
  const [floatLarge, setFloatLarge] = useState(false);
  const swipeStart = useRef<number | undefined>(undefined);
  const lastWheel = useRef(0);
  useEffect(() => {
    if (!discover) return;
    document.documentElement.setAttribute('data-discovering', '');
    reader.current?.focus();
    return () => document.documentElement.removeAttribute('data-discovering');
  }, [discover]);
  function discoverKeys(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') setDiscover(false);
    else if (event.key === 'ArrowDown' || event.key === 'PageDown') { event.preventDefault(); player.dispatch({ type: 'next', requestPlay: true }); }
    else if (event.key === 'ArrowUp' || event.key === 'PageUp') { event.preventDefault(); player.dispatch({ type: 'previous', requestPlay: true }); }
  }
  function discoverWheel(event: ReactWheelEvent<HTMLElement>) {
    const now = Date.now();
    if (Math.abs(event.deltaY) < 30 || now - lastWheel.current < 700) return;
    lastWheel.current = now;
    player.dispatch({ type: event.deltaY > 0 ? 'next' : 'previous', requestPlay: true });
  }
  useEffect(() => {
    host.current?.toggleAttribute('data-large', floatLarge);
    requestAnimationFrame(placeFloating.current);
  }, [floatLarge]);
  useEffect(() => { creating.current = studioOpen || Boolean(route?.appearance); applyFloating.current(); }, [studioOpen, route?.appearance]);
  useEffect(() => { dockState.current = { docked, started }; applyFloating.current(); }, [docked, started]);
  useEffect(() => { failed.current = queue.state === 'unavailable'; applyFloating.current(); }, [queue.state]);
  // Changer d'étape garde le haut du parcours en vue.
  const removal = useUndoableRemoval(player);
  const drag = useRowDrag(queue.entries, queueView, player.move);
  function changeStep(step: StudioStep) {
    setStudioStep(step);
    requestAnimationFrame(() => {
      const heading = document.getElementById('queue-title');
      if (heading && heading.getBoundingClientRect().top < 0) heading.scrollIntoView({ block: 'start' });
    });
  }
  const ambient = !isShared && current && (queue.state === 'playing' || queue.state === 'paused') ? thumbCategory(current) : undefined;
  useEffect(() => {
    if (ambient) document.documentElement.dataset.ambient = ambient; else delete document.documentElement.dataset.ambient;
    return () => { delete document.documentElement.dataset.ambient; };
  }, [ambient]);
  const savedProgress = current && history.find(item => item.key === mediaBookmarkKey(current));
  const resumeAt = savedProgress && !savedProgress.completed ? savedProgress.position : undefined;

  useEffect(() => {
    if (!tracking) return;
    function onVisibilityChange() {
      if (document.visibilityState === 'hidden') player.flush();
    }
    window.addEventListener('pagehide', player.flush);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', player.flush);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [player, tracking]);

  useEffect(() => { setResumeError(''); }, [current?.id]);

  async function resume(seconds: number) {
    setResumeError('');
    if (!(await player.resume(seconds))) resumeFailed();
  }

  function removeHistory(key: string) {
    player.ignoreProgress(key);
    void removePlaybackRecord(key).catch(historyFailed);
  }


  function remember(media: Media) {
    void registerCatalogMedia(media).catch(() => setError(t('Le média est dans la file, mais le catalogue n’a pas pu être enregistré.')));
  }

  function addMedia(media: Media) {
    player.add(media);
    remember(media);
    setError('');
    setIncoming(undefined);
  }

  function addLocalFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    const id = attachmentId.current;
    attachmentId.current = null;
    input.value = '';
    if (!files.length) return;
    setError('');

    if (id) {
      const target = player.getSnapshot().entries.find(entry => entry.id === id);
      if (!target || target.source !== 'local' || target.file) return;
      try {
        const [file] = files;
        const local = parseLocalFile(file);
        if (target.kind !== local.kind) {
          throw new Error(target.kind === 'audio' ? t('Rattache un fichier audio à ce média.') : t('Rattache un fichier vidéo à ce média.'));
        }
        player.attachFile(id, file);
        remember({ ...target, file });
      } catch (issue) {
        setError(issue instanceof Error ? t(issue.message) : t('Ce fichier ne peut pas être ajouté.'));
      }
      return;
    }

    addFiles(files);
  }

  function addFiles(files: File[]) {
    if (!files.length) return;
    setError('');
    const rejected: string[] = [];
    for (const file of files) {
      try {
        const local = parseLocalFile(file);
        const media = { ...local, id: crypto.randomUUID() };
        player.add(media);
        remember(media);
      } catch (issue) {
        const reason = issue instanceof Error ? t(issue.message) : t('Ce fichier ne peut pas être ajouté.');
        rejected.push(files.length === 1 ? reason : t('« {name} » : {reason}', { name: file.name, reason }));
      }
    }
    if (rejected.length) setError(rejected.join(' '));
  }

  const menuContext: MenuContext = { preferences, watchLater, onPickPlaylist: setPickerMedia, onNotice: setNotice };

  function queueCopy(media: Media): Media {
    const id = crypto.randomUUID();
    return media.source === 'local' ? { ...media, catalogId: media.catalogId ?? media.id, id } : { ...media, id };
  }

  function addFromCatalog(media: Media) {
    player.add(queueCopy(media));
  }

  function previewInStudio(index: number) {
    player.dispatch({ type: 'select', index, requestPlay: true });
    host.current?.scrollIntoView({ block: 'nearest' });
  }

  function chooseFile(id: string | null = null) {
    attachmentId.current = id;
    if (localPicker.current) {
      localPicker.current.multiple = id === null;
      localPicker.current.click();
    }
  }

  const watchLaterShelf = <SavedMediaShelf title={t('Regarder plus tard')} id="watch-later-title"
    emptyText={t('Pour retrouver un média ici, clique sur « Plus tard » à côté de son titre.')}
    items={watchLater.items} busy={watchLater.pending !== undefined}
    onPlay={player.playSaved} onRemove={media => { void watchLater.change(media, false); }} />;
  const favoritesShelf = <SavedMediaShelf title={t('Favoris')} id="favorites-title"
    emptyText={t('Clique sur l’étoile à côté d’un média pour l’ajouter ici.')}
    items={preferences.favorites} busy={preferences.busy}
    onPlay={player.playSaved} onRemove={media => { void preferences.changeFavorite(media, false); }} />;

  const brand = <Brand />;

  return (
    <main>
      {!isShared && <input ref={localPicker} type="file" aria-label={t('Fichier audio ou vidéo')} multiple hidden
        accept="audio/*,video/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus,.aif,.aiff,.mp4,.m4v,.webm,.mov,.ogv,.mkv"
        onChange={addLocalFile} />}
      <header>
        {readerHidden || docked ? <h1 className="brand">{brand}</h1> : <div className="brand">{brand}</div>}
        <WorkspaceDock view={selection?.origin ?? view} shared={isShared && !selection} player={player} queue={queue}
          reader={reader} docked={docked} onOpenReader={openReader} chooseFile={chooseFile} />
      </header>
      {inStudio && !studioOpen && route?.requestedId && <PlaylistHero id={route.requestedId}
        onPlay={() => player.dispatch({ type: 'select', index: 0, requestPlay: true })}
        onShuffle={() => {
          player.dispatch({ type: 'select', index: Math.floor(Math.random() * Math.max(1, queue.entries.length)), requestPlay: true });
          player.shuffle();
        }}
        onEdit={() => { setOrganizing(true); setStudioStep(1); }} />}
      <section ref={reader} tabIndex={-1} aria-labelledby="reader-title" hidden={readerHidden}
        data-docked={docked ? '' : undefined}
        data-compact={!isShared && (view !== 'studio' || studioOpen) && !discover ? '' : undefined}
        data-discover={discover ? '' : undefined} onKeyDown={discover ? discoverKeys : undefined}
        onWheel={discover ? discoverWheel : undefined}>
        {discover && <div className="discover-bar">
          <span>{queue.index + 1} / {queue.entries.length}</span>
          <span className="discover-hint"><span className="discover-hint-touch">{t('Glisse vers le haut pour le suivant')}</span>
            <span className="discover-hint-desktop">{t('Flèches ou molette pour changer de média')}</span></span>
          <button type="button" className="floating-tool" aria-label={t('Quitter le mode découverte')} onClick={() => setDiscover(false)}><Icon name="x" /></button>
        </div>}
        {discover && <div className="discover-swipe" aria-hidden="true" onPointerDown={event => { swipeStart.current = event.clientY; }}
          onPointerUp={event => {
            const start = swipeStart.current;
            swipeStart.current = undefined;
            if (start === undefined) return;
            const delta = event.clientY - start;
            if (delta < -60) player.dispatch({ type: 'next', requestPlay: true });
            else if (delta > 60) player.dispatch({ type: 'previous', requestPlay: true });
          }} />}
        {isShared && !selection && <BrandingLayer branding={sharedBranding} />}
        {selection?.example && <BrandingLayer branding={selection.example.playlist.branding} />}
        {selection?.example ? <ExamplePlaylistHero {...selection.example} titleId="reader-title" />
          : <h1 id="reader-title" className={isShared ? undefined : 'eyebrow'}>{selection?.title || (isShared ? shared?.name || t('Playlist partagée') : t('Lecteur multisource'))}</h1>}
        {shared && <>
          <FollowButton key={shared.source + ':' + shared.remoteId} target={shared} />
          <EmbedBuilder source={shared.source} />
        </>}
        {isShared && !selection && !shared && (fetchError ? <>
          <p role="alert">{fetchError}</p>
          {sharedSource && <button type="button" onClick={() => setAttempt(value => value + 1)}>{t('Réessayer')}</button>}
        </> : <p aria-live="polite">{t('Chargement de la playlist…')}</p>)}
        {selection && queue.entries.length === 0 && <p>{t('Aucun média lisible ne correspond actuellement à ces critères.')}</p>}
        <button ref={closeButton} type="button" className="floating-close" hidden={!floating} aria-label={t('Fermer la fenêtre flottante')} onClick={closeFloating}><Icon name="x" /></button>
        <div ref={floatTools} className="floating-tools" hidden={!floating}>
          <button type="button" className="floating-tool floating-drag" aria-label={t('Déplacer la fenêtre flottante (flèches du clavier)')}
            onPointerDown={startDrag} onKeyDown={nudgeFloating}><Icon name="grip" /></button>
          <button type="button" className="floating-tool" aria-pressed={floatLarge}
            aria-label={floatLarge ? t('Réduire la fenêtre flottante') : t('Agrandir la fenêtre flottante')}
            onClick={() => setFloatLarge(value => !value)}><Icon name={floatLarge ? 'minimize' : 'maximize'} /></button>
        </div>
        {!isShared && view === 'explorer' && readerOpened && !embedOpen && !discover && <IconButton icon="minimize" className="reader-reduce"
          label={t('Réduire le lecteur')} tip={t('Réduire')} onClick={() => setReaderOpened(false)} />}
        <PlaybackPanel player={player} queue={queue} host={host} chooseFile={chooseFile}
          resumeAt={resumeAt} onResume={seconds => void resume(seconds)}
          onEmbed={open => setEmbedded(open ? current?.id : undefined)}
          start={!discover && !selection && current && (current.source !== 'local' || current.file) &&
            <PersonalVote vote={preferences.byKey.get(mediaBookmarkKey(current))?.vote ?? 0}
              disabled={!preferences.ready || preferences.busy}
              onVote={vote => { void preferences.changeVote(current, vote); }} />}
          {...(discover || studioOpen ? {} : {
            shuffle: modes.shuffle, repeat: modes.repeat, note: modes.note,
            end: <>
              {modes.options}
              {queue.entries.length > 1 && <IconButton icon="discover" label={t('Mode découverte')} tip={t('Mode découverte')} onClick={() => setDiscover(true)} />}
            </>,
          })} />
        {resumeError && <p role="alert">{resumeError}</p>}
        {pausedByOtherTab && <p className="hint" aria-live="polite">{t('Lecture mise en pause : un autre onglet MyOpenFlux a démarré une lecture.')}</p>}
        {skipped && <p className="skip-notice" aria-live="polite">
          « {skipped.title} {t('» était indisponible. Le lecteur est passé au média suivant.')}
          {skipped.source !== 'local' && <> <a href={skipped.url} target="_blank" rel="noopener noreferrer">{t('Ouvrir à la source')}</a></>}
          <IconButton icon="x" label={t('Fermer ce message')} tip={t('Fermer')} onClick={() => setSkipped(undefined)} />
        </p>}
      </section>
      {(!isShared || queue.entries.length > 0) && <section aria-labelledby="queue-title" hidden={!isShared && !inStudio} className={studioOpen ? 'studio-open' : undefined}>
        <div className="queue-heading queue-toolbar">
          <h2 id="queue-title">{studioOpen ? t('Créer') : t('File de lecture')}</h2>
          {!studioOpen && queue.entries.length > 0 && <small className="queue-position">{Math.max(1, queue.index + 1)} / {queue.entries.length}</small>}
          {!isShared && !studioOpen && <LinkCheck key={route?.requestedId} entries={queue.entries} onRemove={id => removal.remove([id])} />}
          {!studioOpen && <ThumbRecall media={queue.entries} />}
          {!studioOpen && queue.entries.length > 0 && <ViewToggle view={queueView} onView={setQueueView} label={t('Affichage de la file')} />}
          {/* Écouter ou organiser : le même couple d'icônes, au même endroit, pour passer de l'un à l'autre en un clic. */}
          {!isShared && (studioOpen || queue.entries.length > 0
            ? <div role="group" aria-label={t('Écouter ou organiser')} className="view-toggle mode-toggle">
              <IconButton icon="headphones" label={t('Revenir à la lecture')} tip={t('Écouter')} aria-pressed={!studioOpen} onClick={() => setOrganizing(false)} />
              <IconButton icon="pencil" label={t('Organiser')} tip={t('Organiser')} aria-pressed={studioOpen}
                onClick={() => { if (!studioOpen) { setStudioStep(1); setOrganizing(true); } }} />
            </div>
            : <button type="button" className="secondary playlist-import" onClick={() => { setStudioStep(1); setOrganizing(true); }}>
              <Icon name="plus" />{t('Créer une playlist')}
            </button>)}
        </div>
        {!studioOpen && <ThumbPrompt media={queue.entries} />}
        {studioOpen
          ? <QueueStudio entries={queue.entries} activeIndex={queue.index} view={queueView} onView={setQueueView} step={studioStep} onStep={changeStep} onDone={() => setOrganizing(false)} addSlot={addZone(t('Ajouter à la playlist'))}
              onAdd={media => media.forEach(addFromCatalog)} onPlay={previewInStudio} onRemove={index => removal.remove([queue.entries[index].id])}
              onAttach={chooseFile} saveTarget={setStudioSave} onRename={player.rename} onMove={player.move}
              onRemoveMany={removal.remove} onMoveMany={player.moveMany} />
          : queue.entries.length > 0 && <ol className="queue" data-view={queueView}>
          {queue.entries.map((entry, index) => {
            const favorite = Boolean(preferences.byKey.get(mediaBookmarkKey(entry))?.favorite);
            const missing = entry.source === 'local' && !entry.file;
            const isCurrent = index === queue.index;
            return <GestureRow key={entry.id} {...drag.rowProps(entry.id)} current={isCurrent} onSwipeLeft={isShared ? undefined : () => removal.remove([entry.id])}>
              {!isShared && drag.grip(entry)}
              <button type="button" className="queue-play" aria-current={isCurrent ? 'true' : undefined}
                onClick={() => player.dispatch({ type: 'select', index, requestPlay: true })}>
                <QueueItem media={entry} current={isCurrent} playing={queue.state === 'playing'} favorite={!selection && favorite} />
              </button>
              {missing && <IconButton icon="upload" className="queue-attach" tip={t('Rattacher le fichier')}
                label={t('Rattacher le fichier {value}', { value: entry.displayName || entry.title })} onClick={() => chooseFile(entry.id)} />}
              {!selection && !missing && <IconButton icon="star" filled={favorite} className="queue-extra"
                label={t('Favori : {title}', { title: entry.title })} tip={favorite ? t('Retirer des favoris') : t('Ajouter aux favoris')}
                aria-pressed={favorite} disabled={!preferences.ready || preferences.busy}
                onClick={() => { void preferences.changeFavorite(entry, !favorite); }} />}
              {!selection && <MediaMenu media={entry} {...menuContext}
                actions={isShared ? undefined : {
                  playNext: isCurrent || !current ? undefined : () => player.move(entry.id, current.id, 'after'),
                  toStart: index > 0 ? () => player.moveMany([entry.id], 'start') : undefined,
                  toEnd: index < queue.entries.length - 1 ? () => player.moveMany([entry.id], 'end') : undefined,
                  remove: () => removal.remove([entry.id]), removeLabel: t('Retirer de la file'),
                }} />}
              {!isShared && <IconButton icon="x" className="queue-extra" tip={t('Retirer')}
                label={t('Retirer {title} de la file', { title: entry.title })} onClick={() => removal.remove([entry.id])} />}
            </GestureRow>;
          })}
        </ol>}
        {!studioOpen && <p className="sr-only" aria-live="polite">{drag.announcement}</p>}
        {!isShared && <UndoNotice removal={removal} />}
        {!isShared && !studioOpen && addZone(t('Ajouter des médias'))}
      </section>}
      {!isShared && <div className="workspace-sections" hidden={!inStudio || studioOpen}>
        <Playlists entries={queue.entries} autoNext={queue.prefs.autoNext} initialDraft={initialDraft}
          studioSave={studioOpen ? studioSave : null} studioStep={studioOpen ? studioStep : undefined} requestedId={route?.requestedId} autoPublish={route?.autoPublish}
          requestedLibraryId={view === 'studio' ? route?.libraryId : undefined} editAppearance={Boolean(route?.appearance)} onOpen={(entries, autoNext) => {
            setOrganizing(editAppearance);
            removal.clear();
            player.replaceQueue(entries, autoNext);
          }} />
        <MediaCatalog onAdd={addFromCatalog} />
        {onRestore && <WorkspaceBackup onRestore={onRestore} result={restoreResult} />}
      </div>}
      {!isShared && view === 'settings' && <WorkspaceSettings />}
      {!isShared && view === 'explorer' && <Explore onPlay={playFromExplorer} menu={{ ...menuContext, actions: { playNext: media => player.playNext(queueCopy(media)), queue: addFromCatalog } }} />}
      {!isShared && view === 'share' && <ShareHub key={route?.requestedId ?? route?.libraryId} initialId={route?.requestedId} initialLibraryId={route?.libraryId} />}
      {!isShared && view === 'library' && <>
        <LibraryOverview key={route?.libraryId} selectedId={route?.libraryId} favorites={preferences.favorites?.length ?? 0} waiting={watchLater.items?.length ?? 0} history={history.length} shelf={route?.shelf} />
        {route?.shelf === 'favorites' && favoritesShelf}
        {route?.shelf === 'later' && watchLaterShelf}
        {route?.shelf === 'history' && <PlaybackHistory items={history} onPlay={(media, position) => {
          setResumeError('');
          player.playSaved(media, position);
        }} onRemove={removeHistory} />}
      </>}
      {!isShared && !inStudio && <UpNext entries={queue.entries} index={queue.index}
        onSelect={index => player.dispatch({ type: 'select', index, requestPlay: true })} />}
      {historyError && <p role="alert">{historyError}</p>}
      {watchLater.error && <p role="alert">{watchLater.error}</p>}
      <p className="playlist-message" aria-live="polite">{watchLater.message}</p>
      {preferences.error && <p role="alert">{preferences.error}</p>}
      <p className="playlist-message" aria-live="polite">{preferences.message}</p>
      <p className="playlist-message" aria-live="polite">{notice}</p>
      {!isShared && <PlaylistPicker media={pickerMedia} onClose={() => setPickerMedia(undefined)} />}
      {!isShared && <Welcome firstVisit={view === 'explorer'} />}
    </main>
  );
}

function subscribeRoute(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function LocalEditor({ route }: { route: WorkspaceRoute }) {
  const [loaded, setLoaded] = useState<{ draft?: EditorDraft; unavailable?: boolean; result?: string }>();
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let current = true;
    void readEditorDraft().then(draft => {
      if (current) setLoaded({ draft });
    }).catch(() => {
      if (current) setLoaded({ unavailable: true });
    });
    return () => { current = false; };
  }, []);

  if (!loaded) return <main><p aria-live="polite">{t('Ouverture de ton espace…')}</p></main>;
  return <>
    {loaded.unavailable && <p className="draft-read-error" role="alert">{t('Impossible de restaurer un brouillon dans ce navigateur.')}</p>}
    <App key={generation} route={route} initialDraft={loaded.draft} restoreResult={loaded.result} onRestore={(draft, mode) => {
      setLoaded({ draft, result: mode === 'merge' ? t('Sauvegarde fusionnée.') : t('Espace restauré.') });
      setGeneration(value => value + 1);
    }} />
  </>;
}

function selectionEntries(index: Awaited<ReturnType<typeof readLibraryIndex>>, criteria: SelectionCriteria) {
  return filterMedia(index, criteria).flatMap(({ media }): Media[] => {
    if (media.source === 'local') {
      return media.file ? [{ ...media, catalogId: media.catalogId ?? media.id, id: crypto.randomUUID() }] : [];
    }
    return [{ ...media, id: crypto.randomUUID() }];
  });
}

function shuffled<T>(items: T[]) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[other]] = [copy[other], copy[index]];
  }
  return copy;
}

function SmartSelection({ id, shuffle }: { id?: string; shuffle?: URLSearchParams }) {
  const [selection, setSelection] = useState<ReadOnlySelection>();
  const [error, setError] = useState('');
  const key = id ?? shuffle?.toString();
  useEffect(() => {
    let current = true;
    void readLibraryIndex().then(index => {
      if (!current) return;
      if (shuffle) {
        const kind = shuffle.get('type'), shelf = shuffle.get('etagere'), progress = shuffle.get('etat');
        const criteria: SelectionCriteria = {
          query: shuffle.get('q') ?? '',
          kind: kind === 'audio' || kind === 'video' ? kind : undefined,
          shelf: shelf === 'favorites' || shelf === 'later' || shelf === 'liked' ? shelf : undefined,
          libraryId: shuffle.get('mediatheque') ?? undefined,
          progress: progress === 'unfinished' || progress === 'unseen' || progress === 'completed' ? progress : undefined,
          excludeAi: shuffle.get('sans-ia') === '1' || undefined,
        };
        const entries = shuffled(selectionEntries(index, criteria));
        if (!entries.length) throw new Error(t('Aucun média à lire pour cette sélection.'));
        setSelection({ title: t('Lecture aléatoire'), entries, origin: shuffle.get('depuis') === 'library' ? 'library' : 'explorer' });
        return;
      }
      const playlist = index.smartPlaylists.find(item => item.id === id);
      if (!playlist) throw new Error(t('Cette playlist intelligente est introuvable dans ce navigateur.'));
      setSelection({ title: playlist.name, entries: selectionEntries(index, playlist.criteria), origin: 'library' });
    }).catch(issue => {
      if (current) setError(issue instanceof Error ? t(issue.message) : t('Impossible d’ouvrir cette playlist.'));
    });
    return () => { current = false; };
  }, [key]);
  if (selection) return <App selection={selection} />;
  return <main>
    {error ? <p role="alert">{error}</p> : <p aria-live="polite">{t('Calcul de la playlist…')}</p>}
    <a href="#/bibliotheque">{t('Retour à ma bibliothèque')}</a>
  </main>;
}

function Router() {
  useLocale();
  const hash = useSyncExternalStore(subscribeRoute, () => location.hash);
  const [path, query] = hash.slice(1).split('?', 2);
  const params = new URLSearchParams(query);
  if (path === '/mediatheque') return <PublicLibrary key={hash} source={params.get('src') ?? ''} expectedId={params.get('follow') ?? undefined} copy={params.get('copie') ?? undefined} />;
  if (path === '/l' || path.startsWith('/l/')) return <PublicLibrary key={hash} source="" short={path.slice(3)} />;
  const source = path === '/open' ? params.get('src') ?? '' : undefined;
  const expectedId = source === undefined ? undefined : params.get('follow') ?? undefined;
  if (source !== undefined) return <App key={hash} sharedSource={source} expectedId={expectedId} />;
  if (path === '/demo') return <App key="demo" selection={{ title: t('Sélection de démonstration'), entries: demoMedia(), origin: 'explorer' }} />;
  if (path === '/exemple') {
    const example = findExamplePlaylist(params.get('id') ?? '');
    if (!example) return <ExamplePage />;
    return <AudioLook.Provider value={exampleAudio(example.playlist)}>
      <App key={hash} selection={{ title: exampleName(example.playlist), entries: exampleEntries(example.playlist), origin: 'explorer', example }} />
    </AudioLook.Provider>;
  }
  if (path === '/exemple-mediatheque') return <ExamplePage key={hash} library={findExampleLibrary(params.get('id') ?? '')} />;
  if (path === '/parcours') return <Tour key={hash} id={params.get('histoire') ?? ''} film={params.has('film')} />;
  if (path === '/selection') return <SmartSelection key={hash} id={params.get('playlist') ?? ''} />;
  if (path === '/aleatoire') return <SmartSelection key={hash} shuffle={params} />;
  const section = params.get('section');
  const route: WorkspaceRoute = !hash || path === '/explorer' ? { view: 'explorer' }
    : path === '/parametres' ? { view: 'settings' }
    : path === '/partager' ? { view: 'share', requestedId: params.get('playlist') ?? undefined, libraryId: params.get('mediatheque') ?? undefined }
    : path === '/bibliotheque' ? { view: 'library', libraryId: params.get('mediatheque') ?? undefined, shelf: section === 'favoris' ? 'favorites' : section === 'plus-tard' ? 'later' : section === 'historique' ? 'history' : undefined }
    : { view: 'studio', requestedId: path === '/studio' ? params.get('playlist') ?? undefined : undefined,
      libraryId: path === '/studio' ? params.get('mediatheque') ?? undefined : undefined,
      appearance: path === '/studio' && params.get('apparence') === '1',
      autoPublish: path === '/studio' && params.get('partager') === '1',
      panel: path === '/studio' && params.get('outil') === 'sauvegarde' ? 'backup' : undefined,
      create: path === '/' && params.get('ajouter') === '1',
      incoming: path === '/' ? readIncomingLink(params) : undefined };
  return <LocalEditor route={route} />;
}

// GitHub Pages cannot send frame-ancestors or X-Frame-Options, so the workspace itself
// refuses to run inside another page (clickjacking). The Embed player is the page meant for that.
function isFramed() {
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

createRoot(document.getElementById('root')!).render(isFramed() ? <main>
  <p role="alert">{t('Pour protéger tes données, MyOpenFlux ne s’affiche pas à l’intérieur d’une autre page.')}</p>
  <a href={location.href} target="_blank" rel="noopener noreferrer">{t('Ouvrir MyOpenFlux dans un nouvel onglet')}</a>
</main> : <Router />);
registerOffline();
