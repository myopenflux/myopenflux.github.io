export type EmbedFormat = 'compact' | 'console' | 'gallery';
export type EmbedTheme = 'dark' | 'light' | 'system';
export type EmbedOptions = {
  format: EmbedFormat;
  theme: EmbedTheme;
  showList: boolean;
  showNavigation: boolean;
  autoNext: boolean;
};

export const formats = [
  { id: 'compact', title: 'Compact', height: 440 },
  { id: 'console', title: 'Console', height: 570 },
  { id: 'gallery', title: 'Galerie', height: 720 },
] as const;

export function makeEmbedLink(source: string, options: EmbedOptions, page: string) {
  const url = new URL('./embed/', page);
  url.hash = '/open?' + new URLSearchParams({
    src: source, format: options.format, theme: options.theme,
    list: options.showList ? '1' : '0',
    nav: options.showNavigation ? '1' : '0',
    next: options.autoNext ? '1' : '0',
  });
  return url.href;
}

const maxSnapshotLength = 256 * 1024;
// Long enough for a few dozen media once compressed, short enough for messaging apps and QR codes.
const maxShareLinkLength = 8000;
// Part of a library link kept free for the ready-made looks (skins) that will travel in `branding`.
const reservedLookLength = 300;
const maxUnpackedSize = 10 * 1024 * 1024;

