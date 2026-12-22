import { useSyncExternalStore } from 'react';
import { cleanSkin, type Skin } from '../../../packages/sharing/src/skin';

// Skins importés, gardés dans ce navigateur. Une playlist recopie les couleurs : en retirer un ne la change pas.
const key = 'myopenflux-skins';
const maxSkins = 30;
const listeners = new Set<() => void>();

function read(): Skin[] {
  try {
    const rows: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(rows) ? rows.slice(0, maxSkins).map(cleanSkin) : [];
  } catch {
    return [];
  }
}

let current = read();

function apply(next: Skin[]) {
  current = next;
  listeners.forEach(listener => listener());
}

window.addEventListener('storage', event => {
  if (event.key === key || event.key === null) apply(read());
});

function write(next: Skin[]) {
  localStorage.setItem(key, JSON.stringify(next.map(skin => ({ format: 'myopenflux-skin', ...skin }))));
  apply(next);
}

/** Un skin du même nom est remplacé : on peut corriger son fichier et l'importer à nouveau. */
export function addSkin(skin: Skin) {
  const others = current.filter(item => item.name !== skin.name);
  if (others.length >= maxSkins) throw new Error('Tu as déjà 30 skins importés. Retires-en un avant d’en ajouter.');
  write([...others, skin]);
}

export function removeSkin(name: string) {
  write(current.filter(item => item.name !== name));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useMySkins() {
  return useSyncExternalStore(subscribe, () => current);
}
