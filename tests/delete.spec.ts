import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Suppression depuis « Ma bibliothèque » et Explorer, là où l'on voit ses playlists.
async function createPlaylist(page: Page, name: string, library?: string) {
  await page.goto('/#/studio');
  if (library) await page.getByRole('button', { name: new RegExp('^' + library + ' \\d') }).click();
  await page.getByRole('button', { name: 'Importer une playlist' }).waitFor();
  await page.getByLabel('Fichier de playlist').setInputFiles({
    name: name + '.m3u', mimeType: 'audio/x-mpegurl',
    buffer: Buffer.from(`#EXTM3U\n#EXTINF:1,Son ${name}\nhttps://media.example.test/${encodeURIComponent(name)}.wav\n`),
  });
  const preview = page.getByRole('dialog', { name: 'Aperçu de la playlist' });
  await preview.getByLabel('Nom de la playlist importée').fill(name);
  await preview.getByRole('button', { name: 'Enregistrer la playlist importée' }).click();
  await expect(preview).toHaveCount(0);
}

async function fill(page: Page) {
  await page.route('https://media.example.test/**', route => route.abort());
  await page.goto('/#/studio');
  await page.getByRole('button', { name: 'Nouvelle médiathèque', exact: true }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Veille');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await createPlaylist(page, 'Matin', 'Veille');
  await createPlaylist(page, 'Soir', 'Veille');
  await page.goto('/#/bibliotheque');
}

async function remove(page: Page, name: string, item: string) {
  await page.getByLabel('Actions : ' + name, { exact: true }).click();
  await page.getByRole('button', { name: item, exact: true }).click();
  return page.getByRole('dialog', { name: `Supprimer « ${name} » ?` });
}

test('supprime une médiathèque en gardant ses playlists par défaut', async ({ page }) => {
  await fill(page);
  await expect(page.getByLabel('Actions : Général')).toHaveCount(0);
  let dialog = await remove(page, 'Veille', 'Supprimer la médiathèque Veille');
  await dialog.getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByRole('button', { name: 'Veille 2 playlists' })).toBeVisible();

  dialog = await remove(page, 'Veille', 'Supprimer la médiathèque Veille');
  await expect(dialog.getByRole('radio', { name: 'Les garder' })).toBeChecked();
  await expect(dialog.getByText('2 playlists seront rangées dans « Général ».')).toBeVisible();
  await dialog.getByRole('button', { name: 'Supprimer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque supprimée.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Veille/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Général 2 playlists' }).click();
  await page.getByRole('link', { name: /^Matin/ }).click();
  await expect(page.getByLabel('Nom de la playlist')).toHaveValue('Matin'); // le contenu suit
});

test('supprime une médiathèque avec ses playlists, les médias restent dans Explorer', async ({ page }) => {
  await fill(page);
  const dialog = await remove(page, 'Veille', 'Supprimer la médiathèque Veille');
  await dialog.getByText('Les supprimer aussi').click();
  await expect(dialog.getByText('2 playlists seront supprimées. Leurs médias restent dans Explorer.')).toBeVisible();
  for (const colorScheme of ['light', 'dark'] as const) {
    // Sans animation : sinon le contraste serait mesuré au milieu du changement de couleurs.
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    expect((await new AxeBuilder({ page }).include('.delete-sheet').withTags(['wcag2a', 'wcag2aa']).analyze()).violations).toEqual([]);
  }
  await dialog.getByRole('button', { name: 'Tout supprimer' }).click();
  await expect(page.getByRole('button', { name: 'Général 0 playlists' })).toBeVisible();
  await page.goto('/#/explorer');
  await expect(page.getByRole('button', { name: /^Son Matin/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Matin/ })).toHaveCount(0);
});

test('supprime une playlist ouverte sans perdre la file, depuis la bibliothèque puis Explorer', async ({ page }) => {
  await fill(page);
  await page.getByRole('button', { name: 'Veille 2 playlists' }).click();
  await page.getByRole('link', { name: /^Matin/ }).click();
  await expect(page.getByRole('button', { name: 'Mettre à jour la playlist' })).toBeEnabled();
  await page.goto('/#/bibliotheque');
  await page.getByRole('button', { name: 'Veille 2 playlists' }).click();
  let dialog = await remove(page, 'Matin', 'Supprimer la playlist Matin');
  await dialog.getByRole('button', { name: 'Supprimer la playlist' }).click();
  await expect(page.getByRole('button', { name: 'Veille 1 playlist', exact: true })).toBeVisible();
  // La file ouverte s'enregistre à nouveau, comme une nouvelle playlist.
  await page.goto('/#/studio');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.goto('/#/explorer');
  dialog = await remove(page, 'Soir', 'Supprimer la playlist Soir');
  await dialog.getByRole('button', { name: 'Supprimer la playlist' }).click();
  await expect(page.getByRole('link', { name: /^Soir/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: /^Matin/ })).toBeVisible();
});
