import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

// Recette d'accessibilité automatisée : règles WCAG 2.1 A et AA détectables par axe-core.
// Elle ne remplace pas un test manuel au lecteur d'écran ni au clavier.
const routes = ['#/', '#/studio', '#/partager', '#/bibliotheque', '#/parametres'];

for (const route of routes) {
  test(`aucune violation WCAG A/AA détectable sur ${route}`, async ({ page }) => {
    await page.goto('/' + route);
    await page.waitForLoadState('networkidle');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target.join(' ')) }))).toEqual([]);
  });
}

const languages = [
  { locale: 'fr-FR', link: 'Lien du média', add: 'Ajouter à la file', organize: 'Organiser' },
  { locale: 'en-US', link: 'Media link', add: 'Add to queue', organize: 'Organize' },
];

for (const { locale, link, add, organize } of languages) {
  test(`aucune violation WCAG A/AA détectable avec une file remplie et le Studio ouvert (${locale})`, async ({ browser }) => {
    const context = await browser.newContext({ locale });
    const page = await context.newPage();
    await page.route('https://media.example.test/**', route => route.fulfill({ status: 200, contentType: 'audio/wav', body: Buffer.alloc(52) }));
    await page.goto('/#/');
    for (const name of ['one', 'two']) {
      await page.getByLabel(link).fill(`https://media.example.test/${name}.wav`);
      await page.getByRole('button', { name: add }).click();
    }
    await page.getByRole('button', { name: organize }).click();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target.join(' ')) }))).toEqual([]);
    await context.close();
  });
}

test('aucune violation WCAG A/AA détectable avec les filtres d’Explorer ouverts', async ({ page }) => {
  await page.route('https://media.example.test/**', route => route.fulfill({ status: 200, contentType: 'audio/wav', body: Buffer.alloc(52) }));
  await page.goto('/#/');
  await page.getByLabel('Lien du média').fill('https://media.example.test/one.wav');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await page.goto('/#/explorer');
  await page.locator('.filters-panel summary').click();
  await page.locator('.filters-popover').getByText('Audio', { exact: true }).click();
  const results = await new AxeBuilder({ page }).include('section.browse').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(results.violations.map(({ id, nodes }) => ({ id, targets: nodes.map(node => node.target.join(' ')) }))).toEqual([]);
});
