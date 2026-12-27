import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import { createPlayer } from '../../../packages/player/src/controller';
import type { Media } from '../../../packages/player/src/media';
import { planShare } from '../../../packages/sharing/src/share-link';
import { skins } from '../../../packages/sharing/src/skin';
import { normalizeBranding, type Branding } from '../../../packages/storage/src/library-identity';
import { sourceLabel } from '../../../packages/storage/src/media-selection';
import { copyPublicLibrary, savePlaylist } from '../../../packages/storage/src/playlists';
import { AddMedia } from './AddMedia';
import { Brand } from './Brand';
import { BrandingLayer } from './BrandingLayer';
import { CreateLink } from './BrowseMedia';
import { copyNamedLink } from './copy-link';
import { exampleCover, exampleDescription, exampleEntries, exampleName, findExampleLibrary } from './example-libraries';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { PlaybackPanel } from './PlaybackPanel';
import { LibraryHero } from './PublicLibrary';
import { QueueItem } from './QueueList';
import { useRowDrag } from './row-drag';
import { SharedCover } from './SharedCover';
import { SkinPicker } from './SkinPicker';
import { StoryCards } from './StoryCards';
import { MediaThumb } from './Thumb';
import { courseEntries, findStory, isPlayable, logoImage, receivedEntries, sampleMedia, samples, trialLogo, type Story } from './tour-stories';
import { TourFilm } from './TourFilm';
import { markWelcomeSeen } from './Welcome';
import { WorkspaceDock } from './WorkspaceDock';
import { t } from './i18n';

const mediaCount = (count: number) => t('{count, plural, one {# média} other {# médias}}', { count });

/**
 * Parcours de présentation : l'essai, et l'histoire en images à la demande (TourFilm). La personne y fait les vrais gestes, avec les composants de l'app, mais sur une démo
 * gardée en mémoire : ni sa bibliothèque ni sa file ne changent, sauf si elle choisit de garder la démo à la fin.
 */
export function Tour({ id, film }: { id: string; film: boolean }) {
  const story = findStory(id);
  // Rien ne se lit ici : le lecteur vide ne sert qu'à la barre de navigation commune.
  const [player] = useState(() => createPlayer(() => document.body));
  const queue = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const reader = useRef<HTMLElement>(null);
  useEffect(markWelcomeSeen, []);
  const title = story ? t(story.name) : t('À toi de jouer');
  useEffect(() => { document.title = `${title} · MyOpenFlux`; }, [title]);
  if (story && film) return <TourFilm story={story} />;
  return <main>
    <header>
      <div className="brand"><Brand /></div>
      <WorkspaceDock view="explorer" shared={false} player={player} queue={queue} reader={reader} docked={false} onOpenReader={() => undefined} chooseFile={() => undefined} />
    </header>
    {story ? <StoryRun story={story} /> : <section className="tour" aria-labelledby="tour-title">
      <h1 id="tour-title">{t('À toi de jouer')}</h1>
      <StoryCards />
      <p className="hint">{t('Sans compte. Tes playlists restent sur ton appareil tant que tu ne les partages pas.')}</p>
    </section>}
  </main>;
}

