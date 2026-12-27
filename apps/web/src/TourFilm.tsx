import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import logo from '../../../packages/design/logos/logo-dark.svg';
import { CreateLink } from './BrowseMedia';
import { Icon, type IconName } from './Icon';
import { stories, type Story, type StoryId } from './tour-stories';
import { t } from './i18n';

// Les histoires de la vidéo, rejouées en direct dans la page : images fournies avec l'app, aucun média ni site appelé.
// Chaque élément est dessiné dans son état final ; les animations partent d'avant. Sans animation, la scène reste donc juste.

const art = (id: string) => `./examples/covers/${id}.webp`;
const at = (seconds: number, more?: Record<string, string | number>) => ({ '--at': `${seconds}s`, ...more }) as CSSProperties;

type Row = { source: string; title: string; image?: string; icon?: IconName; tone?: string };

function RowArt({ row }: { row: Row }) {
  return <span className="film-thumb" data-tone={row.tone}>{row.image ? <img src={art(row.image)} alt="" /> : <Icon name={row.icon!} />}</span>;
}

function RowLine({ row, className = '', style, children }: { row: Row; className?: string; style?: CSSProperties; children?: ReactNode }) {
  return <div className={'film-row ' + className} style={style}>
    <RowArt row={row} /><span className="film-row-text"><small>{row.source}</small><b>{row.title}</b></span>{children}
  </div>;
}

