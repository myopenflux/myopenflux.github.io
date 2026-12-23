import { initial, reduce, type PlayerEvent, type State } from '../reference/player-model.mjs';
import { mountNative, mountYouTube, type Session } from './adapters';
import { mountVimeo } from './vimeo';
import { mountTikTok } from './tiktok';
import { embeddedSourceNames, mediaBookmarkKey, type Media } from './media';
import { playerText } from './labels';
import { shuffleKeepingCurrent } from './shuffle';

type OnProgress = (media: Media, position: number, completed: boolean) => void;

type ActiveSession = {
  generation: number;
  session: Session;
  media: Media;
  timer?: number;
  played?: boolean;
  ignored?: boolean;
  lastPosition?: number;
};

export function createPlayer(
  getHost: () => HTMLElement, draft?: { entries: Media[]; autoNext: boolean },
  { onProgress, onResumeUnavailable, autoSkip = false, onSkip }: {
    onProgress?: OnProgress;
    onResumeUnavailable?(): void;
    autoSkip?: boolean;
    onSkip?(media: Media): void;
  } = {},
) {
  let state = initial<Media>(draft?.entries ?? [], { autoSkip, autoNext: draft?.autoNext ?? true });
  let active: ActiveSession | undefined;
  let pendingResume: { generation: number; position: number } | undefined;
  const listeners = new Set<() => void>();

  function publish(next: State<Media>) {
    if (next === state) return;
    state = next;
    listeners.forEach(listener => listener());
  }

  function saveProgress(item: ActiveSession, completed = false) {
    if (!onProgress || !item.played || item.ignored) return;
    const seconds = item.session.position() ?? 0;
    const position = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
    if (completed || item.lastPosition !== position) {
      item.lastPosition = position;
      onProgress(item.media, position, completed);
    }
    if (completed) item.played = false;
  }

  function flush() {
    if (active) saveProgress(active);
  }

  async function resume(seconds: number) {
    const item = active;
    if (!item || seconds <= 0) return false;
    let timer: number | undefined;
    try {
      const success = await Promise.race([
        item.session.seek(seconds),
        new Promise<false>(resolve => { timer = window.setTimeout(() => resolve(false), 6000); }),
      ]);
      if (!success || active !== item) return false;
      dispatch({ type: 'play-request' });
      return true;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  function dispatch(event: PlayerEvent) {
    const result = reduce(state, event);
    if (event.type === 'error' && result.state.index !== state.index && state.entries[state.index]) {
      onSkip?.(state.entries[state.index]);
    }
    const item = active;
    if (item && onProgress && !item.ignored && item.generation === event.generation) {
      if (event.type === 'playing' && result.state.state === 'playing') {
        item.played = true;
        saveProgress(item);
        item.timer ??= window.setInterval(() => saveProgress(item), 8000);
      } else if (event.type === 'ended' || event.type === 'paused' || event.type === 'error') {
        clearInterval(item.timer);
        item.timer = undefined;
        saveProgress(item, event.type === 'ended' && result.state !== state);
      }
    }
    if (pendingResume && pendingResume.generation < result.state.generation) pendingResume = undefined;
    publish(result.state);
    for (const command of result.commands) {
      if (command.type === 'dispose') {
        if (active?.generation !== command.generation) continue;
        const item = active;
        active = undefined;
        clearInterval(item.timer);
        saveProgress(item);
        item.session.dispose();
      } else if (command.type === 'mount') {
        const { item, generation } = command;
        const emit = (next: PlayerEvent) => dispatch({ ...next, generation });
        if (item.source === 'social' || item.source === 'drive') {
          emit({ type: 'ready' });
          continue;
        }
        if (item.source === 'local' && !item.file) {
          emit({ type: 'error', reason: 'missing' });
          continue;
        }
        const host = getHost();
        const session = item.source === 'youtube' ? mountYouTube(host, item, emit)
          : item.source === 'vimeo' ? mountVimeo(host, item, emit)
          : item.source === 'tiktok' ? mountTikTok(host, item, emit, state.requestPlay)
          : item.source === 'local' ? mountNative(host, { ...item, file: item.file! }, emit)
          : mountNative(host, item, emit);
        active = { generation, session, media: item };
        if (item.source === 'native' || item.source === 'local') emit({ type: 'ready' });
      } else if (active?.generation === command.generation) {
        if (command.type === 'play') active.session.play();
        else active.session.pause();
      }
    }
    if (event.type === 'ready' && pendingResume && pendingResume.generation === event.generation) {
      const { generation, position } = pendingResume;
      pendingResume = undefined;
      void resume(position).then(success => {
        if (!success && active?.generation === generation) {
          onResumeUnavailable?.();
        }
      });
    }
  }

  function selectSaved(index: number, startAt?: number) {
    pendingResume = startAt && startAt > 0 ? { generation: state.generation + 1, position: startAt } : undefined;
    dispatch({ type: 'select', index, requestPlay: !pendingResume });
  }

  function removeAt(index: number) {
    if (!state.entries[index]) return;
    const entries = state.entries.filter((_, position) => position !== index);
    if (state.index === index) {
      dispatch({ type: 'stop' });
      publish({ ...state, entries });
      if (entries.length > 0) dispatch({ type: 'select', index: Math.min(index, entries.length - 1) });
      return;
    }
    publish({ ...state, entries, index: state.index > index ? state.index - 1 : state.index });
  }

  return {
    dispatch, resume, flush,
    ignoreProgress(key: string) {
      if (active && mediaBookmarkKey(active.media) === key) {
        active.ignored = true;
        clearInterval(active.timer);
      }
    },
    replaceQueue(entries: Media[], autoNext: boolean, preselect = true) {
      dispatch({ type: 'stop' });
      const reset = initial(entries, { ...state.prefs, autoNext });
      publish({ ...reset, entries, generation: state.generation });
      if (entries.length > 0 && (preselect || entries[0].source === 'social' || entries[0].source === 'drive')) {
        dispatch({ type: 'select', index: 0 });
      }
    },
    setAutoSkip(autoSkip: boolean) {
      if (state.prefs.autoSkip !== autoSkip) publish({ ...state, prefs: { ...state.prefs, autoSkip } });
    },
    setAutoNext(autoNext: boolean) { publish({ ...state, prefs: { ...state.prefs, autoNext } }); },
    setRepeat(repeat: 'off' | 'one' | 'all') {
      if (state.prefs.repeat !== repeat) publish({ ...state, prefs: { ...state.prefs, repeat } });
    },
    // Mélange l'ordre de la file ; le média en cours reste à sa position et la lecture n'est pas interrompue.
    shuffle(random?: () => number) {
      if (state.entries.length < 3) return;
      const entries = shuffleKeepingCurrent(state.entries, state.index, random);
      const currentId = state.entries[state.index]?.id;
      publish({ ...state, entries, index: entries.findIndex(item => item.id === currentId) });
    },
    add(media: Media) {
      publish({ ...state, entries: [...state.entries, media] });
      if (state.index === -1) dispatch({ type: 'select', index: state.entries.length - 1 });
    },
    playSaved(media: Media, startAt?: number) {
      const key = mediaBookmarkKey(media);
      const index = state.entries.findIndex(entry => mediaBookmarkKey(entry) === key);
      if (index === -1) {
        const id = crypto.randomUUID();
        const item = media.source === 'local' ? { ...media, catalogId: media.catalogId ?? media.id, id } : { ...media, id };
        publish({ ...state, entries: [...state.entries, item] });
        selectSaved(state.entries.length - 1, startAt);
        return;
      }
      const existing = state.entries[index];
      if (media.source === 'local' && media.file && existing.source === 'local' && !existing.file) {
        const entries = [...state.entries];
        entries[index] = { ...existing, file: media.file };
        publish({ ...state, entries });
      }
      selectSaved(index, startAt);
    },
    rename(id: string, title: string) {
      const index = state.entries.findIndex(entry => entry.id === id);
      const entry = state.entries[index];
      const cleanTitle = title.trim();
      if (!entry || !cleanTitle || cleanTitle === entry.title || Array.from(cleanTitle).length > 500) return;
      const entries = [...state.entries];
      entries[index] = { ...entry, title: cleanTitle };
      publish({ ...state, entries });
      if (state.index === index && active) {
        const iframe = getHost().querySelector('iframe');
        if (iframe && entry.source !== 'local' && entry.source !== 'native' && entry.source !== 'social' && entry.source !== 'drive') {
          iframe.title = playerText('Lecteur {source} — {title}', { source: embeddedSourceNames[entry.source], title: cleanTitle });
        }
      }
    },
    move(id: string, targetId: string, side: 'before' | 'after') {
      if (id === targetId) return;
      const entry = state.entries.find(item => item.id === id);
      const currentId = state.entries[state.index]?.id;
      if (!entry) return;
      const entries = state.entries.filter(item => item.id !== id);
      const target = entries.findIndex(item => item.id === targetId);
      if (target === -1) return;
      const destination = target + (side === 'after' ? 1 : 0);
      entries.splice(destination, 0, entry);
      if (entries.every((item, index) => item === state.entries[index])) return;
      publish({ ...state, entries, index: entries.findIndex(item => item.id === currentId) });
    },
    attachFile(id: string, file: File) {
      const index = state.entries.findIndex(entry => entry.id === id);
      const entry = state.entries[index];
      if (!entry || entry.source !== 'local' || entry.file) return;
      const entries = [...state.entries];
      entries[index] = { ...entry, file };
      publish({ ...state, entries });
      if (state.index === index) dispatch({ type: 'select', index });
    },
    remove: removeAt,
    // Remet un média à sa place (« Rétablir » après un retrait), sans interrompre la lecture en cours.
    insertAt(media: Media, position: number) {
      const at = Math.min(Math.max(0, position), state.entries.length);
      const entries = [...state.entries];
      entries.splice(at, 0, media);
      publish({ ...state, entries, index: state.index >= at ? state.index + 1 : state.index });
      if (state.index === -1) dispatch({ type: 'select', index: at });
    },
    // Plusieurs médias d'un coup (sélection multiple).
    removeMany(ids: string[]) {
      for (const id of ids) {
        const index = state.entries.findIndex(entry => entry.id === id);
        if (index !== -1) removeAt(index);
      }
    },
    // Place les médias choisis en tête ou en fin de file, dans leur ordre actuel.
    moveMany(ids: string[], edge: 'start' | 'end') {
      const chosen = new Set(ids);
      const picked = state.entries.filter(entry => chosen.has(entry.id));
      if (!picked.length) return;
      const rest = state.entries.filter(entry => !chosen.has(entry.id));
      const entries = edge === 'start' ? [...picked, ...rest] : [...rest, ...picked];
      const currentId = state.entries[state.index]?.id;
      publish({ ...state, entries, index: entries.findIndex(item => item.id === currentId) });
    },
    // « Lire ensuite » : juste après le média en cours.
    playNext(media: Media) {
      const at = state.index === -1 ? state.entries.length : state.index + 1;
      const entries = [...state.entries];
      entries.splice(at, 0, media);
      publish({ ...state, entries });
      if (state.index === -1) dispatch({ type: 'select', index: at });
    },
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}
