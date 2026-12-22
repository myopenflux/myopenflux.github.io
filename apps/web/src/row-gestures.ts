import { useRef, type MouseEvent, type PointerEvent } from 'react';

// Gestes tactiles d'une ligne de file (comme Spotify) : glisser vers la gauche pour retirer,
// appui long pour ouvrir le menu « ⋯ » de la ligne.
export function useRowGestures(onSwipeLeft?: () => void) {
  const start = useRef<{ x: number; y: number; timer: number; row: HTMLElement } | undefined>(undefined);
  const consumed = useRef(false);

  function reset(row?: HTMLElement) {
    if (start.current) window.clearTimeout(start.current.timer);
    start.current = undefined;
    row?.style.removeProperty('--swipe');
    row?.removeAttribute('data-swiping');
  }

  return {
    onPointerDown(event: PointerEvent<HTMLElement>) {
      if (event.pointerType !== 'touch') return;
      consumed.current = false;
      const row = event.currentTarget;
      const timer = window.setTimeout(() => {
        const menu = row.querySelector<HTMLDetailsElement>('details.item-menu');
        if (!menu) return;
        consumed.current = true;
        menu.open = true;
        navigator.vibrate?.(15);
        reset(row);
      }, 500);
      start.current = { x: event.clientX, y: event.clientY, timer, row };
    },
    onPointerMove(event: PointerEvent<HTMLElement>) {
      const current = start.current;
      if (!current) return;
      const dx = event.clientX - current.x, dy = event.clientY - current.y;
      if (Math.abs(dx) > 10 || Math.abs(dy) > 10) window.clearTimeout(current.timer);
      if (!onSwipeLeft || Math.abs(dy) > Math.abs(dx)) return;
      current.row.setAttribute('data-swiping', '');
      current.row.style.setProperty('--swipe', Math.min(0, dx) + 'px');
    },
    onPointerUp(event: PointerEvent<HTMLElement>) {
      const current = start.current;
      if (!current) return;
      const dx = event.clientX - current.x, dy = event.clientY - current.y;
      reset(current.row);
      if (onSwipeLeft && dx < -90 && Math.abs(dy) < 50) {
        consumed.current = true;
        onSwipeLeft();
      }
    },
    onPointerCancel(event: PointerEvent<HTMLElement>) { reset(event.currentTarget); },
    // Après un appui long ou un glissement, le relâchement ne doit pas aussi lancer le média.
    onClickCapture(event: MouseEvent<HTMLElement>) {
      if (!consumed.current) return;
      consumed.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}
