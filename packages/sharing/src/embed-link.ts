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
const maxShareLinkLength = 2000;

export function makeInstantPlaylistLink(bytes: ArrayBuffer, page: string) {
  if (bytes.byteLength > maxShareLinkLength * 3 / 4) return '';
  const link = makeSnapshotLink(bytes, page);
  return link.length <= maxShareLinkLength ? link : '';
}

export function makeSnapshotLink(bytes: ArrayBuffer, page: string) {
  const url = new URL('./embed/', page);
  if (url.protocol !== 'https:' || bytes.byteLength > maxSnapshotLength * 3 / 4) return '';
  const text = Array.from(new Uint8Array(bytes), byte => String.fromCharCode(byte)).join('');
  const snapshot = btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  url.hash = '/open?' + new URLSearchParams({ snapshot });
  return url.href;
}

export function decodeSnapshot(value: string) {
  if (value.length > maxSnapshotLength || !/^[a-zA-Z0-9_-]+$/.test(value) || value.length % 4 === 1) {
    throw new Error('La copie de cette playlist est invalide.');
  }
  const bytes = atob(value.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(bytes, character => character.charCodeAt(0)).buffer;
}

export type EmbedRoute = EmbedOptions & { source: string; snapshot: string };

export function readEmbedOptions(hash: string): EmbedRoute {
  const params = new URLSearchParams(hash.startsWith('#/open?') ? hash.slice(7) : '');
  const rawFormat = params.get('format');
  const format = formats.find(item => item.id === rawFormat)?.id ?? 'console';
  const theme = params.get('theme');
  return {
    source: params.get('src') ?? '',
    snapshot: params.get('snapshot') ?? '',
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
