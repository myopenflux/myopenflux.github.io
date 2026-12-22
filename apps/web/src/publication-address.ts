function key(id: string) {
  return `myopenflux-publication-address:${id}`;
}

export function readPublicationAddress(id: string) {
  try {
    return localStorage.getItem(key(id)) ?? '';
  } catch {
    return '';
  }
}

export function rememberPublicationAddress(id: string, address: string) {
  try {
    localStorage.setItem(key(id), address);
    return true;
  } catch {
    return false;
  }
}
