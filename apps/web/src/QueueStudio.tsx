import { useRef, useState, type ReactNode, type Ref } from 'react';
import { sourceLabel } from '../../../packages/storage/src/media-selection';
import { CatalogContents } from './MediaCatalog';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { ViewToggle, type ListView } from './QueueList';
import { useRowDrag, type Side } from './row-drag';
import { MediaThumb } from './Thumb';
import type { Media } from '../../../packages/player/src/media';
import { t } from './i18n';

export type StudioStep = 1 | 2 | 3;
type Props = {
  entries: Media[];
  activeIndex: number;
  view: ListView;
  onView(view: ListView): void;
  step: StudioStep;
  onStep(step: StudioStep): void;
  onDone(): void;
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

export function QueueStudio({ entries, activeIndex, view, onView, step, onStep, onDone, addSlot, onAdd, onPlay, onRemove, onAttach, saveTarget, onRename, onMove, onRemoveMany, onMoveMany }: Props) {
  const { grip, rowProps, move, announcement, setAnnouncement } = useRowDrag(entries, view, onMove);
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
  return (
    <>
    <StudioSteps step={step} onStep={onStep} onDone={onDone} canContinue={entries.length > 0} />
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
          <ViewToggle view={view} onView={onView} label={t('Affichage de la playlist')} />
        </div>
        {entries.length === 0 && <p>{t('Cette playlist est vide.')}</p>}
        {chosen.length > 0 && <div className="studio-bulk" role="toolbar" aria-label={t('Actions sur la sélection')}>
          <strong>{t('{count, plural, one {# sélectionné} other {# sélectionnés}}', { count: chosen.length })}</strong>
          {onMoveMany && <IconButton icon="up" label={t('En tête')} tip={t('En tête')} onClick={() => applyMany(() => onMoveMany(chosen, 'start'),
            t('{count, plural, one {# média placé en tête.} other {# médias placés en tête.}}', { count: chosen.length }))} />}
          {onMoveMany && <IconButton icon="down" label={t('À la fin')} tip={t('À la fin')} onClick={() => applyMany(() => onMoveMany(chosen, 'end'),
            t('{count, plural, one {# média placé à la fin.} other {# médias placés à la fin.}}', { count: chosen.length }))} />}
          {onRemoveMany && <IconButton icon="trash" className="danger" label={t('Retirer')} tip={t('Retirer')} onClick={() => applyMany(() => onRemoveMany(chosen),
            t('{count, plural, one {# média retiré.} other {# médias retirés.}}', { count: chosen.length }))} />}
          <IconButton icon="x" label={t('Annuler la sélection')} tip={t('Annuler la sélection')} onClick={() => setPicked(new Set())} />
        </div>}
        <ol className="studio-list" data-view={view} aria-label={t('Ordre des médias dans le Studio')}>
          {entries.map((item, index) => (
            <li key={item.id} className="studio-row"
              aria-current={index === activeIndex ? 'true' : undefined} {...rowProps(item.id)}>
              {grip(item)}
              {(onRemoveMany || onMoveMany) && <input type="checkbox" className="studio-pick" checked={picked.has(item.id)}
                aria-label={t('Cocher {title} dans la playlist', { title: item.title })} onChange={event => toggle(item.id, event.currentTarget.checked)} />}
              {item.source === 'local' && !item.file
                ? <button type="button" className="studio-thumb" aria-label={t('Rattacher dans le Studio : {title}', { title: item.title })} title={t('Rattacher')}
                  onClick={() => onAttach(item.id)}><MediaThumb media={item} seed={item.id} /><Icon name="upload" /></button>
                : <button type="button" className="studio-thumb" aria-label={t('Aperçu dans le lecteur : {title}', { title: item.title })} title={t('Aperçu')}
                  onClick={() => onPlay(index)}><MediaThumb media={item} seed={item.id} /><Icon name="play" filled /></button>}
              <div className="studio-media">
                <small>{t(sourceLabel(item))}</small>
                <StudioTitle item={item} index={index} onRename={onRename} />
              </div>
              <div className="studio-actions">
                <IconButton icon="up" label={t('Monter {title}', { title: item.title })} tip={t('Monter')} disabled={index === 0}
                  onClick={() => move(item.id, { id: entries[index - 1].id, side: 'before' })} />
                <IconButton icon="down" label={t('Descendre {title}', { title: item.title })} tip={t('Descendre')} disabled={index === entries.length - 1}
                  onClick={() => move(item.id, { id: entries[index + 1].id, side: 'after' })} />
                <IconButton icon="x" label={t('Retirer du Studio : {title}', { title: item.title })} tip={t('Retirer')} onClick={() => onRemove(index)} />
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

function StudioSteps({ step, onStep, onDone, canContinue }: { step: StudioStep; onStep(step: StudioStep): void; onDone(): void; canContinue: boolean }) {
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
      {step === 3 && <button type="button" className="secondary" onClick={onDone}>{t('Terminer')}</button>}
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
