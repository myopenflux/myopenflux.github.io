import { Dexie, liveQuery, type EntityTable } from 'dexie';
import { chooseDeviceFolder, supportsDeviceFolders, writeDeviceFile, type DeviceFolder as BackupFolder } from './device-folder';
import { t } from './i18n';
export type BackupFolderSettings = { id: 'backups'; folder: BackupFolder; automatic?: boolean; lastAutomatic?: number };
const settings = new Dexie('myopenflux-device-settings') as Dexie & {
  folders: EntityTable<BackupFolderSettings, 'id'>;
};
settings.version(1).stores({ folders: 'id' });

export const supportsBackupFolder = supportsDeviceFolders;
export const supportsAutomaticBackup = supportsBackupFolder && Boolean(navigator.locks);
const dailyInterval = 24 * 60 * 60 * 1000;

export function observeBackupFolder() {
  return liveQuery(() => settings.folders.get('backups'));
}

async function withBackupLock<T>(task: () => Promise<T>): Promise<T> {
  return supportsAutomaticBackup ? navigator.locks.request('myopenflux-folder-backup', task) : task();
}

export async function chooseBackupFolder() {
  const folder = await chooseDeviceFolder('myopenflux-backups');
  if (!folder) return;
  await withBackupLock(() => settings.folders.put({ id: 'backups', folder }));
  return true;
}

export async function forgetBackupFolder() {
  await withBackupLock(() => settings.folders.delete('backups'));
}

async function authorize(folder: BackupFolder, mode: 'read' | 'readwrite') {
  if (await folder.requestPermission({ mode }) !== 'granted') {
    throw new Error(t('Accès au dossier refusé. Tu peux toujours télécharger ou ouvrir une sauvegarde manuellement.'));
  }
}

export async function writeFolderBackup(folder: BackupFolder) {
  await authorize(folder, 'readwrite');
  await writeBackup(folder);
}

export async function allowAutomaticBackup(folder: BackupFolder) {
  await authorize(folder, 'readwrite');
}

export async function setAutomaticBackup(folder: BackupFolder, enabled: boolean) {
  if (enabled) await allowAutomaticBackup(folder);
  await withBackupLock(async () => {
    const saved = await settings.folders.get('backups');
    if (!saved || !await folder.isSameEntry(saved.folder)) {
      throw new Error(t('Le dossier a changé. Vérifie le dossier sélectionné.'));
    }
    await settings.folders.update('backups', { automatic: enabled });
  });
}

export async function runAutomaticBackup() {
  return withBackupLock(async () => {
    const saved = await settings.folders.get('backups');
    if (!saved?.automatic) return 'idle';
    const { folder, lastAutomatic } = saved;
    if (lastAutomatic !== undefined && Date.now() - lastAutomatic < dailyInterval) return 'idle';
    if (await folder.queryPermission({ mode: 'readwrite' }) !== 'granted') return 'permission';
    await writeBackup(folder);
    await settings.folders.update('backups', { lastAutomatic: Date.now() });
    return 'idle';
  });
}

async function writeBackup(folder: BackupFolder) {
  const { exportWorkspace } = await import('../../../packages/storage/src/backup');
  const backup = await exportWorkspace();
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const name = `MyOpenFlux-${timestamp}-${crypto.randomUUID()}.mof-backup`;
  const file = await folder.getFileHandle(name, { create: true });
  try {
    await writeDeviceFile(file, backup);
  } catch (issue) {
    await folder.removeEntry(name).catch(() => undefined);
    throw issue;
  }
}

export async function listFolderBackups(folder: BackupFolder) {
  await authorize(folder, 'read');
  const names: string[] = [];
  for await (const entry of folder.values()) {
    if (entry.kind === 'file' && entry.name.endsWith('.mof-backup')) names.push(entry.name);
  }
  return names.sort().reverse();
}

export async function readFolderBackup(folder: BackupFolder, name: string) {
  await authorize(folder, 'read');
  return (await folder.getFileHandle(name)).getFile();
}
