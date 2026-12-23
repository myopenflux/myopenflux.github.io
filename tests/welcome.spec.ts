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
  await expect(page.getByRole('region', { name: 'Ajouter à la playlist' })).toBeVisible();

  await page.goto('/#/explorer');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Explorer' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('navigation', { name: 'Pour commencer' }).getByRole('link')).toHaveCount(3);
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

test('« Essayer un exemple » ouvre la médiathèque IA', async ({ page }) => {
  await page.goto('/');
  for (let step = 0; step < 2; step++) await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Essayer un exemple' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'L’IA dans tous ses états' })).toBeVisible();
});

test('un lien partagé ne déclenche pas la présentation', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Sélection de démonstration' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
