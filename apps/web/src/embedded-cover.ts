import { useEffect, useState } from 'react';
import type { Media } from '../../../packages/player/src/media';

// Pochette intégrée aux fichiers audio : MP3 (ID3v2, image « APIC »), FLAC (bloc PICTURE) et M4A/AAC (atome « covr »). Lue localement, rien n'est envoyé.
const maxTagBytes = 4 * 1024 * 1024;

function syncsafe(bytes: Uint8Array, offset: number) {
  return ((bytes[offset] & 0x7f) << 21) | ((bytes[offset + 1] & 0x7f) << 14) | ((bytes[offset + 2] & 0x7f) << 7) | (bytes[offset + 3] & 0x7f);
}

export function id3TagLength(head: Uint8Array) {
  if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0;
  return 10 + syncsafe(head, 6);
}

export function findId3Picture(bytes: Uint8Array): { mime: string; data: Uint8Array } | undefined {
  const total = id3TagLength(bytes);
  const version = bytes[3];
  if (!total || (version !== 3 && version !== 4)) return undefined;
  const end = Math.min(total, bytes.length);
  let offset = 10;
  if (bytes[5] & 0x40) offset += version === 4 ? syncsafe(bytes, 10) : ((bytes[10] << 24) | (bytes[11] << 16) | (bytes[12] << 8) | bytes[13]) + 4; // en-tête étendu
  while (offset + 10 <= end) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
    if (id === '\0\0\0\0') break;
    const size = version === 4 ? syncsafe(bytes, offset + 4)
      : ((bytes[offset + 4] << 24) | (bytes[offset + 5] << 16) | (bytes[offset + 6] << 8) | bytes[offset + 7]) >>> 0;
    const start = offset + 10;
    if (size <= 0 || start + size > end) break;
    if (id === 'APIC') {
      const frame = bytes.subarray(start, start + size);
      const encoding = frame[0];
      let cursor = 1;
      while (cursor < frame.length && frame[cursor] !== 0) cursor++;
      const mime = String.fromCharCode(...frame.subarray(1, cursor)).toLowerCase();
      cursor += 2; // fin du type MIME, puis type d'image
      // Description : terminée par un ou deux octets nuls selon l'encodage.
      const wide = encoding === 1 || encoding === 2;
      while (cursor < frame.length && !(wide ? frame[cursor] === 0 && frame[cursor + 1] === 0 : frame[cursor] === 0)) cursor += wide ? 2 : 1;
      cursor += wide ? 2 : 1;
      const data = frame.subarray(cursor);
      const kind = mime === 'image/png' || mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/webp' ? (mime === 'image/jpg' ? 'image/jpeg' : mime) : undefined;
      return kind && data.length > 0 ? { mime: kind, data } : undefined;
    }
    offset = start + size;
  }
  return undefined;
}

const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp']);
const be32 = (bytes: Uint8Array, offset: number) => ((bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]) >>> 0;
const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

// FLAC : « fLaC » puis des blocs de métadonnées ; le type 6 est une image (champs en gros-boutiste).
export function findFlacPicture(bytes: Uint8Array): { mime: string; data: Uint8Array } | undefined {
  if (bytes.length < 8 || ascii(bytes, 0, 4) !== 'fLaC') return undefined;
  let offset = 4;
  while (offset + 4 <= bytes.length) {
    const last = (bytes[offset] & 0x80) !== 0;
    const type = bytes[offset] & 0x7f;
    const size = (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3];
    const start = offset + 4;
    if (start + size > bytes.length) return undefined;
    if (type === 6) {
      let cursor = start + 4; // type d'image
      if (cursor + 4 > start + size) return undefined;
      const mimeLength = be32(bytes, cursor); cursor += 4;
      if (mimeLength > 64 || cursor + mimeLength + 4 > start + size) return undefined;
      const mime = ascii(bytes, cursor, cursor + mimeLength).toLowerCase(); cursor += mimeLength;
      const descriptionLength = be32(bytes, cursor); cursor += 4 + descriptionLength + 16; // description, largeur, hauteur, profondeur, couleurs
      if (cursor + 4 > start + size) return undefined;
      const dataLength = be32(bytes, cursor); cursor += 4;
      if (cursor + dataLength > start + size || !dataLength || !imageTypes.has(mime)) return undefined;
      return { mime, data: bytes.subarray(cursor, cursor + dataLength) };
    }
    if (last) break;
    offset = start + size;
  }
  return undefined;
}

