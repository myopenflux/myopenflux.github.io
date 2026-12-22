import { useEffect, useState } from 'react';
import type { Media } from '../../../packages/player/src/media';

// Image d'aperçu d'une vidéo locale : une image extraite du fichier, dans le navigateur. Rien n'est envoyé.
let queue: Promise<unknown> = Promise.resolve();

function capture(file: Blob): Promise<Blob | undefined> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    let done = false;
    const finish = (blob?: Blob) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      video.removeAttribute('src');
      video.load();
      URL.revokeObjectURL(url);
      resolve(blob);
    };
    const timer = window.setTimeout(() => finish(), 8000);
    video.muted = true;
    video.preload = 'metadata';
    video.playsInline = true;
    video.addEventListener('error', () => finish(), { once: true });
    video.addEventListener('loadedmetadata', () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      video.currentTime = duration > 0 ? Math.min(2, duration * 0.1) : 0;
    }, { once: true });
    video.addEventListener('seeked', () => {
      const width = Math.min(320, video.videoWidth || 320);
      const height = Math.round(width * ((video.videoHeight || 180) / (video.videoWidth || 320)));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d');
      if (!context || !video.videoWidth) return finish();
      context.drawImage(video, 0, 0, width, height);
      canvas.toBlob(blob => finish(blob ?? undefined), 'image/jpeg', 0.7);
    }, { once: true });
    video.src = url;
  });
}

// Une seule capture à la fois : une liste de vidéos ne doit pas ouvrir autant de lecteurs en même temps.
function enqueue(file: Blob) {
  const result = queue.then(() => capture(file), () => capture(file));
  queue = result.catch(() => undefined);
  return result;
}

export function useVideoPoster(media?: Media) {
  const [url, setUrl] = useState<string>();
  const file = media?.source === 'local' && media.kind === 'video' ? media.file : undefined;
  useEffect(() => {
    setUrl(undefined);
    if (!file) return;
    let alive = true;
    let created: string | undefined;
    void enqueue(file).then(blob => {
      if (!alive || !blob) return;
      created = URL.createObjectURL(blob);
      setUrl(created);
    }).catch(() => undefined);
    return () => { alive = false; if (created) URL.revokeObjectURL(created); };
  }, [file]);
  return url;
}
