import { parseMedia, type Media } from '../../../packages/player/src/media';
import { getLocale, t } from './i18n';

// Page d'une radio ou d'un podcast sur un site de recherche. L'app en tire l'audio, seulement après un clic.
export type PageLink = { site: 'radio-browser' | 'podverse' | 'apple'; type: 'radio' | 'podcast' | 'episode'; id: string; episode?: string; country?: string };
type Episode = { media: Media; date?: string };
type PageMedia = { title: string; entries: Episode[] };

export const pageSiteNames = { 'radio-browser': 'Radio Browser', podverse: 'Podverse', apple: 'Apple Podcasts' } as const;
const listLength = 10;

export function parsePageLink(input: string): PageLink | undefined {
  let url: URL;
  try { url = new URL(input.trim()); } catch { return; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
  const host = url.hostname.replace(/^www\./, '');
  const path = url.pathname.replace(/\/$/, '');
  if (host === 'radio-browser.info') {
    const id = /^\/history\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(path)?.[1];
    if (id) return { site: 'radio-browser', type: 'radio', id };
  }
  if (host === 'podverse.fm') {
    const match = /^\/(podcast|episode)\/([\w-]{5,30})$/.exec(path);
    if (match) return { site: 'podverse', type: match[1] === 'podcast' ? 'podcast' : 'episode', id: match[2] };
  }
  if (host === 'podcasts.apple.com') {
    const match = /^(?:\/([a-z]{2}))?\/podcast\/(?:[^/]+\/)?id(\d{1,15})$/i.exec(path);
    const episode = url.searchParams.get('i');
    if (match) return { site: 'apple', id: match[2], country: match[1]?.toLowerCase(),
      ...(episode && /^\d{1,20}$/.test(episode) ? { type: 'episode', episode } : { type: 'podcast' }) };
  }
}

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const records = (value: unknown) => Array.isArray(value) ? value.filter(isRecord) : [];

function cleanText(value: unknown) {
  if (typeof value !== 'string') return '';
  const text = value.slice(0, 1000).normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(text).slice(0, 160).join('').trim();
}

async function readJson(url: string, signal: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
    if (response.ok) return await response.json() as unknown;
  } catch {
    throw new Error(navigator.onLine ? t('Ce site ne répond pas. Réessaie dans un instant.') : t('Connexion indisponible. Réessaie une fois en ligne.'));
  }
  throw new Error(response.status === 404 ? t('Cette page est introuvable sur le site.') : t('Ce site ne répond pas. Réessaie dans un instant.'));
}

// L'adresse audio vient d'un autre site : elle passe par les mêmes contrôles qu'un lien collé.
// « http: » est essayé en « https: » pour les podcasts ; une radio, elle, annonce déjà l'adresse qui marche.
function audioEntry(address: unknown, title: string, upgrade: boolean, date?: unknown, video = false): Episode[] {
  if (typeof address !== 'string' || !address || address.length > 4096) return [];
  try {
    const media = parseMedia(upgrade ? address.replace(/^http:/i, 'https:') : address, title, video ? 'video' : 'audio', { keepDirectSource: true });
    if (media.source !== 'native') return [];
    const time = typeof date === 'string' ? Date.parse(date) : NaN;
    return [{ media: { ...media, id: crypto.randomUUID() }, date: Number.isNaN(time) ? undefined : new Date(time).toISOString() }];
  } catch {
    return [];
  }
}

const podverseEpisode = (item: Json) => audioEntry(item.mediaUrl, cleanText(item.title), true, item.pubDate, String(item.mediaType).startsWith('video/'));
const appleEpisode = (item: Json) => audioEntry(item.episodeUrl, cleanText(item.trackName), true, item.releaseDate, item.episodeContentType === 'video');

export async function resolvePageLink(link: PageLink, signal: AbortSignal): Promise<PageMedia> {
  if (link.site === 'radio-browser') {
    const [station] = records(await readJson('https://all.api.radio-browser.info/json/stations/byuuid/' + link.id, signal));
    if (!station) throw new Error(t('Cette page est introuvable sur le site.'));
    const title = cleanText(station.name);
    const entries = audioEntry(station.url_resolved || station.url, title, false);
    if (!entries.length) throw new Error(t('Cette radio n’a pas d’adresse sécurisée (https). Essaie une autre fiche de la même radio.'));
    return { title, entries };
  }

  let title = '';
  let entries: Episode[] = [];
  if (link.site === 'podverse') {
    const api = 'https://api.podverse.fm/api/v1/';
    if (link.type === 'episode') {
      const item = await readJson(api + 'episode/' + link.id, signal);
      if (isRecord(item)) entries = podverseEpisode(item);
    } else {
      const [podcast, list] = await Promise.all([readJson(api + 'podcast/' + link.id, signal),
        readJson(api + `episode?podcastId=${link.id}&page=1&sort=most-recent`, signal)]);
      if (isRecord(podcast)) title = cleanText(podcast.title);
      entries = records(Array.isArray(list) ? list[0] : undefined).flatMap(podverseEpisode);
    }
  } else {
    const query = new URLSearchParams({ id: link.id, entity: 'podcastEpisode', limit: link.episode ? '200' : '20', ...(link.country && { country: link.country }) });
    const answer = await readJson('https://itunes.apple.com/lookup?' + query, signal);
    const results = records(isRecord(answer) ? answer.results : undefined);
    title = cleanText(results.find(item => item.wrapperType === 'track')?.collectionName);
    const episodes = results.filter(item => item.wrapperType === 'podcastEpisode');
    // Un épisode trop ancien n'est pas dans la réponse : la liste des plus récents prend le relais.
    const wanted = link.episode ? episodes.filter(item => String(item.trackId) === link.episode) : [];
    entries = (wanted.length ? wanted : episodes).flatMap(appleEpisode);
  }
  if (!entries.length) throw new Error(t('Aucun épisode lisible sur cette page.'));
  return { title, entries: entries.slice(0, listLength) };
}

// Un texte qui n'a pas la forme d'une adresse est une recherche à lancer sur un autre site.
export function isSearchText(input: string) {
  const text = input.trim();
  return Boolean(text) && !/^[a-z][a-z\d+.-]*:/i.test(text) && !/^\S+\.[a-z]{2,}(?:[/:?#]|$)/i.test(text);
}

export const searchSites = [
  { name: 'Radio Browser', icon: 'radio', home: 'https://www.radio-browser.info/', search: 'https://www.radio-browser.info/search?page=1&order=clickcount&reverse=true&hidebroken=true&name=' },
  { name: 'Podverse', icon: 'podcast', home: 'https://podverse.fm/search', search: 'https://podverse.fm/search?podcastTitle=' },
  { name: 'Apple Podcasts', icon: 'podcast', home: 'https://podcasts.apple.com/{country}/search', search: 'https://podcasts.apple.com/{country}/search?term=' },
  { name: 'YouTube', icon: 'film', home: 'https://www.youtube.com/', search: 'https://www.youtube.com/results?search_query=' },
] as const;

export function searchAddress(site: typeof searchSites[number], input: string) {
  // Sans pays, Apple ouvre sa boutique américaine.
  const country = getLocale() === 'fr' ? 'fr' : 'us';
  return isSearchText(input) ? site.search.replace('{country}', country) + encodeURIComponent(input.trim().slice(0, 200)) : site.home.replace('{country}', country);
}
