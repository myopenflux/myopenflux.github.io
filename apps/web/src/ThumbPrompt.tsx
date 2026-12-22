import type { Media } from '../../../packages/player/src/media';
import { changeWorkspaceSettings, useWorkspaceSettings } from './workspace-settings';
import { t } from './i18n';

// Propose d'activer les aperçus YouTube et Vimeo quand ils changeraient l'écran (ils sont coupés par défaut).
export function ThumbPrompt({ media }: { media: readonly Media[] }) {
  const { sourceThumbs, thumbPromptDismissed } = useWorkspaceSettings();
  if (sourceThumbs || thumbPromptDismissed || !media.some(item => item.source === 'youtube' || item.source === 'vimeo')) return null;
  return <div className="thumb-prompt" role="note">
    <p><strong>{t('Afficher les aperçus des vidéos ?')}</strong> {t('YouTube et Vimeo verront alors ton adresse IP. Tu peux le changer dans Paramètres.')}</p>
    <div className="controls">
      <button type="button" onClick={() => changeWorkspaceSettings({ sourceThumbs: true })}>{t('Activer les aperçus')}</button>
      <button type="button" className="secondary" onClick={() => changeWorkspaceSettings({ thumbPromptDismissed: true })}>{t('Pas maintenant')}</button>
    </div>
  </div>;
}
