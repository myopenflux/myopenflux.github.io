import { playerText } from './labels';
import { parseSocialLink, type SocialLink } from './social-link';
import { parseDriveFile } from './drive';

type Kind = 'audio' | 'video';
type LinkMedia = { title: string; url: string } & (
  { source: 'native'; kind: Kind } | { source: 'youtube'; videoId: string }
  | { source: 'vimeo'; videoId: string; hash?: string }
  | { source: 'tiktok'; videoId: string }
  | { source: 'drive'; kind: Kind }
) | SocialLink;
type LocalMedia = { title: string; source: 'local'; kind: Kind; catalogId?: string; file?: File; displayName?: string };
export type Media = { id: string } & (LinkMedia | LocalMedia);
export const embeddedSourceNames = { youtube: 'YouTube', vimeo: 'Vimeo', tiktok: 'TikTok' } as const;

export function parseMedia(input: string, title: string, kind: Kind, options?: { keepDirectSource?: boolean }): LinkMedia {
  let url: URL;
  try {
    url = new URL(input.trim());
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
  } catch {
    throw new Error('Saisis une URL HTTPS sans identifiant ni mot de passe.');
  }

  const host = url.hostname;
  const isShortLink = host === 'youtu.be' || host === 'www.youtu.be';
  const isYoutube = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
    'www.youtube-nocookie.com', 'youtube-nocookie.com'].includes(host);
  if (isShortLink || isYoutube) {
    const videoId = isShortLink ? url.pathname.slice(1) : url.pathname === '/watch'
      ? url.searchParams.get('v') : /^\/(?:shorts|embed|live)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      throw new Error('Ajoute un lien vers une vidéo YouTube individuelle.');
    }
    return { source: 'youtube', videoId, url: 'https://www.youtube.com/watch?v=' + videoId, title: title.trim() || playerText('Vidéo YouTube') };
  }

  if (['vimeo.com', 'www.vimeo.com', 'player.vimeo.com'].includes(host)) {
    const isEmbed = host === 'player.vimeo.com';
    const match = isEmbed ? /^\/video\/(\d+)\/?$/.exec(url.pathname)
      : /^\/(\d+)(?:\/([a-z0-9]+))?\/?$/i.exec(url.pathname);
    if (!match) throw new Error('Ajoute un lien vers une vidéo Vimeo individuelle.');
    const [, videoId, pathHash] = match;
    const hash = pathHash ?? url.searchParams.get('h') ?? undefined;
    if (hash !== undefined && !/^[a-z0-9]+$/i.test(hash)) {
      throw new Error('Le lien Vimeo est incomplet ou invalide.');
    }
    const sourceUrl = 'https://vimeo.com/' + videoId + (hash ? '/' + hash : '');
    return { source: 'vimeo', videoId, hash, url: sourceUrl, title: title.trim() || playerText('Vidéo Vimeo') };
  }

  if ((host === 'tiktok.com' || host.endsWith('.tiktok.com')) && !mediaKindFromPath(url.pathname)) {
    const match = /^\/@([A-Za-z0-9._]{1,64})\/video\/(\d{1,24})\/?$/.exec(url.pathname);
    if (!match || !['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'].includes(host)) {
      throw new Error('Ouvre le lien TikTok, puis copie l’adresse complète de la vidéo (tiktok.com/@…/video/…).');
    }
    const [, profile, videoId] = match;
    return { source: 'tiktok', videoId, url: `https://www.tiktok.com/@${profile}/video/${videoId}`, title: title.trim() || playerText('Vidéo TikTok') };
  }

  if (!options?.keepDirectSource) {
    const drive = parseDriveFile(url);
    if (drive) return { source: 'drive', kind, url: drive.href, title: title.trim() || playerText('Fichier Google Drive') };
    const social = parseSocialLink(url, title);
    if (social) return social;
  }
  const name = url.pathname.split('/').filter(Boolean).at(-1);
  return { source: 'native', kind, url: url.href, title: title.trim() || name || (kind === 'audio' ? playerText('Piste audio') : playerText('Vidéo')) };
}

const audioExtension = /\.(?:mp3|wav|m4a|aac|flac|ogg|oga|opus|aiff?|m3u8)$/i; // .m3u8 : flux HLS, le plus souvent une web radio
const videoExtension = /\.(?:mp4|m4v|webm|mov|ogv|mkv)$/i;

export function mediaKindFromPath(path: string): Kind | undefined {
  if (audioExtension.test(path)) return 'audio';
  if (videoExtension.test(path)) return 'video';
}

export function parseLocalFile(file: File): LocalMedia {
  if (file.size === 0) throw new Error('Ce fichier est vide.');

  const type = file.type.toLowerCase();
  const kind = type.startsWith('audio/') ? 'audio'
    : type.startsWith('video/') ? 'video' : mediaKindFromPath(file.name);
  if (!kind) throw new Error('Choisis un fichier audio ou vidéo, par exemple MP3, WAV, MP4 ou WebM.');

  return { source: 'local', kind, file, title: file.name };
}

export function mediaProvider(media: LinkMedia) {
  return media.source === 'native' ? 'direct' : media.source === 'social' ? media.provider : media.source;
}

export function mediaBookmarkKey(media: Media) {
  switch (media.source) {
    case 'local': return JSON.stringify(['local', media.catalogId ?? media.id]);
    case 'native': return JSON.stringify(['direct', media.kind, media.url]);
    default: return JSON.stringify([mediaProvider(media), media.url]);
  }
}

export function formatPosition(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}
