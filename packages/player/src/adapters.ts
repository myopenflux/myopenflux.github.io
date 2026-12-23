import type { Failure, PlayerEvent } from '../reference/player-model.mjs';
import type { Media } from './media';
import { playerText } from './labels';

type Emit = (event: PlayerEvent) => void;
export type Session = {
  play(): void;
  pause(): void;
  position(): number | undefined;
  seek(seconds: number): Promise<boolean>;
  dispose(): void;
};

export function isHlsUrl(url: string) {
  try { return /\.m3u8$/i.test(new URL(url).pathname); } catch { return false; }
}

export function mountNative(host: HTMLElement, media: Extract<Media, { source: 'native' }> | (Extract<Media, { source: 'local' }> & { file: File }), emit: Emit): Session {
  const element = document.createElement(media.kind);
  element.controls = true;
  element.preload = 'none';
  element.setAttribute('aria-label', playerText(media.kind === 'audio' ? 'Lecteur audio' : 'Lecteur vidéo'));
  if (element instanceof HTMLVideoElement) element.playsInline = true;

  const listeners = new AbortController();
  const on = (name: string, callback: () => void) => element.addEventListener(name, callback, { signal: listeners.signal });
  on('playing', () => emit({ type: 'playing' }));
  on('pause', () => { if (!element.ended) emit({ type: 'paused' }); });
  on('waiting', () => emit({ type: 'buffering' }));
  on('ended', () => emit({ type: 'ended' }));
  on('error', () => {
    const code = element.error?.code;
    emit({ type: 'error', reason: media.source === 'native' && !navigator.onLine ? 'offline' : code === 2 ? 'network' : code === 3 || code === 4 ? 'unsupported' : 'unknown' });
  });
  const url = media.source === 'local' ? URL.createObjectURL(media.file) : media.url;
  host.append(element);
  // Flux HLS (.m3u8, web radios et vidéos en direct) : Safari les lit seul, les autres navigateurs passent par hls.js,
  // chargé seulement à ce moment-là. Le serveur du flux doit alors autoriser la lecture depuis un autre site (CORS).
  let hls: { destroy(): void; recoverMediaError(): void } | undefined;
  let disposed = false;
  if (media.source === 'native' && isHlsUrl(media.url) && !element.canPlayType('application/vnd.apple.mpegurl')) {
    void import('hls.js/light').then(({ default: Hls }) => {
      if (disposed) return;
      if (!Hls.isSupported()) { emit({ type: 'error', reason: 'unsupported' }); return; }
      const player = new Hls({ enableWorker: false }); // la politique de sécurité n'autorise pas les workers en blob
      hls = player;
      let recovered = false;
      player.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recovered) { recovered = true; player.recoverMediaError(); return; }
        emit({ type: 'error', reason: data.type === Hls.ErrorTypes.NETWORK_ERROR ? (navigator.onLine ? 'network' : 'offline') : 'unsupported' });
      });
      player.loadSource(media.url);
      player.attachMedia(element);
    }).catch(() => emit({ type: 'error', reason: 'unknown' }));
  } else element.src = url;

  return {
    play() {
      element.play().catch((error: unknown) => {
        if (listeners.signal.aborted) return;
        const name = error instanceof DOMException ? error.name : '';
        if (name === 'AbortError') return;
        if (name === 'NotAllowedError') emit({ type: 'autoplay-blocked' });
        else emit({ type: 'error', reason: name === 'NotSupportedError' ? 'unsupported' : 'unknown' });
      });
    },
    pause() { element.pause(); },
    position() { return Number.isFinite(element.duration) ? element.currentTime : undefined; },
    async seek(seconds) {
      if (listeners.signal.aborted || element.error) return false;
      if (element.readyState < 1) {
        const ready = await new Promise<boolean>(resolve => {
          const signal = AbortSignal.any([listeners.signal, AbortSignal.timeout(5000)]);
          element.addEventListener('loadedmetadata', () => resolve(true), { once: true, signal });
          element.addEventListener('error', () => resolve(false), { once: true, signal });
          signal.addEventListener('abort', () => resolve(false), { once: true });
          element.preload = 'metadata';
        });
        if (!ready || listeners.signal.aborted) return false;
      }
      if (!Number.isFinite(element.duration) || seconds >= element.duration) return false;
      element.currentTime = seconds;
      return true;
    },
    dispose() {
      listeners.abort();
      disposed = true;
      hls?.destroy();
      element.pause();
      element.removeAttribute('src');
      element.load();
      element.remove();
      if (media.source === 'local') URL.revokeObjectURL(url);
    },
  };
}

const youtubeOrigin = 'https://www.youtube-nocookie.com';
// Third-party players may run scripts and open links in a new tab, but may not navigate this page.
export const playerSandbox = 'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-storage-access-by-user-activation';
let youtubeChannel = 0;

