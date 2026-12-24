import { useRef, useState, type ChangeEvent, type CSSProperties } from 'react';
import type { Branding } from '../../../packages/storage/src/library-identity';
import { backgroundChoices, maxSkinFile, readSkin, skinFile, skinLook, skins, type Skin } from '../../../packages/sharing/src/skin';
import { downloadBlob } from './download';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { InfoTip } from './InfoTip';
import { addSkin, removeSkin, useMySkins } from './my-skins';
import { t } from './i18n';

const effects = [['glow', 'Lueur'], ['gradient', 'Dégradé'], ['plain', 'Uni']] as const;
const template: Skin = { name: 'Mon skin', background: '#0b1026', accent: '#8fa8ff' };

// Skin prêt à l'emploi, importé, ou couleur de fond libre. Seules les couleurs sont gardées dans la playlist.
export function SkinPicker({ value, disabled, idPrefix, simple, onChange }: {
  value: Branding; disabled?: boolean; idPrefix: string; onChange(value: Branding): void;
  /** Seulement les skins fournis, sans import ni couleurs libres (parcours de présentation). */
  simple?: boolean;
}) {
  const mine = useMySkins();
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const matches = (skin: Skin) => value.background === skin.background && value.accent === skin.accent
    && (value.effect ?? 'glow') === (skin.effect ?? 'glow');
  const wear = ({ background, accent, effect }: Partial<Skin>) => onChange({ ...value, background, accent, effect });
  const worn = mine.find(matches);

  async function load(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    setMessage('');
    setError('');
    try {
      if (file.size > maxSkinFile) throw new Error('Ce fichier est trop gros pour un skin (16 Ko maximum).');
      const skin = readSkin(await file.text());
      addSkin(skin);
      wear(skin);
      setImporting(false);
      setMessage(t('Skin « {name} » ajouté et appliqué.', { name: skin.name }));
    } catch (issue) {
      setError(issue instanceof Error && issue.name !== 'QuotaExceededError' ? t(issue.message) : t('L’espace de stockage du navigateur est plein.'));
    }
  }

  function tile(skin: Skin, label: string) {
    const look = skinLook(skin, 'dark')!;
    return <li key={label}><button type="button" className="skin-tile" aria-pressed={matches(skin)} disabled={disabled}
      onClick={() => { setMessage(''); wear(skin); }}>
      <span className="skin-swatch" data-effect={look.effect} style={look.tokens as CSSProperties} aria-hidden="true">
        <span className="skin-swatch-text">Aa</span><span className="skin-swatch-play"><Icon name="play" filled /></span>
      </span>
      <span className="skin-name">{label}</span>
    </button></li>;
  }

  const ready = <>
    <li><button type="button" className="skin-tile" aria-pressed={!value.background && !value.accent} disabled={disabled}
      onClick={() => { setMessage(''); wear({}); }}>
      <span className="skin-swatch skin-swatch-none" aria-hidden="true"><Icon name="x" /></span>
      <span className="skin-name">{t('Aucun')}</span>
    </button></li>
    {skins.map(skin => tile(skin, t(skin.name)))}
  </>;
  if (simple) return <ul className="skin-grid" aria-label={t('Skins')}>{ready}</ul>;

  return <>
    <ul className="skin-grid" aria-label={t('Skins')}>
      {ready}
      {mine.map(skin => tile(skin, skin.name))}
      <li><button type="button" className="skin-tile" aria-label={t('Importer un skin')} aria-expanded={importing} aria-controls={idPrefix + '-skin-import'} disabled={disabled}
        onClick={() => { setImporting(open => !open); setError(''); setMessage(''); }}>
        <span className="skin-swatch skin-swatch-none" aria-hidden="true"><Icon name="plus" /></span>
        <span className="skin-name">{t('Importer')}</span>
      </button></li>
    </ul>
    <p className="skin-message" aria-live="polite">{message}</p>
    <div id={idPrefix + '-skin-import'} className="skin-import" hidden={!importing}>
      <ol>
        <li><button type="button" className="secondary" disabled={disabled} onClick={() => downloadBlob(skinFile({
          name: t(template.name), background: value.background ?? template.background, accent: value.accent ?? template.accent, effect: value.effect,
        }), 'skin-myopenflux.json')}><Icon name="download" />{t('Télécharger le modèle')}</button></li>
        <li>{t('Change le nom et les couleurs dans un éditeur de texte.')}
          <InfoTip topic={t('Format d’un skin')}>{t('Fichier .json de 16 Ko maximum. background : couleur de fond. accent : boutons et liens. Écris-les comme #1a2b3c. effect : glow (lueur), gradient (dégradé) ou plain (uni). Le modèle reprend les couleurs que tu as choisies ici.')}</InfoTip>
          <pre>{'"name": "' + t(template.name) + '",\n"background": "#0b1026",\n"accent": "#8fa8ff",\n"effect": "glow"'}</pre></li>
        <li><button type="button" disabled={disabled} onClick={() => input.current?.click()}><Icon name="upload" />{t('Choisir mon fichier')}</button></li>
      </ol>
      <input ref={input} type="file" hidden accept=".json,application/json" aria-label={t('Fichier de skin')} onChange={event => void load(event)} />
      {error && <p role="alert">{error}</p>}
    </div>
    {worn && <button type="button" className="secondary skin-remove" disabled={disabled} onClick={() => { removeSkin(worn.name); setMessage(''); }}>
      <Icon name="trash" />{t('Retirer « {name} » de mes skins', { name: worn.name })}</button>}

    <label>{t('Couleur de fond')}
      <span className="branding-accent">
        <input type="color" aria-label={t('Couleur de fond')} value={value.background ?? template.background} disabled={disabled}
          onChange={event => onChange({ ...value, background: event.currentTarget.value })} />
        {value.background && <IconButton icon="x" label={t('Retirer la couleur de fond')} tip={t('Retirer')} disabled={disabled}
          onClick={() => onChange({ ...value, background: undefined, effect: undefined })} />}
      </span>
    </label>
    <div className="skin-background" role="group" aria-label={t('Fonds proposés')}>
      {backgroundChoices.map(color => <button key={color} type="button" className="skin-dot" style={{ background: color }}
        aria-label={t('Fond {color}', { color })} aria-pressed={value.background === color} disabled={disabled}
        onClick={() => onChange({ ...value, background: color })} />)}
    </div>
    {value.background && <fieldset className="chips" disabled={disabled}>
      <legend>{t('Effet du fond')}</legend>
      {effects.map(([effect, label]) => <label key={effect} className="chip">
        <input type="radio" name={idPrefix + '-skin-effect'} checked={(value.effect ?? 'glow') === effect}
          onChange={() => onChange({ ...value, effect: effect === 'glow' ? undefined : effect })} />{t(label)}
      </label>)}
    </fieldset>}
  </>;
}
