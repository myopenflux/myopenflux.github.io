import type { SharedKind } from './embed-link';

// Lien court : la copie compressée est chiffrée ici, découpée, puis confiée à un raccourcisseur public.
// Le service ne reçoit que du contenu illisible ; la clé reste dans la partie du lien après « # », jamais envoyée sur le réseau.
const service = 'https://is.gd/';
const maxAddress = 4900; // is.gd accepte 5 000 caractères
const maxParts = 3;

type Bytes = Uint8Array<ArrayBuffer>;

function encode(bytes: Bytes) {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function decode(value: string): Bytes {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
}

// Vecteur nul admis en AES-GCM parce que chaque clé, tirée au hasard, ne chiffre qu'un seul contenu.
const algorithm = { name: 'AES-GCM', iv: new Uint8Array(12) };
const importKey = (key: Bytes, usage: KeyUsage) => crypto.subtle.importKey('raw', key, 'AES-GCM', false, [usage]);

async function ask(path: string, params: Record<string, string>, wait: number): Promise<{ shorturl?: string; url?: string }> {
  const response = await fetch(service + path + '?' + new URLSearchParams({ format: 'json', ...params }), {
    credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(wait),
  });
  return response.json();
}

// Adresse confiée au service : elle ouvre MyOpenFlux, sans rien montrer du contenu chiffré.
function partAddress(page: string) {
  const url = new URL('./', page);
  url.hash = '/l?morceau=';
  return url.href;
}

/** Le service refuse les adresses locales et les contenus trop longs. */
export function canShorten(copy: string, page: string) {
  const sealedLength = Math.ceil(((copy.length - 1) * 3 / 4 + 16) * 4 / 3) + 1;
  return page.startsWith('https:') && sealedLength <= maxParts * (maxAddress - partAddress(page).length);
}

/** `copy` : contenu préparé par `packShared`. Échoue si le service ne répond pas, ou refuse. */
export async function createShortLink(kind: SharedKind, copy: string, page: string) {
  const key = crypto.getRandomValues(new Uint8Array(16));
  const sealed = encode(new Uint8Array(await crypto.subtle.encrypt(algorithm, await importKey(key, 'encrypt'), decode(copy.slice(1)))));
  const address = partAddress(page);
  const codes: string[] = [];
  for (let start = 0; start < sealed.length; start += maxAddress - address.length) {
    const { shorturl } = await ask('create.php', { url: address + sealed.slice(start, start + maxAddress - address.length) }, 6_000);
    const code = shorturl?.startsWith(service) ? shorturl.slice(service.length) : '';
    if (!/^\w+$/.test(code)) throw new Error('is.gd');
    codes.push(code);
  }
  const url = new URL(kind === 'library' ? './' : './embed/', page);
  url.hash = `/l/${codes.join('-')}.${encode(key)}`;
  return url.href;
}

/** Retrouve le contenu préparé par `packShared` à partir de ce qui suit « /l/ ». */
export async function openShortLink(reference: string) {
  const [, codes, key] = /^(\w+(?:-\w+){0,2})\.([\w-]{22})$/.exec(reference) ?? [];
  if (!key) throw new Error('Ce lien court est incomplet. Demande à son auteur de te le renvoyer.');
  const parts = await Promise.all(codes.split('-').map(async code => {
    const { url } = await ask('forward.php', { shorturl: code }, 12_000);
    return url?.split('/l?morceau=')[1] ?? '';
  })).catch(() => {
    throw new Error('is.gd ne répond pas, ce lien court ne peut pas s’ouvrir. Réessaie, ou demande le lien complet à son auteur.');
  });
  try {
    return '.' + encode(new Uint8Array(await crypto.subtle.decrypt(algorithm, await importKey(decode(key), 'decrypt'), decode(parts.join('')))));
  } catch {
    throw new Error('Ce lien court est incomplet. Demande à son auteur de te le renvoyer.');
  }
}
