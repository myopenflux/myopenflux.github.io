import { useState, type DragEvent } from 'react';
import type { Media } from '../../../packages/player/src/media';
import { AddMedia } from './AddMedia';
import { Icon } from './Icon';
import { t } from './i18n';
import type { IncomingLink } from './incoming-link';

function carriesFiles(event: DragEvent) {
  return Array.from(event.dataTransfer?.types ?? []).includes('Files');
}

// Une seule zone pour tout ajouter : déposer ou choisir des fichiers, ou coller un lien.
export function AddZone({ title, onFiles, onChoose, onAdd, incoming, error }: {
  title: string;
  onFiles(files: File[]): void;
  onChoose(): void;
  onAdd(media: Media): void;
  incoming?: IncomingLink;
  error?: string;
}) {
  const [dragging, setDragging] = useState(false);
  return <section className="add-zone" aria-labelledby="add-zone-title" data-dragging={dragging || undefined}
    onDragEnter={event => { if (carriesFiles(event)) { event.preventDefault(); setDragging(true); } }}
    onDragOver={event => { if (carriesFiles(event)) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } }}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false);
    }}
    onDrop={event => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      onFiles(Array.from(event.dataTransfer.files));
    }}>
    <h3 id="add-zone-title"><Icon name="plus" /> {title}</h3>
    <div className="add-zone-body">
      <div className="add-drop">
        <span className="add-drop-icon"><Icon name="upload" /></span>
        <p><strong>{dragging ? t('Lâche pour ajouter') : t('Dépose tes fichiers audio ou vidéo')}</strong></p>
        <button type="button" className="secondary" onClick={onChoose}>{t('Choisir un fichier')}</button>
        <small>{t('Le fichier reste sur ton appareil : il ne sera pas partagé.')}</small>
      </div>
      <p className="add-or" aria-hidden="true"><span>{t('ou')}</span></p>
      <div className="add-link"><AddMedia onAdd={onAdd} incoming={incoming} /></div>
    </div>
    {error && <p role="alert">{error}</p>}
  </section>;
}
