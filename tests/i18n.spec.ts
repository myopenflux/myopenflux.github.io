import { expect, test } from '@playwright/test';

test.describe('appareil en anglais', () => {
  test.use({ locale: 'en-US' });

  test('affiche l’interface en anglais selon la langue de l’appareil', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link', { name: 'Explore' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'My library' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'Create' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Getting started' }).getByRole('link', { name: /Organize/ })).toBeVisible();
  });

  test('une langue non gérée retombe sur l’anglais', async ({ browser }) => {
    const context = await browser.newContext({ locale: 'de-DE', baseURL: 'http://127.0.0.1:4173' });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await context.close();
  });
});

test.describe('appareil en français', () => {
  test('le choix manuel de la langue s’applique sans recharger et reste enregistré', async ({ page }) => {
    await page.goto('/#/parametres');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
    await page.getByRole('group', { name: 'Langue' }).getByText('English').click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Explore' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.getByRole('group', { name: 'Language' }).getByText('Automatic').click();
    await expect(page.getByRole('heading', { name: 'Paramètres' })).toBeVisible();
  });

  test('changer de langue garde la file de lecture et traduit les messages d’erreur', async ({ page }) => {
    await page.route('https://media.example.test/**', route => route.abort());
    await page.goto('/#/');
    await page.getByLabel('Lien du média').fill('https://media.example.test/demo.mp4');
    await page.getByRole('button', { name: 'Ajouter à la file' }).click();
    await expect(page.locator('video')).toHaveAttribute('src', 'https://media.example.test/demo.mp4');
    await page.getByLabel('Lien du média').fill('http://media.example.test/demo.mp4');
    await page.getByRole('button', { name: 'Ajouter à la file' }).click();
    await expect(page.getByRole('alert')).toContainText('URL HTTPS');

    // On narrow screens, Settings sits in the "Plus" menu of the bottom dock.
    if (!(await page.getByRole('link', { name: 'Paramètres' }).first().isVisible())) {
      await page.getByText('Plus', { exact: true }).click();
    }
    await page.getByRole('link', { name: 'Paramètres' }).first().click();
    await page.getByRole('group', { name: 'Langue' }).getByText('English').click();
    await page.getByRole('link', { name: 'Create' }).first().click();
    await expect(page.locator('video')).toHaveAttribute('src', 'https://media.example.test/demo.mp4');
    await page.getByLabel('Media link').fill('http://media.example.test/demo.mp4');
    await page.getByRole('button', { name: 'Add to queue' }).click();
    await expect(page.getByRole('alert')).toContainText('HTTPS URL');
  });
});
