import { useId } from 'react';
import { Icon, type IconName } from './Icon';
import { t } from './i18n';
import { libraryColors, type LibraryColor } from '../../../packages/storage/src/library-identity';

export type Choice = { value: string; label: string; icon?: IconName };

// Un choix parmi quelques-uns, visible et modifiable en un clic. Au-delà de `max` options
// (des dizaines de médiathèques, par exemple), une liste déroulante reste plus lisible.
export function Choices({ legend, value, options, disabled, max = 8, className = '', onChange }: {
  legend: string; value: string; options: Choice[]; disabled?: boolean; max?: number; className?: string; onChange(value: string): void;
}) {
  const id = useId();
  if (options.length > max) return <label>{legend}<select value={value} disabled={disabled} onChange={event => onChange(event.currentTarget.value)}>
    {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select></label>;
  return <div role="group" aria-labelledby={id} className={('chips ' + className).trim()}>
    <span id={id} className="chips-legend">{legend}</span>
    {options.map(option => <label key={option.value} className="chip">
      <input type="radio" name={id} checked={value === option.value} disabled={disabled} onChange={() => onChange(option.value)} />
      {option.icon && <Icon name={option.icon} />}{option.label}
    </label>)}
  </div>;
}

// Couleurs en pastilles : la couleur se voit, son nom s'affiche au survol et à côté du titre une fois choisie.
export function ColorChoices({ legend, value, disabled, automatic, onChange }: {
  legend: string; value: LibraryColor | ''; disabled?: boolean; automatic?: boolean; onChange(value: LibraryColor | ''): void;
}) {
  const id = useId();
  const options: { id: LibraryColor | ''; name: string }[] = [...(automatic ? [{ id: '' as const, name: 'Automatique' }] : []), ...libraryColors];
  const selected = options.find(option => option.id === value);
  return <div role="group" aria-labelledby={id} className="chips color-choices">
    <span className="chips-legend"><span id={id}>{legend}</span>{selected && <span aria-hidden="true"> · {t(selected.name)}</span>}</span>
    {options.map(option => <label key={option.id} className="color-choice" data-library-color={option.id || undefined} title={t(option.name)}>
      <input type="radio" name={id} checked={value === option.id} disabled={disabled} onChange={() => onChange(option.id)} />
      {value === option.id ? <Icon name="check" /> : !option.id && <Icon name="sparkles" />}
      <span className="sr-only">{t(option.name)}</span>
    </label>)}
  </div>;
}
