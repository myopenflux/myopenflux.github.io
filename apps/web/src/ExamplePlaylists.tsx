import { useState } from 'react';
import { savePlaylist } from '../../../packages/storage/src/playlists';
import { examplePlaylists, exampleEntries, type ExamplePlaylist } from './example-playlists';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { t } from './i18n';

export function saveExample(playlist: ExamplePlaylist) {
  return savePlaylist(t(playlist.name), exampleEntries(playlist), true, undefined, undefined, { color: playlist.color });
}

// Tuile d'une playlist d'exemple : visuel en mosaïque, un clic pour écouter, un « + » pour l'enregistrer.
export function ExampleTile({ playlist, onSaved }: { playlist: ExamplePlaylist; onSaved?(): void }) {
  const [failed, setFailed] = useState(false);
  async function save() {
    try { await saveExample(playlist); setFailed(false); onSaved?.(); } catch { setFailed(true); }
  }
  return <li className="example-tile" title={t(playlist.description)}>
    <a className="browse-card playlist-card" data-library-color={playlist.color} href={'#/exemple?id=' + playlist.id} aria-label={t('Écouter : {name}', { name: t(playlist.name) })}>
      <span className="example-cover" aria-hidden="true"><Icon name={playlist.items.every(item => item[2] === 'audio') ? 'music' : 'film'} /></span>
      <strong>{t(playlist.name)}</strong>
      <small>{t('{count, plural, one {# média} other {# médias}}', { count: playlist.items.length })}</small>
    </a>
    <IconButton icon="plus" className="tile-add" label={t('Enregistrer dans ma bibliothèque')} tip={t('Enregistrer')} onClick={() => void save()} />
    {failed && <small role="alert">{t('Impossible d’enregistrer cette playlist dans ce navigateur.')}</small>}
  </li>;
}

// Écran vide : quatre playlists prêtes à écouter ou à enregistrer.
export function ExamplePlaylists() {
  return <section className="example-playlists" aria-labelledby="examples-title">
    <h3 id="examples-title">{t('Essayer avec une playlist d’exemple')}</h3>
    <ul className="browse-grid" data-view="grid">{examplePlaylists.map(playlist => <ExampleTile key={playlist.id} playlist={playlist} />)}</ul>
  </section>;
}
