import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPlayer } from '../../../packages/player/src/controller';
import type { PublicLibrary as Library } from '../../../packages/sharing/src/mof';
import { copyPublicLibrary, updateFollowMetadata, type MediaLibrary } from '../../../packages/storage/src/playlists';
import { FollowButton } from './FollowedPlaylists';
import { PlaybackPanel } from './PlaybackPanel';
import { BrandingLayer } from './BrandingLayer';
import { t } from './i18n';

export function PublicLibrary({ source, expectedId }: { source: string; expectedId?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [player] = useState(() => createPlayer(() => host.current!));
  const queue = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const [library, setLibrary] = useState<Library>();
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [copy, setCopy] = useState<MediaLibrary>();
  const [copyError, setCopyError] = useState('');
  const [copying, setCopying] = useState(false);
  const copyInProgress = useRef(false);

  async function copyToWorkspace() {
    if (!library || copyInProgress.current || copy) return;
    copyInProgress.current = true;
    setCopying(true);
    setCopyError('');
    try {
      setCopy(await copyPublicLibrary(library));
    } catch (issue) {
      setCopyError(issue instanceof Error && issue.name === 'QuotaExceededError'
        ? t('L’espace de stockage du navigateur est plein.')
        : t('Impossible d’enregistrer la copie dans ce navigateur.'));
    } finally {
      copyInProgress.current = false;
      setCopying(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    setError('');
    void import('../../../packages/sharing/src/public-reader').then(({ fetchPublicLibrary }) =>
      fetchPublicLibrary(source, controller.signal),
    ).then(result => {
      if (controller.signal.aborted) return;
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
  }, [source, expectedId, attempt]);
  useEffect(() => () => { player.dispatch({ type: 'stop' }); }, [player]);

  const current = library?.playlists.find(item => item.id === selected);
  return <main>
    <header><a href="#/bibliotheque">{t('Ouvrir mon espace')}</a></header>
    <section aria-labelledby="public-library-title">
      <BrandingLayer branding={current?.branding ?? library?.branding} />
      <h1 id="public-library-title">{library?.name ?? t('Médiathèque partagée')}</h1>
      {library ? <>
        <FollowButton target={{
          kind: 'library', source: new URL(source).href, remoteId: library.id, name: library.name,
          revision: library.revision, count: library.playlists.length,
        }} />
        <div className="controls">
          {copy ? <a href={'#/bibliotheque?' + new URLSearchParams({ mediatheque: copy.id })}>{t('Ouvrir «')} {copy.name} »</a>
            : <button type="button" className="secondary" disabled={copying} onClick={() => void copyToWorkspace()}>
              {copying ? t('Copie en cours…') : t('Copier dans ma bibliothèque')}
            </button>}
        </div>
        <p aria-live="polite">{copy ? t('Copie enregistrée. Tu peux modifier ses playlists dans Créer.')
          : t('La copie conserve les playlists de cette version. Le suivi donne accès aux futures mises à jour.')}</p>
        {copyError && <p role="alert">{copyError}</p>}
        <ul className="browse-grid" aria-label={t('Playlists de la médiathèque')}>
          {library.playlists.map(playlist => <li key={playlist.id}>
            <button type="button" className="secondary browse-card" aria-pressed={selected === playlist.id}
              onClick={() => {
                if (selected === playlist.id) return;
                setSelected(playlist.id);
                player.replaceQueue(playlist.entries, true, false);
              }}>
              <strong>{playlist.name}</strong>
              <small>{t('{count, plural, one {# média} other {# médias}}', { count: playlist.entries.length })}</small>
            </button>
          </li>)}
        </ul>
      </> : error ? <>
        <p role="alert">{error}</p>
        <button type="button" onClick={() => setAttempt(value => value + 1)}>{t('Réessayer')}</button>
      </> : <p aria-live="polite">{t('Chargement de la médiathèque…')}</p>}
    </section>
    {current && <section aria-labelledby="public-library-player">
      <h2 id="public-library-player">{current.name}</h2>
      <PlaybackPanel player={player} queue={queue} host={host} />
      <ol className="queue" aria-label={t('Médias de la playlist')}>
        {queue.entries.map((entry, index) => <li key={entry.id}>
          <button type="button" aria-current={index === queue.index ? 'true' : undefined}
            onClick={() => player.dispatch({ type: 'select', index, requestPlay: true })}>{entry.title}</button>
        </li>)}
      </ol>
    </section>}
  </main>;
}
