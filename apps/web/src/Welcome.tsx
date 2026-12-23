import { useEffect, useRef, useState } from 'react';
import { t } from './i18n';
import { Icon } from './Icon';

const seenKey = 'mof-welcome-seen';
const openEvent = 'mof-welcome-open';

function wasSeen() {
  try { return localStorage.getItem(seenKey) === '1'; } catch { return true; }
}

function markSeen() {
  try { localStorage.setItem(seenKey, '1'); } catch { /* préférence facultative */ }
}

/** Rouvre la présentation (Paramètres, « Revoir la présentation »). */
export function openWelcome() {
  window.dispatchEvent(new Event(openEvent));
}

const slides = [
  { icon: 'library', title: 'Toutes tes sources, dans tes playlists.',
    body: 'Mélange YouTube, Vimeo, MP3, radios, tes fichiers et ton espace personnel (Google Drive, Dropbox, ton serveur) dans une même playlist. Range tes playlists en médiathèques.' },
  { icon: 'share', title: 'Partage-les, à tes couleurs.',
    body: 'Envoie une playlist par un simple lien, intègre-la à ton site web ou publie une médiathèque entière. Ajoute ta couleur, ton logo et ton fond.' },
  { icon: 'sparkles', title: 'À toi de jouer', body: '' },
] as const;

const uses = [
  ['Pour toi :', 'toute ta musique, réunie même si elle vient de plusieurs plateformes.'],
  ['Pour tes cours :', 'vidéos, podcasts et audios d’un module, au même endroit.'],
  ['Pour ton équipe ou ton site :', 'un espace de ressources à ton image, que chacun peut suivre.'],
] as const;

/** Présentation en trois écrans, à la première ouverture d'Explorer ou sur demande. */
export function Welcome({ firstVisit }: { firstVisit: boolean }) {
  const [open, setOpen] = useState(() => firstVisit && !wasSeen());
  const [step, setStep] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const show = () => { setStep(0); setOpen(true); };
    window.addEventListener(openEvent, show);
    return () => window.removeEventListener(openEvent, show);
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  function close(target?: string) {
    markSeen();
    setOpen(false);
    if (target) location.hash = target;
  }

  const slide = slides[step];
  const last = step === slides.length - 1;
  return <dialog ref={dialog} className="welcome" aria-labelledby="welcome-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    <div className="welcome-top">
      <span className="welcome-brand"><img src="./icons/icon.svg" alt="" width="28" height="28" />MyOpenFlux</span>
      {!last && <button type="button" className="secondary welcome-skip" onClick={() => close()}>{t('Passer')}</button>}
    </div>
    <div className="welcome-icon" aria-hidden="true"><Icon name={slide.icon} /></div>
    <h2 id="welcome-title">{t(slide.title)}</h2>
    {slide.body && <p>{t(slide.body)}</p>}
    {last && <>
      <ul className="welcome-uses">
        {uses.map(([who, what]) => <li key={who}><strong>{t(who)}</strong> {t(what)}</li>)}
      </ul>
      <p className="welcome-note">{t('Sans compte. Tes playlists restent sur ton appareil tant que tu ne les partages pas.')}</p>
    </>}
    <div className="welcome-dots" role="img" aria-label={t('Écran {current} sur {total}', { current: step + 1, total: slides.length })}>
      {slides.map((item, index) => <span key={item.title} data-active={index === step || undefined} />)}
    </div>
    <div className="welcome-actions">
      {step > 0 && <button type="button" className="secondary" onClick={() => setStep(step - 1)}>{t('Retour')}</button>}
      {last ? <>
        <button type="button" className="secondary" onClick={() => close('#/exemple-mediatheque?id=ia')}>{t('Essayer un exemple')}</button>
        <button type="button" onClick={() => close('#/?ajouter=1')}>{t('Commencer')}</button>
      </> : <button type="button" onClick={() => setStep(step + 1)}>{t('Suivant')}</button>}
    </div>
  </dialog>;
}
