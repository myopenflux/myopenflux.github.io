import { useState } from 'react';
import { playerSandbox } from '../../../packages/player/src/adapters';
import { peertubeEmbedUrl } from '../../../packages/player/src/social-link';
import { Icon } from './Icon';
import { t } from './i18n';

// L'instance n'est contactée qu'après le clic. Le lecteur n'annonce pas la fin de la vidéo : pas d'enchaînement.
export function PeerTubePlayer({ url, title, onOpen }: { url: string; title: string; onOpen?(open: boolean): void }) {
  const [open, setOpen] = useState(false);
  return <div className="media-host">
    {open ? <iframe src={peertubeEmbedUrl(url)} title={t('Lecteur {source} — {title}', { source: 'PeerTube', title })}
      sandbox={playerSandbox} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      : <button type="button" className="primary-control" onClick={() => { setOpen(true); onOpen?.(true); }}><Icon name="play" filled />{t('Lire')}</button>}
  </div>;
}
