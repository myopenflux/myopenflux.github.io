import { useSyncExternalStore } from 'react';
import { en } from './en';
import { setPlayerTranslator } from '../../../../packages/player/src/labels';

// Le français est la langue source : le texte français sert de clé.
// L'anglais est un dictionnaire séparé (en.ts), contrôlé par tests/i18n.test.mjs.
export type Locale = 'fr' | 'en';
export type LocalePreference = Locale | 'auto';
type Values = Record<string, string | number>;

const storageKey = 'myopenflux-locale';
const listeners = new Set<() => void>();

// Une préférence enregistrée gagne ; sinon la première langue de l'appareil connue ; sinon l'anglais.
export function resolveLocale(stored: string | null, languages: readonly string[]): Locale {
  if (stored === 'fr' || stored === 'en') return stored;
  for (const language of languages) {
    const base = language.toLowerCase().split('-')[0];
    if (base === 'fr' || base === 'en') return base;
  }
  return 'en';
}

function deviceLanguages() {
  return navigator.languages?.length ? navigator.languages : [navigator.language];
}

function readPreference(): LocalePreference {
  try {
    const value = localStorage.getItem(storageKey);
    return value === 'fr' || value === 'en' ? value : 'auto';
  } catch {
    return 'auto';
  }
}

let preference = readPreference();
let locale = resolveLocale(preference === 'auto' ? null : preference, deviceLanguages());

function apply() {
  document.documentElement.lang = locale;
  listeners.forEach(listener => listener());
}
apply();

export function getLocale() {
  return locale;
}

export function getLocalePreference() {
  return preference;
}

export function setLocalePreference(next: LocalePreference) {
  preference = next;
  try {
    if (next === 'auto') localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, next);
  } catch {
    // Le choix reste valable pour la session si le stockage est refusé.
  }
  locale = resolveLocale(next === 'auto' ? null : next, deviceLanguages());
  apply();
}

// Messages venus d'autres modules avec des valeurs déjà insérées : on retrouve leur modèle
// (ex. « Le fichier « a.wav » n’est plus lisible. » → clé « Le fichier « {name} » … »).
const patterns = Object.entries(en).filter(([key]) => /\{\w+\}/.test(key) && !key.includes('plural')).map(([key, value]) => {
  const names: string[] = [];
  const source = key.split(/\{(\w+)\}/).map((part, index) => {
    if (index % 2) { names.push(part); return '([\\s\\S]+?)'; }
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('');
  return { regex: new RegExp('^' + source + '$'), names, value };
});

function translateToEnglish(text: string) {
  if (text in en) return en[text];
  for (const { regex, names, value } of patterns) {
    const match = regex.exec(text);
    if (match) return format(value, Object.fromEntries(names.map((name, index) => [name, match[index + 1]])));
  }
  return text;
}

function plural(count: number, forms: string) {
  const choices = new Map([...forms.matchAll(/(one|other)\s*\{([^}]*)\}/g)].map(match => [match[1], match[2]]));
  // Le français garde « 0 médias » (seul 1 est singulier), comme l'interface existante.
  const form = locale === 'fr' ? (count === 1 ? 'one' : 'other') : new Intl.PluralRules(locale).select(count);
  return (choices.get(form) ?? choices.get('other') ?? '').replace(/#/g, String(count));
}

function format(template: string, values?: Values) {
  if (!values) return template;
  return template
    .replace(/\{(\w+), plural, ((?:(?:one|other)\s*\{[^}]*\}\s*)+)\}/g, (_, name: string, forms: string) => plural(Number(values[name]), forms))
    .replace(/\{(\w+)\}/g, (match, name: string) => name in values ? String(values[name]) : match);
}

// t('Texte français', { valeur }) : renvoie le texte dans la langue courante.
// Pluriel : t('{count, plural, one {# média} other {# médias}}', { count }).
export function t(text: string, values?: Values) {
  return format(locale === 'en' ? translateToEnglish(text) : text, values);
}

setPlayerTranslator(t);

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// À appeler dans les composants racines : la langue change sans recréer l'application.
export function useLocale() {
  return useSyncExternalStore(subscribe, getLocale);
}
