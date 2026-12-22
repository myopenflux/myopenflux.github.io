import { preparePublication, readMof, readPublicLibrary } from './mof';
import { makeSnapshotLink } from './embed-link';
import { skinLook } from './skin';
import type { Branding } from '../../storage/src/library-identity';
import type { Media } from '../../player/src/media';

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

export type PageLocale = 'fr' | 'en';
const pageText = {
  fr: {
    unavailable: 'Lecture indisponible. Essaie le lien vers la source.', frameTitle: 'Lecteur MyOpenFlux', play: 'Lire', playAria: 'Lire : ',
    source: 'Ouvrir à la source', onlinePlayer: 'Ouvrir le lecteur de la playlist', queue: 'Médias de la playlist',
    one: 'média', many: 'médias', playlist: 'playlist', library: 'médiathèque',
    intro: (subject: string) => `Copie de la ${subject} au moment du partage. La lecture des médias nécessite Internet.`,
    noscript: 'Utilise les liens « Ouvrir à la source » pour accéder aux médias.',
  },
  en: {
    unavailable: 'Playback is unavailable. Try the link to the source.', frameTitle: 'MyOpenFlux player', play: 'Play', playAria: 'Play: ',
    source: 'Open at the source', onlinePlayer: 'Open the playlist player', queue: 'Playlist media',
    one: 'item', many: 'items', playlist: 'playlist', library: 'library',
    intro: (subject: string) => `Copy of the ${subject} as it was when shared. Playing media requires an internet connection.`,
    noscript: 'Use the “Open at the source” links to reach the media.',
  },
} as const;

const playerScript = (text: (typeof pageText)[PageLocale]) => `
const collection = document.querySelector('#collection');
const stage = document.querySelector('#stage');
const status = document.querySelector('#status');

function showPlayer(player, button) {
  stage.querySelector('audio,video')?.pause();
  stage.replaceChildren();
  button.closest('.playlist').querySelector('.player').append(stage, status);
  stage.append(player);
}

function select(button) {
  collection.querySelector('button[aria-current]')?.removeAttribute('aria-current');
  button.setAttribute('aria-current', 'true');
}

function play(button) {
  select(button);
  status.textContent = button.dataset.title;
  const media = document.createElement(button.dataset.kind);
  media.controls = true;
  media.addEventListener('error', () => {
    if (!stage.contains(media)) return;
    status.textContent = ${JSON.stringify(text.unavailable)};
  });
  media.addEventListener('ended', () => {
    if (!stage.contains(media)) return;
    const next = button.closest('li').nextElementSibling?.querySelector('button[data-kind]');
    if (next) play(next);
  });
  showPlayer(media, button);
  media.src = button.dataset.url;
  media.play().catch(() => {});
}

function openOnlinePlayer(button) {
  select(button);
  const frame = document.createElement('iframe');
  frame.title = ${JSON.stringify(text.frameTitle)};
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  frame.src = button.dataset.url;
  status.textContent = '';
  showPlayer(frame, button);
}

collection.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.hasAttribute('data-kind')) play(button);
  if (button?.hasAttribute('data-player')) openOnlinePlayer(button);
});
`;

