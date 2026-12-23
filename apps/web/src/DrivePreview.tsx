import { useState } from 'react';
import { playerSandbox } from '../../../packages/player/src/adapters';
import { drivePreviewUrl } from '../../../packages/player/src/drive';
import { t } from './i18n';

export function DrivePreview({ url, title, onOpen }: { url: string; title: string; onOpen?(open: boolean): void }) {
  const [open, setOpen] = useState(false);
  return <div className="media-host">
    <button type="button" className="secondary" aria-expanded={open} onClick={() => { setOpen(!open); onOpen?.(!open); }}>
      {open ? t('Fermer le lecteur Drive') : t('Afficher le lecteur Drive')}
    </button>
    {open && <iframe src={drivePreviewUrl(url)} title={t('Lecteur Google Drive — {title}', { title })}
      sandbox={playerSandbox + ' allow-forms'} allow="fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />}
  </div>;
}
