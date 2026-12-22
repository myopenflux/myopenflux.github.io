import { useEffect, useRef, useState } from 'react';
import type { SharedKind } from '../../../packages/sharing/src/embed-link';
import { chooseLink, comfortableLength, type SharedLink, type SharePlan } from '../../../packages/sharing/src/share-link';
import { copyNamedLink } from './copy-link';
import { Icon } from './Icon';
import { InfoTip } from './InfoTip';
import { QrCode } from './QrCode';
import { t } from './i18n';

const localHosts = ['localhost', '127.0.0.1', '[::1]'];

/** Bouton « Copier le lien » : lien court chiffré, et relève automatique par un lien sans service si is.gd ne répond pas. */
export function CopyLink({ kind, name, plan }: { kind: SharedKind; name: string; plan?: SharePlan }) {
  const [shared, setShared] = useState<SharedLink>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef(plan);
  latest.current = plan;
  useEffect(() => { setShared(undefined); setMessage(''); }, [plan]);

  async function copy(form?: 'full') {
    if (!plan || busy) return;
    setBusy(true);
    setMessage('');
    // Un lien court déjà créé est repris : is.gd garde chaque lien pour toujours.
    const made: Promise<SharedLink> = form ? Promise.resolve({ link: plan.full, form })
      : shared?.form === 'short' ? Promise.resolve(shared)
      : chooseLink(kind, plan, location.href);
    const copied = copyNamedLink(made.then(result => result.link), name).then(() => true, () => false);
    try {
      const result = await made;
      const done = await copied;
      if (latest.current !== plan) return; // la sélection a changé pendant la création
      setShared(result);
      setMessage(!done ? t('Copie impossible : scanne le QR code ou sélectionne le lien.')
        : result.form === 'short' ? t('Lien court copié.')
        : form || !plan.shortable ? t('Lien copié.')
        : result.form === 'light' ? t('is.gd ne répond pas : lien sans is.gd copié, avec les titres longs raccourcis.')
        : t('is.gd ne répond pas : lien complet copié.'));
    } catch (issue) {
      if (latest.current === plan) setMessage(issue instanceof Error ? t(issue.message) : t('Impossible de préparer le lien.'));
    } finally {
      setBusy(false);
    }
  }

  const usable = Boolean(plan && (plan.shortable || plan.full || plan.light));
  return <>
    <div className="share-copy">
      <button type="button" className="share-primary" disabled={!usable || busy} onClick={() => { void copy(); }}>
        <Icon name="link" /> {busy ? t('Création…') : t('Copier le lien')}
      </button>
      <InfoTip topic={t('Lien court')}>{t('Le lien court passe par is.gd, un service gratuit et indépendant. Il reçoit ton contenu chiffré, sans pouvoir le lire, mais voit ton adresse IP et celle de tes visiteurs. Un lien court ne peut plus être supprimé. Si is.gd ne répond pas, un lien plus long est copié à la place.')}</InfoTip>
    </div>
    <p role="status" className="share-status">{message}</p>
    {shared && <>
      {localHosts.includes(location.hostname) && <p className="hint">{t('Lien d’essai : il ne s’ouvre que sur cet ordinateur.')}</p>}
      {shared.link.length > comfortableLength && <p className="hint">{t('Ce lien est long : Discord et Telegram peuvent le refuser. L’e-mail convient mieux.')}</p>}
      <label className="share-link">{kind === 'library' ? t('Lien de la médiathèque') : t('Lien de la playlist')}
        <input value={shared.link} readOnly onFocus={event => event.currentTarget.select()} /></label>
      <a href={shared.link} target="_blank" rel="noopener noreferrer">{t('Voir comme un visiteur')}</a>
      <QrCode text={shared.link} />
    </>}
    {plan?.shortable && plan.full && <p className="share-direct"><button type="button" className="secondary" disabled={busy} onClick={() => { void copy('full'); }}>
      {t('Lien complet, sans is.gd')}</button>
      <InfoTip topic={t('Lien complet')}>{t('Tout le contenu est dans l’adresse : aucun service ne le reçoit et le lien marche même si is.gd ferme. Il est long dans une messagerie, mais un e-mail ou un document affiche seulement le nom.')}</InfoTip></p>}
  </>;
}
