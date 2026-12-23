import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const libraries = [
  ['ia', 'L’IA dans tous ses états', 'AI in all its forms', 33],
  ['reunion', 'La Réunion, l’île en sons et en images', 'Réunion Island in sound and pictures', 31],
  ['ocean', 'Océan : comprendre et protéger', 'Ocean: understand and protect', 28],
  ['anglais', 'L’anglais au travail', 'English at work', 27],
] as const;

// Aucune de ces pages ne doit parler à un autre site : tout appel est bloqué et noté.
async function watchThirdParties(page: Page) {
  const calls: string[] = [];
  await page.route(url => url.protocol.startsWith('http') && url.hostname !== '127.0.0.1', route => {
    calls.push(route.request().url());
    return route.abort();
  });
  return calls;
}

const loaded = (page: Page, selector = '.example-art') => expect.poll(() => page.locator(selector)
  .evaluateAll(images => images.length > 0 && images.every(image => (image as HTMLImageElement).naturalWidth > 0))).toBe(true);

const skin = (page: Page, name: string) => page.evaluate(token => document.documentElement.style.getPropertyValue(token), name);

test('un nouvel espace montre les quatre médiathèques illustrées, IA en premier', async ({ page }) => {
  await page.goto('/#/explorer');
  const cards = page.getByRole('region', { name: 'Découvrir avec une médiathèque d’exemple' }).getByRole('listitem');
  await expect(cards).toHaveCount(4);
  for (const [index, [, name, , count]] of libraries.entries()) {
    await expect(cards.nth(index)).toContainText(name);
    await expect(cards.nth(index)).toContainText(`4 playlists · ${count} médias`);
  }
  await loaded(page);
  await expect(page.getByText(/Bitcoin/)).toHaveCount(0);
});

test('aucune requête vers un autre site avant l’accord du visiteur', async ({ page }) => {
  const calls = await watchThirdParties(page);
  await page.goto('/#/explorer');
  await page.getByRole('link', { name: /L’IA dans tous ses états/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'L’IA dans tous ses états' })).toBeVisible();
  await loaded(page);
  await page.getByRole('link', { name: /L’IA fait son show/ }).click();
  await expect(page.locator('.queue li')).toHaveCount(10);
  const consent = page.getByRole('note').filter({ hasText: 'Afficher les aperçus des vidéos' });
  await expect(consent).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(calls).toEqual([]);

  await consent.getByRole('button', { name: 'Activer les aperçus' }).click();
  await expect.poll(() => calls.some(url => url.startsWith('https://i.ytimg.com/'))).toBe(true);
});

test('chaque médiathèque et chaque playlist s’ouvre avec son habillage', async ({ page }) => {
  await watchThirdParties(page);
  for (const [id, name] of libraries) {
    await page.goto('/#/exemple-mediatheque?id=' + id);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    const links = page.getByRole('list', { name: 'Playlists de la médiathèque' }).getByRole('link');
    await expect(links).toHaveCount(4);
    for (const href of await links.evaluateAll(all => all.map(link => link.getAttribute('href')!))) {
      await page.goto('/' + href);
      await expect(page.locator('.queue li').first()).toBeVisible();
      await expect(page.getByRole('link', { name: 'Médiathèque : ' + name })).toBeVisible();
      expect(await skin(page, '--mof-background')).toMatch(/^#/);
    }
  }
});

test('radios et podcasts ont un visuel par type, et un média direct se lit', async ({ page }) => {
  await page.route(url => url.protocol.startsWith('http') && url.hostname !== '127.0.0.1', route =>
    route.fulfill({ path: 'apps/web/public/examples/signal.wav', contentType: 'audio/wav' }));
  await page.goto('/#/exemple?id=anglais-podcasts');
  await expect(page.locator('.queue .thumb[data-look="podcast"]')).toHaveCount(6);
  expect(await skin(page, '--mof-background')).toBe('#2a1f4d');
  await page.locator('.queue-play').first().click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible();
  await page.goto('/#/exemple?id=reunion-radios');
  await expect(page.locator('.queue .thumb[data-look="radio"]')).toHaveCount(7);
});

test('la copie d’une médiathèque garde textes, couleurs et illustrations après rechargement', async ({ page }) => {
  await page.goto('/#/exemple-mediatheque?id=ocean');
  await page.getByRole('button', { name: 'Copier dans ma bibliothèque' }).click();
  await page.getByRole('link', { name: /Ouvrir « Océan : comprendre et protéger/ }).click();
  await page.reload();
  await expect(page.getByText(/Admirer, comprendre, agir/)).toBeVisible();
  for (const name of ['L’océan en images', 'Ce qui le menace', 'Ils agissent', 'Pour les enfants']) {
    await expect(page.locator('.playlist-card').filter({ hasText: name }).first()).toBeVisible();
  }
  await loaded(page, '.playlist-card .cover-grid[data-custom] img');
  // Les mêmes octets et les mêmes couleurs que l'exemple, lus dans le stockage du navigateur.
  const stored = await page.evaluate(async () => {
    for (const { name } of await indexedDB.databases()) {
      const db = await new Promise<IDBDatabase>(resolve => { const open = indexedDB.open(name!); open.onsuccess = () => resolve(open.result); });
      if (!db.objectStoreNames.contains('playlists')) { db.close(); continue; }
      const read = (store: string) => new Promise<{ name: string; description?: string; branding?: unknown; cover?: { size?: number; bytes?: ArrayBuffer; type: string } }[]>(resolve => {
        const request = db.transaction(store).objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result);
      });
      const rows = [...await read('libraries'), ...await read('playlists')];
      db.close();
      // Sans stockage de fichiers (WebKit éphémère), l'app range les octets bruts : voir blob-storage.ts.
      return rows.filter(row => row.cover).map(row => ({ size: row.cover!.bytes?.byteLength ?? row.cover!.size, type: row.cover!.type, branding: row.branding }));
    }
  });
  expect(stored).toHaveLength(5);
  const originals = await page.evaluate(ids => Promise.all(ids.map(async id => (await (await fetch(`./examples/covers/${id}.webp`)).arrayBuffer()).byteLength)),
    ['ocean', 'ocean-images', 'ocean-menaces', 'ocean-agir', 'ocean-enfants']);
  expect(stored!.map(row => row.size).sort()).toEqual(originals.sort());
  expect(stored!.every(row => row.type === 'image/webp')).toBe(true);
  expect(stored!.map(row => row.branding)).toContainEqual({ background: '#04263b', accent: '#4fd1e8', effect: 'gradient' });
});

