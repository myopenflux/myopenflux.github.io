import { expect, test } from '@playwright/test';

const incoming = (url: string, title: string) => '/#/?' + new URLSearchParams({ ajouter: '1', lien: url, titre: title });

test('le favori préremplit le lien et attend la confirmation', async ({ page }) => {
  await page.goto(incoming('https://www.youtube.com/watch?v=abcdefghijk&t=12s', '(3) Ma vidéo - YouTube'));
  await expect(page.getByLabel('Lien du média')).toHaveValue('https://www.youtube.com/watch?v=abcdefghijk&t=12s');
  await expect(page.getByLabel('Titre facultatif')).toHaveValue('Ma vidéo');
  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByRole('button', { name: /Ma vidéo/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByLabel('Lien du média')).toHaveValue('');
  await expect(page.getByText('Ma vidéo', { exact: true }).first()).toBeAttached();
  // Un deuxième lien dans le même onglet est entendu lui aussi.
  await page.goto(incoming('https://vimeo.com/76979871', 'Autre on Vimeo'));
  await expect(page.getByLabel('Titre facultatif')).toHaveValue('Autre');
});

test('le favori signale une page sans média et refuse une adresse dangereuse', async ({ page }) => {
  await page.goto(incoming('https://example.test/article', 'Un article'));
  await expect(page.getByRole('alert')).toContainText('Aucun média reconnu');
  await page.goto(incoming('javascript:alert(1)', 'Piège'));
  await expect(page.getByRole('alert')).toContainText('HTTPS');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByLabel('Lien du média')).toHaveValue('javascript:alert(1)');
});

test('le bouton des paramètres ouvre l’app avec la page consultée', async ({ page, context }) => {
  await page.goto('/#/parametres');
  const link = page.locator('a.bookmarklet');
  const code = await link.getAttribute('href');
  expect(code).toMatch(/^javascript:/);
  // Le nom du favori est le texte du lien : le logo ne doit rien y ajouter.
  expect(await link.evaluate(node => node.textContent)).toBe('Ajouter à MyOpenFlux');
  await link.click();
  await expect(page.getByText('Fais glisser ce bouton dans ta barre de favoris.')).toBeVisible();
  await context.route('https://video.example.test/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Été & « test »</title>' }));
  await page.goto('https://video.example.test/film.mp4?a=1&b=2');
  const opened = context.waitForEvent('page');
  await page.evaluate(source => { location.href = source; }, code!);
  const app = await opened;
  await expect(app.getByLabel('Lien du média')).toHaveValue('https://video.example.test/film.mp4?a=1&b=2');
  await expect(app.getByLabel('Titre facultatif')).toHaveValue('Été & « test »');
  expect(await app.evaluate(() => window.opener)).toBeNull();
});

test('vérifie les liens à la demande et laisse choisir ce qui est retiré', async ({ page }) => {
  const calls: string[] = [];
  const answer: Record<string, number> = { aaaaaaaaaaa: 200, bbbbbbbbbbb: 404, ccccccccccc: 401, ddddddddddd: 429 };
  await page.route(/youtube\.com\/oembed|vimeo\.com\/api/, route => {
    const target = new URL(route.request().url()).searchParams.get('url')!;
    calls.push(target);
    const status = target.includes('vimeo') ? 200 : answer[target.slice(-11)];
    return route.fulfill({ status, json: {}, headers: { 'Access-Control-Allow-Origin': '*' } });
  });
  await page.goto('/#/');
  await page.getByLabel('Lien du média').fill('https://media.example.test/son.mp3');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByRole('button', { name: 'Vérifier les liens', exact: true })).toHaveCount(0);
  const links = [...Object.keys(answer).map(id => ['https://www.youtube.com/watch?v=' + id, 'Vidéo ' + id[0]]), ['https://vimeo.com/123', 'Vimeo ok']];
  for (const [url, title] of links) {
    await page.getByLabel('Lien du média').fill(url);
    await page.getByLabel('Titre facultatif').fill(title);
    await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  }
  expect(calls).toEqual([]);
  await page.getByRole('button', { name: 'Vérifier les liens', exact: true }).click();
  await expect(page.getByText('2 liens à revoir · 2 valides · 2 non vérifiés')).toBeVisible();
  expect(calls).toHaveLength(5);
  const list = page.getByRole('list', { name: 'Liens à revoir' });
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').first()).toContainText('Introuvable ou supprimée');
  await expect(list.getByRole('listitem').last()).toContainText('Privée ou lecture intégrée refusée');
  await list.getByRole('button', { name: 'Retirer Vidéo b de la liste' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Vidéo b', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Vidéo c', { exact: true }).first()).toBeVisible();
});
