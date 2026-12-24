import { useState, type CSSProperties } from 'react';
import { coverLook } from '../../../packages/sharing/src/skin';
import type { Branding } from '../../../packages/storage/src/library-identity';
import { useVisitorTheme } from './BrandingLayer';
import { useWorkspaceSettings } from './workspace-settings';

/**
 * Couverture d'une page partagée, recomposée à partir des couleurs, du logo et du nom : aucune image ne voyage dans le lien.
 * Le logo vient du site de l'auteur, donc seulement si le visiteur l'a accepté. `titled` écrit le nom sur la couverture.
 */
export function SharedCover({ branding, name, seed, titled = false, logoSrc }: {
  branding?: Branding; name: string; seed: string; titled?: boolean;
  /** Logo choisi à l'instant par la personne elle-même : affiché sans demander l'accord prévu pour un visiteur. */
  logoSrc?: string;
}) {
  const { remoteBranding } = useWorkspaceSettings();
  const look = coverLook(branding, useVisitorTheme(), seed);
  const [failed, setFailed] = useState('');
  const wanted = logoSrc ?? (remoteBranding ? branding?.logoUrl : undefined);
  const logo = wanted !== failed ? wanted : undefined;
  // « Médiathèque de La Réunion » donne MR : les mots très courts sont ignorés s'il en reste d'autres.
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const long = words.filter(word => word.length > 2);
  const initials = (long.length ? long : words).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase();
  return <span className="shared-cover" data-titled={titled || undefined} title={titled ? name : undefined}
    style={{ ...look.tokens, '--cover-angle': look.angle + 'deg' } as CSSProperties}>
    {logo ? <img src={logo} alt="" referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(logo)} />
      : !titled && <span className="shared-cover-initials" aria-hidden="true">{initials}</span>}
    {titled && <strong>{name}</strong>}
  </span>;
}
