import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { t } from './i18n';

export type RowMenuItem = { icon: IconName; label: string; tip: string; danger?: boolean; disabled?: boolean; onSelect: () => void };

// Menu « ⋯ » d'une ligne : les actions secondaires ou destructrices, hors de la vue tant qu'on n'en a pas besoin.
export function RowMenu({ name, items }: { name: string; items: RowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    function close(event: Event) {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  return <span className="row-menu" ref={root}>
    <button type="button" className="secondary icon-button" aria-haspopup="menu" aria-expanded={open}
      aria-label={t('Plus d’actions pour {name}', { name })} onClick={() => setOpen(value => !value)}>
      <Icon name="more" />
    </button>
    {open && <span role="menu" className="row-menu-list">
      {items.map(item => <button key={item.label} type="button" role="menuitem" className={item.danger ? 'danger' : undefined}
        aria-label={item.label} disabled={item.disabled} onClick={() => { setOpen(false); item.onSelect(); }}>
        <Icon name={item.icon} />{item.tip}
      </button>)}
    </span>}
  </span>;
}
