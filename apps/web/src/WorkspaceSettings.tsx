import { useState } from 'react';
import { changeWorkspaceSettings, useWorkspaceSettings, type Theme } from './workspace-settings';
import { showInstallPrompt, useInstallAvailability, manualInstallHint } from './pwa-install';
import { eraseAllLocalData } from './erase-data';
import { getLocalePreference, setLocalePreference, t, useLocale, type LocalePreference } from './i18n';
import { Choices } from './Choices';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { Bookmarklet } from './Bookmarklet';
import { openWelcome } from './Welcome';

export function WorkspaceSettings() {
  useLocale();
  const settings = useWorkspaceSettings();
  const installation = useInstallAvailability();
  const [storageError, setStorageError] = useState('');
  const [installError, setInstallError] = useState('');
  const [erasing, setErasing] = useState(false);
  const [eraseError, setEraseError] = useState('');

  async function eraseEverything() {
    if (!window.confirm(t('Effacer toutes tes données de MyOpenFlux dans ce navigateur (playlists, historique, fichiers, réglages) ? Cette action est définitive. Pense à faire une sauvegarde avant.'))) return;
    setErasing(true);
    setEraseError('');
    try {
      await eraseAllLocalData();
      window.location.replace(window.location.pathname);
    } catch {
      setErasing(false);
      setEraseError(t('L’effacement a échoué. Ferme les autres onglets MyOpenFlux et réessaie.'));
    }
  }

  function save(changes: Parameters<typeof changeWorkspaceSettings>[0]) {
    try {
      changeWorkspaceSettings(changes);
      setStorageError('');
    } catch {
      setStorageError(t('Ce navigateur n’a pas pu enregistrer tes réglages.'));
    }
  }

  return <section className="workspace-settings" aria-labelledby="settings-title">
    <h2 id="settings-title">{t('Paramètres')}</h2>
    <div className="settings-group">
      <h3><Icon name="settings" /> {t('Apparence')}</h3>
      <Choices className="setting-choices" legend={t('Thème')} value={settings.theme} onChange={value => save({ theme: value as Theme })} options={[
        { value: 'system', label: t('Automatique'), icon: 'device' },
        { value: 'light', label: t('Clair'), icon: 'sun' },
        { value: 'dark', label: t('Sombre'), icon: 'moon' },
      ]} />
      <Choices className="setting-choices" legend={t('Langue')} value={getLocalePreference()} onChange={value => setLocalePreference(value as LocalePreference)} options={[
        { value: 'auto', label: t('Automatique'), icon: 'device' },
        { value: 'fr', label: 'Français' },
        { value: 'en', label: 'English' },
      ]} />
    </div>
    <div className="settings-group">
      <h3><Icon name="play" /> {t('Lecture')}</h3>
      <div className="setting-row">
        <label className="checkbox"><input type="checkbox" className="switch" checked={settings.autoSkip}
          onChange={event => save({ autoSkip: event.currentTarget.checked })} /> {t('Passer les médias indisponibles')}</label>
        <InfoTip topic={t('Passer les médias indisponibles')}>{t('En cas de restriction ou de format non pris en charge, le lecteur peut passer au média suivant. Une coupure réseau laisse le média en attente.')}</InfoTip>
      </div>
    </div>
    <Bookmarklet />
    <div className="settings-group">
      <h3><Icon name="globe" /> {t('Confidentialité')}</h3>
      <div className="setting-row">
        <label className="checkbox"><input type="checkbox" className="switch" checked={settings.recordHistory}
          onChange={event => save({ recordHistory: event.currentTarget.checked })} /> {t('Enregistrer l’historique de lecture')}</label>
        <InfoTip topic={t('Historique')}>{t('Ce réglage concerne les nouvelles lectures. Tu peux gérer tes entrées dans Historique, depuis Ma bibliothèque.')}</InfoTip>
      </div>
      <div className="setting-row">
        <label className="checkbox"><input type="checkbox" className="switch" checked={settings.sourceThumbs}
          onChange={event => save({ sourceThumbs: event.currentTarget.checked })} /> {t('Afficher les miniatures des vidéos YouTube et Vimeo')}</label>
        <InfoTip topic={t('Miniatures')}>{t('Les miniatures sont téléchargées depuis YouTube et Vimeo, qui voient alors ton adresse IP. Désactivé par défaut : active-le si tu veux ces aperçus.')}</InfoTip>
      </div>
      <div className="setting-row">
        <label className="checkbox"><input type="checkbox" className="switch" checked={settings.remoteBranding}
          onChange={event => save({ remoteBranding: event.currentTarget.checked })} /> {t('Afficher le logo et le fond choisis par l’auteur d’une playlist partagée')}</label>
        <InfoTip topic={t('Logo et fond')}>{t('Ces images sont chargées depuis le site de l’auteur, qui voit alors ton adresse IP. Désactivé par défaut.')}</InfoTip>
      </div>
    </div>
    <div className="settings-group">
      <h3><Icon name="library" /> {t('Stockage')}</h3>
      <div className="setting-actions">
        <a className="button-link" href="#/studio?outil=sauvegarde"><Icon name="download" /> {t('Sauvegarder ou restaurer mon espace')}</a>
        <button type="button" className="secondary danger" disabled={erasing} onClick={() => void eraseEverything()}><Icon name="trash" /> {t('Effacer toutes mes données')}</button>
        <InfoTip topic={t('Effacer mes données')}>{t('Supprime tout ce que MyOpenFlux a enregistré dans ce navigateur. Rien n’est stocké ailleurs.')}</InfoTip>
      </div>
      {eraseError && <p role="alert">{eraseError}</p>}
    </div>
    <div className="settings-group">
      <h3><Icon name="sparkles" /> {t('Présentation')}</h3>
      <div className="setting-row">
        <label className="checkbox"><input type="checkbox" className="switch" checked={settings.showExamples}
          onChange={event => save({ showExamples: event.currentTarget.checked })} /> {t('Montrer les médiathèques d’exemple dans Explorer')}</label>
        <InfoTip topic={t('Médiathèques d’exemple')}>{t('Tant que ta bibliothèque est vide, les exemples restent affichés.')}</InfoTip>
      </div>
      <button type="button" className="secondary" onClick={openWelcome}>{t('Revoir la présentation')}</button>
    </div>
    <div className="settings-group">
      <h3><Icon name="plus" /> {t('Installation')}</h3>
      {installation === 'installed' ? <p>{t('MyOpenFlux est installé.')}</p>
        : installation === 'available' ? <button type="button" onClick={() => {
          setInstallError('');
          void showInstallPrompt().catch(() => setInstallError(t('Le navigateur n’a pas pu ouvrir la demande d’installation.')));
        }}>{t('Installer MyOpenFlux')}</button>
        : <p className="install-hint">{t(manualInstallHint())}</p>}
      {installError && <p role="alert">{installError}</p>}
    </div>
    {storageError && <p role="alert">{storageError}</p>}
  </section>;
}
