import { mediaKindFromPath, parseMedia, type Media } from '../../../packages/player/src/media';
import { t } from './i18n';

const maxBytes = 2 * 1024 * 1024;
const maxEntries = 1000;

function cleanTitle(value: string) {
  return Array.from(value.normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()).slice(0, 500).join('').trim();
}

function childText(parent: Element, name: string) {
  for (const child of Array.from(parent.children)) {
    if (child.localName === name) return child.textContent ?? '';
  }
  return '';
}

function enclosureOf(item: Element) {
  for (const child of Array.from(item.children)) {
    if (child.localName === 'enclosure') return { url: child.getAttribute('url') ?? '', type: child.getAttribute('type') ?? '' };
    if (child.localName === 'link' && child.getAttribute('rel') === 'enclosure') {
      return { url: child.getAttribute('href') ?? '', type: child.getAttribute('type') ?? '' };
    }
  }
}

// Lit un flux RSS 2.0 ou Atom déjà téléchargé. Le XML est analysé sans DTD ni entités externes :
// toute déclaration DOCTYPE ou ENTITY est refusée avant l'analyse.
export function parseFeed(text: string, fallbackName: string) {
  if (/<!(?:DOCTYPE|ENTITY)/i.test(text)) throw new Error(t('Ce flux contient une déclaration XML non autorisée.'));
  const document = new DOMParser().parseFromString(text, 'application/xml');
  if (document.getElementsByTagName('parsererror').length) throw new Error(t('Ce fichier n’est pas un flux RSS ou Atom valide.'));
  const root = document.documentElement;
  const container = root.localName === 'rss' ? Array.from(root.children).find(node => node.localName === 'channel')
    : root.localName === 'feed' ? root : undefined;
  if (!container) throw new Error(t('Ce fichier n’est pas un flux RSS ou Atom valide.'));

  const items = Array.from(container.children).filter(node => node.localName === 'item' || node.localName === 'entry');
  if (items.length > maxEntries) throw new Error(t('Choisis un flux de 1 000 épisodes maximum.'));

  const name = cleanTitle(childText(container, 'title')) || fallbackName || t('Flux importé');
  const entries: Media[] = [];
  const ignored: number[] = [];
  for (const [index, item] of items.entries()) {
    const enclosure = enclosureOf(item);
    try {
      if (!enclosure?.url || enclosure.url.length > 4096) throw new Error();
      const type = enclosure.type.toLowerCase();
      const kind = type.startsWith('audio/') ? 'audio' : type.startsWith('video/') ? 'video'
        : mediaKindFromPath(new URL(enclosure.url).pathname);
      if (!kind) throw new Error();
      const source = parseMedia(enclosure.url, cleanTitle(childText(item, 'title')), kind, { keepDirectSource: true });
      entries.push({ ...source, id: crypto.randomUUID() });
    } catch {
      ignored.push(index + 1);
    }
  }
  if (!entries.length) throw new Error(t('Aucun épisode audio ou vidéo en HTTPS dans ce flux.'));
  return { name, entries, ignored };
}

export async function importFeed(file: File) {
  if (file.size > maxBytes) throw new Error(t('Choisis un flux de 2 Mio maximum.'));
  const text = await file.text();
  return parseFeed(text, cleanTitle(file.name.replace(/\.(?:rss|xml|atom)$/i, '')));
}

// Télécharge un flux depuis le navigateur. Beaucoup d'hébergeurs de podcasts n'autorisent pas CORS :
// l'erreur est alors expliquée avec la solution de repli (importer le fichier du flux).
export async function fetchFeed(address: string, signal?: AbortSignal) {
  let url: URL;
  try {
    url = new URL(address.trim());
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
  } catch {
    throw new Error(t('Saisis une URL HTTPS sans identifiant ni mot de passe.'));
  }
  let response: Response;
  try {
    response = await fetch(url, {
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', headers: { Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
    });
  } catch {
    throw new Error(navigator.onLine
      ? t('Ce site n’autorise pas la lecture de son flux depuis un navigateur (CORS) ou ne répond pas. Télécharge le fichier du flux, puis importe-le avec « Importer une playlist ».')
      : t('Connexion indisponible. Réessaie une fois en ligne.'));
  }
  if (!response.ok) throw new Error(t('Le site a refusé le flux (erreur {status}).', { status: response.status }));
  const length = Number(response.headers.get('content-length'));
  if (Number.isFinite(length) && length > maxBytes) throw new Error(t('Choisis un flux de 2 Mio maximum.'));
  // Lecture plafonnée : un serveur qui n'annonce pas sa taille ne peut pas saturer la mémoire.
  const reader = response.body?.getReader();
  if (!reader) throw new Error(t('Le site a refusé le flux (erreur {status}).', { status: response.status }));
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.length;
    if (received > maxBytes) { void reader.cancel(); throw new Error(t('Choisis un flux de 2 Mio maximum.')); }
    chunks.push(value);
  }
  const text = await new Blob(chunks as BlobPart[]).text();
  return parseFeed(text, url.hostname);
}
