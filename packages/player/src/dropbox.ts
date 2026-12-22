export function isDropboxShareHost(url: URL) {
  return url.protocol === 'https:' && !url.port && ['dropbox.com', 'www.dropbox.com'].includes(url.hostname);
}

export function isDropboxFileLink(url: URL) {
  return isDropboxShareHost(url) && /^\/(?:s|scl\/fi)\/[A-Za-z0-9_-]+\/[^/]+\/?$/.test(url.pathname);
}

export function dropboxFileUrl(url: URL, mode: 'play' | 'preview') {
  const file = new URL(url.href);
  file.searchParams.delete('dl');
  file.searchParams.delete('raw');
  if (mode === 'play') file.searchParams.set('raw', '1');
  file.hash = '';
  return file.href;
}
