import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPlayer } from '../../../packages/player/src/controller';
import type { PublicLibrary as Library } from '../../../packages/sharing/src/mof';
import { copyPublicLibrary, updateFollowMetadata, type MediaLibrary } from '../../../packages/storage/src/playlists';
import { FollowButton } from './FollowedPlaylists';
import { PlaybackPanel } from './PlaybackPanel';
import { BrandingLayer } from './BrandingLayer';
import { SharedCover } from './SharedCover';
import { QueueItem } from './QueueList';
import { getLocale, t } from './i18n';

// En-tête commun aux pages d'une médiathèque reçue et aux exemples : couverture, titre, présentation.
export function LibraryHero({ titleId, title, description, credit, cover, before, level: Heading = 'h1', children }: {
  titleId: string; title: string; description?: string; credit?: string; cover?: ReactNode; before?: ReactNode; level?: 'h1' | 'h2'; children?: ReactNode;
}) {
  return <div className="shared-hero">
    {cover}
    <div className="library-description">
      {before}
      <Heading id={titleId}>{title}</Heading>
      {description && <p>{description}</p>}
      {credit && <small>{credit}</small>}
      {children}
    </div>
  </div>;
}

export function CopyLibrary({ copy, note }: { copy(): Promise<MediaLibrary>; note: string }) {
  const [saved, setSaved] = useState<MediaLibrary>();
  const [error, setError] = useState('');
  const [copying, setCopying] = useState(false);
  const inProgress = useRef(false);

  async function run() {
    if (inProgress.current || saved) return;
    inProgress.current = true;
    setCopying(true);
    setError('');
    try {
      setSaved(await copy());
    } catch (issue) {
      // Le message affiché reste simple : la cause exacte n'est lisible que dans la console.
      console.error('Copie de la médiathèque impossible :', String(issue));
      setError(issue instanceof Error && issue.name === 'QuotaExceededError'
        ? t('L’espace de stockage du navigateur est plein.')
        : t('Impossible d’enregistrer la copie dans ce navigateur.'));
    } finally {
      inProgress.current = false;
      setCopying(false);
    }
  }

  return <>
    <div className="controls">
      {saved ? <a href={'#/bibliotheque?' + new URLSearchParams({ mediatheque: saved.id })}>{t('Ouvrir «')} {saved.name} »</a>
        : <button type="button" className="secondary" disabled={copying} onClick={() => void run()}>
          {copying ? t('Copie en cours…') : t('Copier dans ma bibliothèque')}
        </button>}
    </div>
    <p aria-live="polite">{saved ? t('Copie enregistrée. Tu peux modifier ses playlists dans Créer.') : note}</p>
    {error && <p role="alert">{error}</p>}
  </>;
}

// `copy` : médiathèque entière contenue dans le lien (aucun fichier hébergé, donc rien à suivre).
export function PublicLibrary({ source, expectedId, copy, short }: { source: string; expectedId?: string; copy?: string; short?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [player] = useState(() => createPlayer(() => host.current!));
  const queue = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const [library, setLibrary] = useState<Library>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [attempt, setAttempt] = useState(0);
  const carried = copy ?? short;

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    const request = carried === undefined
      ? import('../../../packages/sharing/src/public-reader').then(({ fetchPublicLibrary }) => fetchPublicLibrary(source, controller.signal))
      : Promise.all([import('../../../packages/sharing/src/mof'), import('../../../packages/sharing/src/embed-link')])
        .then(async ([{ readPublicLibrary }, { decodeLibraryLink }]) => readPublicLibrary(await decodeLibraryLink(
          copy ?? await (await import('../../../packages/sharing/src/short-link')).openShortLink(short!))));
    void request.then(result => {
      if (controller.signal.aborted) return;
      if (carried !== undefined) { setLibrary(result); return; }
      if (expectedId !== undefined && expectedId !== result.id) {
        throw new Error(t('Cette adresse pointe désormais vers une autre médiathèque. Le suivi existant est conservé.'));
      }
      setLibrary(result);
      void updateFollowMetadata({
        kind: 'library', source: new URL(source).href, remoteId: result.id, name: result.name,
        revision: result.revision, count: result.playlists.length,
      }).catch(() => undefined);
    }).catch(issue => {
      if (!controller.signal.aborted) setError(issue instanceof Error ? t(issue.message) : t('La médiathèque est indisponible.'));
    });
    return () => controller.abort();
  }, [source, expectedId, carried, copy, short, attempt]);
  useEffect(() => () => { player.dispatch({ type: 'stop' }); }, [player]);

  const current = library?.playlists.find(item => item.id === selected);
  return <main>
    <header><a href="#/bibliotheque">{t('Ouvrir mon espace')}</a></header>
    <section aria-labelledby="public-library-title">
      <BrandingLayer branding={current?.branding ?? library?.branding} hideLogo={!current?.branding || current.branding.logoUrl === library?.branding?.logoUrl} />
      <LibraryHero titleId="public-library-title" title={library?.name ?? t('Médiathèque partagée')} description={library?.description} credit={library?.credit}
        cover={library && <SharedCover branding={library.branding} name={library.name} seed={library.name} />} />
      {library ? <>
        {carried === undefined && <FollowButton target={{
          kind: 'library', source: new URL(source).href, remoteId: library.id, name: library.name,
          revision: library.revision, count: library.playlists.length,
        }} />}
        <CopyLibrary copy={() => copyPublicLibrary(library)}
          note={carried !== undefined ? t('Partagée le {date}. Copie-la pour la garder chez toi.', { date: new Date(library.revision).toLocaleDateString(getLocale()) })
            : t('La copie conserve les playlists de cette version. Le suivi donne accès aux futures mises à jour.')} />
        <ul className="browse-grid" data-view="grid" aria-label={t('Playlists de la médiathèque')}>
          {library.playlists.map(playlist => <li key={playlist.id}>
            <button type="button" className="secondary browse-card shared-card" aria-pressed={selected === playlist.id}
              onClick={() => {
                if (selected === playlist.id) return;
                setSelected(playlist.id);
                player.replaceQueue(playlist.entries, true, false);
              }}>
              <SharedCover branding={playlist.branding ?? library.branding} name={playlist.name} seed={playlist.name} titled />
              <small>{t('{count, plural, one {# média} other {# médias}}', { count: playlist.entries.length })}</small>
            </button>
          </li>)}
        </ul>
      </> : error ? <>
        <p role="alert">{error}</p>
        {copy === undefined && <button type="button" onClick={() => setAttempt(value => value + 1)}>{t('Réessayer')}</button>}
      </> : <p aria-live="polite">{t('Chargement de la médiathèque…')}</p>}
    </section>
    {current && <section aria-labelledby="public-library-player">
      <h2 id="public-library-player">{current.name}</h2>
      <PlaybackPanel player={player} queue={queue} host={host} />
      <ol className="queue" data-view="list" aria-label={t('Médias de la playlist')}>
        {queue.entries.map((entry, index) => <li key={entry.id} data-current={index === queue.index || undefined}>
          <button type="button" className="queue-play" aria-current={index === queue.index ? 'true' : undefined}
            onClick={() => player.dispatch({ type: 'select', index, requestPlay: true })}>
            <QueueItem media={entry} current={index === queue.index} playing={queue.state === 'playing'} /></button>
        </li>)}
      </ol>
    </section>}
  </main>;
}
