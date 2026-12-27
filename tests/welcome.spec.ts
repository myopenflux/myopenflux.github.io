import { expect, test } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

test('présente MyOpenFlux en une intro à la première ouverture, puis plus jamais', async ({ page }) => {
  await page.goto('/');
  const welcome = page.getByRole('dialog');
  await expect(welcome).toHaveAccessibleName('Tout ce que tu veux regarder, écouter, apprendre.');
  await expect(welcome).toContainText('à partager d’un simple lien');
  // Elle avance seule : la fin de la barre de temps passe à la scène suivante, et l'ensemble reste court.
  const bar = page.locator('.film-segments i');
  let total = 0;
  for (const name of ['Mes vidéos, podcasts et audios', 'Mon cours', 'Mon projet', 'Ma médiathèque perso', 'À toi de jouer']) {
    total += await bar.evaluate(item => {
      const [animation] = item.getAnimations();
      const { duration } = animation.effect!.getComputedTiming();
      animation.finish();
      return Number(duration);
    });
    await expect(welcome).toContainText(name);
  }
  expect(total).toBeLessThanOrEqual(25_000);
  await expect(welcome).toHaveAccessibleName('À toi de jouer');
  await expect(welcome.getByRole('listitem')).toHaveCount(4);
  await expect(welcome.getByRole('button', { name: 'Passer' })).toHaveCount(0);
  await welcome.getByRole('button', { name: 'Commencer' }).click();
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
  await expect(page.getByRole('dialog', { name: 'Tout ce que tu veux regarder, écouter, apprendre.' })).toBeVisible();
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
  // La question sur les aperçus, posée une seule fois, prend la moitié d'un petit écran : on y répond d'abord.
  await page.getByRole('button', { name: 'Pas maintenant' }).click();
  // Les exemples restent au-dessus des médias, et s'effacent pendant une recherche.
  const examples = page.locator('.example-libraries[data-compact] .example-library');
  await expect(examples).toHaveCount(4);
  const [row, own] = await Promise.all([page.locator('.example-libraries').boundingBox(), page.locator('.playlist-card').boundingBox()]);
  expect(row!.y + row!.height).toBeLessThanOrEqual(own!.y);
  await expect(page.locator('.playlist-card')).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('searchbox').fill('cuisine');
  await expect(examples).toHaveCount(0);
  await expect(page.locator('.playlist-card')).toHaveCount(1);
});

test('les exemples se masquent, restent masqués et reviennent depuis Paramètres', async ({ page }) => {
  await page.goto('/#/exemple?id=reunion-cuisine');
  await page.getByRole('button', { name: 'Enregistrer dans ma bibliothèque' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrée dans ta bibliothèque' })).toBeDisabled();
  await page.evaluate(() => localStorage.setItem('mof-welcome-seen', '1'));
  await page.goto('/#/explorer');
  const examples = page.locator('.example-library');
  const hide = page.getByRole('button', { name: 'Masquer les exemples' });
  await hide.click();
  await expect(examples).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Exemples masqués' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Rétablir' })).toBeFocused();
  await page.getByRole('button', { name: 'Rétablir' }).click();
  await expect(examples).toHaveCount(4);
  await hide.click();
  await page.reload();
  await expect(page.locator('.playlist-card')).toHaveCount(1);
  await expect(examples).toHaveCount(0);

  await page.goto('/#/parametres');
  await page.getByLabel('Montrer les médiathèques d’exemple dans Explorer').check();
  await page.goto('/#/explorer');
  await expect(examples).toHaveCount(4);
});

test('une bibliothèque vide montre les exemples même s’ils ont été masqués', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mof-welcome-seen', '1');
    localStorage.setItem('myopenflux-settings', '{"showExamples":false}');
  });
  await page.goto('/#/explorer');
  await expect(page.locator('.example-library')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Masquer les exemples' })).toHaveCount(0);
});

test('un lien partagé ne déclenche pas la présentation', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Sélection de démonstration' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
