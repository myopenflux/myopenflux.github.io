import type { Branding, SkinEffect } from '../../storage/src/library-identity';

// Un skin = deux couleurs et un effet connu. Tout le reste (textes, bordures, cartes) est calculé ici,
// pour que la page reste lisible quelles que soient les couleurs choisies par l'auteur ou lues dans un fichier.
export type Skin = { name: string; background: string; accent: string; effect?: SkinEffect };

export const skins: readonly (Skin & { id: string })[] = [
  { id: 'midnight', name: 'Minuit', background: '#0b1026', accent: '#8fa8ff' },
  { id: 'volcano', name: 'Volcan', background: '#1c0d0a', accent: '#ff8a5c', effect: 'gradient' },
  { id: 'forest', name: 'Forêt', background: '#0d1a13', accent: '#7fd6a0' },
  { id: 'neon', name: 'Néon', background: '#130a22', accent: '#f06bff', effect: 'gradient' },
  { id: 'cinema', name: 'Cinéma', background: '#000000', accent: '#f2c14e', effect: 'plain' },
  { id: 'paper', name: 'Papier', background: '#faf6ee', accent: '#9a3b1f', effect: 'plain' },
  { id: 'lagoon', name: 'Lagon', background: '#e3f5f6', accent: '#095864', effect: 'gradient' },
  { id: 'peony', name: 'Pivoine', background: '#fdeef3', accent: '#8d2756' },
];

// Couleurs de fond proposées d'un clic ; le sélecteur libre donne toutes les autres.
export const backgroundChoices = [
  '#000000', '#15171e', '#1b2333', '#0b1026', '#1c1240', '#33113a', '#3d0f1c', '#3a1c0c', '#33290a', '#12301c', '#08302f', '#0a2c45',
  '#ffffff', '#f1f3f6', '#e2e8f5', '#dfe6ff', '#ebe2ff', '#fbe3f7', '#ffe3e6', '#ffe8d9', '#fff3cc', '#e1f5e2', '#d9f4f0', '#d9efff',
] as const;

const hexColor = /^#[0-9a-f]{6}$/i;

function channels(color: string) {
  return [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16));
}

/** `share` = part de `b` dans le mélange, de 0 à 1. */
function mix(a: string, b: string, share: number) {
  const other = channels(b);
  return '#' + channels(a).map((value, index) => Math.round(value + (other[index] - value) * share).toString(16).padStart(2, '0')).join('');
}

