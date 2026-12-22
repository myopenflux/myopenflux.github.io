import { expect, test } from '@playwright/test';

test('charge un média natif et refuse une URL non HTTPS', async ({ page }) => {
  await page.route('https://media.example.test/**', route => route.abort());
  await page.goto('/#/');
  const url = page.getByLabel('Lien du média');
  const submit = page.getByRole('button', { name: 'Ajouter à la file' });
  await url.fill('http://media.example.test/demo.mp4');
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('URL HTTPS');
  await url.fill('https://media.example.test/demo.mp4');
  await submit.click();
  await expect(page.locator('video')).toHaveAttribute('src', 'https://media.example.test/demo.mp4');
  await url.fill('https://media.example.test/demo.mp3');
  await page.getByRole('group', { name: 'Type de lien direct' }).getByText('Audio', { exact: true }).click();
  await submit.click();
  await page.getByRole('button', { name: 'demo Audio direct', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/demo.mp3');
});

test('expose Embed et recharge le shell principal hors connexion', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le service worker hors ligne ne se teste qu’avec Chromium dans Playwright.');
  await page.goto('/embed/');
  await expect(page.getByRole('heading', { name: 'MyOpenFlux Embed' })).toBeVisible();
  await page.goto('/#/');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ajouter des médias' })).toBeVisible();
});
