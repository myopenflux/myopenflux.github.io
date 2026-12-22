const origin = 'https://drive.google.com';

export function parseDriveFile(url: URL) {
  if (url.origin !== origin || url.pathname === '/uc') return;
  const fileId = /^\/file\/d\/([\w-]{1,200})(?:\/(?:view|preview|edit))?\/?$/.exec(url.pathname)?.[1]
    ?? (url.pathname === '/open' ? url.searchParams.get('id') : undefined);
  if (!fileId || !/^[\w-]{1,200}$/.test(fileId)) {
    throw new Error('Choisis un lien Google Drive vers un fichier individuel, puis copie son lien de partage.');
  }
  const view = new URL(`/file/d/${fileId}/view`, origin);
  const resourceKey = url.searchParams.get('resourcekey');
  if (resourceKey) view.searchParams.set('resourcekey', resourceKey);
  return view;
}

export function drivePreviewUrl(view: string) {
  const url = new URL(view);
  url.pathname = url.pathname.replace(/\/view$/, '/preview');
  return url.href;
}
