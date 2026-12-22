import { chooseDeviceFolder, writeDeviceFile } from './device-folder';
import { t } from './i18n';

type PublicFile = {
  filename: string;
  id: string;
  revision: number;
  kind: 'playlist' | 'library';
  blob: Blob;
};

export async function savePublicationInFolder(publication: PublicFile) {
  const folder = await chooseDeviceFolder('myopenflux-publications');
  if (!folder) return;
  const { filename } = publication;
  const save = async () => {
    const existing = await folder.getFileHandle(filename).catch(issue => {
      if (issue instanceof DOMException && issue.name === 'NotFoundError') return;
      throw issue;
    });
    if (existing) {
      const current = await existing.getFile();
      const version = await identify(current, publication.kind);
      if (version.id !== publication.id) {
        throw new Error(t('Un autre fichier porte déjà ce nom. Choisis un autre dossier.'));
      }
      if (version.revision >= publication.revision) {
        if (version.revision === publication.revision && await current.text() === await publication.blob.text()) return;
        throw new Error(t('Le dossier contient une version différente ou plus récente. Le fichier existant est conservé.'));
      }
      await writeDeviceFile(existing, publication.blob);
      return;
    }

    const target = await folder.getFileHandle(filename, { create: true });
    try {
      await writeDeviceFile(target, publication.blob);
    } catch (issue) {
      await folder.removeEntry(filename).catch(() => undefined);
      throw issue;
    }
  };
  if (navigator.locks) await navigator.locks.request(`myopenflux-publication:${filename}`, save);
  else await save();
  return folder.name;
}

async function identify(file: File, kind: PublicFile['kind']) {
  try {
    const { MAX_BYTES, readMof, readPublicLibrary } = await import('../../../packages/sharing/src/mof');
    if (file.size > MAX_BYTES) throw new Error();
    const bytes = await file.arrayBuffer();
    return kind === 'library' ? readPublicLibrary(bytes) : readMof(bytes, true);
  } catch {
    throw new Error(t('Le fichier existant n’est pas une publication MyOpenFlux de ce type. Choisis un autre dossier.'));
  }
}
