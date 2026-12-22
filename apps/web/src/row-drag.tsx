import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Icon } from './Icon';
import type { ListView } from './QueueList';
import { t } from './i18n';

export type Side = 'before' | 'after';
type Row = { id: string; title: string };
type Target = { id: string; side: Side };

// Réordonner une liste par sa poignée, à la souris comme au doigt (le glisser-déposer natif ne marche pas au doigt),
// ou avec les flèches du clavier. Chaque ligne porte `data-row` et l'attribut `data-drop` renvoyé ici.
export function useRowDrag(rows: Row[], view: ListView, onMove: (id: string, targetId: string, side: Side) => void) {
  const [dragged, setDragged] = useState<string>();
  const [target, setTargetState] = useState<Target>();
  const [announcement, setAnnouncement] = useState('');
  const latest = useRef<Target | undefined>(undefined);
  const session = useRef<{ id: string; list: Element | null; x: number; y: number; from: number[]; moved: boolean; frame: number } | undefined>(undefined);
  useEffect(() => () => { if (session.current) cancelAnimationFrame(session.current.frame); }, []);

  function setTarget(next?: Target) {
    if (latest.current?.id === next?.id && latest.current?.side === next?.side) return;
    latest.current = next;
    setTargetState(next);
  }

  // La ligne visée est la plus proche du pointeur : lâcher un peu au-dessus ou à côté de la liste compte aussi.
  function locate() {
    const current = session.current;
    if (!current?.list || !current.moved) return;
    let best: { row: HTMLElement; box: DOMRect; gap: number } | undefined;
    for (const row of current.list.querySelectorAll<HTMLElement>('[data-row]')) {
      const box = row.getBoundingClientRect();
      const gap = Math.hypot(Math.max(box.left - current.x, 0, current.x - box.right), Math.max(box.top - current.y, 0, current.y - box.bottom));
      if (!best || gap < best.gap) best = { row, box, gap };
    }
    if (!best || best.row.dataset.row === current.id) return setTarget(undefined);
    const before = view === 'grid' ? current.x < best.box.left + best.box.width / 2 : current.y < best.box.top + best.box.height / 2;
    setTarget({ id: best.row.dataset.row!, side: before ? 'before' : 'after' });
  }

  // Près du haut ou du bas de l'écran, la page défile tant que la liste continue de ce côté.
  function follow() {
    const current = session.current;
    if (!current?.list) return;
    const box = current.list.getBoundingClientRect(), bottom = window.innerHeight - 120;
    const step = !current.moved ? 0 : current.y < 80 && box.top < 80 ? -10 : current.y > bottom && box.bottom > bottom ? 10 : 0;
    if (step) { window.scrollBy(0, step); locate(); }
    current.frame = requestAnimationFrame(follow);
  }

  function end() {
    if (session.current) cancelAnimationFrame(session.current.frame);
    session.current = undefined;
    setDragged(undefined);
    setTarget(undefined);
  }

  function move(id: string, destination: Target) {
    const item = rows.find(row => row.id === id), goal = rows.find(row => row.id === destination.id);
    if (!item || !goal) return;
    onMove(id, goal.id, destination.side);
    setAnnouncement(t('« {title} » déplacé {where} « {target} ».', { title: item.title, where: destination.side === 'before' ? t('avant') : t('après'), target: goal.title }));
  }

  function grip(row: Row) {
    return <button type="button" className="row-grip" aria-label={t('Déplacer {title}', { title: row.title })}
      title={t('Glisser pour déplacer (ou flèches du clavier)')} disabled={rows.length < 2}
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        event.stopPropagation(); // la ligne a ses propres gestes (retirer, menu)
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        session.current = { id: row.id, list: event.currentTarget.closest('ol'), x: event.clientX, y: event.clientY, from: [event.clientX, event.clientY], moved: false, frame: 0 };
        setDragged(row.id);
        follow();
      }}
      onPointerMove={(event: PointerEvent<HTMLButtonElement>) => {
        if (!session.current) return;
        if (Math.hypot(event.clientX - session.current.from[0], event.clientY - session.current.from[1]) > 3) session.current.moved = true;
        session.current.x = event.clientX;
        session.current.y = event.clientY;
        locate();
      }}
      onPointerUp={() => {
        const goal = latest.current, id = session.current?.id;
        end();
        if (goal && id) move(id, goal);
      }}
      onPointerCancel={end}
      onContextMenu={event => { if (session.current) event.preventDefault(); }}
      onKeyDown={(event: KeyboardEvent<HTMLButtonElement>) => {
        if (event.key === 'Escape') return end();
        const step = event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : 0;
        if (!step) return;
        event.preventDefault();
        const button = event.currentTarget;
        const goal = rows[rows.findIndex(item => item.id === row.id) + step];
        if (!goal) return;
        move(row.id, { id: goal.id, side: step < 0 ? 'before' : 'after' });
        requestAnimationFrame(() => button.focus()); // la ligne a changé de place dans la page
      }}><Icon name="grip" /></button>;
  }

  return {
    grip, move, announcement, setAnnouncement,
    rowProps: (id: string) => ({
      'data-row': id,
      'data-dragged': dragged === id || undefined,
      'data-drop': target?.id === id ? target.side : undefined,
    }),
  };
}
