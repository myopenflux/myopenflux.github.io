export const libraryColors = [
  { id: 'mint', name: 'Menthe' },
  { id: 'iris', name: 'Iris' },
  { id: 'sand', name: 'Sable' },
  { id: 'coral', name: 'Corail' },
  { id: 'ocean', name: 'Océan' },
] as const;

export type LibraryColor = typeof libraryColors[number]['id'];
// Effet du fond d'un skin. Absent = lueur d'ambiance (valeur par défaut, non écrite pour garder des liens courts).
export type SkinEffect = 'gradient' | 'plain';
// Identité visuelle partageable : couleurs et effet du skin, et deux adresses HTTPS d'images hébergées par leur auteur.
export type Branding = { accent?: string; background?: string; effect?: SkinEffect; logoUrl?: string; backgroundUrl?: string };
export type LibraryIdentity = {
  description?: string;
  credit?: string;
  color?: LibraryColor;
  cover?: File;
  branding?: Branding;
};

export const maxDescription = 400;
export const maxCredit = 120;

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

const colorPattern = /^#[0-9a-fA-F]{6}$/;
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
  return (a?.accent ?? '') === (b?.accent ?? '').toLowerCase()
    && (a?.background ?? '') === (b?.background ?? '').toLowerCase() && (a?.effect ?? '') === (b?.background && b.effect || '')
    && (a?.logoUrl ?? '') === (b?.logoUrl?.trim() ?? '')
    && (a?.backgroundUrl ?? '') === (b?.backgroundUrl?.trim() ?? '');
}

/** Ne garde que les champs renseignés, après vérification ; undefined si rien ne reste. */
export function normalizeBranding(branding: unknown): Branding | undefined {
  if (branding === undefined || branding === null) return undefined;
  if (typeof branding !== 'object') throw new Error('L’identité visuelle est invalide.');
  const row = branding as Record<string, unknown>;
  const result: Branding = {};
  for (const key of ['accent', 'background'] as const) {
    const color = typeof row[key] === 'string' ? (row[key] as string).trim() : '';
    if (!color) continue;
    if (!colorPattern.test(color)) throw new Error('La couleur doit s’écrire comme #1a2b3c.');
    result[key] = color.toLowerCase();
  }
  // L'effet habille la couleur de fond : seul, il n'a pas de sens.
  if (result.background && (row.effect === 'gradient' || row.effect === 'plain')) result.effect = row.effect;
  for (const key of ['logoUrl', 'backgroundUrl'] as const) {
    const value = typeof row[key] === 'string' ? (row[key] as string).trim() : '';
    if (value) result[key] = imageUrl(value);
  }
  return Object.keys(result).length ? result : undefined;
}