function StoryRun({ story }: { story: Story }) {
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [entries, setEntries] = useState<Media[]>(() => story.id === 'cours' ? courseEntries() : story.id === 'mediatheque' ? receivedEntries() : []);
  const [name, setName] = useState(() => story.id === 'projet' ? 'Bleu Corail' : story.id === 'mediatheque' ? t('Ma Réunion')
    : story.id === 'cours' ? t('Anglais, semaine 1') : t('Ma playlist'));
  const [branding, setBranding] = useState<Branding>({});
  const top = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const ended = step === story.steps.length;
  const current = story.steps[step];

  function go(next: number) {
    // Revenir en arrière dans « Mes vidéos » retire le lien ajouté à cette étape : on le recolle.
    if (story.id === 'medias' && next < step) setEntries(list => list.slice(0, next));
    setDone(false);
    setStep(next);
  }
  // « Continuer » n'arrête jamais personne : si le geste n'a pas été fait, le parcours le fait à sa place.
  function proceed() {
    if (!done && story.id === 'medias' && step < samples().length) setEntries(list => [...list, sampleMedia(step)]);
    if (!done && story.id === 'projet' && step === 1 && !branding.background) wear(skins.find(skin => skin.id === 'lagoon')!);
    if (!done && story.id === 'projet' && step === 2 && !branding.logoUrl) setBranding(value => ({ ...value, logoUrl: trialLogo }));
    go(step + 1);
  }
  const wear = ({ background, accent, effect }: Branding) => setBranding(value => ({ ...value, background, accent, effect }));

  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) { mounted.current = true; return; }
    // Le bouton utilisé a pu disparaître avec l'étape : le clavier repart du titre.
    if (!document.activeElement || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
    if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' });
  }, [step]);

  return <section ref={top} className="tour" aria-labelledby="tour-title">
    <BrandingLayer branding={{ background: branding.background, accent: branding.accent, effect: branding.effect }} />
    <div className="tour-guide">
      <div className="tour-top">
        <p className="tour-story"><Icon name={story.icon} />{t(story.name)}</p>
        <div className="welcome-dots" role="img" aria-label={ended ? t('Parcours terminé') : t('Étape {current} sur {total}', { current: step + 1, total: story.steps.length })}>
          {story.steps.map((item, index) => <span key={item.say} data-active={index === step || undefined} />)}
        </div>
        <a className="tour-quit" href={`#/parcours?histoire=${story.id}&film=1`} aria-label={t('Voir en images')} title={t('Voir en images')}><Icon name="play" /></a>
        <a className="tour-quit" href="#/explorer" aria-label={t('Quitter le parcours')}><Icon name="x" /></a>
      </div>
      <div aria-live="polite">
        <h1 id="tour-title" ref={heading} tabIndex={-1}>{ended ? t('Sans compte. Sans inscription. Juste un lien.') : t(current.say)}</h1>
        <p className="tour-hint">{ended ? t('Tes vidéos, podcasts et radios au même endroit.') : t(current.hint)}</p>
      </div>
      {!ended && <div className="tour-nav">
        {step > 0 && <button type="button" className="secondary" onClick={() => go(step - 1)}>{t('Retour')}</button>}
        <button type="button" className={done || step === story.steps.length - 1 ? undefined : 'secondary'} onClick={proceed}>
          {step === story.steps.length - 1 ? t('Terminer') : t('Continuer')}</button>
      </div>}
    </div>
    {ended ? <TourEnd story={story} name={name} entries={entries.filter(isPlayable)} branding={branding} /> : <>
      {story.id === 'medias' && <MediasStage step={step} entries={entries} onAdd={media => { setEntries(list => [...list, media]); go(step + 1); }} />}
      {story.id === 'cours' && (step === 0 ? <MediaList entries={entries} onChange={list => { setEntries(list); setDone(true); }} />
        : step === 1 ? <TourLink name={name} entries={entries} onCopied={() => setDone(true)} />
        : <TourPlayer title={name} entries={entries} />)}
      {story.id === 'projet' && <ProjectStage step={step} name={name} branding={branding}
        onName={value => { setName(value); go(step + 1); }} onSkin={value => { wear(value); setDone(true); }}
        onLogo={logoUrl => { setBranding(value => ({ ...value, logoUrl })); go(step + 1); }} />}
      {story.id === 'mediatheque' && (step === 0 ? <ReceivedLibrary onCopy={() => go(1)} />
        : step === 1 ? <MediaList entries={entries} removable onChange={list => { setEntries(list); setDone(true); }} />
        : step === 2 ? <NameForm label={t('Nom de la médiathèque')} action={t('Renommer')} value={name} onName={value => { setName(value); go(step + 1); }} />
        : <><TourPlayer title={name} entries={entries} /><TourLink name={name} entries={entries} /></>)}
      <p className="hint tour-note">{t('Démo : rien n’est enregistré dans ta bibliothèque.')}</p>
    </>}
  </section>;
}

function MediasStage({ step, entries, onAdd }: { step: number; entries: Media[]; onAdd(media: Media): void }) {
  const incoming = useMemo(() => samples()[step], [step]);
  if (!incoming) return <TourPlayer entries={entries} />;
  return <>
    <div className="tour-add add-link"><AddMedia incoming={incoming} onAdd={onAdd} /></div>
    {entries.length > 0 && <ol className="studio-list tour-queue" data-view="list" aria-label={t('Playlist en cours')}>
      {entries.map(entry => <li key={entry.id} className="studio-row"><MediaLine media={entry} /></li>)}
    </ol>}
  </>;
}

function MediaLine({ media }: { media: Media }) {
  return <>
    <span className="studio-thumb"><MediaThumb media={media} seed={media.id} /></span>
    <div className="studio-media"><small>{t(sourceLabel(media))}</small><strong>{media.title}</strong></div>
  </>;
}

