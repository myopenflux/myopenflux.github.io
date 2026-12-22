import { createRoot } from 'react-dom/client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPlayer } from '../../../packages/player/src/controller';
import { decodePlaylistLink, readEmbedOptions, type EmbedRoute } from '../../../packages/sharing/src/embed-link';
import { PlaybackPanel } from '../../web/src/PlaybackPanel';
import '../../../packages/design/design/tokens.css';
import '../../web/src/style.css';
import '../../web/src/player.css';
import './style.css';
import { t, useLocale } from '../../web/src/i18n';
import { BrandingLayer } from '../../web/src/BrandingLayer';
import type { Branding } from '../../../packages/storage/src/library-identity';

function Embed({ options }: { options: EmbedRoute }) {
  const host = useRef<HTMLDivElement>(null);
  const [player] = useState(() => createPlayer(() => host.current!));
  const queue = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const [title, setTitle] = useState('');
  const [branding, setBranding] = useState<Branding>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    document.documentElement.dataset.theme = options.theme;
  }, [options.theme]);

  const { snapshot, compressed, short, source, autoNext } = options;
  const carried = Boolean(snapshot || short);

  useEffect(() => {
    if (!source && !carried) return;
    const controller = new AbortController();
    setError('');
    const playlistRequest = carried
      ? import('../../../packages/sharing/src/mof').then(async ({ readMof }) => {
        const copy = short ? await (await import('../../../packages/sharing/src/short-link')).openShortLink(short) : snapshot;
        return readMof(await decodePlaylistLink(copy, compressed), true);
      })
      : import('../../../packages/sharing/src/public-reader').then(({ fetchPublicPlaylist }) => fetchPublicPlaylist(source, controller.signal));
    void playlistRequest.then(playlist => {
      if (controller.signal.aborted) return;
      setTitle(playlist.name);
      setBranding(playlist.branding);
      player.replaceQueue(playlist.entries, autoNext, false);
    }).catch(issue => {
      if (!controller.signal.aborted) setError(issue instanceof Error ? t(issue.message) : t('La playlist est indisponible.'));
    });
    return () => controller.abort();
  }, [attempt, autoNext, carried, compressed, short, source, snapshot, player]);

  useEffect(() => () => { player.dispatch({ type: 'stop' }); }, [player]);

  const parent = new URL('../', location.href);
  if (source && !carried) parent.hash = '/open?' + new URLSearchParams({ src: source });

  return (
    <main className={`embedded embedded--${options.format}`}>
      <section aria-labelledby="embed-title">
        <BrandingLayer branding={branding} theme={options.theme} />
        <h1 id="embed-title">{title || 'MyOpenFlux Embed'}</h1>
        {!source && !carried ? <p>{t('Aucune playlist configurée.')}</p>
          : !title && (error ? <>
            <p role="alert">{error}</p>
            <button type="button" onClick={() => setAttempt(value => value + 1)}>{t('Réessayer')}</button>
          </> : <p aria-live="polite">{t('Chargement de la playlist…')}</p>)}
        <PlaybackPanel player={player} queue={queue} host={host} showNavigation={options.showNavigation} />
      </section>
      {options.showList && queue.entries.length > 0 && <section aria-labelledby="embed-list">
        <h2 id="embed-list">{t('File de lecture')}</h2>
        <ol className="queue embedded-queue">{queue.entries.map((entry, index) => (
          <li key={entry.id}><button type="button" aria-current={index === queue.index ? 'true' : undefined}
            onClick={() => player.dispatch({ type: 'select', index, requestPlay: true })}>{entry.title}</button></li>
        ))}</ol>
      </section>}
      <footer><a href={parent.href} target="_blank" rel="noopener noreferrer">{t('MyOpenFlux')}</a></footer>
    </main>
  );
}

function subscribeRoute(listener: () => void) {
  window.addEventListener('hashchange', listener);
  return () => window.removeEventListener('hashchange', listener);
}

function EmbedRouter() {
  useLocale();
  const hash = useSyncExternalStore(subscribeRoute, () => location.hash);
  return <Embed key={hash} options={readEmbedOptions(hash)} />;
}

createRoot(document.getElementById('root')!).render(<EmbedRouter />);
