import type Player from '@vimeo/player';
import type { PlayerEvent } from '../reference/player-model.mjs';
import { playerSandbox, type Session } from './adapters';
import type { Media } from './media';
import { playerText } from './labels';

type VimeoMedia = Extract<Media, { source: 'vimeo' }>;
type Emit = (event: PlayerEvent) => void;

export function mountVimeo(host: HTMLElement, media: VimeoMedia, emit: Emit): Session {
  let disposed = false;
  let player: Player | undefined;
  let frame: HTMLIFrameElement | undefined;
  let attempt = 0;
  let playTimer: number | undefined;
  let starting = false;
  let currentTime: number | undefined;

  function send(event: PlayerEvent) {
    if (!disposed) emit(event);
  }

  function cancelPlayAttempt() {
    clearTimeout(playTimer);
    starting = false;
    attempt += 1;
  }

  function fail(error: unknown) {
    if (disposed) return;
    clearTimeout(readyTimer);
    cancelPlayAttempt();
    const detail = error as { name?: string; message?: string } | null;
    if (detail?.name === 'NotAllowedError' ||
      /autoplay|user gesture|user didn't interact|user activation/i.test(detail?.message ?? '')) {
      send({ type: 'autoplay-blocked' });
      return;
    }
    const reason = !navigator.onLine ? 'offline' : detail?.name === 'PrivacyError' ? 'restricted'
      : detail?.name === 'PasswordError' ? 'permission' : 'unknown';
    send({ type: 'error', reason });
  }

  const readyTimer = window.setTimeout(() => {
    send({ type: 'error', reason: navigator.onLine ? 'network' : 'offline' });
  }, 12_000);

  void import('@vimeo/player').then(async ({ default: VimeoPlayer }) => {
    if (disposed) return;
    frame = document.createElement('iframe');
    const url = new URL('https://player.vimeo.com/video/' + media.videoId);
    if (media.hash) url.searchParams.set('h', media.hash);
    url.searchParams.set('dnt', '1');
    frame.src = url.href;
    frame.title = playerText('Lecteur {source} — {title}', { source: 'Vimeo', title: media.title });
    frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
    frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.setAttribute('sandbox', playerSandbox);
    host.append(frame);

    player = new VimeoPlayer(frame);
    player.on('playing', () => {
      cancelPlayAttempt();
      send({ type: 'playing' });
    });
    player.on('pause', () => {
      cancelPlayAttempt();
      send({ type: 'paused' });
    });
    player.on('timeupdate', ({ seconds, duration }) => {
      currentTime = Number.isFinite(duration) && duration > 0 ? seconds : undefined;
    });
    player.on('ended', () => send({ type: 'ended' }));
    player.on('error', fail);
    await player.ready();
    clearTimeout(readyTimer);
    send({ type: 'ready' });
  }).catch(fail);

  return {
    play() {
      if (!player || starting) return;
      starting = true;
      const request = ++attempt;
      playTimer = window.setTimeout(() => {
        if (request !== attempt) return;
        cancelPlayAttempt();
        send({ type: 'autoplay-blocked' });
      }, 8_000);
      void player.play().catch(error => {
        if (request === attempt) fail(error);
      });
    },
    pause() {
      cancelPlayAttempt();
      void player?.pause().catch(() => undefined);
    },
    position() { return currentTime; },
    async seek(seconds) {
      if (!player) return false;
      currentTime = await player.setCurrentTime(seconds);
      return !disposed;
    },
    dispose() {
      disposed = true;
      clearTimeout(readyTimer);
      cancelPlayAttempt();
      if (player) void player.destroy().catch(() => undefined);
      frame?.remove();
    },
  };
}