// Les lignes du Studio, sans ses étapes ni son catalogue : déplacer, et retirer si l'histoire le demande.
function MediaList({ entries, removable, onChange }: { entries: Media[]; removable?: boolean; onChange(entries: Media[]): void }) {
  const { grip, rowProps, move, announcement } = useRowDrag(entries, 'list', (id, targetId, side) => {
    const moved = entries.find(entry => entry.id === id)!;
    const rest = entries.filter(entry => entry.id !== id);
    rest.splice(rest.findIndex(entry => entry.id === targetId) + (side === 'after' ? 1 : 0), 0, moved);
    onChange(rest);
  });
  return <>
    <ol className="studio-list" data-view="list" aria-label={t('Playlist en cours')}>
      {entries.map((entry, index) => <li key={entry.id} className="studio-row" {...rowProps(entry.id)}>
        {grip(entry)}
        <MediaLine media={entry} />
        <div className="studio-actions">
          <IconButton icon="up" label={t('Monter {title}', { title: entry.title })} tip={t('Monter')} disabled={index === 0}
            onClick={() => move(entry.id, { id: entries[index - 1].id, side: 'before' })} />
          <IconButton icon="down" label={t('Descendre {title}', { title: entry.title })} tip={t('Descendre')} disabled={index === entries.length - 1}
            onClick={() => move(entry.id, { id: entries[index + 1].id, side: 'after' })} />
          {removable && <IconButton icon="x" label={t('Retirer {title} de la liste', { title: entry.title })} tip={t('Retirer')} disabled={entries.length === 1}
            onClick={() => onChange(entries.filter(item => item.id !== entry.id))} />}
        </div>
      </li>)}
    </ol>
    <p className="sr-only" aria-live="polite">{announcement}</p>
  </>;
}

// Le lien contient toute la playlist. Pas de lien court ici : is.gd garde chaque lien pour toujours, même pour un essai.
function TourLink({ name, entries, onCopied }: { name: string; entries: Media[]; onCopied?(): void }) {
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');

  async function copy() {
    const made = (async () => {
      const { preparePublication } = await import('../../../packages/sharing/src/mof');
      const { blob } = preparePublication(crypto.randomUUID(), name, Date.now(), entries.filter(isPlayable));
      const plan = await planShare('playlist', await blob!.arrayBuffer(), location.href);
      return plan.full || plan.light;
    })();
    try {
      await copyNamedLink(made, name);
      setMessage(t('Lien copié.'));
    } catch {
      setLink(await made.catch(() => ''));
      setMessage(t('Copie impossible : sélectionne le lien.'));
    }
    onCopied?.();
  }

  return <div className="tour-link">
    <strong>{name}</strong>
    <button type="button" className="share-primary" onClick={() => void copy()}><Icon name="link" /> {t('Copier le lien')}</button>
    <p role="status" className="share-status">{message}</p>
    {link && <label className="share-link">{t('Lien de la playlist')}<input value={link} readOnly onFocus={event => event.currentTarget.select()} /></label>}
  </div>;
}

function TourPlayer({ title, entries }: { title?: string; entries: Media[] }) {
  const host = useRef<HTMLDivElement>(null);
  const playable = entries.filter(isPlayable);
  const [player] = useState(() => createPlayer(() => host.current!, { entries: playable, autoNext: true }));
  const queue = useSyncExternalStore(player.subscribe, player.getSnapshot);
  const [note, setNote] = useState('');
  useEffect(() => () => { player.dispatch({ type: 'stop' }); }, [player]);
  return <div className="tour-player">
    {title && <LibraryHero titleId="tour-playlist" title={title} description={mediaCount(entries.length)} level="h2"
      cover={<SharedCover name={title} seed={title} />} />}
    <PlaybackPanel player={player} queue={queue} host={host} />
    <ol className="queue" data-view="list" aria-label={t('Médias de la playlist')}>
      {entries.map(entry => {
        const index = playable.indexOf(entry);
        const current = index >= 0 && index === queue.index;
        return <li key={entry.id} data-current={current || undefined}>
          <button type="button" className="queue-play" aria-current={current ? 'true' : undefined} onClick={() => {
            setNote(index < 0 ? t('Exemple : c’est ici que s’ouvrira ton fichier Google Drive.') : '');
            if (index >= 0) player.dispatch({ type: 'select', index, requestPlay: true });
          }}><QueueItem media={entry} current={current} playing={queue.state === 'playing'} /></button>
        </li>;
      })}
    </ol>
    <p role="status" className="hint">{note}</p>
  </div>;
}

function NameForm({ label, action, value, onName }: { label: string; action: string; value: string; onName(value: string): void }) {
  const [text, setText] = useState(value);
  return <form className="tour-form" onSubmit={(event: FormEvent) => { event.preventDefault(); if (text.trim()) onName(text.trim()); }}>
    <label>{label}<input value={text} maxLength={80} required onChange={event => setText(event.currentTarget.value)} /></label>
    <button type="submit" disabled={!text.trim()}><Icon name="check" />{action}</button>
  </form>;
}

function LogoForm({ onLogo }: { onLogo(url: string): void }) {
  const [url, setUrl] = useState(trialLogo);
  const [error, setError] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    try {
      const logo = normalizeBranding({ logoUrl: url })?.logoUrl;
      if (logo) onLogo(logo);
    } catch (issue) {
      setError(issue instanceof Error ? t(issue.message) : '');
    }
  }
  return <form className="tour-form" onSubmit={submit}>
    <label>{t('Adresse du logo')}<input type="url" inputMode="url" maxLength={2048} value={url} required
      onChange={event => { setUrl(event.currentTarget.value); setError(''); }} /></label>
    <button type="submit"><Icon name="image" />{t('Ajouter le logo')}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}

