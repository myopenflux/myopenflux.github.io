import { useRef, useState, useSyncExternalStore } from 'react';
import { createPlayer } from '../../../packages/player/src/controller';
import { copyPublicLibrary, savePlaylist } from '../../../packages/storage/src/playlists';
import { BrandingLayer } from './BrandingLayer';
import { Brand } from './Brand';
import {
  exampleCount, exampleCover, exampleDescription, exampleEntries, exampleLibraries, exampleName, type ExampleLibrary, type ExamplePlaylist,
} from './example-libraries';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { CopyLibrary, LibraryHero } from './PublicLibrary';
import { WorkspaceDock } from './WorkspaceDock';
import { t } from './i18n';
import { changeWorkspaceSettings, useWorkspaceSettings } from './workspace-settings';

const libraryHref = (library: ExampleLibrary) => '#/exemple-mediatheque?id=' + library.id;

// La copie garde son illustration : elle est lue dans l'app (ou son cache hors ligne), jamais sur un autre site.
async function coverFile(item: ExampleLibrary | ExamplePlaylist) {
  const response = await fetch(exampleCover(item));
  if (!response.ok) throw new Error('Illustration introuvable.');
  return new File([await response.arrayBuffer()], item.id + '.webp', { type: 'image/webp' });
}

export async function copyExampleLibrary(library: ExampleLibrary) {
  const [cover, ...covers] = await Promise.all([library, ...library.playlists].map(coverFile));
  return copyPublicLibrary({
    name: exampleName(library), description: exampleDescription(library), branding: library.branding, cover,
    playlists: library.playlists.map((playlist, index) => ({
      name: exampleName(playlist), entries: exampleEntries(playlist), branding: playlist.branding, cover: covers[index],
    })),
  });
}

async function saveExamplePlaylist(playlist: ExamplePlaylist) {
  return savePlaylist(exampleName(playlist), exampleEntries(playlist), true, undefined, undefined,
    { branding: playlist.branding, cover: await coverFile(playlist) });
}

// Illustration décorative : le nom est toujours écrit à côté.
function ExampleArt({ item }: { item: ExampleLibrary | ExamplePlaylist }) {
  return <img className="example-art" src={exampleCover(item)} alt="" width="640" height="640" decoding="async" />;
}

const mediaCount = (count: number) => t('{count, plural, one {# média} other {# médias}}', { count });

// Médiathèques à découvrir : en grand tant que la bibliothèque est vide, en rangée compacte au-dessus des médias ensuite.
export function ExampleLibraries({ heading: Heading = 'h3', compact, onHide }: { heading?: 'h1' | 'h3'; compact?: boolean; onHide?(): void }) {
  return <section className="example-libraries" data-compact={compact || undefined} aria-labelledby="examples-title">
    <div className="example-head">
      <Heading id="examples-title">{t('Découvrir avec une médiathèque d’exemple')}</Heading>
      {onHide && <IconButton icon="x" label={t('Masquer les exemples')} tip={t('Masquer')} onClick={onHide} />}
    </div>
    <ul>{exampleLibraries.map(library => <li key={library.id}>
      <a className="example-library" href={libraryHref(library)}>
        <ExampleArt item={library} />
        <span className="example-text">
          <strong>{exampleName(library)}</strong>
          {!compact && <span className="example-about">{exampleDescription(library)}</span>}
          <small>{t('{count, plural, one {# playlist} other {# playlists}}', { count: library.playlists.length })} · {mediaCount(exampleCount(library))}</small>
        </span>
      </a>
    </li>)}</ul>
  </section>;
}

// Au-dessus des médias de l'utilisateur, qui peut masquer la rangée (réglage repris dans Paramètres).
export function ExampleRow() {
  const { showExamples } = useWorkspaceSettings();
  const [hidden, setHidden] = useState(false);
  function change(show: boolean) {
    setHidden(!show);
    try { changeWorkspaceSettings({ showExamples: show }); } catch { /* sans stockage : masqué jusqu'à la prochaine visite */ }
  }
  if (showExamples && !hidden) return <ExampleLibraries compact onHide={() => change(false)} />;
  return hidden ? <p className="examples-hidden" role="status">
    {t('Exemples masqués. Tu peux les réafficher dans Paramètres.')}
    <button type="button" className="secondary" autoFocus onClick={() => change(true)}><Icon name="history" />{t('Rétablir')}</button>
  </p> : null;
}

