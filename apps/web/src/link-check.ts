import { mediaBookmarkKey, type Media } from '../../../packages/player/src/media';

export type LinkState = 'ok' | 'missing' | 'restricted' | 'unknown';
export type CheckableMedia = Extract<Media, { source: 'youtube' | 'vimeo' }>;

// YouTube et Vimeo répondent sans clé et acceptent les appels d'un autre site. Les autres sources ne le permettent pas.
export function isCheckable(media: Media): media is CheckableMedia {
  return media.source === 'youtube' || media.source === 'vimeo';
}

export function linkState(status: number): LinkState {
  if (status === 200) return 'ok';
  if (status === 400 || status === 404 || status === 410) return 'missing';
  if (status === 401 || status === 403) return 'restricted';
  return 'unknown'; // trop de demandes, panne du service… : on ne conclut pas
}

async function checkLink(media: CheckableMedia, signal: AbortSignal): Promise<LinkState> {
  const endpoint = new URL(media.source === 'youtube' ? 'https://www.youtube.com/oembed?format=json' : 'https://vimeo.com/api/oembed.json');
  endpoint.searchParams.set('url', media.url);
  try {
    const response = await fetch(endpoint, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
    });
    return linkState(response.status);
  } catch {
    return 'unknown';
  }
}

// Une vérification par lien distinct, quatre à la fois.
export async function checkLinks(entries: Media[], signal: AbortSignal, onProgress: (done: number, total: number) => void) {
  const waiting = [...new Map(entries.filter(isCheckable).map(media => [mediaBookmarkKey(media), media]))];
  const total = waiting.length;
  const states = new Map<string, LinkState>();
  onProgress(0, total);
  await Promise.all(Array.from({ length: Math.min(4, total) }, async () => {
    for (let next = waiting.shift(); next && !signal.aborted; next = waiting.shift()) {
      states.set(next[0], await checkLink(next[1], signal));
      if (!signal.aborted) onProgress(states.size, total);
    }
  }));
  return states;
}
