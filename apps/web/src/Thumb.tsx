import type { Media } from '../../../packages/player/src/media';
import { mediaType } from '../../../packages/storage/src/media-selection';
import { Icon } from './Icon';
import { t } from './i18n';
import { useEmbeddedCover } from './embedded-cover';
import { useSourceThumb } from './source-thumb';
import { useVideoPoster } from './video-poster';
import { createContext, useContext, useEffect, useState } from 'react';

type CatalogLike = Map<string, { media: Media }>;

// Vignette générée localement, remplacée par la miniature de la source (YouTube, Vimeo) quand elle existe et que le réglage l'autorise. La couleur dit la source, l'icône dit le type.
export function thumbCategory(media?: Media) {
  if (!media) return 'empty';
  return media.source === 'native' || media.source === 'local' ? mediaType(media) : media.source;
}

// Un liseré de couleur propre à chaque playlist, pour la reconnaître d'un coup d'œil.
function accent(id: string) {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 8;
}

function shade(text: string) {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 3;
}

// Les pages d'exemple savent si leurs sons sont des radios ou des podcasts : visuel maison, à la couleur de la playlist.
export const AudioLook = createContext<'radio' | 'podcast' | undefined>(undefined);

export function MediaThumb({ media, seed }: { media?: Media; seed: string }) {
  const category = thumbCategory(media);
  const type = media ? mediaType(media) : 'audio';
  // Tous les hooks sont appelés à chaque rendu, dans le même ordre.
  const remote = useSourceThumb(media);
  const embedded = useEmbeddedCover(media);
  const poster = useVideoPoster(media);
  const source = remote ?? embedded ?? poster;
  const audioLook = useContext(AudioLook);
  const look = type === 'audio' ? audioLook : undefined;
  const [failed, setFailed] = useState('');
  const image = source && failed !== source ? source : undefined;
  return <span className="thumb" data-source={category} data-shade={shade(seed)} data-look={look} data-image={image ? 'true' : undefined} aria-hidden="true">
    <Icon name={type === 'video' ? 'film' : type === 'link' ? 'link' : look ?? 'music'} />
    {image && <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(image)} />}
  </span>;
}

// Pochette d'une playlist : mosaïque des quatre premiers médias.
function useFileUrl(file?: File) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!file) { setUrl(undefined); return; }
    const created = URL.createObjectURL(file);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return url;
}

export function PlaylistCover({ entries, catalog, cover }: { entries: { key: string }[]; catalog: CatalogLike; cover?: File }) {
  const first = entries.slice(0, 4);
  const custom = useFileUrl(cover);
  if (custom) return <span className="cover-grid" data-count="1" data-custom="true" aria-hidden="true"><span className="thumb" data-image="true"><img src={custom} alt="" decoding="async" /></span></span>;
  return <span className="cover-grid" data-count={Math.max(1, first.length)} aria-hidden="true">
    {first.length ? first.map((entry, index) =>
      <MediaThumb key={index} media={catalog.get(entry.key)?.media} seed={entry.key} />)
      : <MediaThumb seed="vide" />}
  </span>;
}

export function PlaylistCard({ playlist, catalog, href, prefix = '' }: {
  playlist: { id: string; name: string; count: number; color?: string; cover?: File; entries: { key: string }[] };
  catalog: CatalogLike; href: string; prefix?: string;
}) {
  return <a className="browse-card playlist-card" href={href} data-accent={accent(playlist.id)} data-library-color={playlist.color}>
    <PlaylistCover entries={playlist.entries} catalog={catalog} cover={playlist.cover} />
    <strong>{playlist.name}</strong>
    <small>{prefix}{t('{count, plural, one {# média} other {# médias}}', { count: playlist.count })}</small>
  </a>;
}
