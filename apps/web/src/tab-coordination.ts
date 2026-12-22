import { useEffect, useState } from 'react';
import type { createPlayer } from '../../../packages/player/src/controller';

type Player = ReturnType<typeof createPlayer>;
const channelName = 'myopenflux-playback';
const tabId = crypto.randomUUID();

// Un seul onglet lit à la fois : quand cet onglet démarre une lecture, les autres onglets MyOpenFlux
// ouverts sur le même site mettent la leur en pause. Retourne true si cet onglet vient d'être mis en pause.
export function useSingleActivePlayer(player: Player, playing: boolean) {
  const [pausedByOther, setPausedByOther] = useState(false);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(channelName);
    channel.onmessage = event => {
      const data: unknown = event.data;
      if (!data || typeof data !== 'object' || !('type' in data) || data.type !== 'playing') return;
      if (!('tab' in data) || data.tab === tabId) return;
      const state = player.getSnapshot().state;
      if (state === 'playing' || state === 'buffering') {
        player.dispatch({ type: 'pause-request' });
        setPausedByOther(true);
      }
    };
    if (playing) channel.postMessage({ type: 'playing', tab: tabId });
    return () => channel.close();
  }, [player, playing]);

  useEffect(() => { if (playing) setPausedByOther(false); }, [playing]);
  return pausedByOther;
}
