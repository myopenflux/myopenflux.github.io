type Permission = { mode: 'read' | 'readwrite' };
export type DeviceFolder = FileSystemDirectoryHandle & {
  requestPermission(options: Permission): Promise<PermissionState>;
  queryPermission(options: Permission): Promise<PermissionState>;
  values(): AsyncIterableIterator<FileSystemHandle>;
};

const browser = window as Window & {
  showDirectoryPicker?(options: { id: string; mode: 'readwrite' }): Promise<DeviceFolder>;
};

export const supportsDeviceFolders = window.isSecureContext && typeof browser.showDirectoryPicker === 'function';

export async function chooseDeviceFolder(id: string) {
  try {
    return await browser.showDirectoryPicker?.({ id, mode: 'readwrite' });
  } catch (issue) {
    if (issue instanceof DOMException && issue.name === 'AbortError') return;
    throw issue;
  }
}

export async function writeDeviceFile(file: FileSystemFileHandle, content: Blob) {
  const stream = await file.createWritable();
  try {
    await stream.write(content);
    await stream.close();
  } catch (issue) {
    await stream.abort().catch(() => undefined);
    throw issue;
  }
}
