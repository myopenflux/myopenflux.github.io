import { useEffect, useState } from 'react';
import type { Media } from '../../../packages/player/src/media';
import { useWorkspaceSettings } from './workspace-settings';

// Miniature de la source (YouTube, Vimeo). Repli sur la vignette générée si elle manque ou si le réglage est coupé.
const vimeoCache = new Map<string, Promise<string | undefined>>();

function vimeoThumb(videoId: string) {
  let pending = vimeoCache.get(videoId);
  if (!pending) {
    pending = fetch('https://vimeo.com/api/oembed.json?url=' + encodeURIComponent('https://vimeo.com/' + videoId), {
      signal: AbortSignal.timeout(6000), credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    })
      .then(response => response.ok ? response.json() : undefined)
      .then(data => typeof data?.thumbnail_url === 'string' && data.thumbnail_url.startsWith('https://i.vimeocdn.com/') ? data.thumbnail_url as string : undefined)
      .catch(() => undefined);
    vimeoCache.set(videoId, pending);
  }
  return pending;
}

export function useSourceThumb(media?: Media) {
  const { sourceThumbs } = useWorkspaceSettings();
  const [vimeo, setVimeo] = useState<string>();
  const vimeoId = media?.source === 'vimeo' ? media.videoId : undefined;
  useEffect(() => {
    setVimeo(undefined);
    if (!sourceThumbs || !vimeoId) return;
    let alive = true;
    void vimeoThumb(vimeoId).then(url => { if (alive) setVimeo(url); });
    return () => { alive = false; };
  }, [sourceThumbs, vimeoId]);
  if (!sourceThumbs || !media) return undefined;
  if (media.source === 'youtube') return 'https://i.ytimg.com/vi/' + encodeURIComponent(media.videoId) + '/mqdefault.jpg';
  return vimeo;
}