// The exported page is opened from anywhere, so it carries its own policy: only its
// own script runs, and it can only load HTTPS media and the MyOpenFlux player frame.
async function pagePolicy(page: string, locale: PageLocale) {
  let script = "'unsafe-inline'";
  if (globalThis.crypto?.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(playerScript(pageText[locale])));
    script = `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
  }
  const player = new URL('./embed/', page);
  return [
    "default-src 'none'", `script-src ${script}`, "style-src 'unsafe-inline'", 'media-src https:',
    `frame-src ${player.protocol === 'https:' ? player.origin : "'none'"}`, "base-uri 'none'", "form-action 'none'",
  ].join('; ');
}

export async function exportHtmlPlaylist(publication: Blob, page: string, locale: PageLocale = 'fr') {
  const bytes = await publication.arrayBuffer();
  const { name, entries, branding } = readMof(bytes, true);
  const content = `<div class="playlist">${renderQueue(entries, makeSnapshotLink(bytes, page), locale)}</div>`;
  return htmlDocument(name, 'playlist', content, await pagePolicy(page, locale), locale, branding);
}

export async function exportHtmlLibrary(publication: Blob, page: string, locale: PageLocale = 'fr') {
  const { name, description, credit, revision, playlists, branding } = readPublicLibrary(await publication.arrayBuffer());
  const sections = await Promise.all(playlists.map(async playlist => {
    const snapshot = preparePublication(playlist.id, playlist.name, revision, playlist.entries, playlist.branding ?? branding);
    const embed = snapshot.blob ? makeSnapshotLink(await snapshot.blob.arrayBuffer(), page) : '';
    const count = playlist.entries.length;
    return `<details class="playlist"><summary>${escapeHtml(playlist.name)} <small>· ${count} ${count === 1 ? pageText[locale].one : pageText[locale].many}</small></summary>
    ${renderQueue(playlist.entries, embed, locale)}</details>`;
  }));
  const about = (description ? `<p class="about">${escapeHtml(description)}</p>` : '') + (credit ? `<p class="muted">${escapeHtml(credit)}</p>` : '');
  return htmlDocument(name, 'library', sections.join('\n'), await pagePolicy(page, locale), locale, branding, about);
}

function renderQueue(entries: Media[], embed: string, locale: PageLocale) {
  const text = pageText[locale];
  const list = entries.map(entry => {
    if (entry.source === 'local') throw new Error('Un fichier local ne peut pas être publié.');
    const mediaTitle = escapeHtml(entry.title);
    const url = escapeHtml(entry.url);
    const player = entry.source === 'native' ? `
      <button type="button" class="native" aria-label="${text.playAria}${mediaTitle}" data-kind="${entry.kind}"
        data-title="${mediaTitle}" data-url="${url}">${text.play}</button>` : '';
    return `<li><strong>${mediaTitle}</strong>
      <div class="actions">${player}<a href="${url}" target="_blank" rel="noopener noreferrer">${text.source}</a></div>
    </li>`;
  }).join('\n');
  return `${embed ? `<button data-player type="button" data-url="${escapeHtml(embed)}">${text.onlinePlayer}</button>` : ''}
    <div class="player"></div>
    <ol aria-label="${text.queue}">${list}</ol>`;
}

// Les valeurs viennent de skinLook : uniquement des couleurs #rrggbb calculées, jamais du texte de l'auteur.
function skinStyle(branding?: Branding) {
  const look = skinLook(branding, 'dark');
  if (!look) return '';
  const token = (name: string) => look.tokens['--mof-' + name];
  const accent = `.brand,a{color:${token('accent')}}button,button[aria-current]{background:${token('accent')};color:${token('accent-ink')}}`;
  if (!look.theme) return '\n    ' + accent;
  const gradient = look.effect === 'plain' ? 'none' : look.effect === 'gradient'
    ? `linear-gradient(160deg,${token('background')},${token('skin-tint')})`
    : `radial-gradient(60% 40rem at 50% -8rem,${token('skin-tint')},${token('background')} 70%)`;
  return `
    :root{color-scheme:${look.theme};background:${token('background')};color:${token('text')}}
    body{min-height:100vh;background:${gradient} no-repeat}
    .muted,summary small{color:${token('text-muted')}}details.playlist,li{border-color:${token('border')}}
    a:focus-visible,button:focus-visible,summary:focus-visible{outline-color:${token('focus')}}
    ${accent}`;
}

function htmlDocument(name: string, subject: 'playlist' | 'library', content: string, policy: string, locale: PageLocale, branding?: Branding, about = '') {
  const title = escapeHtml(name);
  const text = pageText[locale];
  return new Blob([`<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="${escapeHtml(policy)}">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="referrer" content="no-referrer">
  <title>${title} · MyOpenFlux</title>
  <style>
    :root{color-scheme:dark;font:100%/1.5 system-ui,sans-serif;background:#15191f;color:#f3f5f8}
    body{margin:0}main{max-width:49rem;margin:auto;padding:clamp(1rem,5vw,3rem)}
    h1{font-size:clamp(1.7rem,5vw,3rem);line-height:1.15;overflow-wrap:anywhere;margin:.55em 0}
    .brand,a{color:#93e5c4}.brand{font-weight:750}.muted{color:#b4bfce}
    .about{white-space:pre-line;overflow-wrap:anywhere}
    details.playlist{margin:.75rem 0;padding:.75rem;border:1px solid #39424d;border-radius:.45rem}
    summary{cursor:pointer;font-weight:650;overflow-wrap:anywhere}
    summary small{color:#b4bfce;font-weight:400}
    ol{padding-left:1.6rem}li{padding:.8rem;border-bottom:1px solid #39424d;overflow-wrap:anywhere}
    .actions{display:flex;align-items:center;gap:.8rem;flex-wrap:wrap;margin-top:.35rem}
    button{background:#93e5c4;color:#14251e;border:0;border-radius:.45rem;padding:.65rem .95rem;font:inherit;font-weight:650;cursor:pointer}
    button[aria-current]{background:#e8fff5}a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid #fff;outline-offset:3px}
    audio,video,iframe{display:block;width:100%;margin-top:1rem}
    video,iframe{background:#0d1014;border:0;border-radius:.45rem}
    video{max-height:70vh}iframe{height:clamp(32rem,75vh,48rem)}
    #status:empty,#stage:empty{display:none}${skinStyle(branding)}
  </style>
</head>
<body>
  <main>
    <div class="brand">MyOpenFlux</div>
    <h1>${title}</h1>
    ${about}
    <p class="muted">${text.intro(text[subject])}</p>
    <div id="stage"></div>
    <p id="status" role="status"></p>
    <div id="collection">${content}</div>
    <noscript><p>${text.noscript}</p></noscript>
  </main>
  <script>${playerScript(text)}</script>
</body>
</html>
`], { type: 'text/html;charset=utf-8' });
}
