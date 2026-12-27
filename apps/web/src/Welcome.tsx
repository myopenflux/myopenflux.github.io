import { useEffect, useRef, useState } from 'react';
import logo from '../../../packages/design/logos/logo-dark.svg';
import { Icon } from './Icon';
import { t } from './i18n';
import { StoryCards } from './StoryCards';
import { stories } from './tour-stories';
import { FilmPause, FilmSegments, FilmWords, IntroScene, useFilm } from './TourFilm';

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

/** Accueil à la première ouverture d'Explorer ou sur demande : une seule intro animée, que l'on quitte quand on veut. */
export function Welcome({ firstVisit }: { firstVisit: boolean }) {
  const [open, setOpen] = useState(() => firstVisit && !wasSeen());
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(openEvent, show);
    return () => window.removeEventListener(openEvent, show);
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      element.querySelector('h2')?.focus();
    }
    if (!open && element.open) element.close();
  }, [open]);

  function close() {
    markWelcomeSeen();
    setOpen(false);
  }

  return <dialog ref={dialog} className="welcome" aria-labelledby="welcome-title"
    onCancel={event => { event.preventDefault(); close(); }}>
    {open && <Intro onClose={close} />}
  </dialog>;
}

function Intro({ onClose }: { onClose(): void }) {
  const film = useFilm(stories.length + 1);
  const { step, setStep, paused, heading, total } = film;
  const ended = step === total;
  const story = ended ? undefined : stories[step - 1];

  function start() {
    onClose();
    location.hash = '#/explorer';
  }

  return <div className="film film-intro" data-story={story?.id} data-paused={paused || undefined}>
    <FilmSegments film={film} label={ended ? t('Présentation terminée') : t('Écran {current} sur {total}', { current: step + 1, total })} />
    <div className="film-top">
      <img src={logo} alt="MyOpenFlux" />
      <FilmPause film={film} />
      {!ended && <button type="button" className="film-skip" onClick={onClose}>{t('Passer')}</button>}
    </div>
    <div className="film-scene" key={step} data-choice={ended || undefined}>
      <div className="film-say" aria-live="polite">
        {story && <p className="film-tag"><Icon name={story.icon} />{t(story.name)}</p>}
        <h2 id="welcome-title" ref={heading} tabIndex={-1}><FilmWords text={ended ? t('À toi de jouer') : story ? t(story.about) : t('Tout ce que tu veux regarder, écouter, apprendre.')} /></h2>
        {step === 0 && <p>{t('Réuni au même endroit. Et à partager d’un simple lien.')}</p>}
      </div>
      {ended ? <div className="film-choice"><StoryCards onChoose={onClose} /></div>
        : <div className="film-art" aria-hidden="true"><IntroScene id={story?.id} /></div>}
    </div>
    <div className="film-nav">
      {step > 0 && <button type="button" className="film-back" aria-label={t('Retour')} onClick={() => setStep(step - 1)}><Icon name="previous" /></button>}
      {story && <a className="film-main" href={'#/parcours?histoire=' + story.id} onClick={onClose}><Icon name="sparkles" />{t('Essayer')}</a>}
      {ended ? <button type="button" className="film-next" onClick={start}>{t('Commencer')}</button>
        : <button type="button" className="film-next" onClick={() => setStep(step + 1)}>{t('Suivant')}<Icon name="next" /></button>}
    </div>
  </div>;
}