type Box = { type: string; start: number; end: number };
function boxes(bytes: Uint8Array, from: number, to: number): Box[] {
  const found: Box[] = [];
  let offset = from;
  while (offset + 8 <= to) {
    let size = be32(bytes, offset);
    const type = ascii(bytes, offset + 4, offset + 8);
    let header = 8;
    if (size === 1) { size = be32(bytes, offset + 12); header = 16; if (be32(bytes, offset + 8) !== 0) break; } // taille sur 64 bits
    else if (size === 0) size = to - offset;
    if (size < header || offset + size > to) break;
    found.push({ type, start: offset + header, end: offset + size });
    offset += size;
  }
  return found;
}

// M4A/AAC : moov > udta > meta (4 octets de version) > ilst > covr > data (type 13 = JPEG, 14 = PNG).
export function findMp4Cover(moov: Uint8Array): { mime: string; data: Uint8Array } | undefined {
  const child = (list: Box[], name: string) => list.find(box => box.type === name);
  const root = child(boxes(moov, 0, moov.length), 'moov');
  const user = root && child(boxes(moov, root.start, root.end), 'udta');
  const meta = user && child(boxes(moov, user.start, user.end), 'meta');
  const list = meta && child(boxes(moov, meta.start + 4, meta.end), 'ilst');
  const cover = list && child(boxes(moov, list.start, list.end), 'covr');
  if (!cover) return undefined;
  const data = child(boxes(moov, cover.start, cover.end), 'data');
  if (!data || data.end - data.start <= 8) return undefined;
  const flags = be32(moov, data.start) & 0xffffff;
  const mime = flags === 13 ? 'image/jpeg' : flags === 14 ? 'image/png' : undefined;
  return mime ? { mime, data: moov.subarray(data.start + 8, data.end) } : undefined;
}

// Le « moov » peut être au début ou à la fin du fichier : on parcourt les boîtes de premier niveau sans tout lire.
async function readMoov(file: Blob) {
  let offset = 0;
  for (let guard = 0; guard < 64 && offset + 8 <= file.size; guard++) {
    const head = new Uint8Array(await file.slice(offset, offset + 16).arrayBuffer());
    let size = be32(head, 0);
    const type = ascii(head, 4, 8);
    if (size === 1) { if (be32(head, 8) !== 0) return undefined; size = be32(head, 12); }
    else if (size === 0) size = file.size - offset;
    if (size < 8) return undefined;
    if (type === 'moov') return size > maxTagBytes * 2 ? undefined : new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
    offset += size;
  }
  return undefined;
}

export async function readEmbeddedCover(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  let picture: { mime: string; data: Uint8Array } | undefined;
  const length = id3TagLength(head);
  if (length) {
    if (length > maxTagBytes) return undefined;
    picture = findId3Picture(new Uint8Array(await file.slice(0, length).arrayBuffer()));
  } else if (ascii(head, 0, 4) === 'fLaC') {
    picture = findFlacPicture(new Uint8Array(await file.slice(0, maxTagBytes).arrayBuffer()));
  } else if (ascii(head, 4, 8) === 'ftyp') {
    const moov = await readMoov(file);
    picture = moov ? findMp4Cover(moov) : undefined;
  }
  return picture ? new Blob([picture.data as BlobPart], { type: picture.mime }) : undefined;
}

export function useEmbeddedCover(media?: Media) {
  const [url, setUrl] = useState<string>();
  const file = media?.source === 'local' && media.kind === 'audio' ? media.file : undefined;
  useEffect(() => {
    setUrl(undefined);
    if (!file) return;
    let alive = true;
    let created: string | undefined;
    void readEmbeddedCover(file).then(blob => {
      if (!alive || !blob) return;
      created = URL.createObjectURL(blob);
      setUrl(created);
    }).catch(() => undefined);
    return () => { alive = false; if (created) URL.revokeObjectURL(created); };
  }, [file]);
  return url;
}
