import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent, type PointerEvent } from 'react';
import { Icon, type IconName } from './Icon';

// Bouton d'action à icône : le nom accessible est l'étiquette complète, la bulle visible n'est qu'un confort.
// Souris et clavier : bulle au survol ou au focus. Écran tactile : un appui long affiche le nom sans déclencher l'action.
export function IconButton({ icon, label, tip, filled, className = '', onClick, onPointerDown, onPointerUp, onPointerCancel, onPointerLeave, ...rest }: {
  icon: IconName; label: string; tip: string; filled?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'>) {
  const [shown, setShown] = useState(false);
  const timer = useRef<number>(undefined);
  const hold = useRef<number>(undefined);
  const held = useRef(false);
  useEffect(() => () => { window.clearTimeout(timer.current); window.clearTimeout(hold.current); }, []);

  function start(event: PointerEvent<HTMLButtonElement>) {
    onPointerDown?.(event);
    if (event.pointerType !== 'touch') return;
    held.current = false;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      held.current = true;
      setShown(true);
      window.clearTimeout(hold.current);
      hold.current = window.setTimeout(() => setShown(false), 1800);
    }, 450);
  }
  function stop(event: PointerEvent<HTMLButtonElement>) {
    window.clearTimeout(timer.current);
    if (event.type === 'pointerup') onPointerUp?.(event);
    else if (event.type === 'pointercancel') onPointerCancel?.(event);
    else onPointerLeave?.(event);
  }
  function click(event: MouseEvent<HTMLButtonElement>) {
    if (held.current) { // l'appui long ne déclenche pas l'action
      held.current = false;
      event.preventDefault();
      return;
    }
    onClick?.(event);
  }

  return <button type="button" {...rest} aria-label={label} className={('secondary icon-button ' + className).trim()}
    data-tip-open={shown || undefined} onPointerDown={start} onPointerUp={stop} onPointerCancel={stop} onPointerLeave={stop}
    onClick={click} onContextMenu={event => { if (held.current) event.preventDefault(); }}>
    <Icon name={icon} filled={filled} />
    <span className="tip" aria-hidden="true">{tip}</span>
  </button>;
}
