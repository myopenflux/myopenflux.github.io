import { useEffect, useRef, useState, type RefObject } from 'react';
import { primaryPlaybackAction } from './playback-controls';
import { Icon } from './Icon';
import { socialSourceNames } from '../../../packages/player/src/social-link';
import type { createPlayer } from '../../../packages/player/src/controller';
import { t } from './i18n';

type Player = ReturnType<typeof createPlayer>;
type Queue = ReturnType<Player['getSnapshot']>;
type View = 'explorer' | 'library' | 'studio' | 'share' | 'settings';
export const mobileDockQuery = '(max-width: 42rem), (orientation: landscape) and (max-height: 30rem) and (pointer: coarse)';

function useReaderVisible(reader: RefObject<HTMLElement | null>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = reader.current;
    if (!element || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= .4), {
      rootMargin: '0px 0px -110px 0px',
      threshold: [.4],
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [reader]);
  return visible;
}

function useScreenKeyboard() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    function update() {
      const field = document.activeElement;
      const editing = field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement ||
        field instanceof HTMLElement && field.isContentEditable;
      setOpen(Boolean(editing && viewport && viewport.scale === 1 && window.innerHeight - viewport.height > 120));
    }
    viewport.addEventListener('resize', update);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    return () => {
      viewport.removeEventListener('resize', update);
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return open;
}

const tabs = [
  { id: 'explorer', label: 'Explorer', href: '#/explorer', icon: 'compass' },
  { id: 'library', label: t('Ma bibliothèque'), href: '#/bibliotheque', icon: 'library' },
  { id: 'studio', label: 'Créer', href: '#/', icon: 'studio' },
  { id: 'share', label: 'Partager', href: '#/partager', icon: 'share' },
] as const;

export function WorkspaceDock({ view, shared, player, queue, reader, docked, onOpenReader, chooseFile }: {
  view?: View;
  shared: boolean;
  player: Player;
  queue: Queue;
  reader: RefObject<HTMLElement | null>;
  /** Lecteur réduit à la barre : elle reste affichée tant qu'il n'est pas rouvert. */
  docked: boolean;
  onOpenReader(): void;
  chooseFile(id: string): void;
}) {
  const readerVisible = useReaderVisible(reader);
  const keyboard = useScreenKeyboard();
  const menu = useRef<HTMLDetailsElement>(null);
  const current = queue.entries[queue.index];
  const showMini = Boolean(current && (docked || view === 'library' || !readerVisible));
  const primary = primaryPlaybackAction(player, queue, chooseFile);
  const showDock = !shared || showMini;

  useEffect(() => {
    function closeMenu(event: PointerEvent) {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false;
    }
    document.addEventListener('pointerdown', closeMenu);
    return () => document.removeEventListener('pointerdown', closeMenu);
  }, []);

  return <>
    {shared && <p><a href="#/">{t('Ouvrir mon espace')}</a></p>}
    {showDock && <div className="workspace-dock" data-keyboard={keyboard || undefined}>
      {showMini && current && <section className="mobile-mini-player" aria-label={t('Mini-lecteur')}>
        <button type="button" className="mini-title" onClick={onOpenReader} aria-label={t('Ouvrir le lecteur : {title}', { title: current.title })}>
          <strong>{current.title}</strong>
          <small>{queue.state === 'unavailable' ? t('Média indisponible')
            : queue.state === 'loading' || queue.state === 'buffering' ? t('Chargement…') : t('Ouvrir le lecteur')}</small>
        </button>
        {current.source === 'social' || current.source === 'drive' ? <a className="mini-control" href={current.url} target="_blank" rel="noopener noreferrer"
          aria-label={t('{label} dans le mini-lecteur', { label: current.source === 'drive' ? t('Ouvrir dans Google Drive') : t('Ouvrir sur {value}', { value: socialSourceNames[current.provider] }) })}><Icon name="external" /></a>
        : <button type="button" className="mini-control" data-icon={primary.kind} disabled={primary.disabled} onClick={primary.run}
          aria-label={t('{label} dans le mini-lecteur', { label: primary.label })}>
          <Icon name={primary.kind} filled={primary.kind === 'play' || primary.kind === 'pause'} />
        </button>}
        <button type="button" className="mini-control" disabled={queue.index >= queue.entries.length - 1 && queue.prefs.repeat !== 'all'}
          onClick={() => player.dispatch({ type: 'next', requestPlay: true })}
          aria-label={t('Média suivant dans le mini-lecteur')}><Icon name="next" filled /></button>
      </section>}
      {!shared && <nav className="workspace-nav" aria-label={t('Navigation principale')}>
        <a className="dock-create" href="#/?ajouter=1" onClick={() => menu.current?.removeAttribute('open')}>
          <span className="dock-icon"><Icon name="plus" /></span><span>{t('Ajouter')}</span>
        </a>
        {tabs.map(tab => <a key={tab.id} href={tab.href} onClick={() => menu.current?.removeAttribute('open')} aria-current={view === tab.id ? 'page' : undefined}>
          <span className="dock-icon"><Icon name={tab.icon} /></span>
          <span>{t(tab.label)}</span>
        </a>)}
        <a className="dock-settings" href="#/parametres" aria-current={view === 'settings' ? 'page' : undefined}><span className="dock-icon" aria-hidden="true"><Icon name="settings" /></span>{t('Paramètres')}</a>
        <details ref={menu} className="dock-more" onKeyDown={event => {
          if (event.key === 'Escape') {
            menu.current?.removeAttribute('open');
            menu.current?.querySelector('summary')?.focus();
          }
        }}>
          <summary aria-current={view === 'settings' ? 'page' : undefined}><span className="dock-icon"><Icon name="more" /></span><span>{t('Plus')}</span></summary>
          <div className="dock-menu">
            <a href="#/parametres" onClick={() => menu.current?.removeAttribute('open')}>{t('Paramètres')}</a>
            <a href="#/bibliotheque?section=historique" onClick={() => menu.current?.removeAttribute('open')}>{t('Historique')}</a>
            <a href="#/studio?outil=sauvegarde" onClick={() => menu.current?.removeAttribute('open')}>{t('Sauvegarde et restauration')}</a>
          </div>
        </details>
      </nav>}
    </div>}
  </>;
}