function ExampleTile({ playlist }: { playlist: ExamplePlaylist }) {
  const { saved, failed, busy, save } = useSaveExample(playlist);
  const name = exampleName(playlist);
  return <li className="example-tile">
    <a className="browse-card playlist-card" href={'#/exemple?id=' + playlist.id}>
      <ExampleArt item={playlist} />
      <strong>{name}</strong>
      <small>{mediaCount(playlist.items.length)}</small>
    </a>
    <IconButton icon={saved ? 'check' : 'plus'} className="tile-add" disabled={busy || saved} tip={saved ? t('Enregistrée') : t('Enregistrer')}
      label={t('Enregistrer {name}', { name })} onClick={() => void save()} />
    <small role="status">{saved && t('Enregistrée dans ta bibliothèque')}</small>
    {failed && <small role="alert">{t('Impossible d’enregistrer cette playlist dans ce navigateur.')}</small>}
  </li>;
}

function useSaveExample(playlist: ExamplePlaylist) {
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');
  return {
    saved: state === 'saved', failed: state === 'failed', busy: state === 'busy',
    async save() {
      setState('busy');
      try { await saveExamplePlaylist(playlist); setState('saved'); } catch { setState('failed'); }
    },
  };
}

// En-tête d'une playlist d'exemple en cours d'écoute.
export function ExamplePlaylistHero({ library, playlist, titleId }: { library: ExampleLibrary; playlist: ExamplePlaylist; titleId: string }) {
  const { saved, failed, busy, save } = useSaveExample(playlist);
  return <LibraryHero titleId={titleId} title={exampleName(playlist)} cover={<ExampleArt item={playlist} />}
    before={<a className="example-back" href={libraryHref(library)}>{t('Médiathèque : {name}', { name: exampleName(library) })}</a>}>
    <button type="button" className="secondary" disabled={busy || saved} onClick={() => void save()}>
      <Icon name={saved ? 'check' : 'plus'} />{saved ? t('Enregistrée dans ta bibliothèque') : t('Enregistrer dans ma bibliothèque')}
    </button>
    {failed && <p role="alert">{t('Impossible d’enregistrer cette playlist dans ce navigateur.')}</p>}
  </LibraryHero>;
}

// Page d'une médiathèque d'exemple ou, pour une adresse inconnue, la liste des exemples.
export function ExamplePage({ library }: { library?: ExampleLibrary }) {
  // Rien ne se lit ici : le lecteur vide ne sert qu'à la barre de navigation commune.
  const [player] = useState(() => createPlayer(() => document.body));
  const queue = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const reader = useRef<HTMLElement>(null);
  return <main>
    <header>
      <div className="brand"><Brand /></div>
      <WorkspaceDock view="explorer" shared={false} player={player} queue={queue} reader={reader} docked={false} onOpenReader={() => undefined} chooseFile={() => undefined} />
    </header>
    {library ? <section aria-labelledby="example-library-title">
      <BrandingLayer branding={library.branding} />
      <LibraryHero titleId="example-library-title" title={exampleName(library)} description={exampleDescription(library)} cover={<ExampleArt item={library} />}
        before={<a className="example-back" href="#/explorer">{t('Explorer')}</a>} />
      <CopyLibrary copy={() => copyExampleLibrary(library)} note={t('Médiathèque d’exemple. Copie-la pour la garder et la modifier.')} />
      <ul className="browse-grid" data-view="grid" aria-label={t('Playlists de la médiathèque')}>
        {library.playlists.map(playlist => <ExampleTile key={playlist.id} playlist={playlist} />)}
      </ul>
    </section> : <ExampleLibraries heading="h1" />}
  </main>;
}
