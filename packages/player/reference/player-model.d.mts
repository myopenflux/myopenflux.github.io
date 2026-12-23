export type Phase = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' |
  'buffering' | 'blocked-autoplay' | 'unavailable' | 'queue-exhausted' | 'queue-ended' | 'ended';
export type Failure = 'offline' | 'network' | 'consent' | 'permission' |
  'restricted' | 'missing' | 'unsupported' | 'link-only' | 'unknown';
type Entry = { id: string };
type Preferences = { autoNext: boolean; autoSkip: boolean; repeat: 'off' | 'one' | 'all' };
export type State<T extends Entry> = {
  entries: T[];
  index: number;
  generation: number;
  state: Phase;
  prefs: Preferences;
  failed: string[];
  position: number;
  confirmed: boolean;
  reason: Failure | 'autoplay-blocked' | 'slow' | null;
  requestPlay?: boolean;
};
export type PlayerEvent = (
  | { type: 'select'; index: number; requestPlay?: boolean }
  | { type: 'next' | 'previous' | 'retry'; requestPlay?: boolean }
  | { type: 'ready' | 'slow' | 'playing' | 'paused' | 'buffering' | 'ended' | 'autoplay-blocked' | 'play-request' | 'pause-request' | 'stop' }
  | { type: 'position'; seconds: number }
  | { type: 'error'; reason: Failure }
) & { generation?: number };
type Command<T> =
  | { type: 'dispose' | 'play' | 'pause'; generation: number }
  | { type: 'mount'; generation: number; item: T };
export function initial<T extends Entry>(entries: T[], prefs?: Partial<Preferences>): State<T>;
export function reduce<T extends Entry>(state: State<T>, event: PlayerEvent): { state: State<T>; commands: Command<T>[] };
