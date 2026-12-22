import { useSyncExternalStore } from 'react';

type InstallPrompt = Event & {
  prompt(): Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

const displayMode = window.matchMedia('(display-mode: standalone)');
let deferred: InstallPrompt | undefined;
let installed = displayMode.matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

window.addEventListener('beforeinstallprompt', event => {
  const candidate = event as InstallPrompt;
  if (typeof candidate.prompt !== 'function') return;
  event.preventDefault();
  deferred = candidate;
  notify();
});
window.addEventListener('appinstalled', () => {
  installed = true;
  deferred = undefined;
  notify();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function snapshot() {
  return installed ? 'installed' : deferred ? 'available' : 'manual';
}

export function useInstallAvailability() {
  return useSyncExternalStore(subscribe, snapshot);
}

/** Consigne d'installation manuelle adaptée au navigateur (clé de traduction). */
export function manualInstallHint(): string {
  const agent = navigator.userAgent;
  const touch = navigator.maxTouchPoints > 1;
  const safari = /Safari\//.test(agent) && !/Chrome|Chromium|CriOS|Edg|Firefox|FxiOS/.test(agent);
  if (/iPhone|iPad/.test(agent) || (safari && touch)) return 'Touche Partager, puis « Sur l’écran d’accueil ».';
  if (safari) return 'Dans Safari : menu Fichier, puis « Ajouter au Dock ».';
  if (/Firefox/.test(agent)) return 'Firefox n’installe pas les applications web sur ordinateur : ouvre MyOpenFlux dans Chrome, Edge ou Safari.';
  if (/Android/.test(agent)) return 'Ouvre le menu du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
  return 'Clique sur l’icône d’installation à droite de la barre d’adresse, ou ouvre le menu « ⋮ » puis « Installer MyOpenFlux ». Si elle n’apparaît pas, l’app est peut-être déjà installée : recharge la page.';
}

export async function showInstallPrompt() {
  if (!deferred) return;
  const prompt = deferred;
  deferred = undefined;
  notify();
  await prompt.prompt();
}
