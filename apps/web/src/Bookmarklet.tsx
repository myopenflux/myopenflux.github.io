import { useCallback, useState } from 'react';
import { bookmarkletCode } from './incoming-link';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { InfoTip } from './InfoTip';
import { t } from './i18n';

// Symbole de la marque, aux couleurs du bouton. Sans titre ni texte : le nom du favori vient du texte du lien.
function Symbol() {
  return <svg className="bookmarklet-symbol" viewBox="0 0 96 96" width="28" height="28" aria-hidden="true" focusable="false">
    <rect width="96" height="96" rx="22" />
    <path d="M22 30c10 0 13-7 21-7 10 0 14 14 24 14 4 0 7-2 10-5M19 48c10 0 16-7 24-7 10 0 14 14 24 14 5 0 9-3 12-7M23 66c9 0 12-7 20-7 10 0 14 14 24 14 4 0 7-3 10-5" />
  </svg>;
}

export function Bookmarklet() {
  const [message, setMessage] = useState('');
  const code = bookmarkletCode(location.href);
  // React refuse les adresses « javascript: » ; celle-ci est fixe et ne s'exécute que depuis la barre de favoris.
  const setAddress = useCallback((link: HTMLAnchorElement | null) => link?.setAttribute('href', code), [code]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setMessage(t('Copié. Crée un favori et colle ce texte comme adresse.'));
    } catch {
      setMessage(t('La copie a échoué.'));
    }
  }

  return <div className="settings-group">
    <div className="with-info">
      <h3><Icon name="link" /> {t('Ajouter depuis une page')}</h3>
      <InfoTip topic={t('Ajouter depuis une page')}>{t('Fais glisser le bouton dans ta barre de favoris. Sur une page YouTube, Vimeo ou autre, clique dessus : MyOpenFlux s’ouvre avec le lien, et tu confirmes l’ajout.')}</InfoTip>
    </div>
    <div className="setting-actions">
      <a ref={setAddress} className="bookmarklet" draggable onClick={event => {
        event.preventDefault();
        setMessage(t('Fais glisser ce bouton dans ta barre de favoris.'));
      }}><Symbol />{t('Ajouter à MyOpenFlux')}</a>
      <IconButton icon="copy" label={t('Copier l’adresse du favori')} tip={t('Copier')} onClick={() => void copy()} />
    </div>
    <p className="hint" aria-live="polite">{message}</p>
  </div>;
}
