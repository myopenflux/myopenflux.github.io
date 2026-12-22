export const libraryColors = [
  { id: 'mint', name: 'Menthe' },
  { id: 'iris', name: 'Iris' },
  { id: 'sand', name: 'Sable' },
  { id: 'coral', name: 'Corail' },
  { id: 'ocean', name: 'Océan' },
] as const;

export type LibraryColor = typeof libraryColors[number]['id'];
// Identité visuelle partageable : une couleur d'accent et deux adresses HTTPS d'images hébergées par leur auteur.
export type Branding = { accent?: string; logoUrl?: string; backgroundUrl?: string };
export type LibraryIdentity = {
  description?: string;
  credit?: string;
  color?: LibraryColor;
  cover?: File;
  branding?: Branding;
};

export function isLibraryColor(color: unknown): color is LibraryColor {
  return libraryColors.some(option => option.id === color);
}

export const coverTypes = ['image/jpeg', 'image/png', 'image/webp'];
export const maxCoverSize = 8 * 1024 * 1024;

export function validateLibraryCover(file: File) {
  if (!coverTypes.includes(file.type) || !file.size || file.size > maxCoverSize) {
    throw new Error('Choisis une image JPEG, PNG ou WebP de 8 Mo maximum.');
  }
}

const accentPattern = /^#[0-9a-fA-F]{6}$/;
const secretQuery = /(?:^|[-_])(?:token|secret|signature|password|credential|api[-_]?key|sig|authorization)(?:[-_]|$)/i;
const maxImageUrl = 2048;

function imageUrl(raw: string) {
  if (raw.length > maxImageUrl) throw new Error('L’adresse d’une image est trop longue.');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Colle l’adresse HTTPS complète de l’image.');
  }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('L’adresse d’une image doit utiliser HTTPS et ne contenir aucun identifiant.');
  }
  for (const key of url.searchParams.keys()) {
    if (secretQuery.test(key) || /^x-(?:amz|goog)-/i.test(key)) {
      throw new Error('L’adresse de l’image contient un paramètre d’accès sensible. Utilise un lien public sans jeton.');
    }
  }
  return raw;
}

export function sameBranding(a?: Branding, b?: Branding) {
  return (a?.accent ?? '') === (b?.accent ?? '').toLowerCase() && (a?.logoUrl ?? '') === (b?.logoUrl?.trim() ?? '')
    && (a?.backgroundUrl ?? '') === (b?.backgroundUrl?.trim() ?? '');
}

/** Ne garde que les champs renseignés, après vérification ; undefined si rien ne reste. */
export function normalizeBranding(branding: unknown): Branding | undefined {
  if (branding === undefined || branding === null) return undefined;
  if (typeof branding !== 'object') throw new Error('L’identité visuelle est invalide.');
  const row = branding as Record<string, unknown>;
  const result: Branding = {};
  const accent = typeof row.accent === 'string' ? row.accent.trim() : '';
  if (accent) {
    if (!accentPattern.test(accent)) throw new Error('La couleur doit s’écrire comme #1a2b3c.');
    result.accent = accent.toLowerCase();
  }
  for (const key of ['logoUrl', 'backgroundUrl'] as const) {
    const value = typeof row[key] === 'string' ? (row[key] as string).trim() : '';
    if (value) result[key] = imageUrl(value);
  }
  return Object.keys(result).length ? result : undefined;
}
