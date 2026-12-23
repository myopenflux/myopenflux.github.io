import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('présente MyOpenFlux en trois écrans à la première ouverture, puis plus jamais', async ({ page }) => {
  await page.goto('/');
  const welcome = page.getByRole('dialog', { name: 'Toutes tes sources, dans tes playlists.' });
  await expect(welcome).toBeVisible();
  await expect(welcome).toContainText('ton serveur');
  await welcome.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByRole('heading', { name: 'Partage-les, à tes couleurs.' })).toBeVisible();
  await page.getByRole('button', { name: 'Suivant' }).click();
  const last = page.getByRole('dialog', { name: 'À toi de jouer' });
  await expect(last).toContainText('Pour tes cours :');
  await expect(last.getByRole('button', { name: 'Passer' })).toHaveCount(0);
  await last.getByRole('button', { name: 'Commencer' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Explorer' })).toBeVisible();
  await expect(page.locator('.example-library')).toHaveCount(4);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Explorer' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const create = page.getByRole('link', { name: 'Créer ma playlist' });
  await expect(create).toBeInViewport({ ratio: 1 });
  await create.click();
  await expect(page.getByRole('region', { name: 'Ajouter à la playlist' })).toBeVisible();
});

test('« Passer » ferme la présentation et Paramètres permet de la revoir', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Passer' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/#/parametres');
  await page.getByRole('button', { name: 'Revoir la présentation' }).click();
  await expect(page.getByRole('dialog', { name: 'Toutes tes sources, dans tes playlists.' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('l’adresse nue ouvre Explorer, même quand la bibliothèque est remplie', async ({ page }) => {
  await page.goto('/#/exemple?id=reunion-cuisine');
  await page.getByRole('button', { name: 'Enregistrer dans ma bibliothèque' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrée dans ta bibliothèque' })).toBeDisabled();
  await page.evaluate(() => localStorage.setItem('mof-welcome-seen', '1'));
  await page.goto('about:blank');
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Explorer' })).toBeVisible();
  await expect(page.locator('.playlist-card')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Créer ma playlist' })).toBeInViewport({ ratio: 1 });
  expect(await page.locator('.browse-head').evaluate(head => head.scrollWidth - head.clientWidth)).toBeLessThanOrEqual(0);
  // Les exemples passent sous les médias, et s'effacent pendant une recherche.
  const examples = page.locator('.example-libraries[data-compact] .example-library');
  await expect(examples).toHaveCount(4);
  await page.getByRole('searchbox').fill('cuisine');
  await expect(examples).toHaveCount(0);
  await expect(page.locator('.playlist-card')).toHaveCount(1);
});

test('un lien partagé ne déclenche pas la présentation', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Sélection de démonstration' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