function luminance(color: string) {
  const [red, green, blue] = channels(color).map(raw => {
    const value = raw / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Rapproche `color` de `target` juste assez pour atteindre le contraste demandé sur tous les fonds. */
function legible(color: string, target: string, backgrounds: string[], ratio: number) {
  for (let share = 0; share < 1; share += 0.05) {
    const candidate = mix(color, target, share);
    if (backgrounds.every(item => contrast(candidate, item) >= ratio)) return candidate;
  }
  return target;
}

const ink = { dark: '#15171e', light: '#f3f4f8' };
// Fonds et couleurs d'état de tokens.css, repris quand l'auteur n'a pas choisi de couleur de fond.
const themes = {
  dark: { background: '#0d0e12', surface: '#151823', accent: '#9db0ff', error: '#ffaaa9', warning: '#f5c77c', success: '#77d6b2' },
  light: { background: '#eef0fb', surface: '#ffffff', accent: '#4350cc', error: '#b3263a', warning: '#80500c', success: '#17694f' },
};

function readableInk(color: string) {
  return contrast('#0b0d12', color) >= contrast('#ffffff', color) ? '#0b0d12' : '#ffffff';
}

export type SkinLook = { theme?: 'dark' | 'light'; effect?: 'glow' | SkinEffect; tokens: Record<string, string> };

/** Variables CSS d'une identité visuelle. `theme` est le thème du visiteur, gardé si l'auteur n'a pas choisi de fond. */
export function skinLook(branding: Branding | undefined, theme: 'dark' | 'light'): SkinLook | undefined {
  const background = branding?.background && hexColor.test(branding.background) ? branding.background.toLowerCase() : undefined;
  const chosen = branding?.accent && hexColor.test(branding.accent) ? branding.accent.toLowerCase() : undefined;
  if (!background) {
    if (!chosen) return undefined;
    const base = themes[theme];
    const accent = legible(chosen, ink[theme === 'dark' ? 'light' : 'dark'], [base.background, base.surface], 4.5);
    return { tokens: { '--mof-accent': accent, '--mof-accent-ink': readableInk(accent) } };
  }

  const mode = contrast('#ffffff', background) >= contrast('#000000', background) ? 'dark' : 'light';
  const extreme = mode === 'dark' ? '#ffffff' : '#000000';
  const away = mode === 'dark' ? '#000000' : '#ffffff';
  const soft = ink[mode === 'dark' ? 'light' : 'dark'];
  const text = contrast(soft, background) >= 7 ? soft : extreme;
  // Sur un fond de teinte moyenne, les cartes s'éloignent de la couleur du texte jusqu'à un contraste confortable.
  let surface = mode === 'dark' ? mix(background, '#ffffff', 0.05) : mix(background, '#ffffff', 0.7);
  for (let share = 0; contrast(text, surface) < 8 && share <= 1; share += 0.05) surface = mix(background, away, share);

  const base = themes[mode];
  const wanted = chosen ?? base.accent;
  const effect = branding?.effect ?? 'glow';
  // Teinte de la lueur ou du dégradé, affaiblie si le texte posé dessus devenait difficile à lire.
  let tint = background;
  for (let share = 0.28; share > 0 && effect !== 'plain'; share -= 0.04) {
    tint = mix(background, wanted, share);
    if (contrast(text, tint) >= Math.min(7, contrast(text, background))) break;
    tint = background;
  }
  const under = [background, surface, tint];
  const accent = legible(wanted, extreme, under, 4.5);
  return {
    theme: mode, effect,
    tokens: {
      '--mof-background': background,
      '--mof-surface': surface,
      '--mof-skin-tint': tint,
      '--mof-text': text,
      '--mof-text-muted': legible(mix(text, background, 0.35), text, under, 4.5),
      '--mof-border': mix(surface, text, 0.16),
      '--mof-border-interactive': legible(mix(surface, text, 0.4), text, under, 3),
      '--mof-accent': accent,
      '--mof-accent-ink': readableInk(accent),
      '--mof-focus': accent,
      '--mof-error': legible(base.error, extreme, under, 4.5),
      '--mof-warning': legible(base.warning, extreme, under, 4.5),
      '--mof-success': legible(base.success, extreme, under, 4.5),
    },
  };
}

// Couleurs des couvertures quand l'auteur n'en a choisi aucune : une par playlist, toujours la même.
const coverAccents = ['#77d6b2', '#b6a3f2', '#e8bf82', '#eea59a', '#8bc6ec'];

/** Couverture recomposée chez le visiteur : couleurs lisibles et angle propre à chaque playlist, sans aucune image reçue. */
export function coverLook(branding: Branding | undefined, theme: 'dark' | 'light', seed: string) {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  const accent = branding?.accent ?? (branding?.background ? undefined : coverAccents[hash % coverAccents.length]);
  const background = branding?.background ?? mix(accent!, themes[theme].background, 0.72);
  return { angle: 120 + (hash >>> 3) % 5 * 20, tokens: skinLook({ background, accent, effect: 'gradient' }, theme)!.tokens };
}

export const maxSkinFile = 16 * 1024;
export const maxSkinName = 40;

/** Lit un fichier de skin : seuls le nom, les deux couleurs et l'effet sont gardés, tout le reste est refusé ou ignoré. */
export function readSkin(text: string): Skin {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('Ce fichier n’est pas un JSON valide. Repars du modèle et garde les guillemets et les virgules.');
  }
  return cleanSkin(data);
}

export function cleanSkin(data: unknown): Skin {
  if (!data || typeof data !== 'object' || Array.isArray(data) || (data as Record<string, unknown>).format !== 'myopenflux-skin') {
    throw new Error('Ce fichier n’est pas un skin MyOpenFlux. Repars du modèle à télécharger.');
  }
  const row = data as Record<string, unknown>;
  const name = typeof row.name === 'string' ? row.name.trim() : '';
  if (!name || Array.from(name).length > maxSkinName) throw new Error('Ligne « name » : écris un nom de 1 à 40 caractères.');
  const color = (value: unknown) => typeof value === 'string' && hexColor.test(value.trim()) ? value.trim().toLowerCase() : undefined;
  const background = color(row.background);
  if (!background) throw new Error('Ligne « background » : écris la couleur de fond comme "#1a2b3c".');
  const accent = color(row.accent);
  if (!accent) throw new Error('Ligne « accent » : écris la couleur principale comme "#1a2b3c".');
  const effect = row.effect ?? 'glow';
  if (effect !== 'glow' && effect !== 'gradient' && effect !== 'plain') {
    throw new Error('Ligne « effect » : choisis "glow", "gradient" ou "plain".');
  }
  return { name, background, accent, ...(effect === 'glow' ? {} : { effect }) };
}

export function skinFile(skin: Skin) {
  const { name, background, accent, effect = 'glow' } = skin;
  return new Blob([JSON.stringify({ format: 'myopenflux-skin', name, background, accent, effect }, null, 2) + '\n'], { type: 'application/json' });
}