// A busy device can need more than 12 s to start a player whose link is fine: say so first, give up much later.
export function watchReady(emit: Emit, onExpire?: () => void) {
  const fail = (reason: 'network' | 'offline') => {
    onExpire?.();
    emit({ type: 'error', reason });
  };
  let timer = window.setTimeout(() => {
    if (!navigator.onLine) return fail('offline');
    emit({ type: 'slow' });
    timer = window.setTimeout(() => fail(navigator.onLine ? 'network' : 'offline'), 18_000);
  }, 12_000);
  return () => clearTimeout(timer);
}

function youtubeFailure(code: unknown): Failure {
  if (code === 101 || code === 150) return 'restricted';
  if (code === 100) return 'missing';
  if (code === 153) return 'permission';
  if (code === 2 || code === 5) return 'unsupported';
  return 'unknown';
}

// The player is driven with the messages of the YouTube IFrame API, without loading
// its script: YouTube code stays inside its frame and never runs in this page.
export function mountYouTube(host: HTMLElement, media: Extract<Media, {source: 'youtube'}>, emit: Emit): Session {
  const id = ++youtubeChannel;
  const events = new AbortController();
  let ready = false;
  let state: number | undefined;
  let currentTime: number | undefined;
  let duration: number | undefined;
  let handshake: number | undefined;
  let playTimer: number | undefined;

  const frame = document.createElement('iframe');
  const url = new URL(youtubeOrigin + '/embed/' + media.videoId);
  url.searchParams.set('enablejsapi', '1');
  url.searchParams.set('origin', location.origin);
  url.searchParams.set('playsinline', '1');
  frame.src = url.href;
  frame.title = playerText('Lecteur {source} — {title}', { source: 'YouTube', title: media.title });
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.setAttribute('sandbox', playerSandbox);

  function post(message: Record<string, unknown>) {
    frame.contentWindow?.postMessage(JSON.stringify({ ...message, id, channel: 'widget' }), youtubeOrigin);
  }
  function command(func: string, args: unknown[] = []) {
    post({ event: 'command', func, args });
  }
  function clearPlayTimer() {
    clearTimeout(playTimer);
    playTimer = undefined;
  }
  function stopHandshake() {
    clearInterval(handshake);
    handshake = undefined;
  }
  const stopWaiting = watchReady(emit, stopHandshake);

  function markReady() {
    if (ready) return;
    ready = true;
    stopHandshake();
    stopWaiting();
    for (const name of ['onStateChange', 'onError', 'onAutoplayBlocked']) command('addEventListener', [name]);
    emit({ type: 'ready' });
  }

  function changeState(next: unknown) {
    if (typeof next !== 'number' || next === state) return;
    state = next;
    switch (next) {
      case 0: clearPlayTimer(); emit({ type: 'ended' }); break;
      case 1: clearPlayTimer(); emit({ type: 'playing' }); break;
      case 2: clearPlayTimer(); emit({ type: 'paused' }); break;
      case 3: emit({ type: 'buffering' }); break;
    }
  }

  // The player only answers once its own code has started, so the greeting is repeated until then.
  frame.addEventListener('load', () => {
    post({ event: 'listening' });
    handshake = window.setInterval(() => post({ event: 'listening' }), 250);
  }, { once: true, signal: events.signal });
  window.addEventListener('message', event => {
    if (event.origin !== youtubeOrigin || event.source !== frame.contentWindow || typeof event.data !== 'string') return;
    let data: unknown;
    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }
    if (!data || typeof data !== 'object' || !('event' in data)) return;
    const info = 'info' in data ? data.info : undefined;
    switch (data.event) {
      case 'onReady': markReady(); break;
      case 'initialDelivery':
      case 'infoDelivery':
        markReady();
        if (info && typeof info === 'object') {
          if ('duration' in info && typeof info.duration === 'number' && info.duration > 0) duration = info.duration;
          if ('currentTime' in info && typeof info.currentTime === 'number' && info.currentTime >= 0) currentTime = info.currentTime;
          if ('playerState' in info) changeState(info.playerState);
        }
        break;
      case 'onStateChange': if (ready) changeState(info); break;
      case 'onAutoplayBlocked':
        clearPlayTimer();
        emit({ type: 'autoplay-blocked' });
        break;
      case 'onError':
        stopWaiting();
        stopHandshake();
        clearPlayTimer();
        emit({ type: 'error', reason: youtubeFailure(info) });
        break;
    }
  }, { signal: events.signal });
  host.append(frame);

  return {
    play() {
      if (!ready || playTimer !== undefined) return;
      // Without an answer, the browser most likely refused to start playback on its own.
      playTimer = window.setTimeout(() => {
        clearPlayTimer();
        emit({ type: 'autoplay-blocked' });
      }, 8_000);
      command('playVideo');
    },
    pause() {
      clearPlayTimer();
      if (ready) command('pauseVideo');
    },
    position() { return currentTime; },
    async seek(seconds) {
      if (!ready || (duration && seconds >= duration)) return false;
      command('seekTo', [seconds, true]);
      return true;
    },
    dispose() {
      events.abort();
      stopWaiting();
      stopHandshake();
      clearPlayTimer();
      frame.remove();
    },
  };
}
