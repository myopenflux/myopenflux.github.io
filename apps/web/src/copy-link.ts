function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

/**
 * Copie un lien sous deux formes : son nom cliquable (e-mail, documents) et l'adresse seule (messageries, barre d'adresse).
 * L'application où l'on colle choisit celle qu'elle sait afficher.
 * Le lien peut être encore en préparation : Safari n'autorise la copie que si elle est demandée pendant le clic.
 */
export async function copyNamedLink(link: string | Promise<string>, name: string) {
  const ready = Promise.resolve(link);
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
    const blob = (type: string, write: (value: string) => string) => ready.then(value => new Blob([write(value)], { type }));
    try {
      await navigator.clipboard.write([new ClipboardItem({
        'text/html': blob('text/html', value => `<a href="${escapeHtml(value)}">${escapeHtml(name)}</a>`),
        'text/plain': blob('text/plain', value => value),
      })]);
      return;
    } catch { /* copie riche refusée : l'adresse seule suffit */ }
  }
  await navigator.clipboard.writeText(await ready);
}
