import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { skinLook } from '../../../packages/sharing/src/skin';
import type { Branding } from '../../../packages/storage/src/library-identity';
import { changeWorkspaceSettings, useWorkspaceSettings, type Theme } from './workspace-settings';
import { t } from './i18n';

const lightScheme = '(prefers-color-scheme: light)';

function subscribeScheme(listener: () => void) {
  const query = window.matchMedia(lightScheme);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

/** Thème clair ou sombre réellement affiché, réglage « système » compris. */
export function useVisitorTheme(override?: Theme) {
  const systemLight = useSyncExternalStore(subscribeScheme, () => window.matchMedia(lightScheme).matches);
  const { theme: preferred } = useWorkspaceSettings();
  const theme = override ?? preferred;
  return theme === 'light' || (theme === 'system' && systemLight) ? 'light' : 'dark';
}

// Habille toute la page avec les couleurs de l'auteur, puis rend au visiteur son propre thème.
function useSkin(branding: Branding | undefined, theme: Theme) {
  const shown = useVisitorTheme(theme);
  const accent = branding?.accent;
  const background = branding?.background;
  const effect = branding?.effect;
  useLayoutEffect(() => { // avant l'affichage, pour éviter un éclair aux couleurs du visiteur
    const root = document.documentElement;
    const look = skinLook({ accent, background, effect }, shown);
    if (!look) return;
    for (const [name, value] of Object.entries(look.tokens)) root.style.setProperty(name, value);
    if (look.theme && look.effect) {
      root.dataset.theme = look.theme;
      root.dataset.skin = look.effect;
    }
    return () => {
      for (const name of Object.keys(look.tokens)) root.style.removeProperty(name);
      if (look.theme) root.dataset.theme = theme;
      delete root.dataset.skin;
    };
  }, [accent, background, effect, theme, shown]);
}

// Identité visuelle d'une playlist ou médiathèque partagée. Les couleurs s'appliquent toujours (aucune requête).
// Le logo et le fond sont chargés depuis le site de l'auteur seulement si le destinataire l'a accepté.
// `hideLogo` : la page montre déjà ce logo ailleurs (couverture de la médiathèque).
export function BrandingLayer({ branding, theme, hideLogo }: { branding?: Branding; theme?: Theme; hideLogo?: boolean }) {
  const { remoteBranding, theme: preferred } = useWorkspaceSettings();
  useSkin(branding, theme ?? preferred);
  const [failed, setFailed] = useState<string[]>([]);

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
    {!hideLogo && image(logoUrl, 'branding-logo', t('Logo de l’auteur'))}
  </>;
}
