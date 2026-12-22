import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { createPlayer } from '../../../packages/player/src/controller';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { t } from './i18n';

type Player = ReturnType<typeof createPlayer>;
type Queue = ReturnType<Player['getSnapshot']>;
type Repeat = Queue['prefs']['repeat'];

const timerChoices = [15, 30, 45, 60, 90];
const nextRepeat: Record<Repeat, Repeat> = { off: 'all', all: 'one', one: 'off' };

function clock(time: number) {
  return new Date(time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

function repeatLabel(repeat: Repeat) {
  return repeat === 'one' ? t('Répéter ce média') : repeat === 'all' ? t('Répéter la file') : t('Répétition désactivée');
}

// Minuteur d'arrêt : met la lecture en pause à l'échéance. Tenu par l'application, il survit au passage dans Créer.
function useSleepTimer(player: Player) {
  const [minutes, setMinutes] = useState(0);
  const [endsAt, setEndsAt] = useState<number>();
  const [done, setDone] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function choose(value: number) {
    clearTimeout(timer.current);
    setMinutes(value);
    setDone(false);
    if (!value) { setEndsAt(undefined); return; }
    setEndsAt(Date.now() + value * 60_000);
    timer.current = window.setTimeout(() => {
      player.dispatch({ type: 'pause-request' });
      setEndsAt(undefined);
      setMinutes(0);
      setDone(true);
    }, value * 60_000);
  }
  return { minutes, endsAt, done, choose };
}

// Options de lecture en icônes : mélange et répétition autour de Lire, enchaînement et minuteur à part.
export function usePlaybackModes(player: Player, queue: Queue) {
  const timer = useSleepTimer(player);
  const [flash, setFlash] = useState('');
  const flashTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  const { repeat, autoNext } = queue.prefs;

  // Une icône change d'état sans texte : on dit brièvement ce qui vient de changer (à l'écran et au lecteur d'écran).
  function say(message: string) {
    clearTimeout(flashTimer.current);
    setFlash(message);
    flashTimer.current = window.setTimeout(() => setFlash(''), 2500);
  }

  return {
    shuffle: <IconButton icon="shuffle" label={t('Mélanger la file')} tip={t('Mélanger la file')} disabled={queue.entries.length < 3}
      onClick={() => { player.shuffle(); say(t('File mélangée.')); }} />,
    repeat: <IconButton icon={repeat === 'one' ? 'repeatOne' : 'repeat'} data-on={repeat !== 'off' || undefined}
      label={repeatLabel(repeat)} tip={repeatLabel(repeat)}
      onClick={() => { player.setRepeat(nextRepeat[repeat]); say(repeatLabel(nextRepeat[repeat])); }} />,
    options: <>
      <IconButton icon="autoNext" label={t('Enchaîner automatiquement')} tip={t('Enchaîner automatiquement')} aria-pressed={autoNext}
        onClick={() => {
          player.setAutoNext(!autoNext);
          say(autoNext ? t('Enchaînement automatique désactivé.') : t('Enchaînement automatique activé.'));
        }} />
      <TimerMenu minutes={timer.minutes} onChoose={timer.choose} />
    </>,
    note: <p className="player-note" aria-live="polite">
      {flash || (timer.endsAt ? t('La lecture se mettra en pause à {time}.', { time: clock(timer.endsAt) })
        : timer.done ? t('Minuteur terminé : la lecture est en pause.') : '')}
    </p>,
  };
}

function TimerMenu({ minutes, onChoose }: { minutes: number; onChoose(value: number): void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const list = useRef<HTMLSpanElement>(null);
  // S'ouvre vers le haut, sauf si la liste sortait de l'écran.
  useLayoutEffect(() => {
    if (open && list.current && list.current.getBoundingClientRect().top < 0) list.current.setAttribute('data-down', '');
  }, [open]);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') close();
    }
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);
  function close() {
    setOpen(false);
    root.current?.querySelector('button')?.focus();
  }

  return <span className="timer-menu" ref={root}>
    <IconButton icon="timer" label={minutes ? t('Minuteur d’arrêt : {count} min', { count: minutes }) : t('Minuteur d’arrêt')}
      tip={t('Minuteur d’arrêt')} aria-expanded={open} data-on={minutes > 0 || undefined} onClick={() => setOpen(value => !value)} />
    {open && <span className="timer-choices" ref={list} role="group" aria-label={t('Durée du minuteur')}>
      {[0, ...timerChoices].map(value => <button key={value} type="button" className="secondary" aria-pressed={minutes === value}
        onClick={() => { onChoose(value); close(); }}>
        <span>{value ? t('{count} min', { count: value }) : t('Désactivé')}</span>
        {minutes === value && <Icon name="check" />}
      </button>)}
    </span>}
  </span>;
}
