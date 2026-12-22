import type { Failure, PlayerEvent } from '../reference/player-model.mjs';
import { playerSandbox, type Session } from './adapters';
import type { Media } from './media';
import { playerText } from './labels';

const origin = 'https://www.tiktok.com';

function failure(code: unknown): Failure {
  if (!navigator.onLine) return 'offline';
  if (code === 1001) return 'missing';
  if (code === 1002) return 'restricted';
  if (code === 2001 || code === 2005) return 'network';
  return 'unknown';
}

export function mountTikTok(host: HTMLElement, media: Extract<Media, { source: 'tiktok' }>, emit: (event: PlayerEvent) => void): Session {
  const frame = document.createElement('iframe');
  frame.className = 'tiktok-player';
  const playerUrl = (autoplay: 0 | 1) => `${origin}/player/v1/${media.videoId}?autoplay=${autoplay}&loop=0`;
  frame.src = playerUrl(0);
  frame.title = playerText('Lecteur {source} — {title}', { source: 'TikTok', title: media.title });
  frame.allow = 'autoplay; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.setAttribute('sandbox', playerSandbox);

  const events = new AbortController();
  let ready = false;
  let providerReady = false;
  let activated = false;
  let playTimer: number | undefined;
  let currentTime: number | undefined;
  let duration: number | undefined;
  let pendingSeek: { seconds: number; timer: number; resolve(result: boolean): void } | undefined;
  const readyTimer = window.setTimeout(() => emit({ type: 'error', reason: failure(2001) }), 12_000);

  function send(type: 'play' | 'pause' | 'seekTo' | 'unMute', value?: number) {
    frame.contentWindow?.postMessage({ 'x-tiktok-player': true, type, value }, origin);
  }

  function clearPlayTimer() {
    clearTimeout(playTimer);
    playTimer = undefined;
  }

  function finishSeek(result: boolean) {
    if (!pendingSeek) return;
    clearTimeout(pendingSeek.timer);
    pendingSeek.resolve(result);
    pendingSeek = undefined;
  }

  function markReady() {
    if (ready) return;
    ready = true;
    clearTimeout(readyTimer);
    emit({ type: 'ready' });
  }

  // Some browsers defer the player's ready event until playback is initiated.
  // A loaded frame allows a play request; only TikTok confirms that playback started.
  frame.addEventListener('load', markReady, { once: true, signal: events.signal });
  window.addEventListener('message', event => {
    if (event.origin !== origin || event.source !== frame.contentWindow) return;
    const data: unknown = event.data;
    if (!data || typeof data !== 'object' || !('x-tiktok-player' in data) || data['x-tiktok-player'] !== true || !('type' in data)) return;
    const value = 'value' in data ? data.value : undefined;
    if (data.type === 'onPlayerReady' && !providerReady) {
      providerReady = true;
      if (activated) {
        // The reloaded player may start on its own, possibly muted: align it with what was asked.
        if (playTimer === undefined) send('pause');
        else send('unMute');
      }
      if (ready && playTimer !== undefined) send('play');
      markReady();
    } else if (data.type === 'onStateChange' && ready) {
      switch (value) {
        case 0: clearPlayTimer(); emit({ type: 'ended' }); break;
        case 1: clearPlayTimer(); emit({ type: 'playing' }); break;
        case 2: clearPlayTimer(); emit({ type: 'paused' }); break;
        case 3: emit({ type: 'buffering' }); break;
      }
    } else if (data.type === 'onCurrentTime' && ready && value && typeof value === 'object') {
      if ('duration' in value && typeof value.duration === 'number' && Number.isFinite(value.duration) && value.duration > 0) {
        duration = value.duration;
      }
      if ('currentTime' in value && typeof value.currentTime === 'number' && Number.isFinite(value.currentTime) && value.currentTime >= 0) {
        currentTime = value.currentTime;
        if (pendingSeek && Math.abs(currentTime - pendingSeek.seconds) < 1) finishSeek(true);
      }
    } else if (data.type === 'onPlayerError') {
      // The player can send a deprecated generic onError before this specific event.
      const code = value && typeof value === 'object' && 'errorCode' in value ? value.errorCode : value;
      clearTimeout(readyTimer);
      clearPlayTimer();
      finishSeek(false);
      if (code === 3002) emit({ type: 'autoplay-blocked' });
      else emit({ type: 'error', reason: failure(code) });
    }
  }, { signal: events.signal });
  host.append(frame);

  return {
    play() {
      if (!ready || playTimer !== undefined) return;
      const blocked = () => {
        clearPlayTimer();
        emit({ type: 'autoplay-blocked' });
      };
      if (!providerReady) {
        // TikTok only opens its message channel after a click inside the player or when the
        // page is loaded with autoplay: reload it that way, then play once it announces itself.
        if (!activated) {
          activated = true;
          frame.src = playerUrl(1);
        }
        playTimer = window.setTimeout(blocked, 25_000);
        return;
      }
      playTimer = window.setTimeout(blocked, 8_000);
      send('play');
    },
    pause() {
      clearPlayTimer();
      if (ready) send('pause');
    },
    position() { return currentTime; },
    seek(seconds) {
      if (!ready || !Number.isFinite(seconds) || seconds < 0 || (duration !== undefined && seconds >= duration)) return Promise.resolve(false);
      finishSeek(false);
      return new Promise(resolve => {
        pendingSeek = { seconds, resolve, timer: window.setTimeout(() => finishSeek(false), 3500) };
        send('seekTo', seconds);
      });
    },
    dispose() {
      events.abort();
      clearTimeout(readyTimer);
      clearPlayTimer();
      finishSeek(false);
      frame.remove();
    },
  };
}
