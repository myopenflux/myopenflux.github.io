import { embeddedSourceNames, mediaKindFromPath, parseMedia } from '../../../packages/player/src/media';
import { socialSourceNames } from '../../../packages/player/src/social-link';
import { dropboxFileUrl, isDropboxFileLink, isDropboxShareHost } from '../../../packages/player/src/dropbox';
import { t } from './i18n';

const unsupportedHosts = [
  { title: 'Instagram', domains: ['instagram.com'] },
  { title: 'Facebook', domains: ['facebook.com', 'fb.watch'] },
  { title: 'X', domains: ['x.com', 'twitter.com'] },
  { title: 'Spotify', domains: ['spotify.com'] },
  { title: 'SoundCloud', domains: ['soundcloud.com'] },
];

function readableTitle(title: string, limit = 160) {
  const text = title.normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return Array.from(text).slice(0, limit).join('').trim();
}

function fileTitle(path: string) {
  const name = path.split('/').filter(Boolean).at(-1) ?? '';
  let decoded = name;
  try {
    decoded = decodeURIComponent(name);
  } catch {
    // The literal segment still gives the user a title to edit.
  }
  const stem = mediaKindFromPath(decoded) ? decoded.replace(/\.[^.]+$/, '') : decoded;
  return readableTitle(stem.replace(/[_-]+/g, ' ').replace(/\s+/g, ' '));
}

export function inspectMediaLink(input: string, override?: 'audio' | 'video') {
  const source = parseMedia(input, '', override ?? 'video');
  if (source.source === 'social' && source.provider === 'peertube') {
    return { source, title: source.title, hint: t('Vidéo {value}', { value: 'PeerTube' }) };
  }
  if (source.source === 'social') {
    return { source, title: source.title, hint: t('Publication {value} · Ouverture à la source', { value: socialSourceNames[source.provider] }) };
  }
  if (source.source === 'drive') {
    return { source, title: source.title, hint: t('Fichier Google Drive · Lecteur Drive à ouvrir') };
  }
  if (source.source !== 'native') {
    return { source, title: source.title, hint: t('Vidéo {value}', { value: embeddedSourceNames[source.source] }) };
  }

  const url = new URL(source.url);
  const detected = mediaKindFromPath(url.pathname);
  const dropboxShare = isDropboxShareHost(url);
  if (dropboxShare && !isDropboxFileLink(url)) {
    throw new Error(t('Choisis un lien Dropbox de consultation vers un fichier audio ou vidéo individuel.'));
  }
  const service = unsupportedHosts.find(item => item.domains.some(domain =>
    url.hostname === domain || url.hostname.endsWith('.' + domain),
  ));
  if (service && !detected) {
    return { unsupported: service.title, url: source.url };
  }

  const kind = override ?? detected ?? 'video';
  const title = fileTitle(url.pathname) || (kind === 'audio' ? t('Piste audio') : t('Vidéo'));
  return {
    source: { ...source, kind, url: dropboxShare ? dropboxFileUrl(url, 'play') : source.url }, title, detected, dropbox: dropboxShare,
    hint: dropboxShare ? t('Fichier Dropbox partagé')
      : detected ? (detected === 'audio' ? t('Fichier audio détecté') : t('Fichier vidéo détecté')) : t('Lien direct'),
  };
}

export async function fetchVimeoTitle(url: string, signal: AbortSignal) {
  const endpoint = new URL('https://vimeo.com/api/oembed.json');
  endpoint.searchParams.set('url', url);
  const response = await fetch(endpoint, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]),
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error(t('Métadonnées indisponibles.'));
  const result: unknown = await response.json();
  if (!result || typeof result !== 'object' || !('title' in result) || typeof result.title !== 'string') {
    throw new Error(t('Métadonnées indisponibles.'));
  }
  const title = readableTitle(result.title);
  if (!title) throw new Error(t('Métadonnées indisponibles.'));
  const credit = 'author_name' in result && typeof result.author_name === 'string' ? readableTitle(result.author_name, 120) : '';
  return { title, credit };
}
