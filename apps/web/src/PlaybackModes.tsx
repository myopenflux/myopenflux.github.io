import { useEffect, useRef, useState } from 'react';
import type { createPlayer } from '../../../packages/player/src/controller';
import { t } from './i18n';

type Player = ReturnType<typeof createPlayer>;
const timerChoices = [15, 30, 45, 60, 90];

function clock(time: number) {
  return new Date(time).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

// Répétition, lecture aléatoire et minuteur d'arrêt. Le minuteur met la lecture en pause à l'échéance.
export function PlaybackModes({ player, repeat, count }: { player: Player; repeat: 'off' | 'one' | 'all'; count: number }) {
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
    const end = Date.now() + value * 60_000;
    setEndsAt(end);
    timer.current = window.setTimeout(() => {
      player.dispatch({ type: 'pause-request' });
      setEndsAt(undefined);
      setMinutes(0);
      setDone(true);
    }, value * 60_000);
  }

  return (
    <details className="playback-modes-box">
      <summary>{t('Options de lecture')}
        <small>{repeat !== 'off' || endsAt ? [repeat === 'one' ? t('Répète ce média') : repeat === 'all' ? t('Répète la file') : '',
          endsAt ? t('Minuteur à {time}', { time: clock(endsAt) }) : ''].filter(Boolean).join(' · ') : ''}</small>
      </summary>
    <div className="playback-modes">
      <label>{t('Répétition')}
        <select value={repeat} onChange={event => player.setRepeat(event.currentTarget.value as 'off' | 'one' | 'all')}>
          <option value="off">{t('Aucune')}</option>
          <option value="one">{t('Ce média')}</option>
          <option value="all">{t('Toute la file')}</option>
        </select>
      </label>
      <button type="button" className="secondary" disabled={count < 3} onClick={() => player.shuffle()}>{t('Mélanger la file')}</button>
      <label>{t('Minuteur d’arrêt')}
        <select value={minutes} onChange={event => choose(Number(event.currentTarget.value))}>
          <option value={0}>{t('Désactivé')}</option>
          {timerChoices.map(value => <option key={value} value={value}>{t('{count} min', { count: value })}</option>)}
        </select>
      </label>
      <p className="hint" aria-live="polite">
        {endsAt ? t('La lecture se mettra en pause à {time}.', { time: clock(endsAt) })
          : done ? t('Minuteur terminé : la lecture est en pause.') : ''}
      </p>
    </div>
    </details>
  );
}
