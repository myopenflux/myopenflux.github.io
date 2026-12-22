import Dexie from 'dexie';
import { eraseLocalDatabase } from '../../../packages/storage/src/playlists';

// Efface tout ce que MyOpenFlux a enregistré dans ce navigateur : bases locales, réglages, caches et service worker.
export async function eraseAllLocalData() {
  await eraseLocalDatabase();
  await Dexie.delete('myopenflux-device-settings');
  try { localStorage.clear(); } catch { /* stockage indisponible */ }
  try { sessionStorage.clear(); } catch { /* stockage indisponible */ }
  if ('caches' in window) await Promise.all((await caches.keys()).map(name => caches.delete(name)));
  if ('serviceWorker' in navigator) await Promise.all((await navigator.serviceWorker.getRegistrations()).map(item => item.unregister()));
}
