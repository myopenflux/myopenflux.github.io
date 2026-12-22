import { useState, type FormEvent } from 'react';
import { type preparePublication, type prepareLibraryPublication } from '../../../packages/sharing/src/mof';
import { copyNamedLink } from './copy-link';
import { downloadBlob } from './download';
import { supportsDeviceFolders } from './device-folder';
import { savePublicationInFolder } from './publication-folder';
import { readPublicationAddress, rememberPublicationAddress } from './publication-address';
import { EmbedBuilder } from './EmbedBuilder';
import { getLocale, t } from './i18n';

export type Publication = (ReturnType<typeof preparePublication> & { name: string }) | ReturnType<typeof prepareLibraryPublication>;

export function PublishPlaylist({ publication, onClose }: { publication: Publication; onClose(): void }) {
  const isLibrary = 'playlists' in publication;
  const [rememberedAddress, setRememberedAddress] = useState(() => readPublicationAddress(publication.id));
  const [url, setUrl] = useState(rememberedAddress);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportingHtml, setExportingHtml] = useState(false);
  const [instantLink, setInstantLink] = useState('');
  const [instantMessage, setInstantMessage] = useState('');
  const [creatingInstantLink, setCreatingInstantLink] = useState(false);
  const [savingFile, setSavingFile] = useState(false);
  const [folderMessage, setFolderMessage] = useState('');
  const [folderError, setFolderError] = useState('');

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!publication.blob) return;
    setBusy(true);
    setLink('');
    setError('');
    setMessage('');
    try {
      const [{ catalogUrl }, { verifyPublication, makeLibraryLink, makePlayerLink }] = await Promise.all([
        import('../../../packages/sharing/src/mof'), import('../../../packages/sharing/src/public-reader'),
      ]);
      const source = catalogUrl(url);
      const remote = await verifyPublication(source, publication.blob, isLibrary);
      setLink(isLibrary ? makeLibraryLink(source, remote.id) : makePlayerLink(source));
      const remembered = rememberPublicationAddress(publication.id, source.href);
      if (remembered) setRememberedAddress(source.href);
      setUrl(source.href);
      setMessage(t('{kind} en ligne vérifiée : « {name} ».{note}', { kind: isLibrary ? t('Médiathèque') : t('Playlist'), name: remote.name, note: remembered ? '' : ' ' + t('Le navigateur n’a pas pu mémoriser l’adresse.') }));
    } catch (issue) {
      setError(issue instanceof Error ? t(issue.message) : t('Impossible de vérifier ce lien.'));
    } finally {
      setBusy(false);
    }
  }

  async function downloadHtml() {
    if (!publication.blob) return;
    setExportingHtml(true);
    setError('');
    try {
      const { exportHtmlLibrary, exportHtmlPlaylist } = await import('../../../packages/sharing/src/html-playlist');
      const exportHtml = isLibrary ? exportHtmlLibrary : exportHtmlPlaylist;
      const html = await exportHtml(publication.blob, location.href, getLocale());
      downloadBlob(html, publication.filename.replace(/\.mof$/, '.html'));
    } catch (issue) {
      setError(issue instanceof Error ? t(issue.message) : t('Impossible de créer le fichier HTML.'));
    } finally {
      setExportingHtml(false);
    }
  }

  async function savePublicFile() {
    if (!publication.blob) return;
    setSavingFile(true);
    setFolderMessage('');
    setFolderError('');
    try {
      const folder = await savePublicationInFolder({
        filename: publication.filename, id: publication.id, revision: publication.revision,
        blob: publication.blob, kind: isLibrary ? 'library' : 'playlist',
      });
      if (folder) setFolderMessage(t('Fichier public enregistré dans « {folder} ». Envoie {filename} vers ton hébergement pour mettre à jour le lien.', { folder, filename: publication.filename }));
    } catch (issue) {
      setFolderError(issue instanceof Error && issue.name === 'Error' ? t(issue.message)
        : t('Impossible d’écrire dans ce dossier. Vérifie ses autorisations ou télécharge le fichier public.'));
    } finally {
      setSavingFile(false);
    }
  }

  async function createInstantLink() {
    if (!publication.blob) return;
    setInstantMessage('');
    if (location.protocol !== 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
      setInstantMessage(t('Ouvre MyOpenFlux à son adresse publique HTTPS pour créer ce lien.'));
      return;
    }
    setCreatingInstantLink(true);
    try {
      const { packShared, shareAddress } = await import('../../../packages/sharing/src/embed-link');
      const { link: instant } = shareAddress('playlist', await packShared(await publication.blob.arrayBuffer()), location.href);
      setInstantLink(instant);
      if (!instant) setInstantMessage(t('La playlist est trop longue pour un lien instantané. Télécharge le fichier HTML ou crée un lien actualisable.'));
    } catch {
      setInstantMessage(t('Impossible de créer le lien instantané. Réessaie ou télécharge le fichier HTML.'));
    } finally {
      setCreatingInstantLink(false);
    }
  }

  async function copy(value: string, report: (message: string) => void) {
    try {
      await copyNamedLink(value, publication.name);
      report(t('Lien copié.'));
    } catch {
      report(t('Sélectionne le lien dans le champ et copie-le manuellement.'));
    }
  }

  return (
    <section className="publish-panel" aria-labelledby="publication-title">
      <div className="queue-heading">
        <h3 id="publication-title">{t('Publier «')} {publication.name} »</h3>
        <button type="button" className="secondary playlist-import" onClick={onClose}>{t('Fermer')}</button>
      </div>
      {publication.included.length > 0 && <p>{t('Les titres et liens suivants seront publics, y compris les liens non répertoriés.')}</p>}
      {isLibrary ? publication.playlists.map((playlist, index) => <details key={index} className="library-publication-preview">
        <summary>{playlist.name} · {playlist.included.length ? t('{count, plural, one {# média publiable} other {# médias publiables}}', { count: playlist.included.length }) : t('playlist exclue')}</summary>
        <PublicMediaPreview included={playlist.included} excluded={playlist.excluded} />
      </details>) : <PublicMediaPreview included={publication.included} excluded={publication.excluded} />}
      {publication.blob ? <>
        {!isLibrary && <><div className="share-result">
          <button type="button" className="secondary" disabled={creatingInstantLink} onClick={createInstantLink}>
            {creatingInstantLink ? t('Création…') : t('Créer un lien instantané')}
          </button>
          <p>{t('Le lien ouvre une copie de la playlist telle qu’elle est aujourd’hui. Toute personne qui le reçoit peut l’ouvrir.')}</p>
          {instantLink && <>
            <label>{t('Lien instantané')}<input value={instantLink} readOnly onFocus={event => event.currentTarget.select()} /></label>
            <button type="button" className="secondary" onClick={() => void copy(instantLink, setInstantMessage)}>{t('Copier le lien instantané')}</button>
            <a href={instantLink} target="_blank" rel="noopener noreferrer">{t('Ouvrir la copie')}</a>
          </>}
          <p aria-live="polite" className="playlist-message">{instantMessage}</p>
        </div></>}
        <button type="button" className="secondary" disabled={exportingHtml} onClick={downloadHtml}>
          {exportingHtml ? t('Préparation…') : isLibrary ? t('Télécharger la médiathèque HTML') : t('Télécharger la playlist HTML')}
        </button>
        <p>{t('Envoie le fichier HTML. Un double-clic ouvre cette copie de')} {isLibrary ? t('la médiathèque') : t('la playlist')} {t('dans le navigateur.')}</p>
        <div className="controls">
          <button type="button" onClick={() => {
            if (publication.blob) downloadBlob(publication.blob, publication.filename);
          }}>{t('Télécharger le fichier public')}</button>
          {supportsDeviceFolders && <button type="button" className="secondary" disabled={savingFile}
            onClick={() => void savePublicFile()}>{savingFile ? t('Enregistrement…') : t('Enregistrer dans un dossier de publication')}</button>}
        </div>
        {folderMessage && <p role="status">{folderMessage}</p>}
        {folderError && <p role="alert">{folderError}</p>}
        <p>{t('Dépose ce fichier sur ton hébergement public. Pour actualiser le partage, remplace le fichier à la même adresse.')}</p>
        <form aria-label={t('Vérifier l’adresse publique')} onSubmit={verify} className="playlist-form">
          <label>{t('Adresse HTTPS du fichier publié')}<input type="url" required value={url} disabled={busy}
            onChange={event => { setUrl(event.currentTarget.value); setLink(''); setMessage(''); setError(''); }} /></label>
          {rememberedAddress && url === rememberedAddress && <p>{t('Adresse mémorisée dans ce navigateur.')}</p>}
          <button type="submit" disabled={busy}>{busy ? t('Vérification…') : t('Vérifier et créer le lien')}</button>
        </form>
        {link && <div className="share-result">
          <label>{t('Lien de lecture')}<input value={link} readOnly onFocus={event => event.currentTarget.select()} /></label>
          <button type="button" className="secondary" onClick={() => void copy(link, setMessage)}>{t('Copier le lien')}</button>
          <a href={link} target="_blank" rel="noopener noreferrer">{t('Ouvrir le lecteur')}</a>
          {!isLibrary && <EmbedBuilder source={url.trim()} />}
          {['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) &&
            <p>{t('Ce lien est un aperçu local. Pour le partager, utilise MyOpenFlux depuis son adresse publique.')}</p>}
        </div>}
      </> : <p>{t('Aucun média publiable dans')} {isLibrary ? t('cette médiathèque') : t('cette playlist')}.</p>}
      {error && <p role="alert">{error}</p>}
      <p aria-live="polite" className="playlist-message">{message}</p>
    </section>
  );
}


function PublicMediaPreview({ included, excluded }: Pick<Publication, 'included' | 'excluded'>) {
  return <>
    {included.length > 0 && <ul className="publication-sources">{included.map((item, index) =>
      <li key={index}><strong>{item.title}</strong><small>{item.url}</small></li>
    )}</ul>}
    {excluded.length > 0 && <>
      <h4>{t('Médias exclus')}</h4>
      <ul className="publication-sources">{excluded.map((item, index) =>
        <li key={index}><strong>{item.title}</strong><small>{item.reason}</small></li>
      )}</ul>
    </>}
  </>;
}
