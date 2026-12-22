import { packShared, shareAddress, type SharedKind } from './embed-link';
import { canShorten, createShortLink } from './short-link';

// Au-delà, certaines messageries refusent un message aussi long.
export const comfortableLength = 2000;

export type SharePlan = { copy: string; full: string; light: string; shortable: boolean; size: number };
export type SharedLink = { link: string; form: 'short' | 'full' | 'light' };

/** Prépare les liens possibles. `size` est la part de la limite utilisée par le lien allégé, le plus court sans service. */
export async function planShare(kind: SharedKind, bytes: ArrayBuffer, page: string): Promise<SharePlan> {
  const [copy, reduced] = await Promise.all([packShared(bytes), packShared(bytes, true)]);
  const { link: light, size } = shareAddress(kind, reduced, page);
  return { copy, full: shareAddress(kind, copy, page).link, light, size, shortable: canShorten(copy, page) };
}

/** Lien court d'abord. Sans lui, le lien complet s'il reste court, sinon le lien allégé ; hors ligne compris. */
export async function chooseLink(kind: SharedKind, plan: SharePlan, page: string): Promise<SharedLink> {
  if (!plan.shortable) return plan.full ? { link: plan.full, form: 'full' } : { link: plan.light, form: 'light' };
  try {
    return { link: await createShortLink(kind, plan.copy, page), form: 'short' };
  } catch {
    if (plan.full && plan.full.length <= comfortableLength) return { link: plan.full, form: 'full' };
    if (plan.light) return { link: plan.light, form: 'light' };
    throw new Error('is.gd ne répond pas, et il y a trop de médias pour un lien sans lui. Réessaie plus tard, ou partage moins de médias.');
  }
}
