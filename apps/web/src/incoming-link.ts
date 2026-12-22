// Lien reçu d'une autre page (favori « Ajouter à MyOpenFlux »). Il préremplit le formulaire : rien n'est ajouté sans clic.
export type IncomingLink = { url: string; title: string };

export function readIncomingLink(params: URLSearchParams): IncomingLink | undefined {
  const url = params.get('lien')?.trim() ?? '';
  if (!url || url.length > 4000) return;
  return { url, title: cleanPageTitle(params.get('titre') ?? '') };
}

// « (3) Titre de la vidéo - YouTube » devient « Titre de la vidéo ».
export function cleanPageTitle(title: string) {
  // Le titre vient d'une adresse : il est borné avant tout traitement, pour qu'un lien fabriqué ne puisse pas figer l'onglet.
  const text = title.slice(0, 1000).normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()
    .replace(/^\(\d+\+?\)\s+/, '')
    .replace(/\s+(?:[-–—|]|on)\s+(?:YouTube(?: Music)?|Vimeo|TikTok|Dailymotion|Instagram|Facebook|Google Drive|Dropbox)$/i, '');
  return Array.from(text).slice(0, 160).join('').trim();
}

// Le lien voyage après le « # » (écrit %23 dans une adresse « javascript: ») : il n'est envoyé à aucun serveur.
export function bookmarkletCode(appUrl: string) {
  const target = JSON.stringify(appUrl.split('#')[0] + '%23/?ajouter=1&lien=');
  return `javascript:void(window.open(${target}+encodeURIComponent(location.href)+"&titre="+encodeURIComponent(document.title),"_blank","noopener"))`;
}
