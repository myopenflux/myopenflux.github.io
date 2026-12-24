import { useEffect, useRef, useState } from 'react';
import { t } from './i18n';
import { Icon } from './Icon';
import { StoryCards } from './StoryCards';

const seenKey = 'mof-welcome-seen';
const openEvent = 'mof-welcome-open';

function wasSeen() {
  try { return localStorage.getItem(seenKey) === '1'; } catch { return true; }
}

export function markWelcomeSeen() {
  try { localStorage.setItem(seenKey, '1'); } catch { /* préférence facultative */ }
}

/** Rouvre la présentation (Paramètres, « Revoir la présentation »). */
export function openWelcome() {
  window.dispatchEvent(new Event(openEvent));
}

const slides = [
  { icon: 'library', title: 'Tout ce que tu veux regarder, écouter, apprendre.',
    body: 'Réuni au même endroit. Et à partager d’un simple lien.',
    note: 'YouTube, Vimeo, MP3, podcasts, radios, tes fichiers, Google Drive, Dropbox, ton serveur.' },
  { icon: 'share', title: 'Partage-les, à tes couleurs.',
    body: 'Envoie une playlist par un simple lien, intègre-la à ton site web ou publie une médiathèque entière. Ajoute ta couleur, ton logo et ton fond.', note: '' },
  { icon: 'sparkles', title: 'À toi de jouer', body: '', note: '' },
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
    markWelcomeSeen();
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
    {!last && <div className="welcome-icon" aria-hidden="true"><Icon name={slide.icon} /></div>}
    <h2 id="welcome-title">{t(slide.title)}</h2>
    {slide.body && <p>{t(slide.body)}</p>}
    {slide.note && <p className="welcome-note">{t(slide.note)}</p>}
    {last && <>
      <StoryCards onChoose={() => close()} />
      <p className="welcome-note">{t('Sans compte. Tes playlists restent sur ton appareil tant que tu ne les partages pas.')}</p>
    </>}
    <div className="welcome-dots" role="img" aria-label={t('Écran {current} sur {total}', { current: step + 1, total: slides.length })}>
      {slides.map((item, index) => <span key={item.title} data-active={index === step || undefined} />)}
    </div>
    <div className="welcome-actions">
      {step > 0 && <button type="button" className="secondary" onClick={() => setStep(step - 1)}>{t('Retour')}</button>}
      {last ? <button type="button" onClick={() => close('#/explorer')}>{t('Commencer')}</button>
        : <button type="button" onClick={() => setStep(step + 1)}>{t('Suivant')}</button>}
    </div>
  </dialog>;
}
