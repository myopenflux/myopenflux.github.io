import { useEffect, useState } from 'react';
import type { Branding } from '../../../packages/storage/src/library-identity';
import { changeWorkspaceSettings, useWorkspaceSettings } from './workspace-settings';
import { t } from './i18n';

const hex = /^#[0-9a-f]{6}$/i;

// Encre lisible (sombre ou claire) sur la couleur d'accent choisie par l'auteur.
function readableInk(color: string) {
  const channel = (start: number) => {
    const value = parseInt(color.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
  return luminance > 0.4 ? '#1a0d08' : '#ffffff';
}

// Identité visuelle d'une playlist ou médiathèque partagée. La couleur s'applique toujours (aucune requête).
// Le logo et le fond sont chargés depuis le site de l'auteur seulement si le destinataire l'a accepté.
export function BrandingLayer({ branding }: { branding?: Branding }) {
  const { remoteBranding } = useWorkspaceSettings();
  const [failed, setFailed] = useState<string[]>([]);
  const accent = branding?.accent && hex.test(branding.accent) ? branding.accent : undefined;

  useEffect(() => {
    if (!accent) return;
    const root = document.documentElement;
    root.style.setProperty('--mof-accent', accent);
    root.style.setProperty('--mof-accent-ink', readableInk(accent));
    return () => {
      root.style.removeProperty('--mof-accent');
      root.style.removeProperty('--mof-accent-ink');
    };
  }, [accent]);

  const logoUrl = branding?.logoUrl;
  const backgroundUrl = branding?.backgroundUrl;
  if (!logoUrl && !backgroundUrl) return null;
  if (!remoteBranding) {
    return <div className="branding-consent" role="note">
      <p>{t('L’auteur a personnalisé cette page avec un logo et un fond. Les afficher les charge depuis son site, qui voit alors ton adresse IP.')}</p>
      <button type="button" className="secondary" onClick={() => changeWorkspaceSettings({ remoteBranding: true })}>
        {t('Afficher le logo et le fond')}
      </button>
    </div>;
  }
  const image = (url: string | undefined, className: string, alt: string) => url && !failed.includes(url)
    ? <img className={className} src={url} alt={alt} referrerPolicy="no-referrer" decoding="async"
      onError={() => setFailed(current => [...current, url])} /> : null;
  return <>
    {image(backgroundUrl, 'branding-background', '')}
    {image(logoUrl, 'branding-logo', t('Logo de l’auteur'))}
  </>;
}