function toBase64Url(bytes: Uint8Array) {
  const text = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function transform(bytes: ArrayBuffer, stream: CompressionStream | DecompressionStream) {
  const reader = (new Blob([bytes]).stream().pipeThrough(stream) as ReadableStream<Uint8Array>).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    // A tiny crafted link could otherwise expand to hundreds of megabytes.
    if (size > maxUnpackedSize) {
      await reader.cancel();
      throw new Error('La copie de cette playlist est invalide.');
    }
    chunks.push(value as Uint8Array<ArrayBuffer>);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** Instant link: the playlist itself, compressed, in the address. Empty when it does not fit. */
export async function makeInstantPlaylistLink(bytes: ArrayBuffer, page: string) {
  const url = new URL('./embed/', page);
  if (url.protocol !== 'https:' || typeof CompressionStream === 'undefined') return '';
  const compressed = await transform(bytes, new CompressionStream('deflate-raw'));
  if (compressed.byteLength > maxShareLinkLength * 3 / 4) return '';
  url.hash = '/open?' + new URLSearchParams({ zsnapshot: toBase64Url(compressed) });
  return url.href.length <= maxShareLinkLength ? url.href : '';
}

export function makeSnapshotLink(bytes: ArrayBuffer, page: string) {
  const url = new URL('./embed/', page);
  if (url.protocol !== 'https:' || bytes.byteLength > maxSnapshotLength * 3 / 4) return '';
  url.hash = '/open?' + new URLSearchParams({ snapshot: toBase64Url(new Uint8Array(bytes)) });
  return url.href;
}

export function decodeSnapshot(value: string) {
  if (value.length > maxSnapshotLength || !/^[a-zA-Z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new Error('La copie de cette playlist est invalide.');
  }
  const bytes = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(bytes, character => character.charCodeAt(0)).buffer;
}

export async function decodeCompressedSnapshot(value: string) {
  const compressed = decodeSnapshot(value);
  const bytes = await transform(compressed, new DecompressionStream('deflate-raw')).catch(() => null);
  if (!bytes || bytes.byteLength > maxSnapshotLength) throw new Error('La copie de cette playlist est invalide.');
  return bytes.buffer as ArrayBuffer;
}

type LibraryDocument = {
  revision: number;
  library: { name: string; branding?: unknown };
  playlists: { title: string; branding?: unknown; items: { mediaId: string }[] }[];
  media: { id: string; type: string; title: string; source: { provider: string; url: string } }[];
};
const youtubePrefix = 'https://www.youtube.com/watch?v=';

/**
 * Instant link for a whole library. `size` is the share of the allowed length it uses (above 1: no link).
 * The public MOF document is packed without its technical identifiers, which halves the link:
 * Later versions may append fields at the end: readers ignore the ones they do not know.
 * [format, revision, name, branding, [playlist name, branding, media count][], titles, addresses].
 */
export async function makeInstantLibraryLink(bytes: ArrayBuffer, page: string) {
  const url = new URL('./', page);
  const { revision, library, playlists, media } = JSON.parse(new TextDecoder().decode(bytes)) as LibraryDocument;
  const byId = new Map(media.map(item => [item.id, item]));
  const ordered = playlists.flatMap(playlist => playlist.items.map(item => byId.get(item.mediaId)!));
  const packed = JSON.stringify([
    1, revision, library.name, library.branding ?? 0,
    playlists.map(playlist => [playlist.title, playlist.branding ?? 0, playlist.items.length]),
    ordered.map(item => item.title),
    ordered.map(({ type, source }) => source.provider === 'youtube' && type === 'video' && source.url.startsWith(youtubePrefix)
      ? source.url.slice(youtubePrefix.length) : `${type} ${source.provider} ${source.url}`),
  ]);
  const compressed = await transform(new TextEncoder().encode(packed).buffer, new CompressionStream('deflate-raw'));
  url.hash = '/mediatheque?' + new URLSearchParams({ copie: toBase64Url(compressed) });
  const size = url.href.length / (maxShareLinkLength - reservedLookLength);
  return { link: size <= 1 ? url.href : '', size };
}

/** Rebuilds the public MOF document carried by a library link; `readPublicLibrary` then validates it. */
export async function decodeLibraryLink(value: string) {
  try {
    const bytes = await transform(decodeSnapshot(value), new DecompressionStream('deflate-raw'));
    const [format, revision, name, branding, playlists, titles, addresses] = JSON.parse(new TextDecoder().decode(bytes));
    if (format !== 1) throw new Error();
    let next = 0;
    const document = {
      schemaVersion: '1.0', kind: 'library', id: 'shared-copy', revision, updatedAt: new Date(revision).toISOString(),
      library: { id: 'shared-copy', name, ...(branding && { branding }) },
      playlists: (playlists as [string, unknown, number][]).map(([title, look, count], index) => ({
        id: 'p' + index, title, ...(look ? { branding: look } : {}),
        items: titles.slice(next, next += count).map((_: string, item: number) => ({ id: 'i' + item, mediaId: 'm' + (next - count + item) })),
      })),
      media: (addresses as string[]).map((address, index) => {
        const [type, provider, ...url] = address.split(' ');
        return {
          id: 'm' + index, title: titles[index], type: provider ? type : 'video',
          source: provider ? { provider, url: url.join(' ') } : { provider: 'youtube', url: youtubePrefix + address },
        };
      }),
    };
    return new TextEncoder().encode(JSON.stringify(document)).buffer as ArrayBuffer;
  } catch {
    throw new Error('Ce lien de médiathèque est incomplet. Demande à son auteur de te le renvoyer.');
  }
}

export type EmbedRoute = EmbedOptions & { source: string; snapshot: string; compressed: boolean };

export function readEmbedOptions(hash: string): EmbedRoute {
  const params = new URLSearchParams(hash.startsWith('#/open?') ? hash.slice(7) : '');
  const rawFormat = params.get('format');
  const format = formats.find(item => item.id === rawFormat)?.id ?? 'console';
  const theme = params.get('theme');
  return {
    source: params.get('src') ?? '',
    snapshot: params.get('zsnapshot') ?? params.get('snapshot') ?? '',
    compressed: params.has('zsnapshot'),
    format,
    theme: theme === 'light' || theme === 'system' ? theme : 'dark',
    showList: params.has('list') ? params.get('list') !== '0' : format !== 'compact',
    showNavigation: params.get('nav') !== '0',
    autoNext: params.get('next') !== '0',
  };
}

function escapeAttribute(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function embedHeight(height: number) {
  return Number.isFinite(height) ? Math.min(2160, Math.max(240, Math.round(height))) : 570;
}

export function iframeCode(link: string, height: number) {
  return `<iframe src="${escapeAttribute(link)}" title="Playlist MyOpenFlux" width="100%" height="${embedHeight(height)}" style="border:0;display:block" loading="lazy" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowfullscreen></iframe>`;
}

export function componentCode(link: string, height: number) {
  const script = new URL('../myopenflux-embed.js', link);
  return `<script defer src="${escapeAttribute(script.href)}"></script>\n<myopenflux-embed src="${escapeAttribute(link)}" height="${embedHeight(height)}"></myopenflux-embed>`;
}
