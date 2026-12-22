import { readFile } from 'node:fs/promises';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const address = 'https://catalog.example.test/skin.mof';

async function fillPlaylist(page: Page) {
  await page.route('https://media.example.test/**', route => route.fulfill({ contentType: 'audio/wav', body: Buffer.alloc(52) }));
  await page.goto('/#/');
  await page.getByLabel('Lien du média').fill('https://media.example.test/skin.wav');
  await page.getByLabel('Titre facultatif').fill('Piste');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await page.getByLabel('Nom de la playlist').fill('Habillée');
  await page.getByText('Apparence de la playlist').click();
}

const openAppearance = (page: Page) => page.locator('.playlist-appearance').evaluate(element => { (element as HTMLDetailsElement).open = true; });

const savePlaylist = async (page: Page, button = 'Enregistrer la playlist') => {
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
};

async function published(page: Page) {
  await page.getByRole('button', { name: 'Publier la playlist Habillée' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  return JSON.parse(await readFile(await (await ready).path(), 'utf8'));
}

const skinUpload = (text: string) => ({ name: 'skin.json', mimeType: 'application/json', buffer: Buffer.from(text) });

test('un skin choisi d’un clic suit la playlist publiée et habille la page du visiteur', async ({ browser, page }) => {
  await fillPlaylist(page);
  const volcano = page.getByRole('button', { name: 'Volcan', exact: true });
  await volcano.click();
  await expect(volcano).toHaveAttribute('aria-pressed', 'true');
  await savePlaylist(page);
  const data = await published(page);
  expect(data.playlist.branding).toEqual({ background: '#1c0d0a', accent: '#ff8a5c', effect: 'gradient' });

  const context = await browser.newContext({ locale: 'fr-FR', colorScheme: 'light' });
  const visitor = await context.newPage();
  await visitor.route(address, route => route.fulfill({ json: data, headers: { 'access-control-allow-origin': '*' } }));
  await visitor.goto('/#/open?' + new URLSearchParams({ src: address }));
  await expect(visitor.getByRole('heading', { name: 'Habillée' })).toBeVisible();
  await expect(visitor.locator('html')).toHaveAttribute('data-skin', 'gradient');
  await expect(visitor.locator('body')).toHaveCSS('background-color', 'rgb(28, 13, 10)');
  await expect(visitor.getByRole('note')).toHaveCount(0); // aucune image : rien à accepter
  await visitor.goto('/#/bibliotheque');
  await expect(visitor.locator('html')).toHaveAttribute('data-theme', 'system'); // le visiteur retrouve son thème
  await expect(visitor.locator('html')).not.toHaveAttribute('data-skin');
  await context.close();
});

test('une couleur de fond libre se choisit, se garde et se retire', async ({ page }) => {
  await fillPlaylist(page);
  await page.getByLabel('Couleur de fond', { exact: true }).fill('#123456');
  await page.getByText('Uni', { exact: true }).click();
  await savePlaylist(page);
  await page.reload();
  await page.locator('.playlist-open', { hasText: 'Habillée' }).click();
  await expect(page.getByLabel('Couleur de fond', { exact: true })).toHaveValue('#123456');
  await openAppearance(page);
  await expect(page.getByRole('radio', { name: 'Uni', exact: true })).toBeChecked();
  await page.getByRole('button', { name: 'Fond #d9efff' }).click();
  await expect(page.getByLabel('Couleur de fond', { exact: true })).toHaveValue('#d9efff');
  await page.getByRole('button', { name: 'Aucun', exact: true }).click();
  await savePlaylist(page, 'Mettre à jour la playlist');
  expect((await published(page)).playlist.branding).toBeUndefined();
});

test('importer un skin : modèle, erreurs claires, puis skin gardé et appliqué', async ({ page }) => {
  await fillPlaylist(page);
  await page.getByRole('button', { name: 'Importer un skin' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le modèle' }).click();
  const model = JSON.parse(await readFile(await (await ready).path(), 'utf8'));
  expect(model).toEqual({ format: 'myopenflux-skin', name: 'Mon skin', background: '#0b1026', accent: '#8fa8ff', effect: 'glow' });

  const input = page.getByLabel('Fichier de skin');
  const alert = page.locator('.skin-import').getByRole('alert');
  await input.setInputFiles(skinUpload('{ oups'));
  await expect(alert).toContainText('JSON valide');
  await input.setInputFiles(skinUpload(JSON.stringify({ ...model, accent: 'rouge' })));
  await expect(alert).toContainText('« accent »');
  await input.setInputFiles(skinUpload(' '.repeat(17 * 1024)));
  await expect(alert).toContainText('trop gros');

  await input.setInputFiles(skinUpload(JSON.stringify({ ...model, name: 'Récif', background: '#003344', css: '* { display: none }' })));
  await expect(page.getByText('Skin « Récif » ajouté et appliqué.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Récif', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await savePlaylist(page);
  expect((await published(page)).playlist.branding).toEqual({ background: '#003344', accent: '#8fa8ff' });

  await page.reload();
  await page.locator('.playlist-open', { hasText: 'Habillée' }).click();
  await expect(page.getByLabel('Nom de la playlist')).toHaveValue('Habillée');
  await openAppearance(page);
  await page.getByRole('button', { name: 'Retirer « Récif » de mes skins' }).click();
  await expect(page.getByRole('button', { name: 'Récif', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Couleur de fond', { exact: true })).toHaveValue('#003344'); // la playlist garde ses couleurs
});

// Teintes extrêmes ou moyennes : les textes de la vraie page doivent rester lisibles.
for (const branding of [
  { background: '#777777', accent: '#777777' },
  { background: '#ffff00', accent: '#ffff00', effect: 'gradient' },
  { background: '#0000ff', accent: '#000000' },
  { background: '#faf6ee', accent: '#9a3b1f', effect: 'plain' },
]) {
  test(`page partagée lisible avec ${branding.background} et ${branding.accent}`, async ({ page }) => {
    const document = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
    document.playlist.branding = branding;
    await page.route(address, route => route.fulfill({ json: document, headers: { 'access-control-allow-origin': '*' } }));
    for (const path of ['/#/open?', '/embed/#/open?']) {
      await page.goto(path + new URLSearchParams({ src: address }));
      await expect(page.getByRole('heading', { name: 'Découvertes' })).toBeVisible();
      await expect(page.locator('body')).toHaveCSS('background-color', `rgb(${[1, 3, 5].map(at => parseInt(branding.background.slice(at, at + 2), 16)).join(', ')})`);
      // Les couleurs du skin arrivent en fondu (150 ms) : on mesure la page une fois le fondu terminé, pas une teinte de passage.
      await page.evaluate(() => Promise.all(window.document.getAnimations().map(animation => animation.finished.catch(() => undefined))));
      const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect(results.violations.flatMap(({ nodes }) => nodes.map(node => node.target.join(' ') + ' ' + node.failureSummary))).toEqual([]);
    }
  });
}

test('un skin inconnu ou piégé est refusé à l’ouverture d’un fichier public', async ({ page }) => {
  const document = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  document.playlist.branding = { background: 'url(https://x.test)', effect: 'blink' };
  await page.route(address, route => route.fulfill({ json: document, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await expect(page.getByRole('alert')).toContainText('format MOF 1.0');
});

test('le skin d’une médiathèque suit le lien et la page web téléchargée', async ({ browser, page }) => {
  await fillPlaylist(page);
  await savePlaylist(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Archipel');
  await page.getByText('Apparence et description').click();
  await page.locator('.library-form').getByRole('button', { name: 'Papier', exact: true }).click();
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await page.getByLabel('Nom de la playlist').fill('Îles');
  await savePlaylist(page, 'Enregistrer une copie');
  await page.goto('/#/partager');
  await page.getByRole('button', { name: 'Partager la médiathèque Archipel' }).click();
  const sheet = page.getByRole('dialog', { name: 'Partager « Archipel »' });
  await sheet.getByRole('button', { name: 'Copier le lien' }).click();
  const link = await sheet.getByLabel('Lien de la médiathèque').inputValue();
  const ready = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Télécharger la page web' }).click();
  const html = await readFile(await (await ready).path(), 'utf8');

  const context = await browser.newContext({ locale: 'fr-FR' });
  const visitor = await context.newPage();
  await visitor.goto(link);
  await expect(visitor.getByRole('heading', { name: 'Archipel' })).toBeVisible();
  await expect(visitor.locator('html')).toHaveAttribute('data-skin', 'plain');
  await expect(visitor.locator('body')).toHaveCSS('background-color', 'rgb(250, 246, 238)');
  await visitor.route('https://page.example.test/', route => route.fulfill({ contentType: 'text/html', body: html }));
  await visitor.goto('https://page.example.test/');
  await expect(visitor.locator('html')).toHaveCSS('background-color', 'rgb(250, 246, 238)');
  const results = await new AxeBuilder({ page: visitor }).withRules(['color-contrast']).analyze();
  expect(results.violations).toEqual([]);
  await context.close();
});
