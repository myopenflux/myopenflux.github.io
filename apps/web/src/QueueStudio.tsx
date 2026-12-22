import { useRef, useState, type DragEvent, type ReactNode, type Ref } from 'react';
import { sourceLabel } from '../../../packages/storage/src/media-selection';
import { CatalogContents } from './MediaCatalog';
import { Icon } from './Icon';
import type { Media } from '../../../packages/player/src/media';
import { t } from './i18n';

type Side = 'before' | 'after';
export type StudioView = 'list' | 'grid';
export type StudioStep = 1 | 2 | 3;
type Props = {
  entries: Media[];
  activeIndex: number;
  view: StudioView;
  onView(view: StudioView): void;
  step: StudioStep;
  onStep(step: StudioStep): void;
  addSlot?: ReactNode;
  onAdd(media: Media[]): void;
  onPlay(index: number): void;
  onRemove(index: number): void;
  onAttach(id: string): void;
  saveTarget: Ref<HTMLDivElement>;
  onRename(id: string, title: string): void;
  onMove(id: string, targetId: string, side: Side): void;
  onRemoveMany?(ids: string[]): void;
  onMoveMany?(ids: string[], edge: 'start' | 'end'): void;
};

export function QueueStudio({ entries, activeIndex, view, onView, step, onStep, addSlot, onAdd, onPlay, onRemove, onAttach, saveTarget, onRename, onMove, onRemoveMany, onMoveMany }: Props) {
  const dragged = useRef<string | undefined>(undefined);
  // Sélection multiple (comme dans YouTube Studio ou Spotify) : agir sur plusieurs médias d'un coup.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const chosen = entries.filter(entry => picked.has(entry.id)).map(entry => entry.id);
  function toggle(id: string, on: boolean) {
    setPicked(current => {
      const next = new Set(current);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }
  function applyMany(action: () => void, message: string) {
    action();
    setPicked(new Set());
    setAnnouncement(message);
  }
  const [target, setTarget] = useState<{ id: string; side: Side }>();
  const [announcement, setAnnouncement] = useState('');

  function sideAt(event: DragEvent<HTMLLIElement>): Side {
    const bounds = event.currentTarget.getBoundingClientRect();
    const before = view === 'grid'
      ? event.clientX < bounds.left + bounds.width / 2
      : event.clientY < bounds.top + bounds.height / 2;
    return before ? 'before' : 'after';
  }

  function clearDrag() {
    dragged.current = undefined;
    setTarget(undefined);
  }

  function move(item: Media, destination: Media, side: Side) {
    onMove(item.id, destination.id, side);
    setAnnouncement(t('« {title} » déplacé {where} « {target} ».', { title: item.title, where: side === 'before' ? t('avant') : t('après'), target: destination.title }));
  }

  return (
    <>
    <StudioSteps step={step} onStep={onStep} canContinue={entries.length > 0} />
    {step === 1 && addSlot}
    <div className="studio-workspace" data-step={step}>
      <section className="studio-pane studio-catalog" aria-labelledby="studio-catalog-title" hidden={step !== 1}>
        <h3 id="studio-catalog-title">{t('Catalogue')}</h3>
        <CatalogContents onAdd={onAdd} picker />
      </section>
      <section className="studio-pane" aria-labelledby="studio-playlist-title">
        <div hidden={step !== 1}>
        <div className="queue-heading">
          <h3 id="studio-playlist-title">{t('Playlist en cours')}</h3>
          <div className="studio-view" role="group" aria-label={t('Affichage de la playlist')}>
            <button type="button" className="secondary" aria-pressed={view === 'list'} onClick={() => onView('list')}>{t('Liste')}</button>
            <button type="button" className="secondary" aria-pressed={view === 'grid'} onClick={() => onView('grid')}>{t('Mosaïque')}</button>
          </div>
        </div>
        {entries.length === 0 && <p>{t('Cette playlist est vide.')}</p>}
        {chosen.length > 0 && <div className="studio-bulk" role="toolbar" aria-label={t('Actions sur la sélection')}>
          <strong>{t('{count, plural, one {# sélectionné} other {# sélectionnés}}', { count: chosen.length })}</strong>
          {onMoveMany && <button type="button" className="secondary" onClick={() => applyMany(() => onMoveMany(chosen, 'start'),
            t('{count, plural, one {# média placé en tête.} other {# médias placés en tête.}}', { count: chosen.length }))}>
            <Icon name="up" />{t('En tête')}</button>}
          {onMoveMany && <button type="button" className="secondary" onClick={() => applyMany(() => onMoveMany(chosen, 'end'),
            t('{count, plural, one {# média placé à la fin.} other {# médias placés à la fin.}}', { count: chosen.length }))}>
            <Icon name="down" />{t('À la fin')}</button>}
          {onRemoveMany && <button type="button" className="secondary danger" onClick={() => applyMany(() => onRemoveMany(chosen),
            t('{count, plural, one {# média retiré.} other {# médias retirés.}}', { count: chosen.length }))}>
            <Icon name="trash" />{t('Retirer')}</button>}
          <button type="button" className="secondary" onClick={() => setPicked(new Set())}><Icon name="x" />{t('Annuler')}</button>
        </div>}
        <ol className="studio-list" data-view={view} aria-label={t('Ordre des médias dans le Studio')}>
          {entries.map((item, index) => (
            <li key={item.id} className="studio-row"
              data-drop={target?.id === item.id ? target.side : undefined}
              aria-current={index === activeIndex ? 'true' : undefined}
              onDragOver={event => {
                if (!dragged.current || dragged.current === item.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                const side = sideAt(event);
                if (target?.id !== item.id || target.side !== side) setTarget({ id: item.id, side });
              }}
              onDragLeave={event => {
                const related = event.relatedTarget;
                if (target?.id === item.id && (!(related instanceof Node) || !event.currentTarget.contains(related))) {
                  setTarget(undefined);
                }
              }}
              onDrop={event => {
                const source = entries.find(entry => entry.id === dragged.current);
                if (!source || source.id === item.id) return;
                event.preventDefault();
                move(source, item, sideAt(event));
                clearDrag();
              }}>
              <span className="studio-grip" draggable={entries.length > 1}
                aria-hidden="true" title={t('Glisser pour déplacer')}
                onDragStart={event => {
                  dragged.current = item.id;
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('application/x-myopenflux-row', item.id);
                }}
                onDragEnd={clearDrag}><Icon name="grip" /></span>
              {(onRemoveMany || onMoveMany) && <input type="checkbox" className="studio-pick" checked={picked.has(item.id)}
                aria-label={t('Cocher {title} dans la playlist', { title: item.title })} onChange={event => toggle(item.id, event.currentTarget.checked)} />}
              <div className="studio-media">
                <small>{t(sourceLabel(item))}</small>
                <StudioTitle item={item} index={index} onRename={onRename} />
              </div>
              <div className="studio-move">
                <button type="button" className="secondary"
                  aria-label={t('Monter {title}', { title: item.title })} disabled={index === 0}
                  onClick={() => move(item, entries[index - 1], 'before')}><Icon name="up" /><span>{t('Monter')}</span></button>
                <button type="button" className="secondary"
                  aria-label={t('Descendre {title}', { title: item.title })} disabled={index === entries.length - 1}
                  onClick={() => move(item, entries[index + 1], 'after')}><Icon name="down" /><span>{t('Descendre')}</span></button>
              </div>
              <div className="studio-row-actions">
                {item.source === 'local' && !item.file
                  ? <button type="button" className="secondary" aria-label={t('Rattacher dans le Studio : {title}', { title: item.title })}
                    onClick={() => onAttach(item.id)}>{t('Rattacher')}</button>
                  : <button type="button" className="secondary" aria-label={t('Aperçu dans le lecteur : {title}', { title: item.title })}
                    onClick={() => onPlay(index)}>{t('Aperçu')}</button>}
                <button type="button" className="secondary" aria-label={t('Retirer du Studio : {title}', { title: item.title })}
                  onClick={() => onRemove(index)}>{t('Retirer')}</button>
              </div>
            </li>
          ))}
        </ol>
        <p className="playlist-message" aria-live="polite">{announcement}</p>
        </div>
        <div className="studio-save" ref={saveTarget} />
      </section>
    </div>
    </>
  );
}

const stepNames: { step: StudioStep; icon: 'plus' | 'sparkles' | 'check'; label: string }[] = [
  { step: 1, icon: 'plus', label: 'Médias' },
  { step: 2, icon: 'sparkles', label: 'Nom et apparence' },
  { step: 3, icon: 'check', label: 'Enregistrer' },
];

function StudioSteps({ step, onStep, canContinue }: { step: StudioStep; onStep(step: StudioStep): void; canContinue: boolean }) {
  return <nav className="studio-steps" aria-label={t('Étapes de création')}>
    <ol>
      {stepNames.map(item => <li key={item.step}>
        <button type="button" className="secondary" aria-current={item.step === step ? 'step' : undefined}
          disabled={item.step > 1 && !canContinue} onClick={() => onStep(item.step)}>
          <Icon name={item.icon} /><span className="step-number" aria-hidden="true">{item.step}</span><span className="step-label">{item.step}. {t(item.label)}</span>
        </button>
      </li>)}
    </ol>
    <div className="studio-step-nav">
      {step > 1 && <button type="button" className="secondary" onClick={() => onStep((step - 1) as StudioStep)}>{t('Retour')}</button>}
      {step < 3 && <button type="button" disabled={!canContinue} onClick={() => onStep((step + 1) as StudioStep)}>{t('Suivant')}</button>}
    </div>
  </nav>;
}

function StudioTitle({ item, index, onRename }: { item: Media; index: number; onRename: Props['onRename'] }) {
  const [value, setValue] = useState(item.title);
  const original = useRef(item.title);

  return (
    <input type="text" value={value}
      aria-label={t('Titre du média {value}', { value: index + 1 })} maxLength={500}
      onFocus={() => { original.current = item.title; }}
      onChange={event => {
        const next = event.currentTarget.value;
        setValue(next);
        if (next.trim()) onRename(item.id, next);
      }}
      onBlur={event => { setValue(event.currentTarget.value.trim() || item.title); }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          onRename(item.id, original.current);
          event.currentTarget.value = original.current;
          setValue(original.current);
        }
        if (event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }} />
  );
}