test('une playlist seule s’enregistre avec son illustration', async ({ page }) => {
  await page.goto('/#/exemple?id=reunion-cuisine');
  await page.getByRole('button', { name: 'Enregistrer dans ma bibliothèque' }).click();
  await expect(page.getByRole('button', { name: 'Enregistrée dans ta bibliothèque' })).toBeDisabled();
  await page.goto('/#/exemple-mediatheque?id=reunion');
  await page.getByRole('button', { name: 'Enregistrer Maloya et séga' }).click();
  await expect(page.getByText('Enregistrée dans ta bibliothèque')).toBeVisible();
  await page.goto('/#/explorer');
  await page.reload();
  await expect(page.locator('.playlist-card').filter({ hasText: 'Cuisine et histoires créoles' })).toBeVisible();
  await expect(page.locator('.playlist-card .cover-grid[data-custom]')).toHaveCount(2);
});

test('une adresse d’exemple inconnue montre la liste des exemples', async ({ page }) => {
  for (const hash of ['#/exemple?id=bitcoin', '#/exemple-mediatheque?id=inconnue']) {
    await page.goto('/' + hash);
    await expect(page.getByRole('heading', { level: 1, name: 'Découvrir avec une médiathèque d’exemple' })).toBeVisible();
    await expect(page.locator('.example-library')).toHaveCount(4);
  }
});

test('Playlists suivies propose une adresse et les médiathèques d’exemple', async ({ page }) => {
  await page.goto('/#/bibliotheque');
  const section = page.getByRole('region', { name: 'Playlists suivies' });
  await section.getByRole('button', { name: 'Ajouter une playlist' }).click();
  await section.getByLabel('Adresse d’une playlist publique').fill('http://exemple.test/p.mof');
  await section.getByRole('button', { name: 'Ouvrir' }).click();
  await expect(section.getByRole('alert')).toContainText('HTTPS');
  await expect(section.getByRole('listitem')).toHaveCount(4);
  await section.getByRole('button', { name: 'Enregistrer L’anglais au travail' }).click();
  await expect(section.getByRole('status')).toHaveText('Enregistrée');
});

test('hors ligne, les médiathèques et leurs illustrations restent affichées', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le service worker est bloqué dans les autres moteurs de test.');
  await page.goto('/#/explorer');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.example-library')).toHaveCount(4);
  await loaded(page);
  for (const [id, name] of libraries) {
    await page.goto('/#/exemple-mediatheque?id=' + id);
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
    await expect(page.locator('.example-art')).toHaveCount(5);
    await loaded(page);
  }
  await page.getByRole('button', { name: 'Copier dans ma bibliothèque' }).click();
  await expect(page.getByRole('link', { name: /Ouvrir « L’anglais au travail/ })).toBeVisible();
});

test('au clavier, on va d’Explorer à la lecture d’une playlist', async ({ page, browserName, isMobile }) => {
  test.skip(isMobile || browserName === 'webkit', 'Safari ne place pas les liens dans l’ordre de tabulation par défaut.');
  await page.goto('/#/explorer');
  await page.locator('.example-library').first().focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('.example-library').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: libraries[1][1] })).toBeVisible();
  await page.getByRole('button', { name: 'Copier dans ma bibliothèque' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: /^Maloya et séga/ })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.queue li')).toHaveCount(8);
});

for (const locale of ['fr-FR', 'en-US']) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`exemples accessibles et sans débordement à 375 px (${locale}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ locale, colorScheme, viewport: { width: 375, height: 812 }, serviceWorkers: 'block',
        storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'mof-welcome-seen', value: '1' }] }] } });
      const page = await context.newPage();
      await watchThirdParties(page);
      for (const [route, title] of [
        ['#/explorer', locale === 'fr-FR' ? 'Découvrir avec une médiathèque d’exemple' : 'Get started with an example library'],
        ['#/exemple-mediatheque?id=ia', libraries[0][locale === 'fr-FR' ? 1 : 2]],
        ['#/exemple?id=anglais-radios', locale === 'fr-FR' ? 'Radios anglophones en direct' : 'Live radio in English'],
        ['#/exemple?id=reunion-nature', locale === 'fr-FR' ? 'Volcan, lagon et sentiers' : 'Volcano, lagoon and trails'],
      ]) {
        await page.goto('/' + route);
        await expect(page.getByRole('heading', { name: title })).toBeVisible();
        await loaded(page);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), route).toBeLessThanOrEqual(375);
        const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(results.violations.map(({ id, nodes }) => ({ route, id, targets: nodes.map(node => node.target.join(' ')) }))).toEqual([]);
      }
      await context.close();
    });
  }
}
