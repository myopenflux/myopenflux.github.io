import { useState } from 'react';
import { componentCode, formats, iframeCode, makeEmbedLink, type EmbedOptions } from '../../../packages/sharing/src/embed-link';
import { Choices } from './Choices';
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
        <Choices legend={t('Format')} value={options.format} options={formats.map(item => ({ value: item.id, label: item.title }))} onChange={value => {
          const selected = formats.find(item => item.id === value);
          if (!selected) return;
          setHeight(selected.height);
          update({ format: selected.id, showList: selected.id !== 'compact' });
        }} />
        <Choices legend={t('Thème')} value={options.theme} onChange={value => update({ theme: value as EmbedOptions['theme'] })} options={[
          { value: 'dark', label: t('Sombre'), icon: 'moon' }, { value: 'light', label: t('Clair'), icon: 'sun' },
          { value: 'system', label: t('Automatique'), icon: 'device' }]} />
        <label>{t('Hauteur (px)')}<input type="number" min={240} max={2160} step={1} value={Number.isNaN(height) ? '' : height}
          onChange={event => { setHeight(event.currentTarget.valueAsNumber); setMessage(''); }}
          onBlur={() => setHeight(value => Number.isFinite(value) ? Math.min(2160, Math.max(240, value)) : 570)} /></label>
      </div>
      <div className="embed-options">
        <label className="checkbox"><input type="checkbox" className="switch" checked={options.showList}
          onChange={event => update({ showList: event.currentTarget.checked })} /> {t('Afficher la file')}</label>
        <label className="checkbox"><input type="checkbox" className="switch" checked={options.showNavigation}
          onChange={event => update({ showNavigation: event.currentTarget.checked })} /> {t('Afficher Précédent et Suivant')}</label>
        <label className="checkbox"><input type="checkbox" className="switch" checked={options.autoNext}
          onChange={event => update({ autoNext: event.currentTarget.checked })} /> {t('Enchaîner les médias')}</label>
      </div>
      <Choices legend={t('Type d’intégration')} value={codeType} options={[
        { value: 'iframe', label: t('iFrame') }, { value: 'component', label: t('Composant JavaScript'), icon: 'code' }]} onChange={value => {
        setCodeType(value === 'component' ? 'component' : 'iframe');
        setMessage('');
      }} />
      <label>{codeType === 'iframe' ? t('Code iFrame') : t('Code du composant')}<textarea aria-label={codeType === 'iframe' ? t('Code iFrame') : t('Code du composant')} readOnly rows={4} value={snippet} onFocus={event => event.currentTarget.select()} /></label>
      <div className="controls">
        <button type="button" onClick={() => void copy()}>{t('Copier le code')}</button>
        <a href={link} target="_blank" rel="noopener noreferrer">{t('Ouvrir l’aperçu')}</a>
      </div>
      <p className="playlist-message" aria-live="polite">{message}</p>
    </details>
  );
}