function Window({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={'film-window ' + className}><div className="film-bar"><i /><i /><i /><span>myopenflux.github.io</span></div>
    <div className="film-view">{children}</div></div>;
}

/** Curseur qui rejoint l'élément qui le contient, puis clique à l'instant donné. */
function Click({ when }: { when: number }) {
  return <span className="film-click" style={at(when)}><i /><svg viewBox="0 0 23 27"><path d="M2 2v20l5.4-4.8 3.6 8 3.6-1.6-3.6-7.8h7.5z" /></svg></span>;
}

function Typed({ text, when = 0.5 }: { text: string; when?: number }) {
  return <span className="film-typed" style={at(when, { '--letters': text.length })}>{text}</span>;
}

const clips = (): (Row & { link: string })[] => [
  { source: 'YouTube', title: 'Nou Lé Kontan', image: 'reunion-musique', link: 'youtube.com/nou-le-kontan' },
  { source: t('Podcast'), title: '40 ans de scène', icon: 'podcast', tone: 'violet', link: 'acast.com/40-ans-de-scene' },
  { source: 'MP3', title: t('Mon audio perso'), icon: 'headphones', tone: 'orange', link: 'mon-site.fr/audio.mp3' },
];

function AddScene({ index }: { index: number }) {
  const rows = clips();
  return <Window>
    <small className="film-label">{t('Lien du média')}</small>
    <div className="film-field"><Typed text={rows[index].link} /></div>
    <div className="film-button"><Icon name="plus" />{t('Ajouter à la playlist')}<Click when={2.2} /></div>
    <div className="film-rows">{rows.slice(0, index + 1).map((row, position) =>
      <RowLine key={row.link} row={row} className={position === index ? 'film-new' : ''} style={position === index ? at(2.6) : undefined} />)}</div>
  </Window>;
}

function Phone({ title, rows, every = 0, children }: { title: string; rows: Row[]; every?: number; children?: ReactNode }) {
  const last = every ? rows.length - 1 : 0;
  const shown = every ? rows : rows.slice(0, 1);
  return <div className="film-phone"><div className="film-screen">
    <b className="film-phone-title">{title}</b>
    <div className="film-playing">{shown.map((row, index) => <div key={row.title} className={index ? 'film-fade' : ''} style={at(index * every)}><RowArt row={row} /></div>)}</div>
    <div className="film-progress"><i /></div>
    <div className="film-controls"><Icon name="previous" /><span><Icon name="pause" /></span><Icon name="next" /></div>
    <div className="film-rows film-queue">
      <i className="film-cue" style={{ '--row': last, '--steps': last, '--every': `${every}s` } as CSSProperties} />
      {rows.map(row => <RowLine key={row.title} row={row} />)}
    </div>
  </div>{children}</div>;
}

function Pill({ text, className = '', when }: { text: string; className?: string; when: number }) {
  return <span className={'film-pill ' + className} style={at(when)}><Icon name="link" />{text}</span>;
}

const course = (): Row[] => [
  { source: 'YouTube', title: 'Talking about the office', image: 'anglais-bases' },
  { source: 'Google Drive', title: t('Mon cours filmé'), icon: 'film', tone: 'gold' },
  { source: t('Podcast'), title: 'Progresser en 5 minutes', image: 'anglais-podcasts' },
  { source: 'YouTube', title: 'Small Talk Practice', image: 'anglais-reunions' },
];

const island = (): Row[] => [
  { source: 'YouTube', title: 'Éruption du Piton', image: 'reunion-nature' },
  { source: t('Radio'), title: 'Radio Freedom', image: 'reunion-radios' },
  { source: 'Vimeo', title: 'La Réunion, île intense', image: 'reunion' },
  { source: 'YouTube', title: 'Cari au feu de bois', image: 'reunion-cuisine' },
];

function Page({ name, typed, logo: logoState, light, cover, tiles, action }: {
  name: string; typed?: boolean; logo?: 'new' | 'set'; light?: boolean; cover?: string; tiles: string[]; action?: ReactNode;
}) {
  return <div className="film-page" data-light={light || undefined}>
    <div className="film-hero">
      <span className="film-cover">{cover ? <img src={art(cover)} alt="" /> : <><b>BC</b>
        {logoState && <img className={logoState === 'new' ? 'film-logo-new' : ''} src="./examples/logos/bleu-corail.webp" alt="" />}</>}</span>
      <span className="film-hero-text"><b>{typed ? <Typed text={name} when={0.7} /> : name}</b><i /><i />{action}</span>
    </div>
    <div className="film-tiles">{tiles.map((tile, index) =>
      <span key={tile} className={typed ? 'film-rise' : ''} style={at(1.9 + index * 0.18)}><img src={art(tile)} alt="" /></span>)}</div>
  </div>;
}

const ocean = ['ocean-images', 'ocean-menaces', 'ocean-agir', 'ocean-enfants'];
const swatches = ['#0c0d12', '#3a1412', '#12301f', '#e3f5f6', '#fbf3e4', '#2a1440'];

/** La page d'un projet change de couleurs, comme une goutte qui s'étale depuis la pastille touchée. */
function ColorScene({ logo: withLogo }: { logo?: boolean }) {
  return <Window className="film-tall">
    <div className="film-layers" style={withLogo ? { '--logo-at': '3s' } as CSSProperties : undefined}><Page name="Bleu Corail" tiles={ocean} />
      <div className="film-splash" style={at(2.4)}><Page name="Bleu Corail" light logo={withLogo ? 'new' : undefined} tiles={ocean} /></div></div>
    <div className="film-swatches">{swatches.map((color, index) =>
      <span key={color} style={{ background: color }}>{index === 3 && <Click when={2.2} />}</span>)}</div>
  </Window>;
}

/** Des médias éparpillés, puis rangés dans une seule liste. */
function GatherScene() {
  const rows: Row[] = [clips()[0], clips()[1], { source: t('En direct'), title: 'Radio Freedom', icon: 'radio', tone: 'orange' },
    { source: 'Vimeo', title: 'Oceans 101', image: 'ocean-images' }, { source: 'Google Drive', title: t('Mon cours filmé'), icon: 'film', tone: 'gold' }];
  const from = [[-9, -1, -9, 2.3], [8, -3, 7, 2], [-7, 1, 6, 1.9], [9, 0, -6, 2.2], [-3, 1, -4, 1.8]];
  return <div className="film-gather">{rows.map((row, index) => {
    const [x, y, turn, scale] = from[index];
    return <RowLine key={row.title} row={row} style={at(index * 0.12, { '--x': `${x}em`, '--y': `${y}em`, '--turn': `${turn}deg`, '--scale': scale })} />;
  })}</div>;
}

/** L'accueil : une scène par usage, qui en montre l'essentiel. */
export function IntroScene({ id }: { id?: StoryId }) {
  if (!id) return <GatherScene />;
  if (id === 'medias') return <Phone title={t('Ma playlist')} rows={clips()} every={1.2} />;
  if (id === 'projet') return <ColorScene logo />;
  if (id === 'mediatheque') return <div className="film-stack"><Scene id={id} step={0} />
    <span className="film-pill film-copied" style={at(2.3)}><Icon name="check" />{t('Enregistrée dans ta bibliothèque')}</span></div>;
  return <Scene id={id} step={1} />;
}

function Scene({ id, step }: { id: StoryId; step: number }) {
  if (id === 'medias') return step < 3 ? <AddScene index={step} /> : <Phone title={t('Ma playlist')} rows={clips()} every={1.6} />;
  if (id === 'cours') {
    const name = t('Anglais, semaine 1');
    if (step === 0) return <Window><b className="film-title">{name}</b>
      <div className="film-rows">{[0, 2, 1, 3].map((row, position) => <RowLine key={row} row={course()[row]}
        className={'film-rise' + (position === 1 ? ' film-lift' : position === 2 ? ' film-lower' : '')} style={at(0.3 + [0, 2, 1, 3][position] * 0.35)}>
        <Icon name="grip" /></RowLine>)}</div></Window>;
    if (step === 1) return <div className="film-share">
      <Window className="film-short"><div className="film-share-head"><span className="film-thumb"><img src={art('anglais')} alt="" /></span><b className="film-title">{name}</b></div>
        <div className="film-button"><Icon name="link" />{t('Copier le lien')}<Click when={1.7} /></div>
        <small className="film-done film-rise" style={at(2)}><Icon name="check" />{t('Lien copié.')}</small></Window>
      <Pill text={name} className="film-fly" when={2.4} /></div>;
    return <Phone title={name} rows={course()}><Pill text={name} className="film-land" when={0.4} /></Phone>;
  }
  if (id === 'projet') {
    if (step === 0) return <Window className="film-tall"><Page name="Bleu Corail" typed tiles={ocean} /></Window>;
    if (step === 1) return <ColorScene />;
    if (step === 2) return <Window className="film-tall"><Page name="Bleu Corail" light logo="new" tiles={ocean} /></Window>;
    return <div className="film-duo"><Window className="film-tall"><Page name="Bleu Corail" light logo="set" tiles={ocean} /></Window>
      <div className="film-phone film-pop" style={at(0.8)}><div className="film-screen film-screen-page"><Page name="Bleu Corail" light logo="set" tiles={ocean} /></div></div></div>;
  }
  if (step === 0) return <Window className="film-tall"><Page name={t('La Réunion')} cover="reunion" tiles={['reunion-musique', 'reunion-radios', 'reunion-nature', 'reunion-cuisine']}
    action={<span className="film-button film-small"><Icon name="copy" />{t('Copier')}<Click when={2} /></span>} /></Window>;
  if (step === 1) return <Window><b className="film-title">{t('La Réunion')}</b>
    <div className="film-rows">{island().map((row, index) => index % 2 ? <div key={row.title} className="film-gone" style={at(1.6 + index * 0.65)}><RowLine row={row}>
      <span className="film-cross"><Icon name="x" /><Click when={1.3 + index * 0.65} /></span></RowLine></div>
      : <RowLine key={row.title} row={row}><span className="film-cross"><Icon name="x" /></span></RowLine>)}</div></Window>;
  if (step === 2) return <Window className="film-short"><div className="film-share-head"><span className="film-thumb"><img src={art('reunion-nature')} alt="" /></span>
    <small className="film-label">{t('Nom de la médiathèque')}</small></div>
    <div className="film-field film-rename"><span className="film-old" style={at(1.2)}>{t('La Réunion')}</span><Typed text={t('Mes volcans')} when={1.7} /></div></Window>;
  return <Phone title={t('Mes volcans')} rows={[island()[0], island()[2]]}><Pill text={t('Mes volcans')} className="film-leave" when={2} /></Phone>;
}

// Une phrase par ligne, mot à mot ; le point d'interrogation reste collé au mot qui le précède.
const sentences = (text: string) => text.replace(/ \?/g, '\u00a0?').split(/(?<=[.?]) /).map(line => line.split(' '));

/** Avance seule, pause, flèches du clavier et point de départ du focus : commun à l'accueil et aux histoires. */
export function useFilm(total: number, active = true) {
  const [step, setStep] = useState(0);
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [paused, setPaused] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowRight') setStep(value => Math.min(total, value + 1));
      if (event.key === 'ArrowLeft') setStep(value => Math.max(0, value - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total, active]);

  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    // Le bouton utilisé a pu disparaître : le clavier repart du titre.
    if (!document.activeElement || ['BODY', 'DIALOG'].includes(document.activeElement.tagName)) heading.current?.focus({ preventScroll: true });
  }, [step]);

  return { step, setStep, still, paused, setPaused, heading, total };
}

