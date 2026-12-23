import { expect, test, type Page } from '@playwright/test';

const headers = { 'Access-Control-Allow-Origin': '*' };
const station = 'https://www.radio-browser.info/history/f760fce4-6d26-4203-9eb6-cf25e8799716';

async function open(page: Page, clipboard?: string | null) {
  await page.addInitScript(text => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      readText: () => text === null ? Promise.reject(new DOMException('refus', 'NotAllowedError')) : Promise.resolve(text),
      writeText: () => Promise.resolve(),
    } });
  }, clipboard as string);
  await page.goto('/#/');
}

async function mockStation(page: Page, address = 'https://radio.example.test/live') {
  const calls: string[] = [];
  await page.route('https://all.api.radio-browser.info/**', route => {
    calls.push(route.request().url());
    return route.fulfill({ headers, json: [{ name: ' Radio\n test ', url: address, url_resolved: address }] });
  });
  return calls;
}

test('« Coller » ajoute une radio depuis l’adresse de sa page', async ({ page }) => {
  const calls = await mockStation(page);
  await open(page, station);
  expect(calls).toEqual([]);
  await page.getByRole('button', { name: 'Coller', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Radio test/ }).first()).toBeVisible();
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://radio.example.test/live');
  await expect(page.getByLabel('Lien du média')).toHaveValue('');
  expect(calls).toHaveLength(1);
});

test('un lien saisi ou reçu du favori n’interroge le site qu’au clic', async ({ page }) => {
  const calls = await mockStation(page);
  await open(page, '');
  await page.goto('/#/?' + new URLSearchParams({ ajouter: '1', lien: station, titre: 'RadioBrowser' }));
  await expect(page.getByText('Page Radio Browser')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByLabel('Titre facultatif')).toHaveCount(0);
  expect(calls).toEqual([]);
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByText('Ajouté : Radio test')).toBeVisible();
});

test('une radio sans adresse sécurisée est refusée avec une explication', async ({ page }) => {
  await mockStation(page, 'http://radio.example.test/live');
  await open(page, station);
  await page.getByRole('button', { name: 'Coller', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('https');
  await expect(page.locator('audio')).toHaveCount(0);
});

test('la page d’un podcast Podverse laisse choisir plusieurs épisodes', async ({ page }) => {
  await page.route('https://api.podverse.fm/api/v1/**', route => route.fulfill({ headers, json: route.request().url().includes('/podcast/')
    ? { title: 'Mon podcast' }
    : [Array.from({ length: 14 }, (_, index) => ({ title: 'Épisode ' + (index + 1), mediaUrl: `http://audio.example.test/${index + 1}.mp3`, mediaType: 'audio/mpeg', pubDate: '2026-12-20T08:00:00.000Z' })), 14] }));
  await open(page, 'https://podverse.fm/podcast/jMzhgfjtI');
  await page.getByRole('button', { name: 'Coller', exact: true }).click();
  const list = page.getByRole('group', { name: 'Mon podcast' });
  await expect(list.getByRole('checkbox')).toHaveCount(10);
  const add = page.getByRole('button', { name: 'Ajouter à la file' });
  await expect(add).toBeDisabled();
  await list.getByRole('checkbox', { name: /^Épisode 1 ?20/ }).check();
  await list.getByRole('checkbox', { name: /^Épisode 3 ?20/ }).check();
  await add.click();
  await expect(page.getByText('2 épisodes ajoutés')).toBeVisible();
  await expect(list).toHaveCount(0);
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://audio.example.test/1.mp3');
  await expect(page.getByRole('button', { name: /^Épisode 3 / }).first()).toBeVisible();
});

test('un lien d’épisode Apple Podcasts ajoute le bon épisode', async ({ page }) => {
  await page.route('https://itunes.apple.com/lookup?**', route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('id')).toBe('123');
    expect(query.get('country')).toBe('fr');
    return route.fulfill({ headers, json: { results: [{ wrapperType: 'track', kind: 'podcast', collectionName: 'Mon podcast' },
      ...[1, 2, 3].map(id => ({ wrapperType: 'podcastEpisode', trackId: id, trackName: 'Titre ' + id, episodeUrl: `https://audio.example.test/${id}.mp3`, episodeContentType: 'audio' }))] } });
  });
  await open(page, 'https://podcasts.apple.com/fr/podcast/mon-podcast/id123?i=2');
  await page.getByRole('button', { name: 'Coller', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://audio.example.test/2.mp3');
});

test('« Coller » ignore un texte qui n’est pas un lien et explique un refus', async ({ page }) => {
  await open(page, 'mot-de-passe secret');
  await page.getByRole('button', { name: 'Coller', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Aucun lien dans le presse-papiers');
  await expect(page.getByLabel('Lien du média')).toHaveValue('');
  await expect(page.getByText('mot-de-passe')).toHaveCount(0);
});

test('« Coller » refusé par le navigateur renvoie au champ', async ({ page }) => {
  await open(page, null);
  await page.getByRole('button', { name: 'Coller', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('n’a pas donné accès');
  await expect(page.getByLabel('Lien du média')).toBeFocused();
});

test('« Où chercher ? » ouvre les sites avec le nom tapé', async ({ page }) => {
  await open(page, '');
  const sites = page.getByRole('navigation', { name: 'Où chercher ?' });
  await expect(sites.getByRole('link')).toHaveCount(4);
  await page.getByLabel('Lien du média').fill('été & jazz');
  await expect(sites.getByRole('link', { name: 'YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/results?search_query=%C3%A9t%C3%A9%20%26%20jazz');
  await expect(sites.getByRole('link', { name: 'Podverse' })).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(page.getByLabel('Titre facultatif')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByRole('alert')).toContainText('Choisis un site');
  // Une adresse, même privée, ne part jamais vers un site de recherche.
  await page.getByLabel('Lien du média').fill('https://media.example.test/prive.mp3?cle=1');
  await expect(sites.getByRole('link', { name: 'YouTube' })).toHaveAttribute('href', 'https://www.youtube.com/');
});
