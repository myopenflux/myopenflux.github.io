// Textes affichés par les lecteurs (titres d'iframe, libellés d'accessibilité).
// L'application branche sa traduction avec setPlayerTranslator ; sans elle, le français reste en place.
type Translate = (text: string, values?: Record<string, string | number>) => string;

const fill: Translate = (text, values) => text.replace(/\{(\w+)\}/g, (match, name: string) => values && name in values ? String(values[name]) : match);
let translate: Translate = fill;

export function setPlayerTranslator(next: Translate) {
  translate = next;
}

export function playerText(text: string, values?: Record<string, string | number>) {
  return translate(text, values);
}
