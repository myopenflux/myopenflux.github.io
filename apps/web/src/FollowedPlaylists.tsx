import { useEffect, useRef, useState, type FormEvent } from 'react';
import { liveQuery } from 'dexie';
import {
  followedPlaylists, readFollow, setFollowing, type FollowedPlaylist, type FollowTarget,
} from '../../../packages/storage/src/playlists';
import { t } from './i18n';
import { IconButton } from './IconButton';
import { Icon } from './Icon';
import { PlaylistCover } from './Thumb';
import { exampleLibraries, exampleName, findExampleLibrary } from './example-libraries';
import { copyExampleLibrary } from './ExampleLibraries';

export function followedHref(item: FollowedPlaylist) {
  return (item.kind === 'library' ? '#/mediatheque?' : '#/open?') + new URLSearchParams({ src: item.source, follow: item.remoteId });
}

export function FollowButton({ target }: { target: FollowTarget }) {
  const [following, setIsFollowing] = useState<boolean>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    const subscription = liveQuery(() => readFollow(target.source, target.remoteId)).subscribe({
      next: result => setIsFollowing(Boolean(result)),
      error: () => setMessage(t('Le suivi est indisponible dans ce navigateur.')),
    });
    return () => subscription.unsubscribe();
  }, [target.source, target.remoteId]);

  async function toggle() {
    if (following === undefined || running.current) return;
    running.current = true;
    setBusy(true);
    setMessage('');
    try {
      await setFollowing(target, !following);
      setIsFollowing(!following);
      setMessage(target.kind === 'library'
        ? following ? t('Médiathèque retirée des suivis.') : t('Médiathèque ajoutée à tes suivis.')
        : following ? t('Playlist retirée des suivis.') : t('Playlist ajoutée à tes playlists suivies.'));
    } catch {
      setMessage(t('Impossible de modifier le suivi dans ce navigateur.'));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="follow-action">
      <button type="button" className="secondary" disabled={busy || following === undefined}
        onClick={() => void toggle()}>{following ? t('Ne plus suivre') : t('Suivre')}</button>
      <p className="playlist-message" aria-live="polite">{message}</p>
    </div>
  );
}

export function FollowedPlaylists({ playlistsOnly = false }: { playlistsOnly?: boolean } = {}) {
  const [all, setItems] = useState<FollowedPlaylist[]>();
  const items = playlistsOnly ? all?.filter(item => item.kind !== 'library') : all;
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<string>();

  useEffect(() => {
    const subscription = liveQuery(followedPlaylists).subscribe({
      next: setItems,
      error: () => setError(t('Impossible de charger les playlists suivies.')),
    });
    return () => subscription.unsubscribe();
  }, []);

  async function remove(item: FollowedPlaylist) {
    setRemoving(item.key);
    setError('');
    try {
      await setFollowing(item, false);
    } catch {
      setError(t('Impossible de retirer cette playlist des suivis.'));
    } finally {
      setRemoving(undefined);
    }
  }

  const [adding, setAdding] = useState(false);
  const [address, setAddress] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  function follow(event: FormEvent) {
    event.preventDefault();
    try {
      const url = new URL(address.trim());
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
      location.hash = '#/open?src=' + encodeURIComponent(url.href);
    } catch { setInvalid(true); }
  }
  async function addExample(id: string) {
    try { await copyExampleLibrary(findExampleLibrary(id)!); setSaved(current => new Set(current).add(id)); } catch { setError(t('Impossible d’enregistrer la copie dans ce navigateur.')); }
  }

  return (
    <section aria-labelledby="followed-title" className="followed">
      <div className="queue-heading">
        <h2 id="followed-title">{t('Playlists suivies')}</h2>
        <IconButton icon={adding ? 'x' : 'plus'} label={adding ? t('Fermer') : t('Ajouter une playlist')} tip={adding ? t('Fermer') : t('Ajouter')}
          aria-expanded={adding} onClick={() => setAdding(value => !value)} />
      </div>
      {adding && <div className="followed-add">
        <form onSubmit={follow}>
          <label>{t('Adresse d’une playlist publique')}
            <input type="url" inputMode="url" placeholder="https://…" value={address} aria-invalid={invalid || undefined}
              onChange={event => { setAddress(event.target.value); setInvalid(false); }} />
          </label>
          <button type="submit" disabled={!address.trim()}>{t('Ouvrir')}</button>
        </form>
        {invalid && <p role="alert">{t('Saisis une URL HTTPS sans identifiant ni mot de passe.')}</p>}
        <h3>{t('Médiathèques d’exemple')}</h3>
        <ul className="followed-examples">{exampleLibraries.map(library => <li key={library.id}>
          <a href={'#/exemple-mediatheque?id=' + library.id}>{exampleName(library)}</a>
          {saved.has(library.id) ? <span role="status"><Icon name="star" filled /> {t('Enregistrée')}</span>
            : <IconButton icon="plus" label={t('Enregistrer {name}', { name: exampleName(library) })} tip={t('Enregistrer')} onClick={() => void addExample(library.id)} />}
        </li>)}</ul>
      </div>}
      {items?.length === 0 && !adding && <p className="hint">{t('Ouvre le lien d’une playlist publique et clique sur Suivre, ou utilise le bouton +.')}</p>}
      {items && items.length > 0 && <ul className="browse-grid" data-view="grid">
        {items.map(item => (
          <li key={item.key} className="example-tile">
            <a className="browse-card playlist-card" href={followedHref(item)}>
              <PlaylistCover entries={[]} catalog={new Map()} />
              <strong>{item.name}</strong>
              <small>{item.kind === 'library' ? t('{count, plural, one {# playlist} other {# playlists}}', { count: item.count }) : t('{count, plural, one {# média} other {# médias}}', { count: item.count })}</small>
            </a>
            <IconButton icon="x" className="tile-add" label={t('Ne plus suivre {name}', { name: item.name })} tip={t('Ne plus suivre')}
              disabled={removing !== undefined} onClick={() => void remove(item)} />
          </li>
        ))}
      </ul>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
