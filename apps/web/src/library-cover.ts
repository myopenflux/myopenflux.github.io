import { validateLibraryCover } from '../../../packages/storage/src/library-identity';
import { t } from './i18n';

export async function prepareLibraryCover(file: File) {
  validateLibraryCover(file);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(t('Cette image est illisible. Choisis un autre fichier.'));
  }
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error(t('Ce navigateur ne peut pas préparer la couverture.'));
    context.fillStyle = '#1f2630';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .88));
    if (!blob) throw new Error(t('Impossible de préparer la couverture.'));
    return new File([blob], 'couverture.jpg', { type: blob.type });
  } finally {
    bitmap.close();
  }
}
