import { useEffect, useState } from 'react';
import type { Media } from '../../../packages/player/src/media';
import type { createPlayer } from '../../../packages/player/src/controller';
import { Icon } from './Icon';
import { t } from './i18n';

type Player = ReturnType<typeof createPlayer>;

// Retirer un média de la file est immédiat, sans question : « Rétablir » le remet à sa place pendant quelques secondes.
export function useUndoableRemoval(player: Player) {
  const [removed, setRemoved] = useState<{ media: Media; index: number }[]>([]);
  return {
    removed,
    clear: () => setRemoved([]),
    remove(ids: string[]) {
      const items = player.getSnapshot().entries.map((media, index) => ({ media, index })).filter(item => ids.includes(item.media.id));
      if (!items.length) return;
      player.removeMany(ids);
      setRemoved(items);
    },
    undo() {
      for (const item of removed) player.insertAt(item.media, item.index);
      setRemoved([]);
    },
  };
}

export function UndoNotice({ removal }: { removal: ReturnType<typeof useUndoableRemoval> }) {
  const { removed, clear, undo } = removal;
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!removed.length || held) return;
    const timer = window.setTimeout(clear, 8000);
    return () => window.clearTimeout(timer);
  }, [removed, held]); // le délai repart à chaque retrait, pas à chaque rendu

  return <div className="undo-notice" role="status" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
    onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    {removed.length > 0 && <div>
      <span>{removed.length === 1 ? t('« {title} » retiré.', { title: removed[0].media.title })
        : t('{count, plural, one {# média retiré.} other {# médias retirés.}}', { count: removed.length })}</span>
      <button type="button" className="secondary" onClick={() => { setHeld(false); undo(); }}><Icon name="history" />{t('Rétablir')}</button>
    </div>}
  </div>;
}
