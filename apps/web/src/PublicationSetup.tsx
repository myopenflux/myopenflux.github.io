import { useRef, useState, type FormEvent } from 'react';
import { publicationFilename } from '../../../packages/sharing/src/publication-name';
import { playlistLibraryId, type MediaLibrary, type PlaylistSummary } from '../../../packages/storage/src/playlists';
import { downloadBlob } from './download';
import { t } from './i18n';
import { InfoTip } from './InfoTip';

type Props = { playlists: PlaylistSummary[]; libraries: MediaLibrary[] };

function isAbsolutePath(value: string) {
  return /^(?:\/|[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\]+)/.test(value);
}

export function PublicationSetup({ playlists, libraries }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [source, setSource] = useState('');
  const [repository, setRepository] = useState('');
  const [destination, setDestination] = useState('playlists');
  const [error, setError] = useState('');
  const [downloaded, setDownloaded] = useState(false);

  const groups = [
    { name: t('Playlists'), items: playlists.map(item => ({ name: item.name, file: publicationFilename('playlist', item.id) })) },
    { name: t('Médiathèques'), items: libraries.filter(item => playlists.some(playlist => playlistLibraryId(playlist) === item.id))
      .map(item => ({ name: item.name, file: publicationFilename('library', item.id) })) },
  ];
  const files = groups.flatMap(group => group.items).filter(item => selected.includes(item.file));

  function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setDownloaded(false);
    const root = source.trim();
    const repo = repository.trim();
    const folder = destination.trim();
    if (!isAbsolutePath(root) || !isAbsolutePath(repo)) {
      setError(t('Saisis les chemins absolus du dossier des fichiers publics et du clone GitHub.'));
      return;
    }
    if (!folder.split('/').every(segment => /^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(segment))) {
      setError(t('Saisis un chemin relatif dans le dépôt, par exemple docs/playlists.'));
      return;
    }
    const separator = root.startsWith('/') ? '/' : '\\';
    const publications = files.map(item => ({
      file: root.replace(/[\\/]+$/, '') + separator + item.file,
      repository: repo,
      folder,
    }));
    downloadBlob(new Blob([JSON.stringify({ publications }, null, 2) + '\n'], { type: 'application/json' }), 'publications.json');
    setDownloaded(true);
  }

  return <>
    <span className="with-info">
      <button type="button" className="secondary playlist-import" onClick={() => dialog.current?.showModal()}>
        {t('Préparer la synchronisation GitHub')}
      </button>
      <InfoTip topic={t('Synchronisation GitHub')}>{t('Publie tes playlists dans ton propre dépôt GitHub pour leur donner une adresse web permanente à partager. Il faut un compte GitHub ; rien ne passe par un serveur de MyOpenFlux.')}</InfoTip>
    </span>
    <dialog ref={dialog} className="workspace-backup" aria-labelledby="publication-setup-title">
      <h3 id="publication-setup-title">{t('Synchronisation GitHub')}</h3>
      <p>{t('Enregistre d’abord les fichiers publics .mof dans le dossier que tu vas renseigner.')}</p>
      <form className="playlist-form" onSubmit={download} onChange={() => { setError(''); setDownloaded(false); }}>
        {groups.filter(group => group.items.length > 0).map(group => <fieldset className="publication-options" key={group.name}>
          <legend>{group.name}</legend>
          {group.items.map(item => <label className="checkbox" key={item.file}>
            <input type="checkbox" checked={selected.includes(item.file)} onChange={event => {
              const checked = event.currentTarget.checked;
              setSelected(items => checked ? [...items, item.file] : items.filter(file => file !== item.file));
            }} /><span>{item.name}</span>
          </label>)}
        </fieldset>)}
        <label>{t('Dossier local des fichiers publics')}<input value={source} required placeholder={t('/chemin/vers/Publications')}
          onChange={event => setSource(event.currentTarget.value)} /></label>
        <label>{t('Dossier du clone GitHub')}<input value={repository} required placeholder={t('/chemin/vers/catalogue')}
          onChange={event => setRepository(event.currentTarget.value)} /></label>
        <label>{t('Dossier de destination dans le dépôt')}<input value={destination} required
          onChange={event => setDestination(event.currentTarget.value)} /></label>
        {error && <p role="alert">{error}</p>}
        {downloaded && <p role="status">{t('Configuration téléchargée. Lance la commande de surveillance en simulation pour vérifier les destinations.')}</p>}
        <div className="backup-actions">
          <button type="submit" disabled={!files.length}>{t('Télécharger publications.json')}</button>
          <button type="button" className="secondary" onClick={() => dialog.current?.close()}>{t('Fermer')}</button>
        </div>
      </form>
    </dialog>
  </>;
}
