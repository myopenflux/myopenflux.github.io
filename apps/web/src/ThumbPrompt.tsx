import type { Media } from '../../../packages/player/src/media';
import { changeWorkspaceSettings, useWorkspaceSettings } from './workspace-settings';
import { IconButton } from './IconButton';
import { t } from './i18n';

const hasRemoteThumb = (media: readonly Media[]) => media.some(item => item.source === 'youtube' || item.source === 'vimeo');

// Propose d'activer les aperçus YouTube et Vimeo quand ils changeraient l'écran (ils sont coupés par défaut).
export function ThumbPrompt({ media }: { media: readonly Media[] }) {
  const { sourceThumbs, thumbPromptDismissed } = useWorkspaceSettings();
  if (sourceThumbs || thumbPromptDismissed || !hasRemoteThumb(media)) return null;
  return <div className="thumb-prompt" role="note">
    <p><strong>{t('Afficher les aperçus des vidéos ?')}</strong> {t('YouTube et Vimeo verront alors ton adresse IP. Tu peux le changer dans Paramètres.')}</p>
    <div className="controls">
      <button type="button" onClick={() => changeWorkspaceSettings({ sourceThumbs: true })}>{t('Activer les aperçus')}</button>
      <button type="button" className="secondary" onClick={() => changeWorkspaceSettings({ thumbPromptDismissed: true })}>{t('Pas maintenant')}</button>
    </div>
  </div>;
}

// Après « Pas maintenant », une icône repose la question : l'accord reste toujours explicite.
export function ThumbRecall({ media }: { media: readonly Media[] }) {
  const { sourceThumbs, thumbPromptDismissed } = useWorkspaceSettings();
  if (sourceThumbs || !thumbPromptDismissed || !hasRemoteThumb(media)) return null;
  return <IconButton icon="image" label={t('Afficher les aperçus des vidéos')} tip={t('Afficher les aperçus des vidéos')}
    onClick={() => changeWorkspaceSettings({ thumbPromptDismissed: false })} />;
}
