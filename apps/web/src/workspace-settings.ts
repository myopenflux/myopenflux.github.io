import { useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';
type Settings = { theme: Theme; autoSkip: boolean; recordHistory: boolean; sourceThumbs: boolean; remoteBranding: boolean; thumbPromptDismissed: boolean; showExamples: boolean };

const key = 'myopenflux-settings';
const defaults: Settings = { theme: 'system', autoSkip: false, recordHistory: true, sourceThumbs: false, remoteBranding: false, thumbPromptDismissed: false, showExamples: true };
const listeners = new Set<() => void>();

function readSettings(): Settings {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return {
      theme: value?.theme === 'light' || value?.theme === 'dark' ? value.theme : 'system',
      autoSkip: value?.autoSkip === true,
      recordHistory: value?.recordHistory !== false,
      sourceThumbs: value?.sourceThumbs === true,
      remoteBranding: value?.remoteBranding === true,
      thumbPromptDismissed: value?.thumbPromptDismissed === true,
      showExamples: value?.showExamples !== false,
    };
  } catch {
    return defaults;
  }
}

let settings = readSettings();

function apply(next: Settings) {
  settings = next;
  // Une page habillée par le skin de son auteur garde son thème ; BrandingLayer rend celui du visiteur ensuite.
  if (!document.documentElement.dataset.skin) document.documentElement.dataset.theme = next.theme;
  // Barre du navigateur sur téléphone : assortie au thème choisi, même s'il diffère de celui de l'appareil.
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const light = next.theme === 'system' ? meta.media.includes('light') : next.theme === 'light';
    meta.content = light ? '#eef0fb' : '#0d0e12';
  }
  listeners.forEach(listener => listener());
}

apply(settings);
window.addEventListener('storage', event => {
  if (event.key === key || event.key === null) apply(readSettings());
});

export function getWorkspaceSettings() {
  return settings;
}

export function changeWorkspaceSettings(patch: Partial<Settings>) {
  const next = { ...settings, ...patch };
  localStorage.setItem(key, JSON.stringify(next));
  apply(next);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useWorkspaceSettings() {
  return useSyncExternalStore(subscribe, getWorkspaceSettings);
}
