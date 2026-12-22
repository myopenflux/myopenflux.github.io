import { useEffect, useRef, useState } from 'react';
import { mediaBookmarkKey, type Media } from '../../../packages/player/src/media';
import { checkLinks, isCheckable, type LinkState } from './link-check';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { InfoTip } from './InfoTip';
import { t } from './i18n';

// Vérifie à la demande que les vidéos YouTube et Vimeo existent encore. Ne retire jamais rien tout seul.
export function LinkCheck({ entries, onRemove }: { entries: Media[]; onRemove(id: string): void }) {
  const [states, setStates] = useState<Map<string, LinkState>>();
  const [progress, setProgress] = useState<{ done: number; total: number }>();
  const [offline, setOffline] = useState(false);
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  if (!entries.some(isCheckable)) return null;

  async function run() {
    setStates(undefined);
    setOffline(!navigator.onLine);
    if (!navigator.onLine) return;
    const controller = new AbortController();
    request.current = controller;
    const result = await checkLinks(entries, controller.signal, (done, total) => setProgress({ done, total }));
    if (controller.signal.aborted) return;
    setProgress(undefined);
    setStates(result);
  }

  const stateOf = (media: Media) => states?.get(mediaBookmarkKey(media));
  const problems = entries.filter(media => stateOf(media) === 'missing' || stateOf(media) === 'restricted');
  const valid = entries.filter(media => stateOf(media) === 'ok').length;
  const unchecked = entries.length - valid - problems.length;
  return <div className="link-check">
    <IconButton icon="linkCheck" label={t('Vérifier les liens')} tip={t('Vérifier les liens')} disabled={Boolean(progress)} onClick={() => void run()} />
    <InfoTip topic={t('Vérifier les liens')}>{t('Demande à YouTube et Vimeo si chaque vidéo existe encore ; ils voient alors ton adresse IP. Les autres sources et les blocages par pays ne sont pas vérifiés.')}</InfoTip>
    <p ref={heading} tabIndex={-1} className="hint" role="status">
      {offline ? t('Connexion indisponible. Réessaie une fois en ligne.')
        : progress ? t('Vérification {done} / {total}…', progress)
        : states ? [
          problems.length ? t('{count, plural, one {# lien à revoir} other {# liens à revoir}}', { count: problems.length }) : t('Aucun problème trouvé'),
          t('{count, plural, one {# valide} other {# valides}}', { count: valid }),
          unchecked ? t('{count, plural, one {# non vérifié} other {# non vérifiés}}', { count: unchecked }) : '',
        ].filter(Boolean).join(' · ') : ''}
    </p>
    {problems.length > 0 && <ul className="link-check-list" aria-label={t('Liens à revoir')}>
      {problems.map(media => <li key={media.id}>
        <span><strong>{media.title}</strong><small>{stateOf(media) === 'missing' ? t('Introuvable ou supprimée') : t('Privée ou lecture intégrée refusée')}</small></span>
        {media.source !== 'local' && <a className="link-check-open" href={media.url} target="_blank" rel="noopener noreferrer"
          aria-label={t('Ouvrir {title} à la source', { title: media.title })}><Icon name="external" /></a>}
        <IconButton icon="trash" label={t('Retirer {title} de la liste', { title: media.title })} tip={t('Retirer')} onClick={() => {
          onRemove(media.id);
          heading.current?.focus();
        }} />
      </li>)}
    </ul>}
  </div>;
}
