import { useEffect, useState, type CSSProperties } from 'react';
import { normalizeBranding, type Branding } from '../../../packages/storage/src/library-identity';
import { skinLook } from '../../../packages/sharing/src/skin';
import { useVisitorTheme } from './BrandingLayer';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { InfoTip } from './InfoTip';
import { SkinPicker } from './SkinPicker';
import { t } from './i18n';

const defaultAccent = '#9db0ff';
type ImageKey = 'logoUrl' | 'backgroundUrl';

function checkImage(key: ImageKey, value?: string): { url?: string; problem?: string } {
  if (!value?.trim()) return {};
  try {
    return { url: normalizeBranding({ [key]: value })?.[key] };
  } catch (issue) {
    return { problem: issue instanceof Error ? t(issue.message) : '' };
  }
}

// Identité visuelle partagée avec une playlist ou une médiathèque : un skin (couleurs) et deux adresses d'images.
// MyOpenFlux n'héberge rien : l'image reste chez son auteur et n'est chargée chez le destinataire qu'avec son accord.
export function BrandingFields({ value, name, disabled, idPrefix, onChange }: {
  value: Branding; name: string; disabled?: boolean; idPrefix: string; onChange(value: Branding): void;
}) {
  const set = (patch: Branding) => onChange({ ...value, ...patch });
  // Les adresses sont essayées une fois la saisie terminée, pas à chaque lettre.
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), 600);
    return () => window.clearTimeout(timer);
  }, [value]);
  const [results, setResults] = useState<Record<string, 'ok' | 'failed'>>({});
  const report = (url: string, result: 'ok' | 'failed') => setResults(current => ({ ...current, [url]: result }));

  const logo = checkImage('logoUrl', settled.logoUrl);
  const background = checkImage('backgroundUrl', settled.backgroundUrl);
  const accent = value.accent ?? defaultAccent;
  const look = skinLook(value, useVisitorTheme());

  function feedback(image: ReturnType<typeof checkImage>, id: string) {
    const failed = image.url && results[image.url] === 'failed';
    return <span id={id} className="branding-feedback" aria-live="polite" data-ok={image.url && results[image.url] === 'ok' ? '' : undefined}>
      {image.problem ?? (failed ? t('Aucune image à cette adresse. Il faut l’adresse de l’image elle-même, pas celle de la page qui la montre.')
        : image.url && results[image.url] === 'ok' ? <><Icon name="check" />{t('Image trouvée')}</> : '')}
    </span>;
  }
  const picture = (image: ReturnType<typeof checkImage>, className: string) => image.url && results[image.url] !== 'failed' &&
    <img key={image.url} className={className} src={image.url} alt="" referrerPolicy="no-referrer"
      onLoad={() => report(image.url!, 'ok')} onError={() => report(image.url!, 'failed')} />;

  return <div className="branding-fields" role="group" aria-labelledby={idPrefix + '-branding-title'}>
    <div className="branding-heading">
      <h4 id={idPrefix + '-branding-title'}>{t('Pour tes visiteurs : couleurs, logo et fond')}</h4>
      <InfoTip topic={t('Adresse d’une image')}>{t('Ton image doit déjà être en ligne, par exemple sur ton site. Affiche-la, fais un clic droit dessus (appui long sur mobile), choisis « Copier l’adresse de l’image », puis colle-la ici. Un lien de partage Google Drive ou Dropbox ouvre une page, pas l’image.')}</InfoTip>
    </div>
    <SkinPicker value={value} disabled={disabled} idPrefix={idPrefix} onChange={onChange} />
    <label>{t('Couleur d’accent')}
      <span className="branding-accent">
        <input type="color" value={accent} disabled={disabled}
          onChange={event => set({ accent: event.currentTarget.value })} />
        {value.accent && <IconButton icon="x" disabled={disabled} label={t('Retirer la couleur d’accent')} tip={t('Retirer')}
          onClick={() => set({ accent: undefined })} />}
      </span>
    </label>
    <label>{t('Adresse du logo')}<input type="url" inputMode="url" maxLength={2048} placeholder="https://…/logo.png" disabled={disabled}
      aria-describedby={idPrefix + '-logo-feedback'} value={value.logoUrl ?? ''} onChange={event => set({ logoUrl: event.currentTarget.value })} /></label>
    {feedback(logo, idPrefix + '-logo-feedback')}
    <label>{t('Adresse de l’image de fond')}<input type="url" inputMode="url" maxLength={2048} placeholder="https://…/fond.jpg" disabled={disabled}
      aria-describedby={idPrefix + '-background-feedback'} value={value.backgroundUrl ?? ''} onChange={event => set({ backgroundUrl: event.currentTarget.value })} /></label>
    {feedback(background, idPrefix + '-background-feedback')}
    {(value.accent || value.background || logo.url || background.url) && <figure className="branding-preview">
      <figcaption>{t('Aperçu chez ton visiteur')}</figcaption>
      <div className="branding-preview-page" data-effect={look?.effect} style={look?.tokens as CSSProperties}>
        {picture(background, 'branding-preview-background')}
        {picture(logo, 'branding-logo')}
        <strong>{name.trim() || t('Titre')}</strong>
        <span className="branding-preview-play"><Icon name="play" filled />{t('Lire')}</span>
      </div>
    </figure>}
    {(logo.url || background.url) && <p className="hint">{t('Ton visiteur voit d’abord tes couleurs. Le logo et le fond s’affichent quand il l’accepte, d’un clic.')}</p>}
  </div>;
}
