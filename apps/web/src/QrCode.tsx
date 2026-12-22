import { encode } from 'uqr';
import { t } from './i18n';

// QR code du lien de partage, dessiné en SVG (aucun service extérieur, compatible avec la CSP).
export function QrCode({ text }: { text: string }) {
  let modules: boolean[][];
  try {
    modules = encode(text, { ecc: 'L', border: 2 }).data;
  } catch {
    return <p className="hint">{t('Lien trop long pour un QR code : partage-le par copie.')}</p>;
  }
  const size = modules.length;
  let path = '';
  modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x} ${y}h1v1h-1z`; }));
  return <svg className="qr-code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={t('QR code du lien')} shapeRendering="crispEdges">
    <rect width={size} height={size} fill="#fff" />
    <path d={path} fill="#000" />
  </svg>;
}