function ProjectStage({ step, name, branding, onName, onSkin, onLogo }: {
  step: number; name: string; branding: Branding; onName(value: string): void; onSkin(value: Branding): void; onLogo(url: string): void;
}) {
  const library = findExampleLibrary('ocean')!;
  const [selected, setSelected] = useState('');
  const playing = library.playlists.find(playlist => playlist.id === selected);
  const logo = logoImage(branding.logoUrl);
  return <>
    {step === 0 && <NameForm label={t('Nom du projet')} action={t('Créer la page')} value={name} onName={onName} />}
    {step === 1 && <SkinPicker simple value={branding} idPrefix="tour" onChange={onSkin} />}
    {step === 2 && <LogoForm onLogo={onLogo} />}
    <div className="tour-page">
      <LibraryHero titleId="tour-page-title" title={name} description={exampleDescription(library)} level="h2"
        cover={<SharedCover branding={branding} name={name} seed={name} logoSrc={logo} />} />
      <ul className="browse-grid" data-view="grid" aria-label={t('Playlists de la médiathèque')}>
        {library.playlists.map(playlist => {
          const cover = <><SharedCover branding={branding} name={exampleName(playlist)} seed={playlist.id} titled logoSrc={logo} />
            <small>{mediaCount(playlist.items.length)}</small></>;
          return <li key={playlist.id}>{step === 3
            ? <button type="button" className="secondary browse-card shared-card" aria-pressed={selected === playlist.id} onClick={() => setSelected(playlist.id)}>{cover}</button>
            : <div className="tour-tile">{cover}</div>}</li>;
        })}
      </ul>
      {step === 3 && playing && <TourPlayer key={playing.id} entries={exampleEntries(playing)} />}
    </div>
    {step === 3 && branding.logoUrl && <p className="hint">{t('Ton visiteur voit d’abord tes couleurs. Le logo et le fond s’affichent quand il l’accepte, d’un clic.')}</p>}
  </>;
}

function ReceivedLibrary({ onCopy }: { onCopy(): void }) {
  const library = findExampleLibrary('reunion')!;
  return <div className="tour-page">
    <LibraryHero titleId="tour-page-title" title={exampleName(library)} description={exampleDescription(library)} level="h2"
      cover={<img className="example-art" src={exampleCover(library)} alt="" width="640" height="640" decoding="async" />}>
      <button type="button" className="tour-copy" onClick={onCopy}><Icon name="copy" />{t('Copier dans ma bibliothèque')}</button>
    </LibraryHero>
    <ul className="browse-grid" data-view="grid" aria-label={t('Playlists de la médiathèque')}>
      {library.playlists.map(playlist => <li key={playlist.id}><div className="tour-tile">
        <img className="example-art" src={exampleCover(playlist)} alt="" width="640" height="640" decoding="async" />
        <strong>{exampleName(playlist)}</strong><small>{mediaCount(playlist.items.length)}</small>
      </div></li>)}
    </ul>
  </div>;
}

function TourEnd({ story, name, entries, branding }: { story: Story; name: string; entries: Media[]; branding: Branding }) {
  const [state, setState] = useState<'idle' | 'busy' | 'saved' | 'failed'>('idle');

  async function keep() {
    setState('busy');
    try {
      if (story.id === 'projet') {
        const library = findExampleLibrary('ocean')!;
        await copyPublicLibrary({ name, description: exampleDescription(library), branding,
          playlists: library.playlists.map(playlist => ({ name: exampleName(playlist), entries: exampleEntries(playlist), branding })) });
      } else if (story.id === 'mediatheque') {
        await copyPublicLibrary({ name, playlists: [{ name, entries }] });
      } else await savePlaylist(name, entries, true);
      setState('saved');
    } catch {
      setState('failed');
    }
  }

  return <div className="tour-end">
    <div className="tour-end-actions">
      <CreateLink />
      <a className="button-link" href="#/parcours"><Icon name="sparkles" />{t('Essayer un autre usage')}</a>
    </div>
    <p role="status">{state === 'saved' && <>{t('Démo gardée.')} <a href="#/bibliotheque">{t('Ma bibliothèque')}</a></>}</p>
    {state !== 'saved' && <button type="button" className="secondary tour-keep" disabled={state === 'busy'} onClick={() => void keep()}>{t('Garder cette démo')}</button>}
    {state === 'failed' && <p role="alert">{t('Impossible d’enregistrer la copie dans ce navigateur.')}</p>}
  </div>;
}
