import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';
import { t } from './i18n';

/** Menu « ⋯ » d'une vignette (média, playlist, médiathèque). `run` ferme le menu avant d'exécuter l'action choisie. */
export function ItemMenu({ label, children }: { label: string; children(run: (action: () => void) => void): ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    function close(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  function run(action: () => void) {
    menu.current?.removeAttribute('open');
    action();
  }

  return <details ref={menu} className="item-menu" onToggle={event => {
    // Ouvre vers le haut quand le menu dépasserait le bas de l'écran (barre du lecteur comprise).
    const element = event.currentTarget;
    element.removeAttribute('data-up');
    const list = element.querySelector('.item-menu-list');
    if (element.open && list && list.getBoundingClientRect().bottom > window.innerHeight - 96) element.setAttribute('data-up', '');
  }} onKeyDown={event => {
    if (event.key === 'Escape') {
      menu.current?.removeAttribute('open');
      menu.current?.querySelector('summary')?.focus();
    }
  }}>
    <summary aria-label={label} title={t('Plus d’actions')}><Icon name="more" /></summary>
    <div className="item-menu-list">{children(run)}</div>
  </details>;
}
