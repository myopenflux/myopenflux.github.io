import type { Media } from '../../../packages/player/src/media';
import { inspectMediaLink } from './media-intake';
import { t } from './i18n';

const maxBytes = 1024 * 1024;
const maxEntries = 1000;

function cleanTitle(value: string) {
  return Array.from(value.normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()).slice(0, 500).join('').trim();
}

export async function importM3u(file: File) {
  if (file.size > maxBytes) throw new Error(t('Choisis une playlist M3U de 1 Mio maximum.'));
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    if (/\.m3u8$/i.test(file.name)) throw new Error(t('Enregistre cette playlist M3U8 au format UTF-8.'));
    text = new TextDecoder('windows-1252').decode(bytes);
  }

  const lines = text.split(/\r\n|\n|\r/);
  if (lines.some(line => /^#EXT-X-/i.test(line.trimStart()))) {
    throw new Error(t('Ce fichier décrit un flux HLS. Choisis une liste M3U ou M3U8 de médias individuels.'));
  }

  let name = cleanTitle(file.name.replace(/\.m3u8?$/i, '')) || t('Playlist importée');
  let nextTitle = '';
  const entries: Media[] = [];
  const ignored: number[] = [];
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#PLAYLIST:/i.test(line)) name = cleanTitle(line.slice(10)) || name;
    if (/^#EXTINF:/i.test(line)) {
      const separator = line.indexOf(',');
      nextTitle = separator === -1 ? '' : cleanTitle(line.slice(separator + 1));
    }
    if (line.startsWith('#')) continue;
    if (entries.length + ignored.length === maxEntries) {
      throw new Error(t('Choisis une playlist M3U de 1 000 entrées maximum.'));
    }
    try {
      if (line.length > 4096) throw new Error(t('Lien trop long.'));
      const link = inspectMediaLink(line);
      if (!link.source) throw new Error(t('Lien non pris en charge.'));
      entries.push({ ...link.source, title: nextTitle || link.title, id: crypto.randomUUID() });
    } catch {
      ignored.push(index + 1);
    }
    nextTitle = '';
  }
  if (!entries.length) throw new Error(t('Aucun lien HTTPS compatible dans cette playlist. Les chemins locaux et relatifs nécessitent un import de fichiers séparé.'));
  return { name, entries, ignored };
}
