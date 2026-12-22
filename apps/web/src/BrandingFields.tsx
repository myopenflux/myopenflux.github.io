import { t } from './i18n';
import type { Branding } from '../../../packages/storage/src/library-identity';

const defaultAccent = '#e8624c';

// Identité visuelle partagée avec une playlist ou une médiathèque publiée : une couleur et deux adresses d'images.
// MyOpenFlux n'héberge rien : l'image reste chez son auteur et n'est chargée chez le destinataire qu'avec son accord.
export function BrandingFields({ value, disabled, idPrefix, onChange }: {
  value: Branding; disabled?: boolean; idPrefix: string; onChange(value: Branding): void;
}) {
  const set = (patch: Branding) => onChange({ ...value, ...patch });
  return <details className="branding-fields" open={Boolean(value.accent || value.logoUrl || value.backgroundUrl)}>
    <summary>{t('Identité visuelle partagée')}</summary>
    <label>{t('Couleur d’accent')}
      <span className="branding-accent">
        <input type="color" value={value.accent ?? defaultAccent} disabled={disabled}
          onChange={event => set({ accent: event.currentTarget.value })} />
        {value.accent && <button type="button" className="secondary" disabled={disabled}
          onClick={() => set({ accent: undefined })}>{t('Retirer la couleur d’accent')}</button>}
      </span>
    </label>
    <label>{t('Adresse du logo')}<input type="url" inputMode="url" maxLength={2048} placeholder="https://…" disabled={disabled}
      value={value.logoUrl ?? ''} onChange={event => set({ logoUrl: event.currentTarget.value })} /></label>
    <label>{t('Adresse de l’image de fond')}<input type="url" inputMode="url" maxLength={2048} placeholder="https://…" disabled={disabled}
      value={value.backgroundUrl ?? ''} onChange={event => set({ backgroundUrl: event.currentTarget.value })} /></label>
    <p id={idPrefix + '-branding-hint'}>{t('Les images restent chez toi : MyOpenFlux n’en héberge aucune. Le destinataire choisit de les afficher.')}</p>
  </details>;
}
