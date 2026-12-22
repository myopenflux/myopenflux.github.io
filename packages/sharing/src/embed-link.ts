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

type SharedList = { title: string; branding?: unknown; items: { mediaId: string }[] };
type SharedDocument = {
  revision: number;
  library?: { name: string; description?: string; attribution?: string; branding?: unknown };
  playlists?: SharedList[];
  playlist?: SharedList;
  media: { id: string; type: string; title: string; source: { provider: string; url: string } }[];
};
const youtubePrefix = 'https://www.youtube.com/watch?v=';
// 11 characters hold 8 bytes exactly when the last one is in this set, which is true of every real identifier.
const youtubeId = /^[\w-]{10}[AEIMQUYcgkosw048]$/;
const lightTitleLength = 30;

/**
 * Packs a public MOF document (library or playlist) without its technical identifiers. The value starts with a dot:
 * [number of YouTube identifiers on 2 bytes][8 bytes each][compressed JSON]. Identifiers are random, so they do not compress.
 * JSON: [format, revision, name, branding, [playlist name, branding, media count][], titles, addresses, [description, credit]].
 * Later versions may append fields at the end: readers ignore the ones they do not know.
 * `light` shortens long titles, to get a shorter link when no short link is available.
 */
export async function packShared(bytes: ArrayBuffer, light = false) {
  const { revision, library, playlist, playlists = [playlist!], media } = JSON.parse(new TextDecoder().decode(bytes)) as SharedDocument;
  const byId = new Map(media.map(item => [item.id, item]));
  const ordered = playlists.flatMap(list => list.items.map(item => byId.get(item.mediaId)!));
  const ids: string[] = [];
  const addresses = ordered.map(({ type, source }) => {
    const id = source.provider === 'youtube' && type === 'video' && source.url.startsWith(youtubePrefix) ? source.url.slice(youtubePrefix.length) : '';
    if (!youtubeId.test(id) || ids.length === 0xffff) return `${type} ${source.provider} ${source.url}`;
    ids.push(id);
    return 0;
  });
  const packed = JSON.stringify([
    2, revision, library?.name ?? '', library?.branding ?? 0,
    playlists.map(list => [list.title, list.branding ?? 0, list.items.length]),
    ordered.map(({ title }) => {
      const characters = Array.from(title);
      return light && characters.length > lightTitleLength ? characters.slice(0, lightTitleLength - 1).join('').trimEnd() + '…' : title;
    }),
    addresses,
    ...(library?.description || library?.attribution ? [[library.description ?? '', library.attribution ?? '']] : []),
  ]);
  const compressed = await transform(new TextEncoder().encode(packed).buffer, new CompressionStream('deflate-raw'));
  const result = new Uint8Array(2 + ids.length * 8 + compressed.length);
  new DataView(result.buffer).setUint16(0, ids.length);
  ids.forEach((id, index) => result.set(new Uint8Array(decodeSnapshot(id)), 2 + index * 8));
  result.set(compressed, 2 + ids.length * 8);
  return '.' + toBase64Url(result);
}

type Unpacked = [number, number, string, unknown, [string, unknown, number][], string[], (string | 0)[], [string, string]?];

async function unpackShared(value: string) {
  let ids: string[] = [];
  let compressed: ArrayBuffer;
  if (value.startsWith('.')) {
    const bytes = decodeSnapshot(value.slice(1));
    const start = 2 + new DataView(bytes).getUint16(0) * 8;
    if (start > bytes.byteLength) throw new Error();
    ids = Array.from({ length: (start - 2) / 8 }, (_, index) => toBase64Url(new Uint8Array(bytes, 2 + index * 8, 8)));
    compressed = bytes.slice(start);
  } else compressed = decodeSnapshot(value); // links made before the compact form: every address is written in the JSON
  const bytes = await transform(compressed, new DecompressionStream('deflate-raw'));
  const [format, revision, name, branding, lists, titles, addresses, about] = JSON.parse(new TextDecoder().decode(bytes)) as Unpacked;
  if (format !== 1 && format !== 2) throw new Error();
  let next = 0;
  let nextId = 0;
  const playlists = lists.map(([title, look, count], index) => ({
    id: 'p' + index, title, ...(look ? { branding: look } : {}),
    items: titles.slice(next, next += count).map((_, item) => ({ id: 'i' + item, mediaId: 'm' + (next - count + item) })),
  }));
  const media = addresses.map((address, index) => {
    const [type, provider, ...url] = address === 0 ? [ids[nextId++]] : address.split(' ');
    return {
      id: 'm' + index, title: titles[index], type: provider ? type : 'video',
      source: provider ? { provider, url: url.join(' ') } : { provider: 'youtube', url: youtubePrefix + type },
    };
  });
  return { base: { schemaVersion: '1.0', id: 'shared-copy', revision, updatedAt: new Date(revision).toISOString() }, name, branding, about, playlists, media };
}

const encodeDocument = (document: unknown) => new TextEncoder().encode(JSON.stringify(document)).buffer as ArrayBuffer;

/** Rebuilds the public MOF document carried by a library link; `readPublicLibrary` then validates it. */
export async function decodeLibraryLink(value: string) {
  try {
    const { base, name, branding, about: [description, attribution] = [], playlists, media } = await unpackShared(value);
    return encodeDocument({
      ...base, kind: 'library', playlists, media,
      library: { id: 'shared-copy', name, ...(description && { description }), ...(attribution && { attribution }), ...(branding ? { branding } : {}) },
    });
  } catch {
    throw new Error('Ce lien de médiathèque est incomplet. Demande à son auteur de te le renvoyer.');
  }
}

/** Playlist carried by an address, whatever its age: compact, compressed or raw. `readMof` then validates it. */
export async function decodePlaylistLink(value: string, compressed: boolean) {
  if (!value.startsWith('.')) return compressed ? decodeCompressedSnapshot(value) : decodeSnapshot(value);
  try {
    const { base, playlists: [playlist], media } = await unpackShared(value);
    return encodeDocument({ ...base, kind: 'playlist', playlist, media });
  } catch {
    throw new Error('La copie de cette playlist est invalide.');
  }
}

export type SharedKind = 'library' | 'playlist';

/** Address holding the whole content. `size` is the share of the allowed length it uses (above 1: `link` is empty). */
export function shareAddress(kind: SharedKind, copy: string, page: string) {
  const url = new URL(kind === 'library' ? './' : './embed/', page);
  url.hash = (kind === 'library' ? '/mediatheque?' : '/open?') + new URLSearchParams({ copie: copy });
  const size = url.href.length / maxShareLinkLength;
  return { link: size <= 1 ? url.href : '', size };
}

export type EmbedRoute = EmbedOptions & { source: string; snapshot: string; compressed: boolean; short: string };

export function readEmbedOptions(hash: string): EmbedRoute {
  const params = new URLSearchParams(hash.startsWith('#/open?') ? hash.slice(7) : '');
  const short = hash.startsWith('#/l/') ? hash.slice(4) : '';
  const rawFormat = params.get('format');
  const format = formats.find(item => item.id === rawFormat)?.id ?? 'console';
  const theme = params.get('theme');
  return {
    source: params.get('src') ?? '',
    short,
    snapshot: params.get('copie') ?? params.get('zsnapshot') ?? params.get('snapshot') ?? '',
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
