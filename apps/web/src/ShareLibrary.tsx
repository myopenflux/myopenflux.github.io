import { useEffect, useState } from 'react';
import { readLibraryForPublication } from '../../../packages/storage/src/playlists';
import type { prepareLibraryPublication } from '../../../packages/sharing/src/mof';
import { downloadBlob } from './download';
import { Icon } from './Icon';
import { QrCode } from './QrCode';
import { getLocale, t } from './i18n';

const localHosts = ['localhost', '127.0.0.1', '[::1]'];
// Au-delà, le lien reste valable mais certaines messageries refusent un message aussi long.
const comfortableLength = 2000;

type Prepared = { publication: ReturnType<typeof prepareLibraryPublication>; link: string; size: number };

/** Contenu de la feuille « Partager » pour une médiathèque : choix des playlists, puis un seul bouton. */
export function ShareLibrary({ id, customizable, onClose }: { id: string; customizable: boolean; onClose(): void }) {
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof readLibraryForPublication>>>();
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set());
  const [prepared, setPrepared] = useState<Prepared>();
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true;
    void readLibraryForPublication(id).then(result => { if (current) setLibrary(result); })
      .catch(() => { if (current) setError(t('Impossible de charger tes playlists dans ce navigateur.')); });
    return () => { current = false; };
  }, [id]);

  // Le lien est prêt avant le clic : la copie est immédiate, et la limite de taille se voit en cochant.
  useEffect(() => {
    if (!library) return;
    let current = true;
    setPrepared(undefined);
    setCopied(false);
    setMessage('');
    setError('');
    void (async () => {
      const [{ prepareLibraryPublication }, { makeInstantLibraryLink }] = await Promise.all([
        import('../../../packages/sharing/src/mof'), import('../../../packages/sharing/src/embed-link'),
      ]);
      const publication = prepareLibraryPublication(library.id, t(library.name),
        library.playlists.filter(playlist => !leftOut.has(playlist.id)), library.branding);
      const instant = publication.blob
        ? await makeInstantLibraryLink(await publication.blob.arrayBuffer(), location.href) : { link: '', size: 0 };
      if (current) setPrepared({ publication, ...instant });
    })().catch(() => { if (current) setError(t('Impossible de préparer le lien.')); });
    return () => { current = false; };
  }, [library, leftOut]);

  function toggle(playlistId: string, included: boolean) {
    setLeftOut(before => {
      const next = new Set(before);
      if (included) next.delete(playlistId); else next.add(playlistId);
      return next;
    });
  }

  async function copy() {
    if (!prepared?.link) return;
    setCopied(true);
    try {
      await navigator.clipboard.writeText(prepared.link);
      setMessage(t('Lien copié.'));
    } catch {
      setMessage(t('Copie impossible : scanne le QR code ou sélectionne le lien.'));
    }
  }

  async function downloadPage() {
    const publication = prepared?.publication;
    if (!publication?.blob) return;
    setError('');
    try {
      const { exportHtmlLibrary } = await import('../../../packages/sharing/src/html-playlist');
      const html = await exportHtmlLibrary(publication.blob, location.href, getLocale());
      // La feuille est modale : on la ferme avant de déclencher le téléchargement.
      onClose();
      downloadBlob(html, publication.filename.replace(/\.mof$/, '.html'));
    } catch {
      setError(t('Impossible de créer le fichier HTML.'));
    }
  }

  const playlists = library?.playlists ?? [];
  const excluded = prepared?.publication.excluded.length ?? 0;
  const tooLong = Boolean(prepared && prepared.size > 1);
  return <>
    {playlists.length > 1 && <fieldset className="publication-options library-pick">
      <legend>{t('Playlists à partager')}</legend>
      {playlists.map(playlist => <label className="checkbox" key={playlist.id}>
        <input type="checkbox" checked={!leftOut.has(playlist.id)}
          onChange={event => toggle(playlist.id, event.currentTarget.checked)} />
        <span>{playlist.name}</span>
        <small>{t('{count, plural, one {# média} other {# médias}}', { count: playlist.entries.length })}</small>
      </label>)}
    </fieldset>}
    <button type="button" className="share-primary" disabled={!prepared?.link} onClick={() => { void copy(); }}>
      <Icon name="link" /> {t('Copier le lien')}
    </button>
    {tooLong && <div className="share-warning" role="status"><Icon name="info" />
      <p>{t('Trop de médias pour un seul lien ({percent} % de la limite). Décoche des playlists, ou envoie la page web ci-dessous.', { percent: Math.ceil(prepared!.size * 100) })}</p></div>}
    {prepared && !prepared.publication.blob && playlists.length > leftOut.size &&
      <p role="status" className="share-status">{t('Rien à partager : ces playlists ne contiennent que des fichiers de ton appareil ou des liens privés.')}</p>}
    {prepared?.publication.blob && excluded > 0 && <p className="share-warning"><Icon name="info" />
      {t('{count, plural, one {# média ne sera pas partagé : fichier de ton appareil ou lien privé.} other {# médias ne seront pas partagés : fichiers de ton appareil ou liens privés.}}', { count: excluded })}</p>}
    <p role="status" className="share-status">{message}</p>
    {copied && prepared?.link && <>
      {localHosts.includes(location.hostname) && <p className="hint">{t('Lien d’essai : il ne s’ouvre que sur cet ordinateur.')}</p>}
      {prepared.link.length > comfortableLength && <p className="hint">{t('Ce lien est long : Discord et Telegram peuvent le refuser. L’e-mail convient mieux.')}</p>}
      <label className="share-link">{t('Lien de la médiathèque')}
        <input value={prepared.link} readOnly onFocus={event => event.currentTarget.select()} /></label>
      <a href={prepared.link} target="_blank" rel="noopener noreferrer">{t('Voir comme un visiteur')}</a>
      <QrCode text={prepared.link} />
    </>}
    <p className="hint">{t('Le lien garde la médiathèque telle qu’elle est aujourd’hui.')}</p>
    <div className="share-more">
      {customizable && <a className="button-link" href={'#/studio?' + new URLSearchParams({ mediatheque: id, apparence: '1' })}>
        <Icon name="sparkles" /> {t('Couleur, logo et fond')}</a>}
      <button type="button" className="secondary" disabled={!prepared?.publication.blob} onClick={() => { void downloadPage(); }}>
        <Icon name="download" /> {t('Télécharger la page web')}</button>
      <a className="button-link" href={'#/studio?' + new URLSearchParams({ mediatheque: id })}>
        <Icon name="globe" /> {t('Publier en ligne')}</a>
    </div>
    {error && <p role="alert">{error}</p>}
  </>;
}
