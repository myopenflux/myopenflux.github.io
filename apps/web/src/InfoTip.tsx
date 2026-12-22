import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';
import { t } from './i18n';

// Petit « i » discret : la bulle n'apparaît qu'au clic (ou à la touche Entrée), pour les rubriques techniques seulement.
export function InfoTip({ topic, children }: { topic: string; children: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    function close(event: Event) {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  return <span className="info-tip" ref={root}>
    <button type="button" className="info-button" aria-expanded={open} aria-controls={id}
      aria-label={t('À quoi ça sert : {topic}', { topic })} onClick={() => setOpen(value => !value)}>
      <Icon name="info" />
    </button>
    {open && <span id={id} role="note" className="info-bubble">{children}</span>}
  </span>;
}
