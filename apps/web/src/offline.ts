import { t } from './i18n';

export function registerOffline() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
    console.warn(t('Le mode hors connexion est indisponible.'), error);
  });
}
