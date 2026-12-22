import { useState } from 'react';
import { componentCode, formats, iframeCode, makeEmbedLink, type EmbedOptions } from '../../../packages/sharing/src/embed-link';
import { t } from './i18n';

export function EmbedBuilder({ source }: { source: string }) {
  const [options, setOptions] = useState<EmbedOptions>({
    format: 'console', theme: 'dark', showList: true, showNavigation: true, autoNext: true,
  });
  const [codeType, setCodeType] = useState<'iframe' | 'component'>('iframe');
  const [height, setHeight] = useState(570);
  const [message, setMessage] = useState('');
  const link = makeEmbedLink(source, options, location.href);
  const snippet = codeType === 'iframe' ? iframeCode(link, height) : componentCode(link, height);

  function update(values: Partial<EmbedOptions>) {
    setOptions(current => ({ ...current, ...values }));
    setMessage('');
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(snippet);
      setMessage(t('Code copié.'));
    } catch {
      setMessage(t('Sélectionne le code et copie-le manuellement.'));
    }
  }

  return (
    <details className="embed-builder">
      <summary>{t('Intégrer sur un site')}</summary>
      <div className="embed-options">
        <label>{t('Format')}<select aria-label={t('Format')} value={options.format} onChange={event => {
          const selected = formats.find(item => item.id === event.currentTarget.value);
          if (!selected) return;
          setHeight(selected.height);
          update({ format: selected.id, showList: selected.id !== 'compact' });
        }}>
          {formats.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select></label>
        <label>{t('Thème')}<select aria-label={t('Thème')} value={options.theme} onChange={event => {
          const value = event.currentTarget.value;
          if (value === 'dark' || value === 'light' || value === 'system') update({ theme: value });
        }}><option value="dark">{t('Sombre')}</option><option value="light">{t('Clair')}</option><option value="system">{t('Selon le système')}</option></select></label>
        <label>{t('Hauteur (px)')}<input type="number" min={240} max={2160} step={1} value={Number.isNaN(height) ? '' : height}
          onChange={event => { setHeight(event.currentTarget.valueAsNumber); setMessage(''); }}
          onBlur={() => setHeight(value => Number.isFinite(value) ? Math.min(2160, Math.max(240, value)) : 570)} /></label>
      </div>
      <div className="embed-options">
        <label className="checkbox"><input type="checkbox" checked={options.showList}
          onChange={event => update({ showList: event.currentTarget.checked })} /> {t('Afficher la file')}</label>
        <label className="checkbox"><input type="checkbox" checked={options.showNavigation}
          onChange={event => update({ showNavigation: event.currentTarget.checked })} /> {t('Afficher Précédent et Suivant')}</label>
        <label className="checkbox"><input type="checkbox" checked={options.autoNext}
          onChange={event => update({ autoNext: event.currentTarget.checked })} /> {t('Enchaîner les médias')}</label>
      </div>
      <label>{t('Type d’intégration')}<select aria-label={t('Type d’intégration')} value={codeType} onChange={event => {
        setCodeType(event.currentTarget.value === 'component' ? 'component' : 'iframe');
        setMessage('');
      }}>
        <option value="iframe">{t('iFrame')}</option><option value="component">{t('Composant JavaScript')}</option>
      </select></label>
      <label>{codeType === 'iframe' ? t('Code iFrame') : t('Code du composant')}<textarea aria-label={codeType === 'iframe' ? t('Code iFrame') : t('Code du composant')} readOnly rows={4} value={snippet} onFocus={event => event.currentTarget.select()} /></label>
      <div className="controls">
        <button type="button" onClick={() => void copy()}>{t('Copier le code')}</button>
        <a href={link} target="_blank" rel="noopener noreferrer">{t('Ouvrir l’aperçu')}</a>
      </div>
      <p className="playlist-message" aria-live="polite">{message}</p>
    </details>
  );
}