type Film = ReturnType<typeof useFilm>;

export function FilmSegments({ film: { step, setStep, still, total }, label }: { film: Film; label: string }) {
  return <div className="film-segments" role="img" aria-label={label}>
    {Array.from({ length: total }, (_, index) => <span key={index} data-done={index < step || undefined}>
      {index === step && <i key={step} data-still={still || undefined} onAnimationEnd={() => setStep(index + 1)} />}</span>)}
  </div>;
}

export function FilmPause({ film: { step, still, paused, setPaused, total } }: { film: Film }) {
  if (still || step === total) return null;
  return <button type="button" onClick={() => setPaused(!paused)} aria-label={paused ? t('Reprendre') : t('Pause')}><Icon name={paused ? 'play' : 'pause'} /></button>;
}

/** Une phrase par ligne, qui arrive mot à mot. */
export function FilmWords({ text }: { text: string }) {
  return <>{sentences(text).map((words, line) => <span key={line}>{words.map((word, index) =>
    <span key={index}><span style={at(0.1 + line * 0.5 + index * 0.07)}>{word}</span>{' '}</span>)}</span>)}</>;
}

/** Une histoire en plein écran : elle avance seule, se met en pause et se parcourt à la main. */
export function TourFilm({ story }: { story: Story }) {
  const total = story.steps.length;
  const film = useFilm(total);
  const { step, setStep, paused, heading } = film;
  const ended = step === total;
  const next = stories[(stories.indexOf(story) + 1) % stories.length];

  const say = ended ? t('Sans compte. Sans inscription. Juste un lien.') : t(story.steps[step].say);
  return <div className="film" role="main" data-story={ended ? 'fin' : story.id} data-paused={paused || undefined}>
    <FilmSegments film={film} label={ended ? t('Parcours terminé') : t('Étape {current} sur {total}', { current: step + 1, total })} />
    <div className="film-top">
      <p><Icon name={story.icon} />{t(story.name)}</p>
      <FilmPause film={film} />
      <a href="#/explorer" aria-label={t('Quitter le parcours')}><Icon name="x" /></a>
    </div>
    <div className="film-scene" key={step} data-end={ended || undefined}>
      <div className="film-say" aria-live="polite">
        <h1 ref={heading} tabIndex={-1}><FilmWords text={say} /></h1>
        {ended && <div className="film-end">
          <img src={logo} alt="MyOpenFlux" />
          <a className="film-main" href={`#/parcours?histoire=${story.id}`}><Icon name="sparkles" />{t('Essayer moi-même')}</a>
          <CreateLink />
          <a href={`#/parcours?histoire=${next.id}&film=1`}><Icon name="play" />{t('Voir « {name} »', { name: t(next.name) })}</a>
        </div>}
      </div>
      <div className="film-art" aria-hidden="true">{ended
        ? <div className="film-wall">{['reunion-musique', 'ocean', 'anglais-podcasts', 'reunion', 'ia-radios', 'ocean-enfants', 'anglais-bases', 'reunion-nature', 'ocean-images'].map((id, index) =>
          <img key={id} src={art(id)} alt="" style={at(index * 0.08)} />)}</div>
        : <Scene id={story.id} step={step} />}</div>
    </div>
    <div className="film-nav">
      {step > 0 && <button type="button" onClick={() => setStep(step - 1)}><Icon name="previous" />{t('Retour')}</button>}
      {!ended && <button type="button" className="film-next" onClick={() => setStep(step + 1)}>{t('Suivant')}<Icon name="next" /></button>}
    </div>
  </div>;
}
