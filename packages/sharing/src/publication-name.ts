export function publicationFilename(kind: 'playlist' | 'library', id: string) {
  return `${kind === 'playlist' ? 'playlist' : 'mediatheque'}-${id}.mof`;
}
