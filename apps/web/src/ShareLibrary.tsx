import { useEffect, useState } from 'react';
import { readLibraryForPublication } from '../../../packages/storage/src/playlists';
import type { prepareLibraryPublication } from '../../../packages/sharing/src/mof';
import { planShare, type SharePlan } from '../../../packages/sharing/src/share-link';
import { CopyLink } from './CopyLink';
import { downloadBlob } from './download';
import { Icon } from './Icon';
import { getLocale, t } from './i18n';

type Prepared = { publication: ReturnType<typeof prepareLibraryPublication>; plan?: SharePlan };

/** Contenu de la feuille « Partager » pour une médiathèque : choix des playlists, puis un seul bouton. */
export function ShareLibrary({ id, customizable, onClose }: { id: string; customizable: boolean; onClose(): void }) {
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof readLibraryForPublication>>>();
  const [leftOut, setLeftOut] = useState<Set<string>>(new Set());
  const [prepared, setPrepared] = useState<Prepared>();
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
    setError('');
    void (async () => {
      const { prepareLibraryPublication } = await import('../../../packages/sharing/src/mof');
      const publication = prepareLibraryPublication(library.id, t(library.name),
        library.playlists.filter(playlist => !leftOut.has(playlist.id)), library.branding, library);
      const plan = publication.blob && await planShare('library', await publication.blob.arrayBuffer(), location.href);
      if (current) setPrepared({ publication, plan });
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
  const plan = prepared?.plan;
  const tooLong = Boolean(plan && !plan.shortable && plan.size > 1);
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
    <CopyLink kind="library" name={prepared?.publication.name ?? ''} plan={plan} />
    {tooLong && <div className="share-warning" role="status"><Icon name="info" />
      <p>{t('Trop de médias pour un seul lien ({percent} % de la limite). Décoche des playlists, ou envoie la page web ci-dessous.', { percent: Math.ceil(plan!.size * 100) })}</p></div>}
    {prepared && !prepared.publication.blob && playlists.length > leftOut.size &&
      <p role="status" className="share-status">{t('Rien à partager : ces playlists ne contiennent que des fichiers de ton appareil ou des liens privés.')}</p>}
    {prepared?.publication.blob && excluded > 0 && <p className="share-warning"><Icon name="info" />
      {t('{count, plural, one {# média ne sera pas partagé : fichier de ton appareil ou lien privé.} other {# médias ne seront pas partagés : fichiers de ton appareil ou liens privés.}}', { count: excluded })}</p>}
    <p className="hint">{t('Le lien garde la médiathèque telle qu’elle est aujourd’hui.')}
      {(library?.description || library?.credit) && <> {t('Sa description et son crédit y sont visibles.')}</>}</p>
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
