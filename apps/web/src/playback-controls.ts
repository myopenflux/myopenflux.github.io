import type { createPlayer } from '../../../packages/player/src/controller';
import { t } from './i18n';

type Player = ReturnType<typeof createPlayer>;
type Queue = ReturnType<Player['getSnapshot']>;

export function primaryPlaybackAction(player: Player, queue: Queue, chooseFile?: (id: string) => void) {
  const current = queue.entries[queue.index];
  const playing = queue.state === 'playing' || queue.state === 'buffering';
  if (current?.source === 'local' && !current.file && chooseFile) {
    return { label: t('Rattacher le fichier'), kind: 'attach' as const, disabled: false, run: () => chooseFile(current.id) };
  }
  if (queue.state === 'unavailable' || queue.state === 'queue-exhausted' || (queue.state === 'loading' && queue.reason === 'slow')) {
    return { label: t('Réessayer'), kind: 'retry' as const, disabled: false, run: () => player.dispatch({ type: 'retry', requestPlay: true }) };
  }
  if (queue.state === 'ended') {
    return { label: t('Relire'), kind: 'play' as const, disabled: false, run: () => player.dispatch({ type: 'select', index: queue.index, requestPlay: true }) };
  }
  return {
    label: playing ? t('Pause') : t('Lire'),
    kind: playing ? 'pause' as const : 'play' as const,
    disabled: queue.state === 'loading',
    run: () => current
      ? player.dispatch({ type: playing ? 'pause-request' : 'play-request' })
      : player.dispatch({ type: 'select', index: 0, requestPlay: true }),
  };
}
