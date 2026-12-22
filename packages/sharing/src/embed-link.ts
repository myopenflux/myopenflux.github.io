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

function toBase64Url(bytes: Uint8Array) {
  const text = Array.from(bytes, byte => String.fromCharCode(byte)).join('');
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

async function transform(bytes: ArrayBuffer, stream: CompressionStream | DecompressionStream) {
  const output = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(output).arrayBuffer());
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
