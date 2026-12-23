import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { expect, test, type Locator, type Page } from '@playwright/test';

function silentWav(seconds = 1) {
  const size = 8_000 * seconds;
  const buffer = Buffer.alloc(44 + size);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(buffer.length - 8, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8_000, 24);
  buffer.writeUInt32LE(8_000, 28);
  buffer.writeUInt16LE(1, 32);
  buffer.writeUInt16LE(8, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(size, 40);
  buffer.fill(128, 44);
  return buffer;
}

async function setup(page: Page, restricted = false) {
  await page.route('https://media.example.test/**', route =>
    route.fulfill({ contentType: 'audio/wav', body: silentWav() }),
  );
  // Speaks the message protocol of the YouTube IFrame API from inside the frame.
  await page.route('https://www.youtube-nocookie.com/embed/**', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta charset="UTF-8"><title>YouTube test</title>
      <button id="finish" type="button">Fin de la vidéo YouTube de test</button>
      <script>
        const origin = new URLSearchParams(location.search).get('origin');
        let id;
        let attempts = 0;
        const send = (event, info) => parent.postMessage(JSON.stringify({ event, info, id, channel: 'widget' }), origin);
        window.addEventListener('message', ({ data }) => {
          const message = JSON.parse(data);
          if (message.event === 'listening') {
            if (id !== undefined) return;
            id = message.id;
            send('initialDelivery', { playerState: -1 });
            send('onReady');
          } else if (message.func === 'playVideo') {
            if (${restricted}) send('onError', 150);
            else if (++attempts === 1) send('onAutoplayBlocked');
            else send('onStateChange', 1);
          } else if (message.func === 'pauseVideo') send('onStateChange', 2);
        });
        document.querySelector('#finish').onclick = () => send('onStateChange', 0);
      </script>`,
  }));
  await page.goto('/#/');
}

// Choix visibles (pastilles) : un clic sur l'option du groupe nommé.
async function choose(scope: Page | Locator, group: string, option: string) {
  // On clique sur la pastille visible, comme un utilisateur : Playwright attend alors que la page soit stable.
  const chips = scope.getByRole('group', { name: group, exact: true });
  const radio = chips.getByRole('radio', { name: option, exact: true });
  await chips.locator('label').filter({ has: chips.page().getByRole('radio', { name: option, exact: true }) }).click();
  await expect(radio).toBeChecked();
}

async function add(page: Page, url: string, title: string, kind = 'audio') {
  await page.getByLabel('Lien du média').fill(url);
  await page.getByLabel('Titre facultatif').fill(title);
  if (await page.getByRole('group', { name: 'Type de lien direct' }).isVisible()) await choose(page, 'Type de lien direct', kind === 'audio' ? 'Audio' : 'Vidéo');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
}

// On narrow screens, Settings sits in the "Plus" menu of the bottom dock.
async function setAutoNext(page: Page, on: boolean) {
  const button = page.getByRole('button', { name: 'Enchaîner automatiquement', exact: true });
  if ((await button.getAttribute('aria-pressed')) !== String(on)) await button.click();
  await expect(button).toHaveAttribute('aria-pressed', String(on));
}

// Sur téléphone, « Favori » et « Retirer » d'une ligne de la file sont dans son menu « ⋯ ».
async function rowAction(page: Page, title: string, button: string, menuItem: string) {
  const direct = page.getByRole('button', { name: button, exact: true });
  const menu = page.locator('.queue .item-menu').filter({ has: page.getByLabel('Actions : ' + title, { exact: true }) });
  await expect(menu).toBeVisible();
  if (await direct.isVisible()) return direct.click();
  await menu.locator('summary').click();
  await menu.getByRole('button', { name: menuItem, exact: true }).click();
}
const addFavorite = (page: Page, title: string) => rowAction(page, title, 'Favori : ' + title, 'Ajouter aux favoris');
const removeFromQueue = (page: Page, title: string) => rowAction(page, title, `Retirer ${title} de la file`, 'Retirer de la file');
// L'étoile n'est affichée que sur grand écran ; son état reste lisible dans le document.
const favoriteStar = (page: Page, title: string) => page.locator(`button[aria-label="Favori : ${title}"]`);

// Pendant la création, les listes du bas sont masquées : on referme le parcours quand un test en a besoin.
async function closeStudio(page: Page) {
  const back = page.getByRole('button', { name: 'Revenir à la lecture', exact: true });
  await page.getByRole('button', { name: /^(Revenir à la lecture|Sauvegarder ou restaurer|Publier la playlist .*)$/ }).first().waitFor();
  if (await back.isVisible()) await back.click();
}

async function openPlaylistAppearance(page: Page) {
  if (!(await page.getByRole('group', { name: 'Couleur de la playlist' }).isVisible())) await page.getByText('Apparence de la playlist').click();
}

async function openSettings(page: Page) {
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  const direct = nav.getByRole('link', { name: 'Paramètres', exact: true }).first();
  if (await direct.isVisible()) return direct.click();
  await nav.getByText('Plus', { exact: true }).click();
  await nav.locator('.dock-menu').getByRole('link', { name: 'Paramètres', exact: true }).click();
}

// Les filtres d'Explorer sont dans un panneau : on l'ouvre avant d'y toucher.
async function openFilters(explorer: Locator) {
  const filters = explorer.locator('details.filters-panel');
  if (!(await filters.evaluate(panel => (panel as HTMLDetailsElement).open))) await filters.locator('summary').click();
}

// Ouvre le menu « ⋯ » d'un média puis renvoie son action « Regarder plus tard ».
async function laterButton(page: Page, title: string) {
  await page.getByLabel('Actions : ' + title, { exact: true }).first().click();
  return page.getByRole('button', { name: 'Regarder plus tard : ' + title, exact: true });
}

async function rowMenu(page: Page, name: string, item: string) {
  await page.getByRole('button', { name: `Plus d’actions pour ${name}` }).click();
  return page.getByRole('menuitem', { name: item });
}

test('enchaîne audio → YouTube → audio après reprise manuelle', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/first.wav', 'Premier audio');
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo de test');
  await add(page, 'https://media.example.test/last.wav', 'Deuxième audio');
  await expect(page.locator('iframe')).toHaveCount(0);

  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('La lecture automatique n’a pas démarré');
  await expect(page.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/abcdefghijk/);
  await expect(page.locator('audio')).toHaveCount(0);

  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.frameLocator('iframe').getByRole('button', { name: 'Fin de la vidéo YouTube de test' }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/last.wav');
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('Fin de la file.');
});

test('lit une web radio HLS (.m3u8) avec hls.js quand le navigateur ne la lit pas seul', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Chrome ne lit pas le HLS seul ; Safari le lit nativement et Firefox/WebKit Linux varient selon MSE.');
  const requested: string[] = [];
  await page.route('https://radio.example.test/**', async route => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!;
    requested.push(name);
    const body = await readFile(new URL('./fixtures/hls/' + name, import.meta.url));
    await route.fulfill({
      body, headers: { 'access-control-allow-origin': '*' },
      contentType: name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
    });
  });
  await setup(page);
  await add(page, 'https://radio.example.test/radio.m3u8', 'Ma radio');
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect.poll(() => requested).toContain('seg0.seg');
  await expect.poll(() => page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.readyState >= 2 || audio.currentTime > 0)).toBe(true);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('propose la source et le média suivant si YouTube refuse le lecteur intégré', async ({ page }) => {
  await setup(page, true);
  await add(page, 'https://www.youtube.com/watch?v=abcdefghijk', 'Vidéo restreinte');
  await add(page, 'https://media.example.test/next.wav', 'Audio de secours');
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('désactivé la lecture intégrée');
  await expect(page.getByRole('link', { name: 'Ouvrir à la source' })).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abcdefghijk');
  await setAutoNext(page, false);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/next.wav');
  await expect(page.getByRole('status')).toHaveText('Média terminé.');
});

test('refuse une URL YouTube qui ne désigne pas une vidéo', async ({ page }) => {
  await setup(page);
  await add(page, 'https://www.youtube.com/playlist?list=demo', 'Playlist');
  await expect(page.getByRole('alert')).toContainText('vidéo YouTube individuelle');
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('lit un fichier audio local puis enchaîne avec le lecteur YouTube', async ({ page }) => {
  await setup(page);
  const chooserPromise = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choisir un fichier' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'piste-locale.wav', mimeType: 'audio/wav', buffer: silentWav() });
  await expect(page.getByRole('button', { name: 'piste-locale.wav Fichier local' })).toBeVisible();
  await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo de test');

  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('La lecture automatique n’a pas démarré');
  await expect(page.locator('audio')).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(1);

  await page.getByRole('button', { name: 'Précédent', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('refuse un fichier non multimédia et permet de refaire une sélection', async ({ page }) => {
  await page.goto('/#/');
  const input = page.getByLabel('Fichier audio ou vidéo');
  await input.setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') });
  await expect(page.getByRole('alert')).toContainText('Choisis un fichier audio ou vidéo');
  await input.setInputFiles({ name: 'piste.wav', mimeType: '', buffer: silentWav() });
  await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('rouvre hors ligne une playlist nommée avec les fichiers locaux et leur ordre', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le service worker hors ligne ne se teste qu’avec Chromium dans Playwright.');
  await setup(page);
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'piste.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo suivante');
  await setAutoNext(page, false);
  await page.getByLabel('Nom de la playlist').fill('Ma playlist');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Ma playlist 2 médias' }).click();
  await expect(page.getByRole('button', { name: 'Enchaîner automatiquement' })).toHaveAttribute('aria-pressed', 'false');
  const items = page.getByRole('list', { name: '' }).filter({ has: page.getByRole('button', { name: 'piste.wav Fichier local' }) });
  await expect(items.getByRole('listitem').nth(0)).toContainText('piste.wav');
  await expect(items.getByRole('listitem').nth(1)).toContainText('Vidéo suivante');
  await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Média terminé.');
});

test('met à jour, copie et supprime des playlists indépendantes', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/first.wav', 'Premier audio');
  await add(page, 'https://media.example.test/second.wav', 'Deuxième audio');
  const name = page.getByLabel('Nom de la playlist');
  await name.fill('Originale');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Originale 2 médias' })).toBeVisible();
  await removeFromQueue(page, 'Premier audio');
  await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
  await expect(page.getByRole('button', { name: 'Originale 1 média' })).toBeVisible();

  await name.fill('Copie');
  await page.getByRole('button', { name: 'Enregistrer une copie' }).click();
  await expect(page.getByRole('button', { name: 'Copie 1 média' })).toBeVisible();
  await (await rowMenu(page, 'Originale', 'Supprimer la playlist Originale')).click();
  await page.getByRole('dialog', { name: 'Supprimer « Originale » ?' }).getByRole('button', { name: 'Supprimer la playlist' }).click();
  await expect(page.getByText('Playlist supprimée.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Originale 1 média' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copie 1 média' })).toBeVisible();
});

async function mockVimeo(page: Page, mode: 'play' | 'restricted' | 'blocked' = 'play') {
  await page.route('https://player.vimeo.com/video/**', route => route.fulfill({
    contentType: 'text/html',
    body: `<!doctype html><meta charset="UTF-8"><title>Vimeo test</title>
      <button id="finish" type="button">Fin de la vidéo de test</button>
      <script>
        const origin = new URL(document.referrer).origin;
        const send = (payload) => parent.postMessage(payload, origin);
        let attempts = 0;
        window.addEventListener('message', ({ data }) => {
          const method = data.method;
          if (!method) return;
          if (method === 'play') {
            attempts++;
            if ("${mode}" === "restricted" || ("${mode}" === "blocked" && attempts === 1)) {
              send({ event: 'error', data: {
                method, name: "${mode}" === "restricted" ? 'PrivacyError' : 'NotAllowedError',
                message: 'Test fixture'
              }});
              return;
            }
            send({ event: 'playing', data: {} });
          }
          if (method === 'pause') send({ event: 'pause', data: {} });
          send({ method, value: null });
        });
        document.querySelector('#finish').onclick = () => send({ event: 'ended', data: {} });
        send({ event: 'ready' });
      </script>`,
  }));
}

test('enchaîne YouTube → Vimeo → YouTube avec un seul lecteur actif', async ({ page }) => {
  await setup(page);
  await mockVimeo(page);
  await add(page, 'https://youtu.be/abcdefghijk', 'YouTube avant');
  await add(page, 'https://vimeo.com/76979871/examplehash', 'Vimeo au milieu');
  await add(page, 'https://youtu.be/ZYXWVUTSRQP', 'YouTube après');

  const play = page.getByRole('button', { name: 'Lire', exact: true });
  await play.click();
  await expect(page.getByRole('status')).toContainText('La lecture automatique n’a pas démarré');
  await play.click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.frameLocator('iframe').getByRole('button', { name: 'Fin de la vidéo YouTube de test' }).click();

  const vimeo = page.locator('iframe[title^="Lecteur Vimeo"]');
  await expect(vimeo).toHaveAttribute('src', 'https://player.vimeo.com/video/76979871?h=examplehash&dnt=1');
  await expect(page.locator('iframe')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.frameLocator('iframe[title^="Lecteur Vimeo"]').getByRole('button', { name: 'Fin de la vidéo de test' }).click();
  await expect(page.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/ZYXWVUTSRQP/);
  await expect(vimeo).toHaveCount(0);
});

test('propose la source quand le SDK Vimeo annonce une restriction', async ({ page }) => {
  await setup(page);
  await mockVimeo(page, 'restricted');
  await add(page, 'https://player.vimeo.com/video/76979871?h=examplehash', 'Vimeo restreint');
  await add(page, 'https://media.example.test/next.wav', 'Audio de secours');
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Vimeo limite l’accès');
  await expect(page.getByRole('link', { name: 'Ouvrir à la source' })).toHaveAttribute('href', 'https://vimeo.com/76979871/examplehash');
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/next.wav');
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('reprend la vidéo Vimeo après un démarrage automatique bloqué', async ({ page }) => {
  await setup(page);
  await mockVimeo(page, 'blocked');
  await add(page, 'https://vimeo.com/76979871', 'Vimeo public');
  const play = page.getByRole('button', { name: 'Lire', exact: true });
  await play.click();
  await expect(page.getByRole('status')).toContainText('La lecture automatique n’a pas démarré');
  await play.click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
});

test('ajoute une vidéo TikTok, enchaîne vers un audio et garde le lien source si elle est indisponible', async ({ page }) => {
  const videoId = '6718335390845095173';
  const missingId = '6718335390845095174';
  const source = `https://www.tiktok.com/@scout2015/video/${videoId}`;
  await setup(page);
  await page.route('https://www.tiktok.com/player/v1/**', async route => {
    const unavailable = new URL(route.request().url()).pathname.endsWith(missingId);
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: `
      <!doctype html><button id="end">Terminer la vidéo</button>
      <script>
        const emit = (type, value) => parent.postMessage({ type, value, 'x-tiktok-player': true }, '*');
        // Refuse la lecture avec le son, puis la reprise muette tentée par l'app ; le clic suivant réussit.
        let refusals = 2;
        const fail = code => {
          emit('onError', 1);
          emit('onPlayerError', { errorCode: code });
        };
        addEventListener('message', ({ data }) => {
          if (data['x-tiktok-player'] !== true) return;
          if (data.type === 'play') {
            if (refusals-- > 0) fail(3002);
            else emit('onStateChange', 1);
          }
          if (data.type === 'pause') emit('onStateChange', 2);
        });
        document.querySelector('#end').onclick = () => emit('onStateChange', 0);
        // Like the real player, the message channel only opens when the page is loaded with autoplay.
        if (${unavailable}) fail(1001);
        else if (new URLSearchParams(location.search).get('autoplay') === '1') emit('onPlayerReady');
      </script>
    ` });
  });
  await add(page, 'https://vm.tiktok.com/short/', '');
  await expect(page.getByRole('alert')).toContainText('copie l’adresse complète de la vidéo');
  await add(page, source + '?is_from_webapp=1', 'La vidéo TikTok');
  await add(page, 'https://media.example.test/apres-tiktok.wav', 'Audio suivant');
  const frame = page.locator('iframe.tiktok-player');
  await expect(frame).toHaveAttribute('src', `https://www.tiktok.com/player/v1/${videoId}?autoplay=0&loop=0`);
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('La lecture automatique n’a pas démarré.');
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await frame.contentFrame().getByRole('button', { name: 'Terminer la vidéo' }).click();
  await expect(frame).toHaveCount(0);
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/apres-tiktok.wav');

  const missing = `https://www.tiktok.com/@scout2015/video/${missingId}`;
  await add(page, missing, 'Vidéo indisponible');
  await page.getByRole('button', { name: 'Vidéo indisponible TikTok', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Cette vidéo est privée ou a été retirée.');
  await expect(page.getByRole('link', { name: 'Ouvrir à la source' })).toHaveAttribute('href', missing);

  await page.getByLabel('Nom de la playlist').fill('TikTok et audio');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la playlist TikTok et audio' }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const data = JSON.parse(await readFile(await (await downloaded).path(), 'utf8'));
  expect(data.media[0].source).toEqual({ provider: 'tiktok', url: source });
});

for (const soundRefused of [false, true]) {
  test(`lance une vidéo TikTok en un clic et un seul chargement${soundRefused ? ', sans le son si le navigateur le refuse' : ''}`, async ({ page }) => {
    await setup(page);
    const loads: string[] = [];
    await page.route('https://www.tiktok.com/player/v1/**', async route => {
      loads.push(new URL(route.request().url()).search);
      // Comme le vrai lecteur : muet au départ en lecture automatique, puis arrêté si le son exige un clic dans le cadre.
      await route.fulfill({ contentType: 'text/html; charset=utf-8', body: `
        <!doctype html><p id="log"></p>
        <script>
          const emit = (type, value) => parent.postMessage({ type, value, 'x-tiktok-player': true }, '*');
          let muted = true;
          addEventListener('message', ({ data }) => {
            if (data['x-tiktok-player'] !== true) return;
            document.querySelector('#log').textContent += data.type + ' ';
            if (data.type === 'mute') muted = true;
            if (data.type === 'unMute') { muted = false; if (${soundRefused}) emit('onStateChange', 2); }
            if (data.type === 'play') emit('onStateChange', muted || !${soundRefused} ? 1 : 2);
            if (data.type === 'pause') emit('onStateChange', 2);
          });
          if (new URLSearchParams(location.search).get('autoplay') === '1') {
            emit('onPlayerReady');
            emit('onStateChange', 1);
            // Le vrai lecteur se recoupe le son après la première demande.
            setTimeout(() => { muted = true; emit('onMute', true); }, 300);
          }
        </script>
      ` });
    });
    await add(page, 'https://media.example.test/avant-tiktok.wav', 'Audio avant');
    await add(page, 'https://www.tiktok.com/@scout2015/video/6718335390845095173', 'Vidéo directe');
    await page.getByRole('button', { name: 'Vidéo directe TikTok', exact: true }).click();
    const log = page.locator('iframe.tiktok-player').contentFrame().locator('#log');
    await expect(log).toContainText(soundRefused ? 'mute play' : /unMute.*unMute/);
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    expect(loads).toEqual(['?autoplay=1&loop=0']);
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Lire', exact: true })).toBeVisible();
  });
}

test('publie l’identité visuelle d’une playlist et la refuse si une adresse n’est pas sûre', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/marque.wav', 'Piste de marque');
  await page.getByLabel('Nom de la playlist').fill('Ma marque');
  await openPlaylistAppearance(page);
  await page.getByLabel('Adresse du logo').fill('http://brand.example.test/logo.png');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('HTTPS');
  await page.getByLabel('Adresse du logo').fill('https://brand.example.test/logo.png?token=secret');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('paramètre d’accès sensible');

  await page.getByLabel('Couleur d’accent').fill('#336699');
  await page.getByLabel('Adresse du logo').fill('https://brand.example.test/logo.png');
  await page.getByLabel('Adresse de l’image de fond').fill('https://brand.example.test/fond.png');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.reload();
  await page.locator('.playlist-open', { hasText: 'Ma marque' }).click();
  await expect(page.getByLabel('Adresse du logo')).toHaveValue('https://brand.example.test/logo.png');

  await page.getByRole('button', { name: 'Publier la playlist Ma marque' }).click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const data = JSON.parse(await readFile(await (await downloaded).path(), 'utf8'));
  expect(data.playlist.branding).toEqual({
    accent: '#336699', logoUrl: 'https://brand.example.test/logo.png', backgroundUrl: 'https://brand.example.test/fond.png',
  });
});

test('publie l’identité visuelle d’une médiathèque et l’affiche chez le destinataire', async ({ browser, page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Studio Marée');
  await page.getByText('Apparence et description').click();
  const form = page.locator('.library-form');
  await form.getByLabel('Couleur d’accent').fill('#a02040');
  await form.getByLabel('Adresse du logo').fill('https://brand.example.test/maree.png');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await add(page, 'https://media.example.test/maree.wav', 'Piste marée');
  await page.getByLabel('Nom de la playlist').fill('Marée haute');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.getByRole('button', { name: 'Publier la médiathèque', exact: true }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const data = JSON.parse(await readFile(await (await ready).path(), 'utf8'));
  expect(data.library.branding).toEqual({ accent: '#a02040', logoUrl: 'https://brand.example.test/maree.png' });

  const recipient = await browser.newPage();
  const address = 'https://catalog.example.test/maree.mof';
  await recipient.route(address, route => route.fulfill({ json: data, headers: { 'access-control-allow-origin': '*' } }));
  await recipient.goto('/#/mediatheque?' + new URLSearchParams({ src: address }));
  await expect(recipient.getByRole('heading', { name: 'Studio Marée' })).toBeVisible();
  await expect(recipient.getByRole('note')).toContainText('personnalisé cette page');
  expect(await recipient.evaluate(() => document.documentElement.style.getPropertyValue('--mof-accent'))).toBe('#a02040');
  await recipient.close();
});

test('affiche l’identité visuelle d’une playlist publique : couleur tout de suite, images après accord', async ({ page }) => {
  const address = 'https://catalog.example.test/marque.mof';
  const document = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  document.playlist.branding = {
    accent: '#336699', logoUrl: 'https://brand.example.test/logo.png', backgroundUrl: 'https://brand.example.test/fond.png',
  };
  await page.route(address, route => route.fulfill({ json: document, headers: { 'access-control-allow-origin': '*' } }));
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const requested: string[] = [];
  await page.route('https://brand.example.test/**', route => {
    requested.push(route.request().url());
    return route.fulfill({ contentType: 'image/png', body: pixel });
  });
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await expect(page.getByRole('heading', { name: 'Découvertes' })).toBeVisible();
  await expect(page.getByRole('note')).toContainText('personnalisé cette page');
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--mof-accent'))).toBe('#336699');
  expect(requested).toEqual([]);
  await page.getByRole('button', { name: 'Afficher le logo et le fond' }).click();
  await expect(page.getByRole('img', { name: 'Logo de l’auteur' })).toBeVisible();
  await expect.poll(() => requested.length).toBe(2);
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('une identité visuelle mal formée est refusée à l’ouverture d’un fichier public', async ({ page }) => {
  const address = 'https://catalog.example.test/marque-invalide.mof';
  const document = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  document.playlist.branding = { accent: 'rouge', logoUrl: 'http://brand.example.test/logo.png' };
  await page.route(address, route => route.fulfill({ json: document, headers: { 'access-control-allow-origin': '*' } }));
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await expect(page.getByRole('alert')).toContainText('format MOF 1.0');
});

test('exporte une playlist privée puis la restaure et rattache un fichier sur un autre navigateur', async ({ browser, page }) => {
  await setup(page);
  await page.locator('input[aria-label="Fichier audio ou vidéo"]').setInputFiles({
    name: 'piste.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo suivante');
  await page.getByLabel('Nom de la playlist').fill('Voyage');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  const downloaded = page.waitForEvent('download');
  await (await rowMenu(page, 'Voyage', 'Exporter la playlist Voyage')).click();
  const download = await downloaded;
  expect(download.suggestedFilename()).toBe('Voyage.mof');
  const bytes = await readFile(await download.path());
  const doc = JSON.parse(bytes.toString('utf-8'));
  expect(doc.kind).toBe('personal-backup');
  expect(doc.media[0].source).toEqual({ provider: 'local', displayName: 'piste.wav', fileRef: 'file-m1' });

  const other = await browser.newContext();
  try {
    const destination = await other.newPage();
    await setup(destination);
    let providerRequests = 0;
    destination.on('request', request => {
      if (/youtube\.com|youtube-nocookie\.com/.test(request.url())) providerRequests += 1;
    });
    await destination.getByLabel('Fichier de playlist').setInputFiles({
      name: 'Voyage.mof', mimeType: 'application/json', buffer: bytes,
    });
    await destination.getByRole('button', { name: 'Voyage 2 médias' }).click();
    await expect(destination.getByRole('status')).toContainText('Rattache le fichier local');
    await expect(destination.getByRole('button', { name: 'Vidéo suivante YouTube' })).toBeVisible();
    expect(providerRequests).toBe(0);
    const picker = destination.waitForEvent('filechooser');
    await destination.getByRole('button', { name: 'Rattacher le fichier', exact: true }).click();
    await (await picker).setFiles({ name: 'fichier-renomme.wav', mimeType: 'audio/wav', buffer: silentWav() });
    await expect(destination.locator('audio')).toHaveAttribute('src', /^blob:/);
    await destination.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
    await expect(destination.getByText('Playlist enregistrée.')).toBeVisible();
    await destination.reload();
    await destination.getByRole('button', { name: 'Voyage 2 médias' }).click();
    await expect(destination.locator('audio')).toHaveAttribute('src', /^blob:/);
  } finally {
    await other.close();
  }
});

test('importe le format playlist MOF de référence en conservant les répétitions', async ({ page }) => {
  await setup(page);
  const buffer = await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url));
  await page.getByLabel('Fichier de playlist').setInputFiles({
    name: 'playlist.mof', mimeType: 'application/json', buffer,
  });
  await page.getByRole('button', { name: 'Découvertes 3 médias' }).click();
  await expect(page.getByRole('button', { name: 'Découverte vidéo — référence fictive Vidéo directe', exact: true })).toHaveCount(2);
});

test('prévisualise et importe une M3U8 sans perdre l’ordre ni les répétitions', async ({ page }) => {
  await setup(page);
  const chooser = page.getByLabel('Fichier de playlist');
  await chooser.setInputFiles({
    name: 'stream.m3u8', mimeType: 'application/vnd.apple.mpegurl',
    buffer: Buffer.from('#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\nhttps://media.example.test/part.ts'),
  });
  await expect(page.getByRole('alert')).toContainText('flux HLS');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Archives audio');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByRole('button', { name: 'Archives audio 0 playlist', exact: false })).toBeVisible();
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://media.example.test/')) requests.push(request.url());
  });
  await chooser.setInputFiles({
    name: 'Mon import.m3u8', mimeType: 'application/vnd.apple.mpegurl',
    buffer: Buffer.from('\uFEFF#EXTM3U\r\n#PLAYLIST:Journal audio\r\n#EXTINF:-1,Récit, partie 1\r\nhttps://media.example.test/recit.wav\r\n#EXTINF:-1,Ignoré\r\nC:\\Audio\\prive.wav\r\n#EXTINF:-1,Reprise\r\nhttps://media.example.test/recit.wav\r\n'),
  });
  const dialog = page.getByRole('dialog', { name: 'Aperçu de la playlist' });
  await expect(dialog.getByLabel('Nom de la playlist importée')).toHaveValue('Journal audio');
  await expect(dialog.getByRole('list', { name: 'Médias à importer' }).getByRole('listitem'))
    .toHaveText(['Récit, partie 1', 'Reprise']);
  await dialog.getByText('1 entrée ignorée', { exact: true }).click();
  await expect(dialog.getByText('Lignes concernées · 6')).toBeVisible();
  expect(requests).toEqual([]);
  await dialog.getByLabel('Nom de la playlist importée').fill('Journal importé');
  await choose(dialog, 'Médiathèque de destination', 'Archives audio');
  await dialog.getByRole('button', { name: 'Enregistrer la playlist importée' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Journal importé 2 médias' })).toBeVisible();
  await page.getByRole('button', { name: 'Journal importé 2 médias' }).click();
  const queue = page.getByRole('region', { name: 'File de lecture' });
  await expect(queue.getByRole('button', { name: 'Récit, partie 1 Audio direct', exact: true })).toBeVisible();
  await expect(queue.getByRole('button', { name: 'Reprise Audio direct', exact: true })).toBeVisible();
});

test('importe un flux RSS de podcast sans requête réseau et refuse un XML hostile', async ({ page }) => {
  await setup(page);
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().startsWith('https://media.example.test/')) requests.push(request.url());
  });
  const chooser = page.getByLabel('Fichier de playlist');
  await chooser.setInputFiles({
    name: 'hostile.xml', mimeType: 'application/xml',
    buffer: Buffer.from('<?xml version="1.0"?><!DOCTYPE rss [<!ENTITY x SYSTEM "file:///etc/passwd">]><rss><channel><title>&x;</title></channel></rss>'),
  });
  await expect(page.getByRole('alert')).toContainText('déclaration XML non autorisée');
  await chooser.setInputFiles({
    name: 'podcast.rss', mimeType: 'application/rss+xml',
    buffer: Buffer.from('<?xml version="1.0"?><rss version="2.0"><channel><title>Le Podcast</title>'
      + '<item><title>Épisode 1</title><enclosure url="https://media.example.test/ep1.mp3" type="audio/mpeg" length="1"/></item>'
      + '<item><title>Sans média</title></item>'
      + '<item><title>HTTP refusé</title><enclosure url="http://media.example.test/ep2.mp3" type="audio/mpeg"/></item>'
      + '<item><title>Épisode vidéo</title><enclosure url="https://media.example.test/ep3.mp4" type="video/mp4"/></item>'
      + '</channel></rss>'),
  });
  const dialog = page.getByRole('dialog', { name: 'Aperçu de la playlist' });
  await expect(dialog.getByLabel('Nom de la playlist importée')).toHaveValue('Le Podcast');
  await expect(dialog.getByRole('list', { name: 'Médias à importer' }).getByRole('listitem'))
    .toHaveText(['Épisode 1', 'Épisode vidéo']);
  await dialog.getByText('2 entrées ignorées', { exact: true }).click();
  await expect(dialog.getByText('Lignes concernées · 2, 3')).toBeVisible();
  expect(requests).toEqual([]);
  await dialog.getByRole('button', { name: 'Enregistrer la playlist importée' }).click();
  await expect(page.getByRole('button', { name: 'Le Podcast 2 médias' })).toBeVisible();
});

test('lit une vidéo PeerTube sur place après un clic, sans contacter l’instance avant', async ({ page }) => {
  await setup(page);
  const outbound: string[] = [];
  page.on('request', request => {
    if (/framatube\.org|example-tube\.test/.test(request.url())) outbound.push(request.url());
  });
  await page.route('https://framatube.org/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><p>Lecteur PeerTube de test</p>' }));
  const id = '9c9de5e8-0a1e-484a-b099-e80766180a6d';
  await add(page, `https://framatube.org/videos/watch/${id}?start=10s`, 'Vidéo libre');
  await expect(page.getByRole('link', { name: 'Ouvrir sur PeerTube', exact: true })).toHaveAttribute('href', `https://framatube.org/w/${id}`);
  await add(page, `https://example-tube.test/w/${id}`, 'Autre site');
  await expect(page.getByRole('button', { name: 'Autre site Audio direct', exact: true })).toBeVisible();
  await expect(page.locator('iframe, video, audio')).toHaveCount(0);
  expect(outbound).toEqual([]);
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  const frame = page.locator('iframe[title="Lecteur PeerTube — Vidéo libre"]');
  await expect(frame).toHaveAttribute('src', `https://framatube.org/videos/embed/${id}?autoplay=1&p2p=0`);
  await expect(frame.contentFrame().getByText('Lecteur PeerTube de test')).toBeVisible();
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(frame).toHaveCount(0);
});

test('répète le média en cours quand la répétition est activée', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/loop.wav', 'Boucle');
  await page.getByRole('button', { name: 'Répétition désactivée' }).click();
  await page.getByRole('button', { name: 'Répéter la file' }).click();
  await expect(page.getByRole('button', { name: 'Répéter ce média' })).toBeVisible();
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.locator('audio')).toHaveCount(1);
  await page.locator('audio').evaluate(audio => { audio.dataset.firstPass = 'yes'; });
  await expect.poll(() => page.locator('audio').evaluate(audio => audio.dataset.firstPass ?? 'replaced'), { timeout: 15_000 }).toBe('replaced');
  await expect(page.getByText('Média terminé.', { exact: true })).toHaveCount(0);
});

test('mélange la file sans toucher au média en cours', async ({ page }) => {
  await page.addInitScript(() => { Math.random = () => 0; });
  await setup(page);
  for (const name of ['A', 'B', 'C', 'D']) await add(page, `https://media.example.test/${name}.wav`, name);
  const queue = page.getByRole('region', { name: 'File de lecture' });
  const order = () => queue.getByRole('listitem').evaluateAll(
    items => items.map(item => item.querySelector(':scope > button strong')?.textContent ?? ''));
  await expect.poll(order).toEqual(['A', 'B', 'C', 'D']);
  await page.getByRole('button', { name: 'Mélanger la file' }).click();
  await expect.poll(order).toEqual(['A', 'C', 'D', 'B']);
  await expect(queue.getByRole('button', { name: /^A /, exact: false }).first()).toHaveAttribute('aria-current', 'true');
});

test('propose d’activer les aperçus YouTube et Vimeo, puis les affiche', async ({ page }) => {
  await setup(page);
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo avec aperçu');
  await page.getByLabel('Nom de la playlist').fill('Aperçus');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  const prompt = page.getByRole('note').filter({ hasText: 'Afficher les aperçus des vidéos' });
  await expect(prompt).toBeVisible();
  const requested: string[] = [];
  await page.route('https://i.ytimg.com/**', route => {
    requested.push(route.request().url());
    return route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  });
  expect(requested).toEqual([]);
  await prompt.getByRole('button', { name: 'Activer les aperçus' }).click();
  await expect(prompt).toHaveCount(0);
  await expect.poll(() => requested.length).toBeGreaterThan(0);
  await page.reload();
  await expect(prompt).toHaveCount(0);
});

test('ne repropose pas les aperçus après « Pas maintenant »', async ({ page }) => {
  await setup(page);
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo sans aperçu');
  await page.getByLabel('Nom de la playlist').fill('Sans aperçu');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  await page.getByRole('button', { name: 'Pas maintenant' }).click();
  await expect(page.getByRole('note').filter({ hasText: 'Afficher les aperçus des vidéos' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('note').filter({ hasText: 'Afficher les aperçus des vidéos' })).toHaveCount(0);
});

const slowPlayer = 'Le lecteur met du temps à répondre…';
const deadPlayer = 'Impossible de lire ce média ici. Vérifie le lien ou passe au média suivant.';

test('un lecteur prêt après plus de 12 secondes reprend la lecture sans message d’erreur', async ({ page }) => {
  await page.clock.install();
  await setup(page);
  let loads = 0;
  // Le lecteur se charge, mais ne répond qu'une fois réveillé.
  await page.route('https://www.youtube-nocookie.com/embed/**', route => {
    loads += 1;
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><title>YouTube lent</title><script>
      window.addEventListener('message', ({ data, source, origin }) => {
        const message = JSON.parse(data);
        const send = (event, info) => source.postMessage(JSON.stringify({ event, info, id: message.id, channel: 'widget' }), origin);
        if (message.event === 'listening' && window.awake) send('onReady');
        else if (message.func === 'playVideo') send('onStateChange', 1);
      });
    </script>` });
  });
  await add(page, 'https://www.youtube.com/watch?v=abcdefghijk', 'Vidéo lente');
  await expect(page.getByText('Chargement du lecteur…')).toBeVisible();
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('script')).toHaveCount(1);
  await page.clock.runFor(12_500);
  await expect(page.getByText(slowPlayer)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Réessayer', exact: true }).first()).toBeEnabled();
  await expect(page.getByText(deadPlayer)).toHaveCount(0);

  await frame.locator('html').evaluate(() => { (window as unknown as { awake: boolean }).awake = true; });
  await page.clock.runFor(1_000);
  await expect(page.getByText(slowPlayer)).toHaveCount(0);
  await page.getByRole('button', { name: 'Lire', exact: true }).first().click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible();
  await page.clock.runFor(30_000);
  await expect(page.getByText(deadPlayer)).toHaveCount(0);
  expect(loads).toBe(1);
});

for (const [source, url, address] of [
  ['YouTube', 'https://www.youtube.com/watch?v=abcdefghijk', 'https://www.youtube-nocookie.com/embed/**'],
  ['Vimeo', 'https://vimeo.com/76979871', 'https://player.vimeo.com/video/**'],
  ['TikTok', 'https://www.tiktok.com/@demo/video/7300000000000000000', 'https://www.tiktok.com/player/v1/**'],
]) {
  test(`un lecteur ${source} muet est annoncé lent, puis en erreur après 30 secondes`, async ({ page }) => {
    await page.clock.install();
    await setup(page);
    let loads = 0;
    // TikTok est prêt dès que sa page est chargée : la sienne ne répond donc jamais.
    await page.route(address, route => {
      loads += 1;
      return source === 'TikTok' ? undefined : route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Muet</title>' });
    });
    await add(page, url, 'Vidéo muette');
    await expect.poll(() => loads).toBe(1);
    await page.clock.runFor(12_500);
    await expect(page.getByText(slowPlayer)).toBeVisible();
    // Réessayer relance un lecteur neuf, avec un délai entier.
    await page.getByRole('button', { name: 'Réessayer', exact: true }).first().click();
    await expect.poll(() => loads).toBe(2);
    await expect(page.getByText(slowPlayer)).toHaveCount(0);
    await page.clock.runFor(29_000);
    await expect(page.getByText(slowPlayer)).toBeVisible();
    await page.clock.runFor(1_500);
    await expect(page.getByText(deadPlayer)).toBeVisible();
  });
}

test('met la lecture en pause à l’échéance du minuteur d’arrêt', async ({ page }) => {
  await page.clock.install();
  await setup(page);
  await add(page, 'https://media.example.test/long.wav', 'Longue piste');
  await page.getByRole('button', { name: 'Minuteur d’arrêt', exact: true }).click();
  await page.getByRole('button', { name: '15 min', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Minuteur d’arrêt : 15 min' })).toBeFocused();
  await expect(page.getByText(/La lecture se mettra en pause à/)).toBeVisible();
  await page.clock.fastForward('15:01');
  await expect(page.getByText('Minuteur terminé : la lecture est en pause.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Minuteur d’arrêt', exact: true })).toBeVisible();
});

test('importe un flux RSS par lien et explique un blocage CORS', async ({ page }) => {
  await setup(page);
  const feed = '<?xml version="1.0"?><rss version="2.0"><channel><title>Podcast en ligne</title>'
    + '<item><title>Épisode A</title><enclosure url="https://media.example.test/a.mp3" type="audio/mpeg"/></item>'
    + '<item><title>Épisode B</title><enclosure url="https://media.example.test/b.mp3" type="audio/mpeg"/></item></channel></rss>';
  await page.route('https://feeds.example.test/ok.xml', route => route.fulfill({
    contentType: 'application/rss+xml', headers: { 'access-control-allow-origin': '*' }, body: feed,
  }));
  await page.route('https://feeds.example.test/blocked.xml', route => route.abort('failed'));
  await page.getByText('Flux RSS', { exact: true }).click();
  const field = page.getByLabel('Flux RSS ou Atom (lien)');
  await field.fill('http://feeds.example.test/ok.xml');
  await page.getByRole('button', { name: 'Importer le flux' }).click();
  await expect(page.getByRole('alert')).toContainText('URL HTTPS');
  await field.fill('https://feeds.example.test/blocked.xml');
  await page.getByRole('button', { name: 'Importer le flux' }).click();
  await expect(page.getByRole('alert')).toContainText('CORS');
  await field.fill('https://feeds.example.test/ok.xml');
  await page.getByRole('button', { name: 'Importer le flux' }).click();
  const dialog = page.getByRole('dialog', { name: 'Aperçu de la playlist' });
  await expect(dialog.getByLabel('Nom de la playlist importée')).toHaveValue('Podcast en ligne');
  await expect(dialog.getByRole('list', { name: 'Médias à importer' }).getByRole('listitem')).toHaveText(['Épisode A', 'Épisode B']);
});

test('met en pause l’onglet qui lisait quand un autre onglet démarre', async ({ page, context }) => {
  await setup(page);
  await page.route('https://media.example.test/one.wav', route => route.fulfill({ contentType: 'audio/wav', body: silentWav(30) }));
  await add(page, 'https://media.example.test/one.wav', 'Premier onglet');
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  const other = await context.newPage();
  await other.route('https://media.example.test/**', route => route.fulfill({ contentType: 'audio/wav', body: silentWav(30) }));
  await other.goto('/#/');
  await add(other, 'https://media.example.test/two.wav', 'Second onglet');
  await other.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(other.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect(page.getByText('un autre onglet MyOpenFlux a démarré une lecture')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Lire', exact: true })).toBeVisible();
});

test('ouvre une vidéo Dailymotion à la source sans contacter Dailymotion', async ({ page }) => {
  await setup(page);
  const outbound: string[] = [];
  page.on('request', request => {
    if (/dailymotion\.com|dai\.ly/.test(request.url())) outbound.push(request.url());
  });
  await add(page, 'https://dai.ly/x8abc12', 'Court métrage');
  await expect(page.getByRole('link', { name: 'Ouvrir sur Dailymotion', exact: true })).toHaveAttribute('href', 'https://www.dailymotion.com/video/x8abc12');
  await expect(page.locator('iframe, video, audio')).toHaveCount(0);
  await add(page, 'https://www.dailymotion.com/video/x9zzz99?playlist=x6xyz', 'Autre vidéo');
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ouvrir sur Dailymotion', exact: true })).toHaveAttribute('href', 'https://www.dailymotion.com/video/x9zzz99');
  expect(outbound).toEqual([]);
});

test('rejette un document MOF invalide sans importer de playlist', async ({ page }) => {
  await setup(page);
  const input = page.getByLabel('Fichier de playlist');
  await input.setInputFiles({
    name: 'duplicate.mof', mimeType: 'application/json',
    buffer: Buffer.from('{"schemaVersion":"1.0","schemaVersion":"1.0","kind":"playlist"}'),
  });
  await expect(page.getByRole('alert')).toContainText('propriété en double');
  const doc = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  doc.media[0].source.url += '?access_token=forbidden';
  await input.setInputFiles({
    name: 'secret.mof', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)),
  });
  await expect(page.getByRole('alert')).toContainText('paramètre d’accès sensible');
  delete doc.media[0].source.url;
  await input.setInputFiles({
    name: 'missing.mof', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)),
  });
  await expect(page.getByRole('alert')).toContainText('format MOF 1.0');
  await expect(page.getByRole('menuitem', { name: /Exporter la playlist/ })).toHaveCount(0);
});

const htmlExportHost = 'https://mof.example.test';

async function serveBuild(target: Page, baseURL: string | undefined) {
  await target.route(htmlExportHost + '/**', async route => {
    const url = new URL(route.request().url());
    // Firefox forwards the original Host header, which the preview server rejects.
    const headers = Object.fromEntries(Object.entries(route.request().headers()).filter(([name]) => name.toLowerCase() !== 'host'));
    await route.fulfill({ response: await route.fetch({ url: new URL(url.pathname, baseURL).href, headers }) });
  });
}

test('l’export HTML suit la langue de l’interface', async ({ page }, testInfo) => {
  await setup(page);
  await add(page, 'https://media.example.test/a.wav', 'Titre public');
  await page.getByLabel('Nom de la playlist').fill('Public trip');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.evaluate(() => localStorage.setItem('myopenflux-locale', 'en'));
  await page.reload();
  await page.getByRole('button', { name: 'Publish the playlist Public trip' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the HTML playlist' }).click();
  const download = await ready;
  const filename = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(filename);
  const html = await readFile(filename, 'utf8');
  expect(html).toContain('<html lang="en">');
  expect(html).toContain('Open at the source');
  expect(html).toContain('Playback is unavailable');
  expect(html).not.toContain('Ouvrir à la source');
});

test('partage une copie par lien instantané et par export HTML autonome', async ({ browser, page, baseURL, browserName }, testInfo) => {
  await setup(page);
  await serveBuild(page, baseURL);
  await page.goto(htmlExportHost + '/#/');
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'enregistrement-prive.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  const title = 'Audio <script>test</script> & compagnie';
  const audio = 'https://media.example.test/a.wav';
  await add(page, audio, title);
  await add(page, 'https://youtu.be/abcdefghijk', 'YouTube public');
  await add(page, 'https://media.example.test/secret.wav?access_token=forbidden', 'Audio avec jeton');
  await page.getByLabel('Nom de la playlist').fill('Voyage public');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la playlist Voyage public' }).click();
  await page.getByRole('button', { name: 'Créer un lien instantané' }).click();
  const instant = await page.getByRole('link', { name: 'Ouvrir la copie' }).getAttribute('href');
  expect(instant).toMatch(/^https:\/\/mof\.example\.test\/embed\/#\/open\?copie=\./);
  expect(instant!.length).toBeLessThanOrEqual(8000);
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la playlist HTML' }).click();
  const download = await ready;
  expect(download.suggestedFilename()).toMatch(/\.html$/);
  const filename = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(filename);
  const html = await readFile(filename, 'utf8');
  expect(html).not.toContain('enregistrement-prive');
  expect(html).not.toContain('access_token');

  const recipient = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const viewer = await recipient.newPage();
    await setup(viewer);
    await serveBuild(viewer, baseURL);
    const requests: string[] = [];
    viewer.on('request', request => { if (request.url().startsWith('https:')) requests.push(request.url()); });
    await viewer.goto(pathToFileURL(filename).href);
    await expect(viewer.getByRole('heading', { name: 'Voyage public' })).toBeVisible();
    await expect(viewer.getByText(title, { exact: true })).toBeVisible();
    await expect(viewer.getByText('Audio avec jeton', { exact: true })).toHaveCount(0);
    await expect(viewer.getByRole('link', { name: 'Ouvrir à la source' }).last())
      .toHaveAttribute('href', 'https://www.youtube.com/watch?v=abcdefghijk');
    expect(requests).toEqual([]);

    await viewer.getByRole('button', { name: 'Lire : ' + title }).click();
    await expect(viewer.locator('audio')).toHaveAttribute('src', audio);
    await viewer.getByRole('button', { name: 'Ouvrir le lecteur de la playlist' }).click();
    await expect(viewer.locator('iframe[title="Lecteur MyOpenFlux"]')).toHaveAttribute('src', /\/embed\/#\/open\?/);
    // Playwright's Firefox never loads a routed https iframe inside a file:// page.
    if (browserName !== 'firefox') {
      const embed = viewer.frameLocator('iframe[title="Lecteur MyOpenFlux"]');
      await expect(embed.getByRole('heading', { name: 'Voyage public' })).toBeVisible();
      await expect(embed.getByRole('button', { name: 'YouTube public' })).toBeVisible();
    }
    await viewer.goto(instant!);
    await expect(viewer.getByRole('heading', { name: 'Voyage public' })).toBeVisible();
    await expect(viewer.getByRole('button', { name: title })).toBeVisible();
    await expect(viewer.getByText('Audio avec jeton', { exact: true })).toHaveCount(0);
    await expect(viewer.getByText('enregistrement-prive.wav', { exact: true })).toHaveCount(0);
    expect(requests.every(url => !url.includes('.mof'))).toBe(true);
  } finally {
    await recipient.close();
  }

  // Hard-to-compress links, each under the 4096-character limit for one media, together too long for a link.
  const noise = (seed: number) => Array.from({ length: 600 }, (_, index) => (((index + seed) * 2654435761) >>> 0).toString(36)).join('').slice(0, 3900);
  for (const seed of [1, 7000, 14000]) await add(page, `https://media.example.test/large-${seed}.wav?version=` + noise(seed), `Autre audio ${seed}`);
  await page.getByLabel('Nom de la playlist').fill('Voyage plus long');
  await page.getByRole('button', { name: 'Mettre à jour la playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la playlist Voyage plus long' }).click();
  await page.getByRole('button', { name: 'Créer un lien instantané' }).click();
  await expect(page.getByText(/La playlist est trop longue pour un lien instantané/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Télécharger la playlist HTML' })).toBeEnabled();
});

test('publie une projection sûre, ouvre le lecteur et retrouve une mise à jour au même lien', async ({ browser, page }) => {
  await setup(page);
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'enregistrement-prive.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  await add(page, 'https://youtu.be/abcdefghijk', 'YouTube public');
  await add(page, 'https://media.example.test/secret.wav?access_token=forbidden', 'Audio avec jeton');
  await page.getByLabel('Nom de la playlist').fill('Voyage public');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  async function publish(name: string) {
    await page.getByRole('button', { name: 'Publier la playlist ' + name }).click();
    const panel = page.getByRole('region', { name: 'Publier « ' + name + ' »' });
    await expect(panel.getByText('Médias exclus')).toBeVisible();
    await expect(panel.getByText('Fichier local', { exact: true })).toBeVisible();
    await expect(panel.getByText('Un lien contient un paramètre d’accès sensible.', { exact: false })).toBeVisible();
    const downloaded = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Télécharger le fichier public' }).click();
    const download = await downloaded;
    const bytes = await readFile(await download.path(), 'utf8');
    const data = JSON.parse(bytes);
    expect(data.kind).toBe('playlist');
    expect(data.media.map((item: { title: string }) => item.title)).toEqual(['YouTube public']);
    expect(bytes).not.toContain('enregistrement-prive');
    expect(bytes).not.toContain('access_token');
    return { filename: download.suggestedFilename(), data };
  }

  const original = await publish('Voyage public');
  let served = { ...original.data, revision: original.data.revision - 1 };
  const address = 'https://catalog.example.test/' + original.filename;
  const fulfillCatalog = (route: import('@playwright/test').Route) => route.fulfill({
    json: served, headers: { 'access-control-allow-origin': '*' },
  });
  await page.route(address, fulfillCatalog);
  await page.getByLabel('Adresse HTTPS du fichier publié').fill(address);
  await page.getByRole('button', { name: 'Vérifier et créer le lien' }).click();
  await expect(page.getByRole('alert')).toContainText('ne renvoie pas la version téléchargée');
  served = original.data;
  await page.getByRole('button', { name: 'Vérifier et créer le lien' }).click();
  await expect(page.getByText('Playlist en ligne vérifiée')).toBeVisible();
  const link = await page.getByLabel('Lien de lecture').inputValue();

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await setup(viewer);
    await viewer.route(address, fulfillCatalog);
    let providerRequests = 0;
    viewer.on('request', request => {
      if (/youtube\.com|youtube-nocookie\.com/.test(request.url())) providerRequests += 1;
    });
    await viewer.goto(link);
    await expect(viewer.getByRole('heading', { name: 'Voyage public' })).toBeVisible();
    await expect(viewer.getByRole('heading', { name: 'Mes playlists' })).toHaveCount(0);
    expect(providerRequests).toBe(0);
    await viewer.getByRole('button', { name: 'Lire', exact: true }).click();
    await expect(viewer.locator('iframe')).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/abcdefghijk/);

    await page.getByLabel('Nom de la playlist').fill('Voyage actualisé');
    await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
    const update = await publish('Voyage actualisé');
    expect(update.filename).toBe(original.filename);
    expect(update.data.id).toBe(original.data.id);
    expect(update.data.revision).toBeGreaterThan(original.data.revision);
    await expect(page.getByLabel('Adresse HTTPS du fichier publié')).toHaveValue(address);
    await page.getByRole('button', { name: 'Vérifier et créer le lien' }).click();
    await expect(page.getByRole('alert')).toContainText('ne renvoie pas la version téléchargée');
    served = { ...update.data, media: [{ ...update.data.media[0], title: 'Titre différent en ligne' }] };
    await page.getByRole('button', { name: 'Vérifier et créer le lien' }).click();
    await expect(page.getByRole('alert')).toContainText('ne renvoie pas la version téléchargée');
    served = update.data;
    await page.getByRole('button', { name: 'Vérifier et créer le lien' }).click();
    await expect(page.getByLabel('Lien de lecture')).toHaveValue(link);
    await viewer.reload();
    await expect(viewer.getByRole('heading', { name: 'Voyage actualisé' })).toBeVisible();
    expect(viewer.url()).toBe(link);
  } finally {
    await recipient.close();
  }
});

test('enregistre puis actualise un fichier public dans un dossier et protège une version plus récente', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le choix de dossier (showDirectoryPicker) n’existe que dans Chromium ; ailleurs l’appli propose le téléchargement.');
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      value: async (options: { id: string }) =>
        (await navigator.storage.getDirectory()).getDirectoryHandle(options.id, { create: true }),
    });
  });
  await setup(page);
  await add(page, 'https://media.example.test/publie.wav', 'Audio public');
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'audio-prive.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  await page.getByLabel('Nom de la playlist').fill('Voyage');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la playlist Voyage', exact: true }).click();
  const write = page.getByRole('button', { name: 'Enregistrer dans un dossier de publication' });
  const saved = page.getByText('Fichier public enregistré dans « myopenflux-publications ». ', { exact: false });
  await write.click();
  await expect(saved).toBeVisible();
  const first = await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('myopenflux-publications');
    type Entries = [string, FileSystemFileHandle];
    for await (const [filename, handle] of folder as unknown as AsyncIterable<Entries>) {
      return { filename, text: await (await handle.getFile()).text() };
    }
    throw new Error('Dossier vide.');
  });
  expect(first.text).not.toContain('audio-prive.wav');
  await page.getByLabel('Nom de la playlist').fill('Voyage actualisé');
  await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
  await page.getByRole('button', { name: 'Publier la playlist Voyage actualisé', exact: true }).click();
  await write.click();
  await expect(saved).toBeVisible();
  const revision = await page.evaluate(async filename => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle('myopenflux-publications');
    const handle = await folder.getFileHandle(filename);
    const data = JSON.parse(await (await handle.getFile()).text());
    const external = { ...data, revision: data.revision + 1 };
    const stream = await handle.createWritable();
    await stream.write(JSON.stringify(external));
    await stream.close();
    return data;
  }, first.filename);
  expect(revision.playlist.title).toBe('Voyage actualisé');
  expect(revision.id).toBe(JSON.parse(first.text).id);
  await write.click();
  await expect(page.getByRole('alert')).toContainText('version différente ou plus récente');
  const after = await page.evaluate(async filename => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('myopenflux-publications');
    const handle = await folder.getFileHandle(filename);
    return JSON.parse(await (await handle.getFile()).text()).revision;
  }, first.filename);
  expect(after).toBe(revision.revision + 1);
});

test('prépare une configuration GitHub avec les noms des fichiers publics sélectionnés', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Anthologie');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await add(page, 'https://media.example.test/littoral.wav', 'Audio public');
  await page.getByLabel('Nom de la playlist').fill('Littoral');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  const filenames: string[] = [];
  for (const action of ['Publier la playlist Littoral', 'Publier la médiathèque']) {
    await page.getByRole('button', { name: action, exact: true }).click();
    const ready = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
    filenames.push((await ready).suggestedFilename());
  }

  await page.getByRole('button', { name: 'Préparer la synchronisation GitHub' }).click();
  const dialog = page.getByRole('dialog', { name: 'Synchronisation GitHub' });
  const download = dialog.getByRole('button', { name: 'Télécharger publications.json' });
  await expect(download).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Littoral', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Anthologie', exact: true }).check();
  await dialog.getByLabel('Dossier local des fichiers publics').fill('relatif');
  await dialog.getByLabel('Dossier du clone GitHub').fill('/home/demo/My Catalog');
  await dialog.getByLabel('Dossier de destination dans le dépôt').fill('docs/flux');
  await download.click();
  await expect(dialog.getByRole('alert')).toContainText('chemins absolus');
  await dialog.getByLabel('Dossier local des fichiers publics').fill('/home/demo/Publications/');
  const ready = page.waitForEvent('download');
  await download.click();
  const config = await ready;
  expect(config.suggestedFilename()).toBe('publications.json');
  expect(JSON.parse(await readFile(await config.path(), 'utf8'))).toEqual({
    publications: filenames.map(filename => ({
      file: '/home/demo/Publications/' + filename, repository: '/home/demo/My Catalog', folder: 'docs/flux',
    })),
  });
  await expect(dialog.getByRole('status')).toContainText('Configuration téléchargée');
});

test('refuse une sauvegarde privée dans le lecteur public', async ({ page }) => {
  const address = 'https://catalog.example.test/private.mof';
  await page.route(address, route => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    path: 'packages/schemas/examples/personal-backup.mof',
  }));
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await expect(page.getByRole('alert')).toContainText('playlist publique MOF');
  await expect(page.getByRole('button', { name: 'Lire', exact: true })).toHaveCount(0);
});

test('suit une playlist sans compte puis retrouve sa version à jour après rechargement', async ({ page }) => {
  const address = 'https://catalog.example.test/follow.mof';
  const original = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  let remote = original;
  await page.route(address, route => route.fulfill({
    json: remote, headers: { 'access-control-allow-origin': '*' },
  }));
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await expect(page.getByRole('heading', { name: 'Découvertes' })).toBeVisible();
  await page.getByRole('button', { name: 'Suivre', exact: true }).click();
  await expect(page.getByText('Playlist ajoutée à tes playlists suivies.')).toBeVisible();

  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Ma bibliothèque' }).click();
  const section = page.getByRole('region', { name: 'Playlists suivies' });
  await expect(section.getByRole('link', { name: 'Découvertes 3 médias' })).toBeVisible();
  await page.reload();
  await expect(section.getByRole('link', { name: 'Découvertes 3 médias' })).toBeVisible();

  remote = { ...original, revision: original.revision + 1, playlist: { ...original.playlist, title: 'Découvertes actualisées' } };
  await section.getByRole('link', { name: 'Découvertes 3 médias' }).click();
  await expect(page.getByRole('heading', { name: 'Découvertes actualisées' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ne plus suivre', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Ma bibliothèque' }).click();
  await expect(section.getByRole('link', { name: 'Découvertes actualisées 3 médias' })).toBeVisible();
  await section.getByRole('button', { name: 'Ne plus suivre Découvertes actualisées' }).click();
  await expect(section.getByRole('link')).toHaveCount(0);
  await page.reload();
  await expect(section.getByText('Ouvre le lien d’une playlist publique', { exact: false })).toBeVisible();
});

test('garde le suivi d’origine si la même adresse change de playlist', async ({ page }) => {
  const address = 'https://catalog.example.test/other.mof';
  const original = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  let remote = original;
  await page.route(address, route => route.fulfill({
    json: remote, headers: { 'access-control-allow-origin': '*' },
  }));
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await page.getByRole('button', { name: 'Suivre', exact: true }).click();
  await expect(page.getByText('Playlist ajoutée à tes playlists suivies.')).toBeVisible();

  remote = { ...original, id: 'autre-document' };
  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Ma bibliothèque' }).click();
  const section = page.getByRole('region', { name: 'Playlists suivies' });
  await section.getByRole('link', { name: 'Découvertes 3 médias' }).click();
  await expect(page.getByRole('alert')).toContainText('pointe désormais vers une autre playlist');
  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Ma bibliothèque' }).click();
  await expect(section.getByRole('link', { name: 'Découvertes 3 médias' })).toBeVisible();
});

test('enregistre un média d’une playlist publique une seule fois et le retrouve dans son espace', async ({ page }) => {
  const address = 'https://catalog.example.test/watch-later.mof';
  const playlist = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  playlist.media[0].source.url = 'https://media.example.test/direct.mp4';
  await page.route(address, route => route.fulfill({
    json: playlist, headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  let mediaRequests = 0;
  await page.route('https://media.example.test/**', route => {
    mediaRequests += 1;
    return route.abort();
  });
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  const title = 'Découverte vidéo — référence fictive';
  const menus = page.getByLabel('Actions : ' + title, { exact: true });
  await expect(menus).toHaveCount(2);
  await menus.first().click();
  await page.getByRole('button', { name: 'Regarder plus tard : ' + title, exact: true }).click();
  await menus.last().click();
  await expect(page.getByRole('button', { name: 'Regarder plus tard : ' + title, exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(mediaRequests).toBe(0);
  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  await page.goto('/#/bibliotheque?section=plus-tard');
  await page.reload();
  const shelf = page.getByRole('region', { name: 'Regarder plus tard' });
  await expect(shelf.getByRole('button', { name: 'Lire ' + title, exact: true })).toHaveCount(1);
  expect(mediaRequests).toBe(0);
  await shelf.getByRole('button', { name: 'Retirer ' + title + ' de Regarder plus tard', exact: true }).click();
  await expect(shelf.getByRole('button', { name: 'Lire ' + title, exact: true })).toHaveCount(0);
  await page.reload();
  await expect(shelf.getByText('Pour retrouver un média ici', { exact: false })).toBeVisible();
});

test('retrouve et lit un fichier local enregistré pour plus tard', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le service worker hors ligne ne se teste qu’avec Chromium dans Playwright.');
  await page.goto('/#/');
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'à-écouter.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  await (await laterButton(page, 'à-écouter.wav')).click();
  await page.goto('/#/bibliotheque?section=plus-tard');
  const shelf = page.getByRole('region', { name: 'Regarder plus tard' });
  await expect(shelf.getByRole('button', { name: 'Lire à-écouter.wav', exact: true })).toBeVisible();
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await shelf.getByRole('button', { name: 'Lire à-écouter.wav', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', /^blob:/);
  await expect(page.getByRole('status')).toHaveText('Fin de la file.');
  await expect(shelf.getByRole('button', { name: 'Lire à-écouter.wav', exact: true })).toBeVisible();
});

test('conserve séparément un favori et un vote personnel sur une playlist publique', async ({ page }) => {
  const address = 'https://catalog.example.test/preferences.mof';
  const playlist = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  const entry = playlist.media[1];
  entry.source.url = 'https://media.example.test/vote.wav';
  await page.route(address, route => route.fulfill({
    json: playlist, headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  await page.route('https://media.example.test/vote.wav', route =>
    route.fulfill({ contentType: 'audio/wav', body: silentWav() }),
  );
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  const star = favoriteStar(page, entry.title);
  await addFavorite(page, entry.title);
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await setAutoNext(page, false);
  await page.getByRole('button', { name: entry.title + ' Audio direct', exact: true }).click();
  const votes = page.getByRole('group', { name: 'Vote personnel' });
  const like = votes.getByRole('button', { name: 'J’aime', exact: true });
  const dislike = votes.getByRole('button', { name: 'Je n’aime pas', exact: true });
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await dislike.click();
  await expect(dislike).toHaveAttribute('aria-pressed', 'true');
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await expect(star).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await setAutoNext(page, false);
  await page.getByRole('button', { name: entry.title + ' Audio direct', exact: true }).click();
  await expect(dislike).toHaveAttribute('aria-pressed', 'true');
  await dislike.click();
  await expect(dislike).toHaveAttribute('aria-pressed', 'false');
  await expect(star).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  await page.goto('/#/bibliotheque?section=favoris');
  const shelf = page.getByRole('region', { name: 'Favoris' });
  await expect(shelf.getByRole('button', { name: 'Lire ' + entry.title, exact: true })).toBeVisible();
  await shelf.getByRole('button', { name: 'Retirer ' + entry.title + ' de Favoris', exact: true }).click();
  await expect(shelf.getByText('Clique sur l’étoile', { exact: false })).toBeVisible();
});

test('la sauvegarde MOF d’une playlist ne divulgue pas les préférences', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/first.wav', 'Audio de test');
  const star = favoriteStar(page, 'Audio de test');
  await addFavorite(page, 'Audio de test');
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  const like = page.getByRole('button', { name: 'J’aime', exact: true });
  await like.click();
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Nom de la playlist').fill('Préférences privées');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  const downloaded = page.waitForEvent('download');
  await (await rowMenu(page, 'Préférences privées', 'Exporter la playlist Préférences privées')).click();
  const download = await downloaded;
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(exported.interactions).toEqual([]);
  expect(exported.media[0]).not.toHaveProperty('favorite');
  expect(exported.media[0]).not.toHaveProperty('vote');
});

test('organise une playlist au clavier et par glisser-déposer puis publie les titres et l’ordre enregistrés', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Le glisser-déposer HTML5 n’est pas émulé au toucher ; à vérifier sur appareil réel.');
  await setup(page);
  await add(page, 'https://media.example.test/a.wav', 'Premier audio');
  await add(page, 'https://media.example.test/b.wav', 'Deuxième audio');
  await add(page, 'https://media.example.test/c.wav', 'Troisième audio');
  await page.getByLabel('Nom de la playlist').fill('Studio test');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.locator('audio').evaluate(audio => { audio.dataset.testSession = 'same'; });
  await page.getByRole('button', { name: 'Organiser', exact: true }).click();
  const studio = page.getByRole('list', { name: 'Ordre des médias dans le Studio' });
  const title = studio.getByRole('textbox', { name: 'Titre du média 2', exact: true });
  await title.fill('Ce titre doit être annulé');
  await title.press('Escape');
  await expect(title).toHaveValue('Deuxième audio');
  await title.fill('Deuxième piste renommée');
  await title.press('Enter');
  await expect(title).toHaveValue('Deuxième piste renommée');
  await studio.getByRole('button', { name: 'Monter Troisième audio', exact: true }).press('Enter');
  await expect(studio.getByRole('textbox', { name: 'Titre du média 2', exact: true })).toHaveValue('Troisième audio');

  const rows = studio.getByRole('listitem');
  const target = rows.nth(2);
  await target.scrollIntoViewIfNeeded();
  const bounds = await target.boundingBox();
  if (!bounds) throw new Error('Ligne cible du Studio introuvable.');
  await rows.first().locator('.row-grip').dragTo(target, {
    targetPosition: { x: 14, y: bounds.height - 4 },
  });
  await expect(studio.getByRole('textbox', { name: 'Titre du média 1', exact: true })).toHaveValue('Troisième audio');
  await expect(studio.getByRole('textbox', { name: 'Titre du média 2', exact: true })).toHaveValue('Deuxième piste renommée');
  await expect(studio.getByRole('textbox', { name: 'Titre du média 3', exact: true })).toHaveValue('Premier audio');
  await expect(page.locator('audio')).toHaveAttribute('data-test-session', 'same');

  const publish = page.getByRole('button', { name: 'Publier la playlist Studio test' });
  await expect(page.getByText('Modifications non enregistrées.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à la lecture', exact: true }).click();
  await expect(publish).toBeDisabled();
  await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
  await expect(publish).toBeEnabled();

  await page.reload();
  await page.getByRole('button', { name: 'Studio test 3 médias' }).click();
  const playButtons = page.getByRole('region', { name: 'File de lecture' }).getByRole('button', { name: /Audio direct$/ });
  await expect(playButtons).toHaveText(['Troisième audioAudio direct', 'Deuxième piste renomméeAudio direct', 'Premier audioAudio direct']);
  await publish.click();
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const download = await downloaded;
  const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(exported.media.map((media: { title: string }) => media.title)).toEqual([
    'Troisième audio', 'Deuxième piste renommée', 'Premier audio',
  ]);
});

test('restaure le brouillon du Studio après fermeture sans écraser la playlist enregistrée', async ({ context, page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/a.wav', 'Audio enregistré');
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'local.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  await page.getByLabel('Nom de la playlist').fill('Voyage enregistré');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.getByRole('button', { name: 'Organiser', exact: true }).click();
  const studio = page.getByRole('list', { name: 'Ordre des médias dans le Studio' });
  await studio.getByRole('button', { name: 'Monter local.wav', exact: true }).click();
  const title = studio.getByRole('textbox', { name: 'Titre du média 1', exact: true });
  await title.fill('Audio local modifié');
  await expect(page.getByText('Brouillon enregistré dans ce navigateur.')).toBeVisible();
  await expect(title).toBeFocused();
  const url = page.url();
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto(url);
  const reopenedStudio = reopened.getByRole('list', { name: 'Ordre des médias dans le Studio' });
  await expect(reopenedStudio.getByRole('textbox', { name: 'Titre du média 1', exact: true })).toHaveValue('Audio local modifié');
  await expect(reopenedStudio.getByRole('textbox', { name: 'Titre du média 2', exact: true })).toHaveValue('Audio enregistré');
  await expect(reopened.locator('audio,video,iframe')).toHaveCount(0);
  await closeStudio(reopened);
  await expect(reopened.getByRole('button', { name: 'Publier la playlist Voyage enregistré' })).toBeDisabled();
  await reopened.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(reopened.locator('audio')).toHaveAttribute('src', /^blob:/);

  reopened.once('dialog', dialog => dialog.accept());
  await reopened.getByRole('button', { name: 'Voyage enregistré 2 médias' }).click();
  const playButtons = reopened.getByRole('region', { name: 'File de lecture' }).getByRole('button', { name: /Audio direct$|Fichier local$/ });
  await expect(playButtons).toHaveText(['Audio enregistréAudio direct', 'local.wavFichier local']);
  await expect(reopened.getByRole('button', { name: 'Publier la playlist Voyage enregistré' })).toBeEnabled();
});

test('enregistrer une playlist retire le brouillon et le lecteur partagé ne l’affiche jamais', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/draft.wav', 'Média du brouillon');
  await page.getByLabel('Nom de la playlist').fill('Ma playlist locale');
  await expect(page.getByText('Brouillon enregistré dans ce navigateur.')).toBeVisible();

  const address = 'https://catalog.example.test/draft-privacy.mof';
  await page.route(address, route => route.fulfill({
    path: 'packages/schemas/examples/playlist.mof', contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await expect(page.getByRole('heading', { name: 'Découvertes' })).toBeVisible();
  await expect(page.getByText('Média du brouillon', { exact: true })).toHaveCount(0);

  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  // Le brouillon rouvre la création : le nom est à l'étape 2, l'enregistrement à l'étape 3.
  await page.getByRole('button', { name: '2. Nom et apparence' }).click();
  await expect(page.getByLabel('Nom de la playlist')).toHaveValue('Ma playlist locale');
  await page.getByRole('button', { name: '3. Enregistrer' }).click();
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await closeStudio(page);
  await expect(page.getByRole('button', { name: 'Publier la playlist Ma playlist locale' })).toBeEnabled();
  await expect(page.getByText('Brouillon enregistré dans ce navigateur.')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Ma playlist locale 1 média' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Ordre des médias dans le Studio' })).toHaveCount(0);
});

test('classe une playlist dans une médiathèque sans modifier son fichier public', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/a.wav', 'Audio de veille');
  await page.getByLabel('Nom de la playlist').fill('Sélection du jour');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  async function publicFile() {
    await page.getByRole('button', { name: 'Publier la playlist Sélection du jour' }).click();
    const downloadReady = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
    const download = await downloadReady;
    const bytes = await readFile(await download.path(), 'utf8');
    await page.getByRole('button', { name: 'Fermer', exact: true }).click();
    return { name: download.suggestedFilename(), bytes };
  }

  const original = await publicFile();
  await page.getByRole('button', { name: 'Nouvelle médiathèque', exact: true }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Veille');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByRole('button', { name: 'Veille 0 playlists', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Général 1 playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Plus d’actions pour Sélection du jour' }).click();
  await page.getByRole('menuitem', { name: 'Déplacer Sélection du jour vers « Veille »' }).click();
  await expect(page.getByRole('button', { name: 'Sélection du jour 1 média', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Veille 1 playlist', exact: true }).click();
  expect(await publicFile()).toEqual(original);
  await page.getByRole('button', { name: 'Personnaliser la médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Veille active');
  await page.getByRole('button', { name: 'Enregistrer la médiathèque' }).click();
  await expect(page.getByRole('button', { name: 'Veille active 1 playlist', exact: true })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Veille active 1 playlist', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sélection du jour 1 média', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Plus d’actions pour Sélection du jour' }).click();
  await page.getByRole('menuitem', { name: 'Déplacer Sélection du jour vers « Général »' }).click();
  await page.getByRole('button', { name: 'Supprimer la médiathèque', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Supprimer « Veille active » ?' });
  await expect(confirmation.getByRole('radio')).toHaveCount(0); // vide : rien à choisir
  await confirmation.getByRole('button', { name: 'Supprimer la médiathèque' }).click();
  await expect(page.getByRole('button', { name: /Veille active/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sélection du jour 1 média', exact: true })).toBeVisible();
});

test('enregistre une nouvelle playlist et les imports dans la médiathèque sélectionnée', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque', exact: true }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Perso');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByRole('button', { name: 'Perso 0 playlists', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await add(page, 'https://media.example.test/a.wav', 'Audio');
  await page.getByLabel('Nom de la playlist').fill('Sélection perso');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Perso 1 playlist', exact: true })).toBeVisible();

  const buffer = await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url));
  await page.getByLabel('Fichier de playlist').setInputFiles({
    name: 'playlist.mof', mimeType: 'application/json', buffer,
  });
  await expect(page.getByRole('button', { name: 'Perso 2 playlists', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Découvertes 3 médias', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Général 0 playlists', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sélection perso 1 média', exact: true })).toHaveCount(0);
  await page.goto('/#/bibliotheque');
  await expect(page.getByRole('heading', { name: 'Playlists suivies' })).toBeVisible();
});

test('intègre une playlist sur un autre domaine et recharge la version publiée au même lien', async ({ context, page }) => {
  const address = 'https://catalog.example.test/embed.mof';
  const original = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  const entry = original.media[1];
  entry.source.url = 'https://media.example.test/embed.wav';
  original.playlist.items = [{ id: 'audio-i1', mediaId: entry.id }];
  let remote = original;
  await context.route(address, route => route.fulfill({
    json: remote, headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  let requested = 0;
  await context.route('https://media.example.test/embed.wav', route => {
    requested += 1;
    return route.fulfill({ contentType: 'audio/wav', body: silentWav() });
  });
  await page.goto('/#/open?' + new URLSearchParams({ src: address }));
  await page.getByText('Intégrer sur un site', { exact: true }).click();
  await choose(page, 'Format', 'Galerie');
  await choose(page, 'Thème', 'Clair');
  await page.getByLabel('Hauteur (px)', { exact: true }).fill('610');
  await page.getByRole('checkbox', { name: 'Afficher Précédent et Suivant' }).uncheck();
  await page.getByRole('checkbox', { name: 'Enchaîner les médias' }).uncheck();
  const code = await page.getByLabel('Code iFrame', { exact: true }).inputValue();
  expect(code).toContain('height="610"');
  expect(code).toContain('&amp;format=gallery');
  expect(code).toContain('&amp;theme=light');
  expect(code).toContain('&amp;nav=0');

  const appOrigin = new URL(page.url()).origin;
  const embedOrigin = 'https://player.example.test';
  await context.route(embedOrigin + '/**', route => {
    const path = new URL(route.request().url()).pathname;
    const asset = path.endsWith('/') ? path + 'index.html' : path;
    return route.fulfill({ path: new URL('../dist' + asset, import.meta.url).pathname });
  });
  const host = await context.newPage();
  await host.route('https://publisher.example.test/article', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><title>Page hôte</title><article>${code.replaceAll(appOrigin, embedOrigin)}</article>`,
  }));
  await host.goto('https://publisher.example.test/article');
  const embed = host.frameLocator('iframe[title="Playlist MyOpenFlux"]');
  await expect(embed.getByRole('heading', { name: 'Découvertes', exact: true })).toBeVisible();
  await expect(embed.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(embed.locator('main')).toHaveClass('embedded embedded--gallery');
  await expect(embed.getByRole('heading', { name: 'File de lecture', exact: true })).toBeVisible();
  await expect(embed.getByRole('button', { name: 'Suivant', exact: true })).toHaveCount(0);
  await expect(embed.getByRole('heading', { name: 'Mes playlists' })).toHaveCount(0);
  expect(requested).toBe(0);
  await embed.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(embed.locator('audio')).toHaveAttribute('src', entry.source.url);
  await expect(embed.getByRole('status')).toHaveText('Média terminé.');

  remote = { ...original, revision: original.revision + 1, playlist: { ...original.playlist, title: 'Découvertes en ligne' } };
  await host.reload();
  await expect(embed.getByRole('heading', { name: 'Découvertes en ligne' })).toBeVisible();
  await expect(embed.getByRole('link', { name: 'MyOpenFlux', exact: true })).toHaveAttribute('href', /\/#\/open\?src=/);

  await choose(page, 'Type d’intégration', 'Composant JavaScript');
  const component = await page.getByLabel('Code du composant').inputValue();
  expect(component).toContain('/myopenflux-embed.js');
  const componentHost = await context.newPage();
  await componentHost.route('https://publisher.example.test/component', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><title>Composant hôte</title><article>${component.replaceAll(appOrigin, embedOrigin)}</article>`,
  }));
  await componentHost.goto('https://publisher.example.test/component');
  await expect(componentHost.frameLocator('myopenflux-embed iframe').getByRole('heading', { name: 'Découvertes en ligne' })).toBeVisible();
});

test('le format compact masque par défaut la file et le lecteur Embed refuse une sauvegarde privée', async ({ page }) => {
  const address = 'https://catalog.example.test/compact.mof';
  const publicFile = new URL('../packages/schemas/examples/playlist.mof', import.meta.url);
  await page.route(address, route => route.fulfill({
    path: publicFile.pathname, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  const link = '/embed/#/open?' + new URLSearchParams({ src: address, format: 'compact' });
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Découvertes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'File de lecture' })).toHaveCount(0);

  const privateAddress = 'https://catalog.example.test/embed-private.mof';
  await page.route(privateAddress, route => route.fulfill({
    path: 'packages/schemas/examples/personal-backup.mof', contentType: 'application/json',
    headers: { 'Access-Control-Allow-Origin': '*' },
  }));
  await page.goto('/embed/?test=private#/open?' + new URLSearchParams({ src: privateAddress }));
  await expect(page.getByRole('alert')).toContainText('playlist publique MOF');
});

test('sauvegarde l’espace avec son audio local et restaure par fusion ou remplacement', async ({ browser, page }) => {
  await page.goto('/#/');
  await page.getByRole('button', { name: 'Nouvelle médiathèque', exact: true }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Voyages');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'récit.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  const favorite = favoriteStar(page, 'récit.wav');
  await addFavorite(page, 'récit.wav');
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await (await laterButton(page, 'récit.wav')).click();
  await page.getByRole('button', { name: 'J’aime', exact: true }).click();
  await expect(page.getByRole('button', { name: 'J’aime', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Nom de la playlist').fill('Souvenirs');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await add(page, 'https://media.example.test/brouillon.wav', 'Audio du brouillon');
  await expect(page.getByText('Brouillon enregistré dans ce navigateur.')).toBeVisible();
  await page.getByRole('button', { name: 'Ouvrir le catalogue' }).click();
  const catalog = page.getByRole('region', { name: 'Catalogue de médias' });
  await catalog.getByRole('button', { name: 'Modifier la fiche : récit.wav' }).click();
  await catalog.getByLabel('Description privée').fill('Description du fichier local');
  await catalog.getByRole('button', { name: 'Enregistrer la fiche' }).click();
  await expect(catalog.getByText('Fiche enregistrée.')).toBeVisible();
  await page.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const download = await ready;
  expect(download.suggestedFilename()).toMatch(/\.mof-backup$/);
  const buffer = await readFile(await download.path());

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await viewer.goto('/#/');
    await viewer.getByRole('button', { name: 'Nouvelle médiathèque', exact: true }).click();
    await viewer.getByLabel('Nom de la médiathèque').fill('Voyages');
    await viewer.getByRole('button', { name: 'Créer la médiathèque' }).click();
    await add(viewer, 'https://media.example.test/other.wav', 'Autre audio');
    await viewer.getByLabel('Nom de la playlist').fill('Playlist déjà présente');
    await viewer.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
    await expect(viewer.getByText('Playlist enregistrée.')).toBeVisible();

    async function selectBackup(content: Buffer) {
      await viewer.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
      await viewer.getByLabel('Fichier de sauvegarde').setInputFiles({
        name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer: content,
      });
    }

    await selectBackup(buffer.subarray(0, buffer.length - 1));
    await expect(viewer.getByRole('alert')).toContainText('invalide ou incomplète');
    await expect(viewer.getByRole('button', { name: 'Fusionner' })).toHaveCount(0);
    await viewer.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click();
    for (let attempt = 0; attempt < 2; attempt++) {
      await selectBackup(buffer);
      await viewer.getByRole('button', { name: 'Fusionner' }).click();
      await expect(viewer.getByText('Sauvegarde fusionnée.')).toBeVisible();
      await viewer.getByRole('button', { name: 'Voyages 2 playlists' }).click();
      await expect(viewer.getByRole('button', { name: 'Souvenirs 1 média', exact: true })).toBeVisible();
      await expect(viewer.getByRole('button', { name: 'Playlist déjà présente 1 média', exact: true })).toBeVisible();
    }

    await selectBackup(buffer);
    await viewer.getByRole('button', { name: 'Remplacer mon espace' }).click();
    await viewer.getByRole('button', { name: 'Annuler le remplacement' }).click();
    await expect(viewer.getByRole('button', { name: 'Confirmer le remplacement' })).toHaveCount(0);
    await viewer.getByRole('button', { name: 'Remplacer mon espace' }).click();
    await viewer.getByRole('button', { name: 'Confirmer le remplacement' }).click();
    await expect(viewer.getByText('Espace restauré.')).toBeVisible();
    await viewer.getByRole('button', { name: 'Organiser', exact: true }).click();
    await expect(viewer.getByRole('textbox', { name: 'Titre du média 2', exact: true })).toHaveValue('Audio du brouillon');
    await closeStudio(viewer);
    await expect(viewer.getByRole('button', { name: 'Playlist déjà présente 1 média', exact: true })).toHaveCount(0);
    await expect(viewer.getByRole('button', { name: 'Voyages 1 playlist' })).toBeVisible();
    await viewer.goto('/#/bibliotheque?section=plus-tard');
    const shelf = viewer.getByRole('region', { name: 'Regarder plus tard' });
    await expect(shelf.getByRole('button', { name: 'Lire récit.wav' })).toBeVisible();
    await viewer.goto('/#/bibliotheque?section=favoris');
    await viewer.getByRole('region', { name: 'Favoris' }).getByRole('button', { name: 'Lire récit.wav' }).click();
    await expect(viewer.locator('audio')).toHaveAttribute('src', /^blob:/);
    await expect(viewer.getByRole('button', { name: 'J’aime', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await viewer.goto('/#/');
    await viewer.getByRole('button', { name: 'Ouvrir le catalogue' }).click();
    await expect(viewer.getByRole('region', { name: 'Catalogue de médias' }).getByText('Description du fichier local')).toBeVisible();
  } finally {
    await recipient.close();
  }
});

test('la fusion d’une sauvegarde propose de garder les deux versions d’une playlist en conflit', async ({ page }) => {
  await page.goto('/#/');
  await add(page, 'https://media.example.test/premier.wav', 'Premier audio');
  await page.getByLabel('Nom de la playlist').fill('Souvenirs');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const buffer = await readFile(await (await ready).path());
  await page.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click();

  await add(page, 'https://media.example.test/second.wav', 'Second audio');
  await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  async function merge(choice?: string) {
    await page.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
    await page.getByLabel('Fichier de sauvegarde').setInputFiles({ name: 'espace.mof-backup', mimeType: 'application/octet-stream', buffer });
    const group = page.getByRole('group', { name: /existe déjà avec un contenu différent/ });
    await expect(group).toBeVisible();
    if (choice) await group.getByRole('radio', { name: choice, exact: true }).check({ force: true });
    await page.getByRole('button', { name: 'Fusionner' }).click();
    await expect(page.getByText('Sauvegarde fusionnée.')).toBeVisible();
  }

  await merge('Garder celle d’ici');
  await expect(page.getByRole('button', { name: /^Souvenirs \(sauvegarde\)/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Souvenirs 2 médias', exact: true })).toBeVisible();

  await merge();
  await expect(page.getByRole('button', { name: 'Souvenirs (sauvegarde) 1 média', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Souvenirs 2 médias', exact: true })).toBeVisible();

  await merge('Remplacer par celle de la sauvegarde');
  await expect(page.getByRole('button', { name: 'Souvenirs 1 média', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Souvenirs 2 médias', exact: true })).toHaveCount(0);
});

test('Explorer limite la liste, propose mosaïque ou liste, tri et pochettes de playlist', async ({ page }) => {
  await setup(page);
  for (let index = 1; index <= 26; index++) {
    await add(page, `https://media.example.test/titre-${index}.wav`, `Titre ${String(index).padStart(2, '0')}`);
  }
  await page.getByLabel('Nom de la playlist').fill('Ma sélection');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.goto('/#/explorer');
  const explorer = page.getByRole('region', { name: 'Explorer' });
  const cards = explorer.getByRole('button', { name: /^Titre \d\d/ });
  await expect(cards).toHaveCount(24);
  // Sur mobile, l'appli remonte en haut de page au changement de vue : on attend que la page soit stable avant de toucher le bouton.
  await expect.poll(async () => {
    const before = await page.evaluate(() => window.scrollY);
    await page.waitForTimeout(150);
    return before === await page.evaluate(() => window.scrollY);
  }).toBe(true);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.evaluate(() => {
    const log: string[] = [];
    (window as unknown as { __clicks: string[] }).__clicks = log;
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      document.addEventListener(type, event => log.push(`${type}:${(event.target as HTMLElement).tagName}:${Math.round(window.scrollY)}`), true);
    }
    document.addEventListener('scroll', () => log.push(`scroll:${Math.round(window.scrollY)}`), true);
  });
  await explorer.getByRole('button', { name: 'Afficher plus' }).click();
  try { await expect(cards).toHaveCount(26); } catch (error) {
    console.log('DIAG-CLICK>>>' + JSON.stringify(await page.evaluate(() => (window as unknown as { __clicks: string[] }).__clicks)));
    throw error;
  }
  await expect(explorer.getByRole('button', { name: 'Afficher plus' })).toHaveCount(0);

  const playlist = explorer.getByRole('link', { name: /^Ma sélection/ });
  await expect(playlist).toBeVisible();
  await expect(playlist.locator('.cover-grid .thumb')).toHaveCount(4);
  await expect(explorer.locator('.media-card .thumb').first()).toBeVisible();

  await explorer.getByRole('button', { name: 'Trier de A à Z' }).click();
  await expect(cards.first()).toContainText('Titre 01');

  await explorer.getByRole('button', { name: 'Liste' }).click();
  await expect(explorer.getByRole('button', { name: 'Liste' })).toHaveAttribute('aria-pressed', 'true');
  await expect(explorer.locator('.browse-grid[data-view="list"]').first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Explorer' }).getByRole('button', { name: 'Liste' })).toHaveAttribute('aria-pressed', 'true');
});

test('retrouve le dossier choisi et restaure une version de sauvegarde', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le choix de dossier (showDirectoryPicker) n’existe que dans Chromium ; ailleurs l’appli propose le téléchargement.');
  await page.addInitScript(() => {
    // Exerce les écritures et les handles IndexedDB de Chromium sans ouvrir son sélecteur natif.
    Object.defineProperty(window, 'showDirectoryPicker', {
      value: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Sauvegardes-test', { create: true }),
    });
  });
  await page.goto('/#/');
  await add(page, 'https://media.example.test/archive.wav', 'Audio à conserver');
  await page.getByLabel('Nom de la playlist').fill('Ma playlist');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  const open = page.getByRole('button', { name: 'Sauvegarder ou restaurer' });
  const dialog = page.getByRole('dialog');
  await open.click();
  await dialog.getByRole('button', { name: 'Choisir un dossier', exact: true }).click();
  await expect(dialog.getByText('Sauvegardes-test')).toBeVisible();
  for (let count = 0; count < 2; count++) {
    await dialog.getByRole('button', { name: 'Sauvegarder dans le dossier' }).click();
    await expect(dialog.getByText('Sauvegarde enregistrée dans « Sauvegardes-test ».')).toBeVisible();
  }
  await page.reload();
  await open.click();
  await expect(dialog.getByText('Sauvegardes-test')).toBeVisible();
  await dialog.getByRole('button', { name: 'Voir les sauvegardes du dossier' }).click();
  await expect(dialog.getByLabel('Version à ouvrir').locator('option')).toHaveCount(2);
  await dialog.getByLabel('Version à ouvrir').selectOption({ index: 1 });
  await dialog.getByRole('button', { name: 'Ouvrir cette sauvegarde' }).click();
  await expect(dialog.getByText('0 médiathèque(s) personnalisée(s) et 1 playlist(s)')).toBeVisible();
  await dialog.getByRole('button', { name: 'Remplacer mon espace' }).click();
  await dialog.getByRole('button', { name: 'Confirmer le remplacement' }).click();
  await expect(page.getByText('Espace restauré.')).toBeVisible();
  await open.click();
  await expect(dialog.getByText('Sauvegardes-test')).toBeVisible();
  await dialog.getByRole('button', { name: 'Oublier ce dossier' }).click();
  await expect(dialog.getByText('Sauvegardes-test')).toHaveCount(0);
  expect(await page.evaluate(async () => {
    const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle('Sauvegardes-test');
    let count = 0;
    for await (const name of (folder as FileSystemDirectoryHandle & { keys(): AsyncIterableIterator<string> }).keys()) {
      if (name.endsWith('.mof-backup')) count++;
    }
    return count;
  })).toBe(2);
});

test('sauvegarde automatiquement chaque jour et reprend après une autorisation renouvelée', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le choix de dossier (showDirectoryPicker) n’existe que dans Chromium ; ailleurs l’appli propose le téléchargement.');
  await page.clock.install({ time: new Date('2026-02-01T10:00:00Z') });
  await page.addInitScript(() => {
    Object.defineProperty(window, 'showDirectoryPicker', {
      value: async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Automatique', { create: true }),
    });
    Object.defineProperty(FileSystemDirectoryHandle.prototype, 'queryPermission', {
      configurable: true,
      value: async () => localStorage.getItem('test-backup-permission') === 'revoked' ? 'prompt' : 'granted',
    });
    Object.defineProperty(FileSystemDirectoryHandle.prototype, 'requestPermission', {
      configurable: true,
      value: async () => {
        localStorage.removeItem('test-backup-permission');
        return 'granted';
      },
    });
  });
  await page.goto('/#/');
  const open = page.getByRole('button', { name: 'Sauvegarder ou restaurer' });
  await open.click();
  await page.getByRole('button', { name: 'Choisir un dossier', exact: true }).click();
  const toggle = page.getByRole('checkbox', { name: 'Sauvegarde automatique quotidienne' });
  await toggle.click();
  await expect(toggle).toBeChecked();
  const last = page.getByText('Dernière sauvegarde automatique réussie', { exact: false });
  await expect(last).toBeVisible();
  const firstDate = await last.textContent();

  await page.reload();
  await open.click();
  await expect(toggle).toBeChecked();
  await expect(last).toHaveText(firstDate!);
  const list = page.getByRole('button', { name: 'Voir les sauvegardes du dossier' });
  const versions = page.getByLabel('Version à ouvrir').locator('option');
  await list.click();
  await expect(versions).toHaveCount(1);

  await page.evaluate(() => localStorage.setItem('test-backup-permission', 'revoked'));
  await page.clock.fastForward(25 * 60 * 60 * 1000);
  await expect(page.getByText('Sauvegarde en attente.', { exact: false })).toBeVisible();
  await expect(last).toHaveText(firstDate!);
  await page.getByRole('button', { name: 'Réessayer la sauvegarde automatique' }).click();
  await expect(last).not.toHaveText(firstDate!);
  await list.click();
  await expect(versions).toHaveCount(2);

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await page.clock.fastForward(25 * 60 * 60 * 1000);
  await list.click();
  await expect(versions).toHaveCount(2);
});

test('migre le catalogue et réutilise un média sans modifier les occurrences existantes', async ({ page }) => {
  await page.goto('/embed/');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('myopenflux-local', 60);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      const db = request.result;
      const playlists = db.createObjectStore('playlists', { keyPath: 'id' });
      playlists.createIndex('updatedAt', 'updatedAt');
      playlists.createIndex('libraryId', 'libraryId');
      const bodies = db.createObjectStore('playlistBodies', { keyPath: 'id' });
      db.createObjectStore('follows', { keyPath: 'key' }).createIndex('followedAt', 'followedAt');
      db.createObjectStore('watchLater', { keyPath: 'key' }).createIndex('savedAt', 'savedAt');
      db.createObjectStore('preferences', { keyPath: 'key' });
      db.createObjectStore('drafts', { keyPath: 'key' });
      db.createObjectStore('libraries', { keyPath: 'id' }).createIndex('createdAt', 'createdAt');
      for (const [index, title] of ['Son original', 'Titre dans une autre playlist'].entries()) {
        const id = 'ancien-' + index;
        playlists.add({ id, name: 'Playlist ' + (index + 1), updatedAt: index + 10, count: 1 });
        bodies.add({ id, autoNext: false, entries: [{
          id: 'média-' + index, source: 'native', kind: 'audio', title, url: 'https://media.example.test/a.wav',
        }] });
      }
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
  }));

  await setup(page);
  await page.getByRole('button', { name: 'Ouvrir le catalogue' }).click();
  const catalog = page.getByRole('region', { name: 'Catalogue de médias' });
  await expect(catalog.getByRole('listitem')).toHaveCount(1);
  await catalog.getByRole('button', { name: 'Modifier la fiche : Son original' }).click();
  await catalog.getByLabel('Titre dans le catalogue').fill('Son édité');
  await catalog.getByLabel('Description privée').fill('Note du catalogue à conserver en privé');
  await catalog.getByLabel('Tags séparés par des virgules').fill('écoute, courts');
  await catalog.getByRole('button', { name: 'Enregistrer la fiche' }).click();
  await catalog.getByRole('searchbox').fill('ecoute');
  await catalog.getByRole('button', { name: 'Ajouter à la file : Son édité' }).click();
  await page.getByLabel('Nom de la playlist').fill('Réutilisation');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await catalog.getByRole('button', { name: 'Archiver : Son édité' }).click();
  await expect(catalog.getByText('Aucun résultat.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Playlist 2 1 média', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Titre dans une autre playlist Audio direct', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Réutilisation 1 média', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Son édité Audio direct', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Publier la playlist Réutilisation' }).click();
  const publication = page.getByRole('region', { name: 'Publier « Réutilisation »' });
  await expect(publication.getByText('Note du catalogue à conserver en privé')).toHaveCount(0);
  await catalog.getByRole('button', { name: 'Médias archivés' }).click();
  await catalog.getByRole('button', { name: 'Restaurer : Son édité' }).click();
  await catalog.getByRole('button', { name: 'Médias archivés' }).click();
  await expect(catalog.getByRole('button', { name: 'Ajouter à la file : Son édité' })).toBeVisible();
});

test('personnalise la couverture d’une médiathèque et la retrouve après restauration', async ({ browser, page }) => {
  await page.goto('/#/');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1600;
    canvas.height = 900;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#77d6b2';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Voyages sonores');
  await page.getByText('Apparence et description', { exact: true }).click();
  await page.getByLabel('Description de la médiathèque').fill('Musiques et récits de voyage');
  await page.getByLabel('Crédit ou signature').fill('Sélection personnelle');
  await choose(page, 'Couleur de la médiathèque', 'Océan');
  await page.getByLabel('Image de couverture').setInputFiles({
    name: 'cassée.png', mimeType: 'image/png', buffer: Buffer.from('pas une image'),
  });
  await expect(page.getByRole('alert')).toHaveText('Cette image est illisible. Choisis un autre fichier.');
  await page.getByLabel('Image de couverture').setInputFiles({
    name: 'voyages.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64'),
  });
  await expect(page.locator('.library-preview img')).toHaveJSProperty('naturalWidth', 1280);
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();

  const card = page.getByRole('button', { name: 'Voyages sonores 0 playlists', exact: true });
  await expect(card).toHaveAttribute('data-library-color', 'ocean');
  await expect(card.locator('img')).toHaveJSProperty('naturalHeight', 720);
  await page.reload();
  await card.click();
  await expect(page.getByText('Musiques et récits de voyage')).toBeVisible();
  await expect(page.getByText('Sélection personnelle')).toBeVisible();

  await page.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const download = await ready;
  const buffer = await readFile(await download.path());

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await viewer.goto('/#/');
    await viewer.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
    await viewer.getByLabel('Fichier de sauvegarde').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer });
    await viewer.getByRole('button', { name: 'Fusionner' }).click();
    const restored = viewer.getByRole('button', { name: 'Voyages sonores 0 playlists', exact: true });
    await expect(restored).toHaveAttribute('data-library-color', 'ocean');
    await expect(restored.locator('img')).toHaveJSProperty('naturalWidth', 1280);
    await restored.click();
    await expect(viewer.getByText('Musiques et récits de voyage')).toBeVisible();
    await viewer.getByRole('button', { name: 'Personnaliser la médiathèque' }).click();
    await viewer.getByRole('button', { name: 'Retirer la couverture' }).click();
    await viewer.getByRole('button', { name: 'Enregistrer la médiathèque' }).click();
    await expect(restored.locator('img')).toHaveCount(0);
    await expect(restored).toHaveAttribute('data-library-color', 'ocean');
  } finally {
    await recipient.close();
  }
});

test('une playlist garde sa couverture après rechargement et restauration, et peut la perdre', async ({ browser, page }) => {
  await setup(page);
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 800;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#e8745a';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await page.getByLabel('Nom de la playlist').fill('Avec couverture');
  await openPlaylistAppearance(page);
  await page.getByLabel('Couverture de la playlist').setInputFiles({ name: 'cassée.png', mimeType: 'image/png', buffer: Buffer.from('pas une image') });
  await expect(page.getByRole('alert')).toHaveText('Cette image est illisible. Choisis un autre fichier.');
  await page.getByLabel('Couverture de la playlist').setInputFiles({ name: 'carre.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.locator('.library-cover')).toHaveJSProperty('naturalWidth', 800);
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await expect(page.getByText('Modifications non enregistrées')).toHaveCount(0);

  const card = (target: Page) => target.locator('.playlist-card').filter({ hasText: 'Avec couverture' });
  await page.goto('/#/explorer');
  await expect(card(page).locator('.cover-grid[data-custom="true"] img')).toHaveJSProperty('naturalWidth', 800);
  await page.reload();
  await expect(card(page).locator('.cover-grid[data-custom="true"] img')).toHaveJSProperty('naturalWidth', 800);

  await page.goto('/#/');
  await page.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const download = await ready;
  const buffer = await readFile(await download.path());
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await setup(viewer);
    await viewer.goto('/#/');
    await viewer.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
    await viewer.getByLabel('Fichier de sauvegarde').setInputFiles({ name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer });
    await viewer.getByRole('button', { name: 'Fusionner' }).click();
    await viewer.goto('/#/explorer');
    await expect(card(viewer).locator('.cover-grid[data-custom="true"] img')).toHaveJSProperty('naturalWidth', 800);
  } finally {
    await recipient.close();
  }

  page.once('dialog', dialog => void dialog.accept()); // la file de l'éditeur est remplacée par celle de la playlist ouverte
  await page.goto('/#/studio?playlist=' + (await page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => { const open = indexedDB.open('myopenflux-local'); open.onsuccess = () => resolve(open.result); open.onerror = () => reject(open.error); });
    const rows = await new Promise<{ id: string }[]>(resolve => { const request = database.transaction('playlists').objectStore('playlists').getAll(); request.onsuccess = () => resolve(request.result); });
    database.close();
    return rows[0].id;
  })));
  await openPlaylistAppearance(page);
  await page.getByRole('button', { name: 'Retirer la couverture de la playlist' }).click();
  await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  await expect(card(page).locator('.cover-grid[data-custom="true"]')).toHaveCount(0);
});

test('duplique une médiathèque puis restaure sa copie archivée depuis une sauvegarde', async ({ browser, page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Voyages');
  await page.getByText('Apparence et description', { exact: true }).click();
  await page.getByLabel('Crédit ou signature').fill('Sélection personnelle');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await add(page, 'https://media.example.test/voyages.wav', 'Audio des voyages');
  await page.getByLabel('Nom de la playlist').fill('Escales');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.getByRole('button', { name: 'Dupliquer la médiathèque' }).click();
  const copy = page.getByRole('button', { name: 'Voyages (copie) 1 playlist', exact: true });
  await expect(copy).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Sélection personnelle')).toBeVisible();
  await page.getByRole('button', { name: 'Escales 1 média', exact: true }).click();
  await page.getByLabel('Nom de la playlist').fill('Escales revisitées');
  await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
  await expect(page.getByRole('button', { name: 'Escales revisitées 1 média', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Archiver la médiathèque' }).click();
  await expect(copy).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Toutes les playlists 1 playlist' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Escales 1 média', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Escales revisitées 1 média' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mettre à jour la playlist' })).toBeDisabled();

  await page.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const download = await ready;
  const buffer = await readFile(await download.path());

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await setup(viewer);
    await viewer.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
    await viewer.getByLabel('Fichier de sauvegarde').setInputFiles({
      name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer,
    });
    await viewer.getByRole('button', { name: 'Fusionner' }).click();
    await expect(viewer.getByRole('button', { name: 'Voyages (copie) 1 playlist', exact: true })).toHaveCount(0);
    await viewer.getByText('Médiathèques archivées (1)', { exact: true }).click();
    await viewer.getByRole('button', { name: 'Restaurer la médiathèque Voyages (copie)', exact: true }).click();
    await expect(viewer.getByRole('button', { name: 'Voyages (copie) 1 playlist', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await viewer.getByRole('button', { name: 'Escales revisitées 1 média', exact: true }).click();
    await expect(viewer.getByRole('button', { name: 'Audio des voyages Audio direct', exact: true })).toBeVisible();
    await viewer.getByRole('button', { name: 'Voyages 1 playlist', exact: true }).click();
    await expect(viewer.getByRole('button', { name: 'Escales 1 média', exact: true })).toBeVisible();
  } finally {
    await recipient.close();
  }
});

test('le bouton Ajouter ouvre la création et la zone accepte un fichier déposé', async ({ page }) => {
  await setup(page);
  await page.goto('/#/explorer');
  await page.getByRole('link', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Créer', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '1. Médias' })).toHaveAttribute('aria-current', 'step');
  const zone = page.getByRole('region', { name: 'Ajouter à la playlist' });
  await expect(zone).toBeVisible();
  // Le titre et le type n'apparaissent qu'une fois un lien saisi.
  await expect(zone.getByLabel('Titre facultatif')).toHaveCount(0);
  const wav = silentWav().toString('base64');
  const dataTransfer = await page.evaluateHandle(content => {
    const bytes = Uint8Array.from(atob(content), char => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], 'deposee.wav', { type: 'audio/wav' }));
    return transfer;
  }, wav);
  await zone.dispatchEvent('dragenter', { dataTransfer });
  await expect(zone.getByText('Lâche pour ajouter')).toBeVisible();
  await zone.dispatchEvent('drop', { dataTransfer });
  await expect(page.getByRole('textbox', { name: 'Titre du média 1' })).toHaveValue('deposee.wav');
  // Un second clic sur Ajouter garde la création ouverte à l'étape 1.
  await page.getByRole('button', { name: '2. Nom et apparence' }).click();
  await page.getByRole('link', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByRole('button', { name: '1. Médias' })).toHaveAttribute('aria-current', 'step');
});

test('compose une playlist dans le Studio à deux volets et conserve le brouillon entre les vues', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Ce test compare lui-même la mise en page bureau et mobile.');
  await setup(page);
  await add(page, 'https://media.example.test/a.wav', 'Premier média');
  await add(page, 'https://media.example.test/b.wav', 'Deuxième média');
  await page.getByRole('button', { name: 'Organiser', exact: true }).click();
  const catalog = page.getByRole('region', { name: 'Catalogue', exact: true });
  const playlist = page.getByRole('region', { name: 'Playlist en cours', exact: true });
  const desktopCatalog = await catalog.boundingBox();
  const desktopPlaylist = await playlist.boundingBox();
  expect(desktopPlaylist!.x).toBeGreaterThan(desktopCatalog!.x);
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileCatalog = await catalog.boundingBox();
  const mobilePlaylist = await playlist.boundingBox();
  // Sur téléphone, la playlist à organiser passe avant le catalogue.
  expect(mobileCatalog!.y).toBeGreaterThanOrEqual(mobilePlaylist!.y + mobilePlaylist!.height);
  expect(mobilePlaylist!.x).toBe(mobileCatalog!.x);
  await catalog.getByRole('searchbox').fill('deuxieme');
  await expect(catalog.getByRole('button', { name: 'Insérer : Premier média' })).toHaveCount(0);
  await catalog.getByRole('checkbox', { name: 'Sélectionner Deuxième média' }).check();
  await catalog.getByRole('searchbox').fill('premier');
  await catalog.getByRole('checkbox', { name: 'Sélectionner Premier média' }).check();
  await catalog.getByRole('button', { name: 'Insérer la sélection (2)' }).click();

  const editor = playlist.getByRole('list', { name: 'Ordre des médias dans le Studio' });
  await expect(editor.getByRole('listitem')).toHaveCount(4);
  await expect(editor.getByRole('textbox', { name: 'Titre du média 3' })).toHaveValue('Deuxième média');
  await playlist.getByRole('button', { name: 'Mosaïque', exact: true }).click();
  await expect(editor).toHaveAttribute('data-view', 'grid');
  await editor.getByRole('textbox', { name: 'Titre du média 4' }).fill('Piste de rappel');
  await editor.getByRole('textbox', { name: 'Titre du média 4' }).press('Enter');
  await editor.getByRole('button', { name: 'Monter Piste de rappel' }).click();
  await editor.getByRole('button', { name: 'Retirer du Studio : Deuxième média' }).last().click();
  await expect(editor.getByRole('listitem')).toHaveCount(3);
  await playlist.getByRole('button', { name: 'Liste', exact: true }).click();
  await expect(editor).toHaveAttribute('data-view', 'list');
  await expect(editor.getByRole('textbox', { name: 'Titre du média 3' })).toHaveValue('Piste de rappel');
  await page.getByRole('button', { name: /2\. Nom et apparence/ }).click();
  await playlist.getByLabel('Nom de la playlist').fill('Compilation Studio');
  await expect(playlist.getByText('Brouillon enregistré dans ce navigateur.')).toBeVisible();

  await page.reload();
  await expect(playlist.getByLabel('Nom de la playlist')).toHaveValue('Compilation Studio');
  await expect(editor.getByRole('textbox', { name: 'Titre du média 3' })).toHaveValue('Piste de rappel');
  await page.getByRole('button', { name: /1\. Médias/ }).click();
  await catalog.getByRole('searchbox').fill('deuxième');
  await catalog.getByRole('button', { name: 'Insérer : Deuxième média' }).click();
  await page.getByRole('button', { name: /3\. Enregistrer/ }).click();
  await playlist.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(playlist.getByText('Playlist enregistrée.')).toBeVisible();
  await page.getByRole('button', { name: 'Revenir à la lecture', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Compilation Studio 4 médias' })).toBeVisible();
  await expect(page.getByLabel('Nom de la playlist')).toHaveValue('Compilation Studio');
});

test('guide l’ajout par URL, propose un titre Vimeo et accepte plusieurs fichiers locaux', async ({ page }) => {
  await setup(page);
  const form = page.getByRole('form', { name: 'Ajouter un média' });
  const url = form.getByLabel('Lien du média');
  const title = form.getByLabel('Titre facultatif');
  const addButton = form.getByRole('button', { name: 'Ajouter à la file' });
  let vimeoRequests = 0;
  await page.route('https://vimeo.com/api/oembed.json?**', route => {
    vimeoRequests++;
    const input = new URL(route.request().url()).searchParams.get('url');
    expect(input).toBe('https://vimeo.com/98765');
    return route.fulfill({
      json: { title: 'Une piste Vimeo', author_name: 'Studio MOF' },
      headers: { 'Access-Control-Allow-Origin': '*' },
    });
  });
  await url.fill('https://media.example.test/Un-re%CC%81cit_voyage.wav?format=media');
  await expect(form.getByText('Fichier audio détecté')).toBeVisible();
  await expect(form.getByText('Lecture en audio', { exact: false })).toBeVisible();
  await expect(title).toHaveAttribute('placeholder', 'Un récit voyage');
  await addButton.click();
  const queue = page.getByRole('region', { name: 'File de lecture' });
  await expect(queue.getByRole('button', { name: 'Un récit voyage Audio direct', exact: true })).toBeVisible();

  await url.fill('https://www.instagram.com/example/');
  await expect(form.getByRole('link', { name: 'Ouvrir à la source' })).toHaveAttribute('href', 'https://www.instagram.com/example/');
  await addButton.click();
  await expect(form.getByRole('alert')).toContainText('Pour Instagram');

  await url.fill('https://player.vimeo.com/video/98765');
  await expect(form.getByText('Vidéo Vimeo', { exact: true })).toBeVisible();
  expect(vimeoRequests).toBe(0);
  await title.fill('Titre saisi');
  await form.getByRole('button', { name: 'Récupérer le titre Vimeo' }).click();
  await expect(form.getByText('Studio MOF')).toBeVisible();
  await expect(title).toHaveValue('Titre saisi');
  await form.getByRole('button', { name: 'Utiliser ce titre' }).click();
  await expect(title).toHaveValue('Une piste Vimeo');
  await addButton.click();
  await expect(queue.getByRole('button', { name: 'Une piste Vimeo Vimeo', exact: true })).toBeVisible();

  await page.getByLabel('Fichier audio ou vidéo').setInputFiles([
    { name: 'premier.wav', mimeType: 'audio/wav', buffer: silentWav() },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') },
    { name: 'second.wav', mimeType: 'audio/wav', buffer: silentWav() },
  ]);
  await expect(queue.getByRole('button', { name: 'premier.wav Fichier local', exact: true })).toBeVisible();
  await expect(queue.getByRole('button', { name: 'second.wav Fichier local', exact: true })).toBeVisible();
  await expect(queue.getByRole('alert')).toContainText('notes.txt');
});

test('lit un fichier Dropbox partagé après redirection et garde son lien dans la playlist', async ({ page, baseURL, browserName }) => {
  await setup(page);
  const dropbox = 'https://www.dropbox.com/scl/fi/fixture/Ma-piste.wav';
  const input = page.getByLabel('Lien du média');
  await input.fill('https://www.dropbox.com/scl/fo/fixture/dossier?rlkey=example');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByRole('alert')).toContainText('vers un fichier audio ou vidéo individuel');

  const direct = new URL('examples/signal.wav?from=dropbox-test', baseURL).href;
  const file = dropbox + '?rlkey=example&raw=1';
  // Playwright cannot fulfill a redirect in WebKit: serve the file directly there.
  const redirectable = browserName !== 'webkit';
  const wav = await readFile(new URL('../apps/web/public/examples/signal.wav', import.meta.url));
  await page.route(file, route => redirectable
    ? route.fulfill({ status: 302, headers: { location: direct } })
    : route.fulfill({ contentType: 'audio/wav', body: wav }));
  await input.fill(dropbox + '?rlkey=example&dl=0');
  await expect(page.getByText('Fichier Dropbox partagé', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Titre facultatif')).toHaveAttribute('placeholder', 'Ma piste');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByRole('button', { name: 'Ma piste Audio Dropbox', exact: true })).toBeVisible();
  await expect(page.locator('audio')).toHaveAttribute('src', file);
  const bytes = page.waitForResponse(redirectable ? direct : file);
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  expect((await bytes).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();

  const restricted = 'https://www.dropbox.com/s/restricted/Prive.wav';
  await page.route(restricted + '?raw=1', route => route.fulfill({ status: 403 }));
  await add(page, restricted, 'Piste inaccessible');
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ouvrir dans Dropbox' })).toHaveAttribute('href', restricted);

  await page.getByLabel('Nom de la playlist').fill('Fichiers partagés');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la playlist Fichiers partagés' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const data = JSON.parse(await readFile(await (await ready).path(), 'utf8'));
  expect(data.media[0].source).toEqual({ provider: 'direct', url: file });
});

test('ouvre un fichier Drive à la demande et conserve le lien dans une playlist partagée', async ({ page }) => {
  await setup(page);
  const input = page.getByLabel('Lien du média');
  await input.fill('https://drive.google.com/drive/folders/folder-id');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByRole('alert')).toContainText('vers un fichier individuel');

  const preview = 'https://drive.google.com/file/d/file-id/preview?resourcekey=0-public';
  const view = 'https://drive.google.com/file/d/file-id/view?resourcekey=0-public';
  let requests = 0;
  await page.route(preview, route => {
    requests++;
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><p>Aperçu Drive de test</p>' });
  });
  await input.fill('https://drive.google.com/open?id=file-id&resourcekey=0-public&usp=sharing');
  await page.getByLabel('Titre facultatif').fill('Piste Drive');
  await choose(page, 'Type de fichier Drive', 'Audio');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await add(page, 'https://media.example.test/apres-drive.wav', 'Audio suivant');
  const open = page.getByRole('button', { name: 'Afficher le lecteur Drive' });
  await expect(open).toBeVisible();
  expect(requests).toBe(0);
  await expect(page.getByRole('link', { name: 'Ouvrir dans Google Drive', exact: true })).toHaveAttribute('href', view);
  await open.click();
  const frame = page.locator('iframe[title="Lecteur Google Drive — Piste Drive"]');
  await expect(frame).toHaveAttribute('src', preview);
  await expect(frame.contentFrame().getByText('Aperçu Drive de test')).toBeVisible();
  expect(requests).toBe(1);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(frame).toHaveCount(0);
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/apres-drive.wav');

  await page.getByLabel('Nom de la playlist').fill('Drive et audio');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la playlist Drive et audio' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const data = JSON.parse(await readFile(await (await ready).path(), 'utf8'));
  expect(data.media[0]).toMatchObject({ type: 'audio', source: { provider: 'drive', url: view } });
  const catalog = 'https://catalog.example.test/drive.mof';
  await page.route(catalog, route => route.fulfill({ json: data, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.goto('/#/open?' + new URLSearchParams({ src: catalog }));
  await expect(open).toBeVisible();
  expect(requests).toBe(1);
  await expect(page.getByRole('link', { name: 'Ouvrir dans Google Drive', exact: true })).toHaveAttribute('href', view);
});

test('ajoute et partage des publications sociales qui s’ouvrent à la source', async ({ page }) => {
  await setup(page);
  const outboundRequests: string[] = [];
  page.on('request', request => {
    if (/instagram\.com|facebook\.com|x\.com/.test(request.url())) outboundRequests.push(request.url());
  });
  const instagram = 'https://www.instagram.com/reel/AbCd_12/';
  const facebook = 'https://www.facebook.com/watch/?v=12345678';
  const x = 'https://x.com/Info/status/123456789';
  await add(page, instagram + '?igsh=abc', 'Reel Instagram');
  await add(page, facebook + '&ref=share', 'Reportage Facebook');
  await add(page, 'https://twitter.com/Info/status/123456789/video/1?s=20', 'Publication sur X');
  await expect(page.getByRole('link', { name: 'Ouvrir sur Instagram', exact: true })).toHaveAttribute('href', instagram);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ouvrir sur Facebook', exact: true })).toHaveAttribute('href', facebook);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ouvrir sur X', exact: true })).toHaveAttribute('href', x);
  await expect(page.locator('iframe, video, audio')).toHaveCount(0);

  await page.getByLabel('Nom de la playlist').fill('Publications sociales');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la playlist Publications sociales' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const data = JSON.parse(await readFile(await (await ready).path(), 'utf8'));
  expect(data.media.map((media: { type: string; source: unknown }) => [media.type, media.source])).toEqual([
    ['link', { provider: 'instagram', url: instagram }],
    ['link', { provider: 'facebook', url: facebook }],
    ['link', { provider: 'x', url: x }],
  ]);
  const catalog = 'https://catalog.example.test/social.mof';
  await page.route(catalog, route => route.fulfill({ json: data, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.goto('/#/open?' + new URLSearchParams({ src: catalog }));
  await expect(page.getByRole('link', { name: 'Ouvrir sur Instagram', exact: true })).toHaveAttribute('href', instagram);
  await page.getByRole('button', { name: 'Suivant', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Ouvrir sur Facebook', exact: true })).toHaveAttribute('href', facebook);
  expect(outboundRequests).toEqual([]);
});

test('explore et filtre ses collections sans interrompre la session du lecteur', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Voyages');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await add(page, 'https://media.example.test/voyages.wav', 'Récit de voyage');
  await addFavorite(page, 'Récit de voyage');
  await page.getByLabel('Nom de la playlist').fill('Escales');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.locator('audio').evaluate(audio => { audio.dataset.session = 'original'; });

  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await nav.getByRole('link', { name: 'Explorer' }).click();
  const explorer = page.getByRole('region', { name: 'Explorer' });
  await explorer.getByRole('searchbox').fill('recit');
  await openFilters(explorer);
  await choose(explorer, 'Médiathèque', 'Voyages');
  await explorer.getByRole('group', { name: 'Type de média', exact: true }).getByText('Vidéo', { exact: true }).click();
  await expect(explorer.getByText('Aucun résultat pour cette recherche.')).toBeVisible();
  await explorer.getByRole('group', { name: 'Type de média', exact: true }).getByText('Audio', { exact: true }).click();
  await expect(explorer.getByRole('button', { name: 'Récit de voyage Audio direct', exact: true })).toBeVisible();
  await expect(explorer.getByRole('link', { name: 'Escales Voyages · 1 média', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  await nav.getByRole('link', { name: 'Ma bibliothèque' }).click();
  const library = page.getByRole('region', { name: 'Ma bibliothèque' });
  await expect(page.locator('audio')).toHaveAttribute('data-session', 'original');
  await library.getByRole('link', { name: 'Favoris 1' }).click();
  await expect(page.getByRole('region', { name: 'Favoris', exact: true }).getByRole('button', { name: 'Lire Récit de voyage' })).toBeVisible();
  await library.getByRole('link', { name: 'Toutes mes collections' }).click();
  await library.getByRole('button', { name: 'Voyages 1 playlist' }).click();
  await library.getByRole('link', { name: 'Escales 1 média' }).click();
  await expect(nav.getByRole('link', { name: 'Créer' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('button', { name: 'Escales 1 média' })).toHaveAttribute('aria-current', 'true');
});

test('Explorer garde les filtres dans un panneau et montre ceux qui sont actifs', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/a.wav', 'Un son');
  await add(page, 'https://media.example.test/b.mp4', 'Une image', 'video');
  await page.goto('/#/explorer');
  const explorer = page.getByRole('region', { name: 'Explorer' });
  const type = explorer.getByRole('group', { name: 'Type de média', exact: true });
  await expect(explorer.getByRole('button', { name: /^Un son/ })).toBeVisible();
  await expect(type).toBeHidden();

  await openFilters(explorer);
  // Tout le panneau est visible sans que l'utilisateur ait à faire défiler la page.
  await expect(explorer.locator('.filters-popover')).toBeInViewport({ ratio: 0.99 });
  await choose(explorer, 'Type de média', 'Audio');
  await page.keyboard.press('Escape');
  await expect(type).toBeHidden();
  await expect(explorer.locator('.filters-panel summary')).toBeFocused();
  await expect(explorer.getByRole('button', { name: /^Une image/ })).toHaveCount(0);

  await explorer.getByRole('button', { name: 'Retirer le filtre : Audio' }).click();
  await expect(explorer.getByRole('button', { name: /^Une image/ })).toBeVisible();
  await expect(explorer.getByRole('list', { name: 'Filtres actifs' })).toHaveCount(0);

  await openFilters(explorer);
  await choose(explorer, 'État de lecture', 'Terminés');
  await explorer.getByRole('button', { name: 'Tout effacer' }).click();
  await explorer.getByRole('button', { name: 'Fermer les filtres' }).click();
  await expect(type).toBeHidden();
  await openFilters(explorer);
  await page.mouse.click(5, 5);
  await expect(type).toBeHidden();
  await expect(page).toHaveURL(/#\/explorer$/);
  await expect(explorer.getByRole('button', { name: /^Un son/ })).toBeVisible();
});

test('crée une médiathèque depuis Ma bibliothèque et signale un nom déjà pris', async ({ page }) => {
  await page.goto('/#/bibliotheque');
  const library = page.getByRole('region', { name: 'Ma bibliothèque' });
  await library.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await expect(library.getByLabel('Nom de la médiathèque')).toBeFocused();
  await library.getByLabel('Nom de la médiathèque').fill('Général');
  await library.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(library.getByRole('alert')).toHaveText('Une médiathèque porte déjà ce nom.');
  await library.getByLabel('Nom de la médiathèque').fill('Voyages');
  await library.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(library.getByRole('button', { name: 'Voyages 0 playlist' })).toHaveAttribute('aria-pressed', 'true');
  await library.getByRole('link', { name: 'Y ranger des playlists' }).click();
  await expect(page.getByRole('button', { name: 'Voyages 0 playlist' })).toHaveAttribute('aria-pressed', 'true');
});

test('la sélection Explorer charge ses médias de démonstration depuis son propre hébergement', async ({ page }) => {
  await page.goto('/#/demo');
  await expect(page.getByRole('heading', { name: 'Sélection de démonstration' })).toBeVisible();
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', /\/examples\/signal\.wav$/);
  const video = await page.request.get('/examples/flux.mp4');
  expect(video.ok()).toBe(true);
});

test('recalcule une playlist intelligente à partir des favoris et restaure ses critères', async ({ browser, page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/voyage-a.wav', 'Voyage sonore');
  await add(page, 'https://media.example.test/voyage-b.wav', 'Voyage en mer');
  await add(page, 'https://media.example.test/voyage.mp4', 'Voyage en images', 'video');
  const firstFavorite = favoriteStar(page, 'Voyage sonore');
  await addFavorite(page, 'Voyage sonore');
  await expect(firstFavorite).toHaveAttribute('aria-pressed', 'true');

  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await nav.getByRole('link', { name: 'Explorer' }).click();
  const explorer = page.getByRole('region', { name: 'Explorer' });
  await explorer.getByRole('searchbox').fill('voyage');
  await openFilters(explorer);
  await explorer.getByRole('group', { name: 'Sélection', exact: true }).getByText('Favoris', { exact: true }).click();
  await expect(explorer.getByRole('button', { name: 'Voyage sonore Audio direct' })).toBeVisible();
  await expect(explorer.getByRole('button', { name: 'Voyage en mer Audio direct' })).toHaveCount(0);
  await explorer.getByRole('button', { name: 'Créer une playlist intelligente' }).click();
  await explorer.getByLabel('Nom de la playlist intelligente').fill('Escales automatiques');
  await explorer.getByRole('button', { name: 'Enregistrer la playlist intelligente' }).click();
  await explorer.getByRole('link', { name: 'Retrouver ma playlist intelligente' }).click();
  const library = page.getByRole('region', { name: 'Ma bibliothèque' });
  await expect(library.getByRole('link', { name: 'Escales automatiques 1 média', exact: true })).toBeVisible();

  await nav.getByRole('link', { name: 'Créer' }).click();
  const secondFavorite = favoriteStar(page, 'Voyage en mer');
  await addFavorite(page, 'Voyage en mer');
  await expect(secondFavorite).toHaveAttribute('aria-pressed', 'true');
  await nav.getByRole('link', { name: 'Ma bibliothèque' }).click();
  await expect(library.getByRole('link', { name: 'Escales automatiques 2 médias', exact: true })).toBeVisible();

  await library.getByRole('button', { name: 'Modifier les critères de Escales automatiques' }).click();
  await library.getByRole('group', { name: 'Type de média', exact: true }).getByText('Vidéo', { exact: true }).click();
  await library.getByRole('group', { name: 'Sélection', exact: true }).getByText('Tous les médias', { exact: true }).click();
  await library.getByRole('button', { name: 'Enregistrer les critères' }).click();
  await library.getByRole('link', { name: 'Escales automatiques 1 média', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Escales automatiques', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Voyage en images Vidéo directe', exact: true })).toBeVisible();

  await nav.getByRole('link', { name: 'Créer' }).click();
  await closeStudio(page);
  await page.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const download = await ready;
  const buffer = await readFile(await download.path());

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await setup(viewer);
    await viewer.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
    await viewer.getByLabel('Fichier de sauvegarde').setInputFiles({
      name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer,
    });
    await viewer.getByRole('button', { name: 'Fusionner' }).click();
    await viewer.getByRole('navigation').getByRole('link', { name: 'Ma bibliothèque' }).click();
    await viewer.getByRole('link', { name: 'Escales automatiques 1 média', exact: true }).click();
    await expect(viewer.getByRole('button', { name: 'Voyage en images Vidéo directe', exact: true })).toBeVisible();
  } finally {
    await recipient.close();
  }
});

test('reprend un fichier à sa dernière position et restaure son historique depuis une sauvegarde privée', async ({ browser, page }) => {
  await setup(page);
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'longue-écoute.wav', mimeType: 'audio/wav', buffer: silentWav(45),
  });
  await add(page, 'https://media.example.test/non-vu.wav', 'Pas encore écouté');
  await setAutoNext(page, false);
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.locator('audio').evaluate(audio => { (audio as HTMLAudioElement).currentTime = 18.2; });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();

  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await nav.getByRole('link', { name: 'Ma bibliothèque' }).click();
  await page.getByRole('link', { name: 'Historique 1', exact: true }).click();
  const history = page.getByRole('region', { name: 'Historique de lecture' });
  await expect(history.getByRole('button', { name: 'Reprendre longue-écoute.wav' })).toContainText('0:18');

  await nav.getByRole('link', { name: 'Explorer' }).click();
  const explorer = page.getByRole('region', { name: 'Explorer' });
  await openFilters(explorer);
  await choose(explorer, 'État de lecture', 'À terminer');
  await expect(explorer.getByRole('button', { name: 'longue-écoute.wav Fichier local' })).toBeVisible();
  await expect(explorer.getByRole('button', { name: 'Pas encore écouté Audio direct' })).toHaveCount(0);
  await choose(explorer, 'État de lecture', 'Non vus ou non écoutés');
  await expect(explorer.getByRole('button', { name: 'Pas encore écouté Audio direct' })).toBeVisible();
  await expect(explorer.getByRole('button', { name: 'longue-écoute.wav Fichier local' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await nav.getByRole('link', { name: 'Créer' }).click();
  // On mobile the app scrolls to the top after a view change: let it settle before clicking.
  await expect(nav.getByRole('link', { name: 'Créer' })).toHaveAttribute('aria-current', 'page');
  const backupButton = page.getByRole('button', { name: 'Sauvegarder ou restaurer' });
  await backupButton.scrollIntoViewIfNeeded();
  await backupButton.click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger la sauvegarde' }).click();
  const download = await ready;
  const buffer = await readFile(await download.path());

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await setup(viewer);
    await viewer.getByRole('button', { name: 'Sauvegarder ou restaurer' }).click();
    await viewer.getByLabel('Fichier de sauvegarde').setInputFiles({
      name: download.suggestedFilename(), mimeType: 'application/octet-stream', buffer,
    });
    await viewer.getByRole('button', { name: 'Fusionner' }).click();
    await viewer.getByRole('navigation').getByRole('link', { name: 'Ma bibliothèque' }).click();
    await viewer.getByRole('link', { name: 'Historique 1', exact: true }).click();
    const restored = viewer.getByRole('region', { name: 'Historique de lecture' });
    await restored.getByRole('button', { name: 'Reprendre longue-écoute.wav' }).click();
    const audio = viewer.locator('audio');
    await expect.poll(() => audio.evaluate(element => (element as HTMLAudioElement).currentTime)).toBeGreaterThanOrEqual(18);
    await expect(viewer.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await audio.evaluate(element => {
      const current = element as HTMLAudioElement;
      current.currentTime = current.duration - .1;
    });
    await expect(restored.getByRole('button', { name: 'Relire longue-écoute.wav' })).toContainText('Terminé');
    await restored.getByRole('button', { name: 'Retirer longue-écoute.wav de l’historique' }).click();
    await expect(restored.getByText('Tes lectures récentes s’afficheront ici.')).toBeVisible();
  } finally {
    await recipient.close();
  }
});

test('pilote la lecture depuis la barre mobile sans recréer le lecteur quand on change d’écran', async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    const page = await phone.newPage();
    await setup(page);
    await page.route('https://media.example.test/mobile-*.wav', route =>
      route.fulfill({ contentType: 'audio/wav', body: silentWav(45) }));
    await add(page, 'https://media.example.test/mobile-a.wav', 'Premier titre mobile');
    await add(page, 'https://media.example.test/mobile-b.wav', 'Deuxième titre mobile');
    await page.getByRole('region', { name: 'Lecteur multisource' }).getByRole('button', { name: 'Lire', exact: true }).click();
    await page.locator('audio').evaluate(audio => { audio.dataset.session = 'same'; });

    const nav = page.getByRole('navigation', { name: 'Navigation principale' });
    await nav.getByRole('link', { name: 'Ma bibliothèque' }).click();
    const mini = page.getByRole('region', { name: 'Mini-lecteur' });
    await expect(mini.getByRole('button', { name: 'Ouvrir le lecteur : Premier titre mobile', exact: true })).toBeVisible();
    await expect(page.locator('audio')).toHaveAttribute('data-session', 'same');
    await expect.poll(async () => {
      const box = await nav.boundingBox();
      return box ? Math.round(box.y + box.height) : 0;
    }).toBe(844);
    await mini.getByRole('button', { name: 'Pause dans le mini-lecteur' }).click();
    await expect(mini.getByRole('button', { name: 'Lire dans le mini-lecteur' })).toBeVisible();
    await mini.getByRole('button', { name: 'Lire dans le mini-lecteur' }).click();
    await expect(mini.getByRole('button', { name: 'Pause dans le mini-lecteur' })).toBeVisible();
    await expect(page.locator('audio')).toHaveAttribute('data-session', 'same');
    await mini.getByRole('button', { name: 'Média suivant dans le mini-lecteur' }).click();
    await expect(page.locator('audio')).toHaveCount(1);
    await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/mobile-b.wav');
    await mini.getByRole('button', { name: 'Ouvrir le lecteur : Deuxième titre mobile' }).click();
    await expect(page.getByRole('region', { name: 'Lecteur multisource' })).toBeFocused();

    await nav.getByText('Plus', { exact: true }).click();
    await nav.getByRole('link', { name: 'Sauvegarde et restauration' }).click();
    await expect(page.getByRole('region', { name: 'Sauvegarde de mon espace' })).toBeFocused();
    await expect(nav.getByRole('link', { name: 'Créer' })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/mobile-b.wav');

    await page.setViewportSize({ width: 844, height: 390 });
    await expect.poll(async () => {
      const box = await nav.boundingBox();
      return box ? Math.round(box.y + box.height) : 0;
    }).toBe(390);
  } finally {
    await phone.close();
  }
});

test('conserve le thème et le choix de passer les médias indisponibles sans enregistrer l’historique', async ({ page }) => {
  await setup(page, true);
  await add(page, 'https://youtu.be/abcdefghijk', 'Source avec restriction');
  await add(page, 'https://media.example.test/settings.wav', 'Audio de remplacement');

  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await openSettings(page);
  const settings = page.getByRole('region', { name: 'Paramètres', exact: true });
  await choose(settings, 'Thème', 'Clair');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('.workspace-logo-light')).toBeVisible();
  // Emulated mobile Chromium can drop a click that follows Playwright's own scroll; scroll first.
  const skipUnavailable = settings.getByRole('checkbox', { name: 'Passer les médias indisponibles' });
  await skipUnavailable.scrollIntoViewIfNeeded();
  await skipUnavailable.check();
  await settings.getByRole('checkbox', { name: 'Enregistrer l’historique de lecture' }).uncheck();
  await expect(page.getByText('Brouillon enregistré dans ce navigateur.')).toBeHidden();

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(settings.getByRole('checkbox', { name: 'Passer les médias indisponibles' })).toBeChecked();
  await expect(settings.getByRole('checkbox', { name: 'Enregistrer l’historique de lecture' })).not.toBeChecked();
  // The hint depends on the browser (Chrome, Safari, Firefox, Android, iOS): only check it is shown.
  await expect(settings.locator('.install-hint')).not.toBeEmpty();
  await page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: async () => {
        window.dispatchEvent(new Event('appinstalled'));
        return { outcome: 'accepted' };
      },
    });
    window.dispatchEvent(event);
  });
  await settings.getByRole('button', { name: 'Installer MyOpenFlux' }).click();
  await expect(settings.getByText('MyOpenFlux est installé.')).toBeVisible();

  await nav.getByRole('link', { name: 'Créer', exact: true }).click();
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.getByText('« Source avec restriction » était indisponible.', { exact: false })).toBeVisible();
  await expect(page.locator('audio')).toHaveAttribute('src', 'https://media.example.test/settings.wav');
  await expect(page.getByRole('status')).toHaveText('Fin de la file.');
  await nav.getByRole('link', { name: 'Ma bibliothèque' }).click();
  await expect(page.getByRole('link', { name: 'Historique 0', exact: true })).toBeVisible();
});

test('partage, exporte en HTML et suit une médiathèque publique', async ({ browser, page, baseURL, browserName }, testInfo) => {
  await setup(page);
  await serveBuild(page, baseURL);
  await page.goto(htmlExportHost + '/#/');
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Voyages publics');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({
    name: 'voix-privee.wav', mimeType: 'audio/wav', buffer: silentWav(),
  });
  await add(page, 'https://media.example.test/littoral.wav', 'Balade au littoral');
  await page.getByLabel('Nom de la playlist').fill('Littoral');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Littoral 2 médias', exact: true })).toBeVisible();

  await add(page, 'https://media.example.test/montagne.wav', 'Balade en montagne');
  await page.getByLabel('Nom de la playlist').fill('Montagne');
  await page.getByRole('button', { name: 'Enregistrer une copie' }).click();
  await expect(page.getByRole('button', { name: 'Montagne 3 médias', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Publier la médiathèque' }).click();
  const panel = page.getByRole('region', { name: 'Publier « Voyages publics »' });
  await panel.getByText('Littoral · 1 média publiable', { exact: true }).click();
  await expect(panel.getByText('voix-privee.wav', { exact: true }).last()).toBeVisible();
  const htmlReady = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Télécharger la médiathèque HTML' }).click();
  const htmlDownload = await htmlReady;
  expect(htmlDownload.suggestedFilename()).toMatch(/\.html$/);
  const htmlPath = testInfo.outputPath(htmlDownload.suggestedFilename());
  await htmlDownload.saveAs(htmlPath);
  expect(await readFile(htmlPath, 'utf8')).not.toContain('voix-privee.wav');

  const ready = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const download = await ready;
  const bytes = await readFile(await download.path(), 'utf8');
  expect(bytes).not.toContain('voix-privee.wav');
  const data = JSON.parse(bytes);
  expect(data.kind).toBe('library');
  expect(data.playlists.map((playlist: { title: string; items: unknown[] }) => [playlist.title, playlist.items.length])).toEqual([
    ['Montagne', 2], ['Littoral', 1],
  ]);
  const address = 'https://catalog.example.test/' + download.suggestedFilename();
  const provide = (route: import('@playwright/test').Route) => route.fulfill({
    json: data, headers: { 'Access-Control-Allow-Origin': '*' },
  });
  await page.route(address, provide);
  await panel.getByLabel('Adresse HTTPS du fichier publié').fill(address);
  await panel.getByRole('button', { name: 'Vérifier et créer le lien' }).click();
  const linkField = panel.getByLabel('Lien de lecture');
  await expect(linkField).toBeVisible();
  const savedLink = await linkField.inputValue();
  await panel.getByRole('button', { name: 'Fermer', exact: true }).click();
  await page.getByRole('button', { name: 'Publier la médiathèque' }).click();
  await expect(panel.getByLabel('Adresse HTTPS du fichier publié')).toHaveValue(address);
  await panel.getByRole('button', { name: 'Vérifier et créer le lien' }).click();
  await expect(linkField).toHaveValue(savedLink);

  const recipient = await browser.newContext();
  try {
    const viewer = await recipient.newPage();
    await setup(viewer);
    await serveBuild(viewer, baseURL);
    const requests: string[] = [];
    viewer.on('request', request => { if (request.url().startsWith('https:')) requests.push(request.url()); });
    await viewer.goto(pathToFileURL(htmlPath).href);
    await expect(viewer.getByRole('heading', { name: 'Voyages publics', exact: true })).toBeVisible();
    expect(requests).toEqual([]);
    await viewer.getByText('Montagne · 2 médias', { exact: true }).click();
    await viewer.getByRole('button', { name: 'Lire : Balade en montagne', exact: true }).click();
    await expect(viewer.locator('audio')).toHaveAttribute('src', 'https://media.example.test/montagne.wav');
    await viewer.getByText('Littoral · 1 média', { exact: true }).click();
    const littoral = viewer.locator('details').filter({ has: viewer.locator('summary').filter({ hasText: /^Littoral/ }) });
    await littoral.getByRole('button', { name: 'Ouvrir le lecteur de la playlist' }).click();
    await expect(viewer.locator('audio')).toHaveCount(0);
    await expect(littoral.locator('iframe[title="Lecteur MyOpenFlux"]')).toHaveAttribute('src', /\/embed\/#\/open\?/);
    // Playwright's Firefox never loads a routed https iframe inside a file:// page.
    if (browserName !== 'firefox') {
      const embed = littoral.frameLocator('iframe[title="Lecteur MyOpenFlux"]');
      await expect(embed.getByRole('heading', { name: 'Littoral', exact: true })).toBeVisible();
      await expect(embed.getByRole('button', { name: 'Balade au littoral', exact: true })).toBeVisible();
    }
    expect(requests.every(url => !url.includes('.mof'))).toBe(true);

    await viewer.route(address, provide);
    await viewer.goto(await linkField.inputValue());
    await expect(viewer.getByRole('heading', { name: 'Voyages publics', exact: true })).toBeVisible();
    await viewer.getByRole('button', { name: 'Montagne 2 médias', exact: true }).click();
    await viewer.getByRole('button', { name: 'Balade en montagne Audio direct', exact: true }).click();
    await expect(viewer.locator('audio')).toHaveAttribute('src', 'https://media.example.test/montagne.wav');
    await viewer.getByRole('button', { name: 'Suivre', exact: true }).click();
    await expect(viewer.getByRole('button', { name: 'Ne plus suivre', exact: true })).toBeVisible();
    await viewer.getByRole('link', { name: 'Ouvrir mon espace' }).click();
    await expect(viewer.getByRole('heading', { name: 'Médiathèques suivies' })).toBeVisible();
    const followed = viewer.getByRole('link', { name: 'Voyages publics 2 playlists' });
    data.playlists.shift();
    data.revision++;
    await followed.click();
    await expect(viewer.getByRole('button', { name: 'Littoral 1 média', exact: true })).toBeVisible();
    await expect(viewer.getByRole('button', { name: 'Montagne 2 médias', exact: true })).toHaveCount(0);
  } finally {
    await recipient.close();
  }
});

test('copie une médiathèque publique et conserve la copie indépendante après une mise à jour', async ({ page }) => {
  await setup(page);
  const address = 'https://catalog.example.test/copie.mof';
  const date = '2026-12-19T00:00:00Z';
  const data = {
    schemaVersion: '1.0', kind: 'library', id: 'public-copie', revision: 1, updatedAt: date,
    library: { id: 'escales', name: 'Les escales' },
    playlists: [
      { id: 'p1', title: 'Récits', items: [{ id: 'i1', mediaId: 'm1' }] },
      { id: 'p2', title: 'Entretiens', items: [{ id: 'i1', mediaId: 'm2' }] },
    ],
    media: [
      { id: 'm1', type: 'audio', title: 'Sur la côte', source: { provider: 'direct', url: 'https://media.example.test/cote.wav' } },
      { id: 'm2', type: 'audio', title: 'Discussion', source: { provider: 'direct', url: 'https://media.example.test/discussion.wav' } },
    ],
  };
  await page.route(address, route => route.fulfill({ json: data, headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.goto('/#/mediatheque?' + new URLSearchParams({ src: address }));
  await page.getByRole('button', { name: 'Suivre', exact: true }).click();
  await page.getByRole('button', { name: 'Copier dans ma bibliothèque' }).click();
  await expect(page.getByText('Copie enregistrée.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ne plus suivre', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Ouvrir « Les escales (copie) »' }).click();
  const library = page.getByRole('region', { name: 'Ma bibliothèque' });
  await expect(library.getByRole('button', { name: 'Les escales (copie) 2 playlists' })).toHaveAttribute('aria-pressed', 'true');
  await library.getByRole('link', { name: 'Récits 1 média', exact: true }).click();
  await expect(page.getByLabel('Nom de la playlist')).toHaveValue('Récits');
  await page.getByLabel('Nom de la playlist').fill('Récits personnels');
  await page.getByRole('button', { name: 'Mettre à jour la playlist' }).click();
  await expect(page.getByText('Playlist enregistrée.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Récits personnels 1 média' })).toBeVisible();

  data.playlists.pop();
  data.revision++;
  await page.getByRole('navigation').getByRole('link', { name: 'Ma bibliothèque' }).click();
  await library.getByRole('link', { name: 'Les escales 2 playlists', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Récits 1 média', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entretiens 1 média', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Ouvrir mon espace' }).click();
  await library.getByRole('button', { name: 'Les escales (copie) 2 playlists' }).click();
  await expect(library.getByRole('link', { name: 'Récits personnels 1 média', exact: true })).toBeVisible();
  await expect(library.getByRole('link', { name: 'Entretiens 1 média', exact: true })).toBeVisible();
  await expect(library.getByRole('link', { name: 'Les escales 1 playlist', exact: true })).toBeVisible();
});

test('les miniatures YouTube sont coupées par défaut et s’activent depuis les paramètres', async ({ page }) => {
  await setup(page);
  let thumbnailRequests = 0;
  await page.route('https://i.ytimg.com/**', route => {
    thumbnailRequests++;
    return route.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"><rect width="16" height="9" fill="#c00"/></svg>' });
  });
  await add(page, 'https://www.youtube.com/watch?v=abcdefghijk', 'Voyage filmé');

  // Par défaut, aucune requête vers YouTube : la vignette générée localement s'affiche.
  await page.goto('/#/explorer');
  const card = page.getByRole('region', { name: 'Explorer' }).locator('.media-card', { hasText: 'Voyage filmé' });
  await expect(card.locator('.thumb')).toBeVisible();
  await expect(page.locator('.thumb img')).toHaveCount(0);
  expect(thumbnailRequests).toBe(0);

  await page.goto('/#/parametres');
  const option = page.getByLabel('Afficher les miniatures des vidéos YouTube et Vimeo');
  await expect(option).not.toBeChecked();
  await option.check();
  await page.goto('/#/explorer');
  await expect(card.locator('.thumb img')).toHaveAttribute('src', 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg');
});

test('« Effacer toutes mes données » supprime playlists, réglages et stockage après confirmation', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await page.getByLabel('Nom de la playlist').fill('À effacer');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.goto('/#/parametres');
  await choose(page, 'Thème', 'Clair'); // un réglage à effacer aussi
  // Un refus de confirmation ne supprime rien.
  page.once('dialog', dialog => void dialog.dismiss());
  await page.getByRole('button', { name: 'Effacer toutes mes données' }).click();
  await page.goto('/#/explorer');
  await expect(page.getByRole('link', { name: /^À effacer/ })).toBeVisible();

  await page.goto('/#/parametres');
  page.once('dialog', dialog => void dialog.accept());
  await page.getByRole('button', { name: 'Effacer toutes mes données' }).click();
  await page.waitForURL(url => !url.hash); // l'appli se recharge à la racine une fois les données effacées
  await page.waitForLoadState('load');
  await page.goto('/#/explorer');
  await expect(page.getByRole('region', { name: 'Explorer' })).toBeVisible();
  await expect(page.getByRole('link', { name: /^À effacer/ })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('myopenflux-settings'))).toBeNull();
});

test('Partager propose un fichier ou un lien depuis une seule feuille', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await page.getByLabel('Nom de la playlist').fill('Voyage envoi');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.goto('/#/partager');
  await page.getByRole('button', { name: 'Partager la playlist Voyage envoi' }).click();
  const sheet = page.getByRole('dialog', { name: /Partager « Voyage envoi »/ });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Copier le lien' })).toBeVisible();
  await expect(sheet.getByRole('link', { name: /Intégrer ou publier/ })).toHaveAttribute('href', /partager=1/);

  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: /Télécharger le fichier/ }).click();
  expect((await download).suggestedFilename()).toBe('Voyage-envoi.mof');
  await expect(sheet).toBeHidden();
});

async function savePlaylistAs(page: Page, name: string, copy = false) {
  await page.getByLabel('Nom de la playlist', { exact: true }).fill(name);
  await page.getByRole('button', { name: copy ? 'Enregistrer une copie' : 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
}

test('partage une médiathèque par un seul lien, avec les playlists choisies', async ({ browser, page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Studio Marée');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await add(page, 'https://media.example.test/maree.wav', 'Piste marée');
  await savePlaylistAs(page, 'Marée haute');
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo du large');
  await savePlaylistAs(page, 'Grand large', true);
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({ name: 'prive.wav', mimeType: 'audio/wav', buffer: silentWav() });
  await savePlaylistAs(page, 'Brouillons', true);

  await page.goto('/#/partager');
  await page.getByRole('button', { name: 'Partager la médiathèque Studio Marée' }).click();
  const sheet = page.getByRole('dialog', { name: 'Partager « Studio Marée »' });
  await expect(sheet.getByText('1 média ne sera pas partagé')).toBeVisible();
  await sheet.getByRole('checkbox', { name: /Brouillons/ }).uncheck();
  await expect(sheet.getByText('1 média ne sera pas partagé')).toHaveCount(0);

  // Personnaliser depuis la feuille, puis retour direct au partage.
  await sheet.getByRole('link', { name: 'Couleur, logo et fond' }).click();
  const form = page.locator('.library-form');
  await page.route('https://brand.example.test/**', route => route.request().url().endsWith('.png')
    ? route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' }) : route.fulfill({ contentType: 'text/html', body: '<p>page' }));
  await form.getByLabel('Adresse du logo').fill('https://brand.example.test/page');
  await expect(form.getByText(/Aucune image à cette adresse/)).toBeVisible();
  await form.getByLabel('Adresse du logo').fill('https://brand.example.test/logo.png');
  await expect(form.getByText('Image trouvée')).toBeVisible();
  await form.getByLabel('Couleur d’accent').fill('#a02040');
  await page.getByRole('button', { name: 'Enregistrer la médiathèque' }).click();

  await sheet.getByRole('checkbox', { name: /Brouillons/ }).uncheck();
  await sheet.getByRole('button', { name: 'Copier le lien' }).click();
  const link = await sheet.getByLabel('Lien de la médiathèque').inputValue();
  expect(link).toContain('/#/mediatheque?copie=');

  const context = await browser.newContext();
  const visitor = await context.newPage();
  await setup(visitor);
  const files: string[] = [];
  visitor.on('request', request => { if (/\.mof|brand\.example/.test(request.url())) files.push(request.url()); });
  await visitor.goto(link);
  await expect(visitor.getByRole('heading', { name: 'Studio Marée' })).toBeVisible();
  await expect(visitor.getByRole('button', { name: /Brouillons/ })).toHaveCount(0);
  await expect(visitor.getByRole('note')).toContainText('personnalisé cette page');
  expect(await visitor.evaluate(() => document.documentElement.style.getPropertyValue('--mof-accent'))).toBe('#a02040');
  await visitor.getByRole('button', { name: /Grand large/ }).click();
  await expect(visitor.getByRole('button', { name: 'Vidéo du large' })).toBeVisible();
  expect(files).toEqual([]);
  const failures: string[] = [];
  visitor.on('console', message => { if (message.text().startsWith('Copie de la médiathèque impossible')) failures.push(message.text()); });
  await visitor.getByRole('button', { name: 'Copier dans ma bibliothèque' }).click();
  const opened = visitor.getByRole('link', { name: /Ouvrir « Studio Marée/ });
  await expect(opened.or(visitor.getByRole('alert'))).toBeVisible();
  expect(failures).toEqual([]);
  await expect(opened).toBeVisible();
  await visitor.goto(link.slice(0, -40));
  await visitor.reload();
  await expect(visitor.getByRole('alert')).toContainText('incomplet');
  await context.close();
});

// Faux is.gd partagé par l'auteur et le visiteur ; `down` simule une panne.
function shortLinkService() {
  const service = {
    down: false, stored: new Map<string, string>(), calls: 0,
    attach: (page: Page) => page.route('https://is.gd/**', route => {
      service.calls++;
      if (service.down) return route.abort();
      const url = new URL(route.request().url());
      const headers = { 'access-control-allow-origin': '*' };
      if (url.pathname === '/forward.php') return route.fulfill({ headers, json: { url: service.stored.get(url.searchParams.get('shorturl')!) } });
      const code = 'abc' + service.stored.size;
      service.stored.set(code, url.searchParams.get('url')!);
      return route.fulfill({ headers, json: { shorturl: 'https://is.gd/' + code } });
    }),
  };
  return service;
}

test('lien court chiffré par is.gd, puis relève sans is.gd s’il tombe en panne', async ({ browser, page, baseURL }) => {
  const service = shortLinkService();
  await setup(page);
  await serveBuild(page, baseURL);
  await service.attach(page);
  await page.goto(htmlExportHost + '/#/');
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Studio Marée');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await add(page, 'https://media.example.test/maree.wav', 'Piste marée');
  await savePlaylistAs(page, 'Marée haute');
  await page.goto(htmlExportHost + '/#/partager');

  const context = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block' });
  const visitor = await context.newPage();
  await setup(visitor);
  await serveBuild(visitor, baseURL);
  await service.attach(visitor);

  const sheet = page.getByRole('dialog');
  const copy = sheet.getByRole('button', { name: 'Copier le lien' });
  await page.getByRole('button', { name: 'Partager la médiathèque Studio Marée' }).click();
  await sheet.getByRole('button', { name: 'À quoi ça sert : Lien court' }).click();
  await expect(sheet.getByRole('note')).toContainText('chiffré');
  await page.keyboard.press('Escape');
  if (!await sheet.isVisible()) await page.getByRole('button', { name: 'Partager la médiathèque Studio Marée' }).click();
  expect(service.calls).toBe(0); // rien ne part avant le clic
  await copy.click();
  const field = sheet.getByLabel('Lien de la médiathèque');
  await expect(field).toHaveValue(/^https:\/\/mof\.example\.test\/#\/l\/abc0\.[\w-]{22}$/);
  const short = await field.inputValue();
  expect([...service.stored.values()].join()).not.toContain(short.split('.').at(-1)!);
  await copy.click();
  expect(service.stored.size).toBe(1); // le même lien est repris
  await visitor.goto(short);
  await expect(visitor.getByRole('heading', { name: 'Studio Marée' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Lien complet, sans is.gd' }).click();
  await expect(field).toHaveValue(/mediatheque\?copie=\./);
  await sheet.getByRole('button', { name: 'Fermer' }).click();

  await page.getByRole('button', { name: 'Partager la playlist Marée haute' }).click();
  await copy.click();
  const playlistField = sheet.getByLabel('Lien de la playlist');
  await expect(playlistField).toHaveValue(/\/embed\/#\/l\/abc1\./);
  await visitor.goto(await playlistField.inputValue());
  await expect(visitor.getByRole('heading', { name: 'Marée haute' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Fermer' }).click();

  service.down = true;
  await page.getByRole('button', { name: 'Partager la playlist Marée haute' }).click();
  await copy.click();
  await expect(playlistField).toHaveValue(/\/embed\/#\/open\?copie=\./);
  await expect(sheet.getByRole('status')).toContainText(/is\.gd ne répond pas|Copie impossible/);
  await visitor.goto(await playlistField.inputValue());
  await expect(visitor.getByRole('heading', { name: 'Marée haute' })).toBeVisible();
  await visitor.goto('about:blank');
  await visitor.goto(short);
  await expect(visitor.getByRole('alert')).toContainText('is.gd ne répond pas');
  service.down = false;
  await visitor.getByRole('button', { name: 'Réessayer' }).click();
  await expect(visitor.getByRole('heading', { name: 'Studio Marée' })).toBeVisible();
  await context.close();
});

test('le lien copié porte le nom de la médiathèque, avec l’adresse seule en texte simple', async ({ browserName, context, page }) => {
  test.skip(browserName !== 'chromium', 'lecture du presse-papiers réservée à Chromium');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Sons & <b>images</b>');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await add(page, 'https://media.example.test/maree.wav', 'Piste marée');
  await savePlaylistAs(page, 'Marée haute');
  await page.goto('/#/partager');
  await page.getByRole('button', { name: /^Partager la médiathèque Sons/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('button', { name: 'Copier le lien' }).click();
  await expect(sheet.getByText('Lien copié.')).toBeVisible();
  const link = await sheet.getByLabel('Lien de la médiathèque').inputValue();
  const copied = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const html = new DOMParser().parseFromString(await (await item.getType('text/html')).text(), 'text/html').querySelector('a');
    return { text: await (await item.getType('text/plain')).text(), href: html?.getAttribute('href'), name: html?.textContent };
  });
  expect(copied).toEqual({ text: link, href: link, name: 'Sons & <b>images</b>' });
});

test('la page partagée montre la description, le crédit et des couvertures recomposées, et la copie les garde', async ({ browser, page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Studio Marée');
  await page.getByText('Apparence et description').click();
  const form = page.locator('.library-form');
  await form.getByLabel('Description de la médiathèque').fill('Sélection de l’équipe.\nÀ garder en interne.');
  await form.getByLabel('Crédit ou signature').fill('Préparé par le studio');
  await form.getByRole('button', { name: 'Volcan', exact: true }).click();
  await form.getByLabel('Adresse du logo').fill('https://brand.example.test/logo.png');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await add(page, 'https://media.example.test/maree.wav', 'Piste marée');
  await savePlaylistAs(page, 'Marée haute');
  await page.goto('/#/partager');
  await page.getByRole('button', { name: 'Partager la médiathèque Studio Marée' }).click();
  const sheet = page.getByRole('dialog', { name: 'Partager « Studio Marée »' });
  await expect(sheet.getByText('Sa description et son crédit y sont visibles.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Copier le lien' }).click();
  const link = await sheet.getByLabel('Lien de la médiathèque').inputValue();
  const ready = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Télécharger la page web' }).click();
  expect(await readFile(await (await ready).path(), 'utf8')).toContain('À garder en interne.');

  const context = await browser.newContext({ locale: 'fr-FR' });
  const visitor = await context.newPage();
  await setup(visitor);
  const logos: string[] = [];
  await visitor.route('https://brand.example.test/**', route => {
    logos.push(route.request().url());
    return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' });
  });
  await visitor.goto(link);
  await expect(visitor.getByText('À garder en interne.')).toBeVisible();
  await expect(visitor.getByText('Préparé par le studio')).toBeVisible();
  await expect(visitor.locator('.shared-hero .shared-cover')).toHaveText('SM');
  const card = visitor.getByRole('button', { name: 'Marée haute 1 média', exact: true });
  await expect(card.locator('.shared-cover')).toBeVisible();
  expect(logos).toEqual([]); // rien n'est chargé chez l'auteur avant l'accord du visiteur
  await visitor.getByRole('button', { name: 'Afficher le logo et le fond' }).click();
  await expect(card.locator('.shared-cover img')).toHaveAttribute('src', 'https://brand.example.test/logo.png');
  await visitor.getByRole('button', { name: 'Copier dans ma bibliothèque' }).click();
  await visitor.getByRole('link', { name: /Ouvrir « Studio Marée/ }).click();
  await expect(visitor.getByText('À garder en interne.')).toBeVisible();
  await context.close();
});

test('une médiathèque trop longue pour un lien explique quoi faire', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/court.wav', 'Audio court');
  await savePlaylistAs(page, 'Courte');
  const noise = (seed: number) => Array.from({ length: 600 }, (_, index) => (((index + seed) * 2654435761) >>> 0).toString(36)).join('').slice(0, 3900);
  for (const seed of [1, 7000, 14000]) await add(page, `https://media.example.test/large-${seed}.wav?version=` + noise(seed), `Audio ${seed}`);
  await savePlaylistAs(page, 'Longue', true);
  await page.goto('/#/partager');
  await page.getByRole('button', { name: 'Partager la médiathèque Général' }).click();
  const sheet = page.getByRole('dialog', { name: 'Partager « Général »' });
  await expect(sheet.getByText(/Trop de médias pour un seul lien/)).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'Copier le lien' })).toBeDisabled();
  await sheet.getByRole('checkbox', { name: /Longue/ }).uncheck();
  await expect(sheet.getByRole('button', { name: 'Copier le lien' })).toBeEnabled();
  await sheet.getByRole('checkbox', { name: /Longue/ }).check();
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'Télécharger la page web' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.html$/);
});

test('la vidéo se détache en petite fenêtre quand le lecteur sort de l’écran', async ({ page }) => {
  await setup(page);
  await page.route('https://media.example.test/**', route => route.abort());
  // Le film reste en chargement jusqu'à ce que le test le fasse échouer.
  let failFilm = () => {};
  const filmFails = new Promise<void>(resolve => { failFilm = resolve; });
  await page.route('https://media.example.test/film.mp4', async route => { await filmFails; await route.abort(); });
  for (let index = 1; index <= 24; index++) {
    await add(page, `https://media.example.test/son-${index}.wav`, `Son ${index}`);
  }
  await add(page, 'https://media.example.test/film.mp4', 'Film', 'video');
  await page.getByRole('button', { name: /^Film/ }).first().click();
  const host = page.locator('.media-host');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(host.locator('video')).toBeVisible();
  await expect(host).not.toHaveAttribute('data-floating', '');
  await host.locator('video').evaluate(video => { (video as HTMLVideoElement & { mark?: number }).mark = 1; });

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(host).toHaveAttribute('data-floating', '');
  await expect(host.locator('video')).toHaveCSS('position', 'fixed');
  const box = await host.locator('video').boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);

  // La fenêtre se déplace au clavier (et à la souris par la même poignée) et s'agrandit.
  const handle = page.getByRole('button', { name: 'Déplacer la fenêtre flottante (flèches du clavier)' });
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await host.locator('video').boundingBox())!.x).toBeLessThan(box!.x - 20);
  await page.getByRole('button', { name: 'Agrandir la fenêtre flottante' }).click();
  await expect.poll(async () => (await host.locator('video').boundingBox())!.width).toBeGreaterThan(box!.width);
  await page.getByRole('button', { name: 'Réduire la fenêtre flottante' }).click();

  // Le bouton de fermeture replace la vidéo dans la page jusqu'au prochain retour du lecteur à l'écran.
  const close = page.getByRole('button', { name: 'Fermer la fenêtre flottante' });
  await expect(close).toBeVisible();
  await close.click();
  await expect(host).not.toHaveAttribute('data-floating', '');
  await expect(close).toBeHidden();
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(150); // laisse l'observateur d'intersection voir le lecteur revenir à l'écran
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(host).toHaveAttribute('data-floating', '');
  await expect(close).toBeVisible();

  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(host).not.toHaveAttribute('data-floating', '');
  await expect(host.locator('video')).not.toHaveCSS('position', 'fixed');
  // Le même élément vidéo est resté en place : la lecture n'est ni rechargée ni interrompue.
  expect(await host.locator('video').evaluate(video => (video as HTMLVideoElement & { mark?: number }).mark)).toBe(1);

  // Un média en échec ne flotte plus : sa fenêtre cacherait les boutons de la file.
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(host).toHaveAttribute('data-floating', '');
  failFilm();
  await expect(host).not.toHaveAttribute('data-floating', '');
  await expect(close).toBeHidden();
});

test('Explorer réduit le lecteur à la barre du bas sans interrompre la lecture', async ({ page }) => {
  await setup(page);
  await page.route('https://media.example.test/film.mp4', route => route.fulfill({ path: 'dist/examples/flux.mp4', contentType: 'video/mp4' }));
  await add(page, 'https://media.example.test/son.wav', 'Un son');
  await add(page, 'https://media.example.test/film.mp4', 'Un film', 'video');
  await page.locator('audio').evaluate(audio => { audio.dataset.session = 'original'; });
  await page.getByRole('navigation', { name: 'Navigation principale' }).getByRole('link', { name: 'Explorer' }).click();

  const reader = page.locator('section[aria-labelledby="reader-title"]');
  const bar = page.getByRole('region', { name: 'Mini-lecteur' });
  const explorer = page.getByRole('region', { name: 'Explorer' });
  await expect(bar).toBeVisible();
  await expect(reader.getByRole('button', { name: 'Suivant', exact: true })).toBeHidden();
  await expect(explorer.getByRole('heading', { name: 'Explorer' })).toBeInViewport();
  await expect(explorer.getByRole('button', { name: /^Un son/ })).toBeInViewport();

  // Le titre rouvre le même lecteur en grand, une icône le réduit de nouveau.
  await bar.getByRole('button', { name: 'Ouvrir le lecteur : Un son' }).click();
  await expect(reader.getByRole('button', { name: 'Suivant', exact: true })).toBeVisible();
  await expect(page.locator('audio')).toHaveAttribute('data-session', 'original');
  await reader.getByRole('button', { name: 'Réduire le lecteur' }).click();
  await expect(reader.getByRole('button', { name: 'Suivant', exact: true })).toBeHidden();
  await expect(bar).toBeVisible();

  // Une vidéo lancée se regarde en fenêtre flottante ; fermée, elle revient quand on la relance.
  const host = page.locator('.media-host');
  await expect(host).not.toHaveAttribute('data-floating', '');
  await explorer.getByRole('button', { name: /^Un film/ }).click();
  await expect(host).toHaveAttribute('data-floating', '');
  await expect(host.locator('video')).toBeInViewport();
  await page.getByRole('button', { name: 'Fermer la fenêtre flottante' }).click();
  await expect(host).not.toHaveAttribute('data-floating', '');
  await expect(host.locator('video')).toBeHidden();
  await explorer.getByRole('button', { name: /^Un film/ }).click();
  await expect(host).toHaveAttribute('data-floating', '');
});

test('dans Explorer, YouTube flotte et Drive ou PeerTube ouvrent leur lecteur en grand', async ({ page }) => {
  await setup(page);
  await page.route(/^https:\/\/(drive\.google\.com|framatube\.org)\//, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Lecteur</title>' }));
  await add(page, 'https://media.example.test/son.wav', 'Un son');
  await add(page, 'https://youtu.be/abcdefghijk', 'Vidéo YouTube');
  await add(page, 'https://drive.google.com/file/d/file-id/view', 'Fichier Drive');
  await add(page, 'https://framatube.org/w/9c9de5e8-0a1e-484a-b099-e80766180a6d', 'Vidéo PeerTube');
  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await nav.getByRole('link', { name: 'Explorer' }).click();
  const explorer = page.getByRole('region', { name: 'Explorer' });
  const reader = page.locator('section[aria-labelledby="reader-title"]');

  // Lecture automatique refusée par le navigateur : la fenêtre doit être là pour qu'on y clique.
  await explorer.getByRole('button', { name: /^Vidéo YouTube/ }).click();
  await expect(page.locator('.media-host[data-floating] iframe')).toBeInViewport();
  await page.getByRole('button', { name: 'Lire dans le mini-lecteur' }).click();
  await expect(page.getByRole('button', { name: 'Pause dans le mini-lecteur' })).toBeVisible();

  for (const [title, open, frame] of [
    ['Fichier Drive', 'Afficher le lecteur Drive', 'Lecteur Google Drive — Fichier Drive'],
    ['Vidéo PeerTube', 'Lire', 'Lecteur PeerTube — Vidéo PeerTube'],
  ]) {
    await explorer.getByRole('button', { name: new RegExp('^' + title) }).click();
    await expect(page.locator('[data-floating]')).toHaveCount(0);
    await reader.getByRole('button', { name: open, exact: true }).click();
    await expect(page.getByTitle(frame)).toBeInViewport();
    // Ouvert, ce lecteur ne se réduit pas : la barre du bas ne pourrait pas l'arrêter.
    await expect(reader.getByRole('button', { name: 'Réduire le lecteur' })).toHaveCount(0);
    await nav.getByRole('link', { name: 'Ma bibliothèque' }).click();
    await nav.getByRole('link', { name: 'Explorer' }).click();
    await expect(page.getByTitle(frame)).toBeVisible();
  }
});

test('les actions de playlist sont des icônes nommées et les « i » n’expliquent que sur demande', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await page.getByLabel('Nom de la playlist').fill('Voyage icônes');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  const publish = page.getByRole('button', { name: 'Publier la playlist Voyage icônes' });
  await expect(publish).toBeVisible();
  await expect(publish).toHaveText('Publier'); // la bulle de survol reste dans le DOM, masquée visuellement
  await publish.hover();
  await expect(publish.locator('.tip')).toHaveCSS('opacity', '1');

  const info = page.getByRole('button', { name: 'À quoi ça sert : Synchronisation GitHub' });
  await expect(page.getByRole('note')).toHaveCount(0);
  await info.click();
  await expect(page.getByRole('note')).toContainText('dépôt GitHub');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('un MP3 local affiche la pochette intégrée à son fichier', async ({ page }) => {
  await setup(page);
  // Minuscule PNG 1x1 dans une balise ID3v2.4, suivi de quelques octets audio.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const safe = (value: number) => Buffer.from([(value >> 21) & 127, (value >> 14) & 127, (value >> 7) & 127, value & 127]);
  const body = Buffer.concat([Buffer.from([0]), Buffer.from('image/png'), Buffer.from([0, 3, 0]), png]);
  const frame = Buffer.concat([Buffer.from('APIC'), safe(body.length), Buffer.from([0, 0]), body]);
  const mp3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0]), safe(frame.length), frame, silentWav()]);
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({ name: 'chanson.mp3', mimeType: 'audio/mpeg', buffer: mp3 });
  await page.getByLabel('Nom de la playlist').fill('Avec pochette');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  await expect(page.locator('.thumb[data-image="true"] img[src^="blob:"]').first()).toBeAttached();
});

test('un FLAC local affiche la pochette intégrée à son fichier', async ({ page }) => {
  await setup(page);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==', 'base64');
  const u32 = (value: number) => Buffer.from([(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255]);
  const mime = Buffer.from('image/png');
  const picture = Buffer.concat([u32(3), u32(mime.length), mime, u32(0), u32(1), u32(1), u32(24), u32(0), u32(png.length), png]);
  const block = Buffer.concat([Buffer.from([0x86, (picture.length >> 16) & 255, (picture.length >> 8) & 255, picture.length & 255]), picture]);
  const flac = Buffer.concat([Buffer.from('fLaC'), Buffer.from([0, 0, 0, 34]), Buffer.alloc(34), block, silentWav()]);
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({ name: 'chanson.flac', mimeType: 'audio/flac', buffer: flac });
  await page.getByLabel('Nom de la playlist').fill('Avec pochette FLAC');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  await expect(page.locator('.thumb[data-image="true"] img[src^="blob:"]').first()).toBeAttached();
});

test('une vidéo locale affiche une image extraite du fichier', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Le fichier de test est un WebM produit par le navigateur.');
  await setup(page);
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas');
    canvas.width = 64; canvas.height = 48;
    const context = canvas.getContext('2d')!;
    const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: 'video/webm' });
    const chunks: Blob[] = [];
    recorder.ondataavailable = event => chunks.push(event.data);
    const stopped = new Promise(resolve => { recorder.onstop = resolve; });
    recorder.start();
    for (let frame = 0; frame < 12; frame++) {
      context.fillStyle = `hsl(${frame * 25}, 70%, 50%)`;
      context.fillRect(0, 0, 64, 48);
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    recorder.stop();
    await stopped;
    return Array.from(new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()));
  });
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) });
  await page.getByLabel('Nom de la playlist').fill('Avec aperçu vidéo');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  await expect(page.locator('.thumb[data-image="true"] img[src^="blob:"]').first()).toBeAttached({ timeout: 15000 });
});

test('une playlist garde la couleur choisie dans Explorer et après un rechargement', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await page.getByLabel('Nom de la playlist').fill('Teinte');
  await openPlaylistAppearance(page);
  await choose(page, 'Couleur de la playlist', 'Océan');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  // Une fois enregistrée, la couleur ne compte plus comme une modification en attente.
  await expect(page.getByRole('button', { name: 'Mettre à jour la playlist' })).toBeEnabled();
  await expect(page.getByText('Modifications non enregistrées')).toHaveCount(0);

  await page.goto('/#/explorer');
  await expect(page.locator('.playlist-card[data-library-color="ocean"]').filter({ hasText: 'Teinte' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.playlist-card[data-library-color="ocean"]').filter({ hasText: 'Teinte' })).toBeVisible();
});

test('un appui long sur une icône affiche son nom sans déclencher l’action', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  const button = page.getByRole('button', { name: 'Enchaîner automatiquement', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await button.dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true });
  await expect(button.locator('.tip')).toHaveCSS('opacity', '1');
  await button.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  await button.dispatchEvent('click');
  // L'appui long affiche le nom sans déclencher l'action.
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  // Un simple toucher, lui, déclenche bien l'action.
  await button.dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true });
  await button.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  await button.dispatchEvent('click');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
});

test('le menu « ⋯ » d’un média ajoute à une playlist, lit ensuite et étiquette IA', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await add(page, 'https://media.example.test/deux.wav', 'Second titre');
  await page.getByLabel('Nom de la playlist').fill('Base');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();

  await page.goto('/#/explorer');
  const explorer = page.getByRole('region', { name: 'Explorer' });
  await explorer.getByLabel('Actions : Second titre', { exact: true }).click();
  await page.getByRole('button', { name: 'Ajouter à une playlist' }).click();
  const picker = page.getByRole('dialog', { name: 'Ajouter à une playlist' });
  await picker.getByLabel('Nouvelle playlist').fill('Coups de cœur');
  await picker.getByRole('button', { name: 'Créer' }).click();
  await expect(picker.getByText('Playlist « Coups de cœur » créée.')).toBeVisible();
  await expect(picker.getByRole('checkbox', { name: /Coups de cœur/ })).toBeChecked();
  await expect(picker.getByRole('checkbox', { name: /Base/ })).toBeChecked();
  await picker.getByRole('button', { name: 'Fermer' }).click();

  await explorer.getByLabel('Actions : Premier titre', { exact: true }).click();
  await page.getByRole('button', { name: 'Marquer comme généré par IA' }).click();
  await expect(explorer.getByRole('button', { name: /^Premier titre/ }).getByText('IA', { exact: true })).toBeVisible();
  await openFilters(explorer);
  await explorer.getByText('Sans médias IA', { exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(explorer.getByRole('button', { name: /^Premier titre/ })).toHaveCount(0);
  await expect(explorer.getByRole('button', { name: /^Second titre/ })).toBeVisible();
  await explorer.getByRole('button', { name: 'Retirer le filtre : Sans médias IA' }).click();

  await explorer.getByLabel('Actions : Premier titre', { exact: true }).click();
  await page.getByRole('button', { name: 'Lire ensuite' }).click();
  await expect(explorer.getByRole('button', { name: 'Ajouter à une playlist' })).toBeHidden();
});

test('« Tout lire en aléatoire » lit tout le catalogue dans une sélection à part', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await add(page, 'https://media.example.test/deux.wav', 'Second titre');
  await add(page, 'https://media.example.test/trois.wav', 'Troisième titre');
  await page.getByLabel('Nom de la playlist').fill('Trio');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  await page.getByRole('link', { name: 'Tout lire en aléatoire' }).click();
  await expect(page).toHaveURL(/#\/aleatoire\?/);
  await expect(page.getByRole('heading', { name: 'Lecture aléatoire' })).toBeVisible();
  const queue = page.locator('ol.queue > li');
  await expect(queue).toHaveCount(3);
  await expect(page.getByRole('heading', { name: 'Trio' })).toHaveCount(0);
});

test('une playlist ouverte affiche sa pochette, Lire, Aléatoire, Modifier et Partager', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await add(page, 'https://media.example.test/deux.wav', 'Second titre');
  await page.getByLabel('Nom de la playlist').fill('Soirée');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/explorer');
  await page.getByRole('region', { name: 'Explorer' }).getByRole('link', { name: /^Soirée/ }).click();
  const hero = page.getByRole('region', { name: 'Soirée' });
  await expect(hero.getByText('2 médias')).toBeVisible();
  await hero.getByRole('button', { name: 'Modifier' }).click();
  await expect(page.getByRole('button', { name: '2. Nom et apparence' })).toBeVisible();
  await expect(hero).toBeHidden();
  await page.goto('/#/explorer');
  await page.getByRole('region', { name: 'Explorer' }).getByRole('link', { name: /^Soirée/ }).click();
  await page.getByRole('region', { name: 'Soirée' }).getByRole('link', { name: 'Partager' }).click();
  await expect(page.getByRole('dialog', { name: 'Partager « Soirée »' })).toBeVisible();
});

test('la création permet de sélectionner plusieurs médias pour les déplacer ou les retirer', async ({ page }) => {
  await setup(page);
  for (const name of ['A', 'B', 'C', 'D']) await add(page, `https://media.example.test/${name}.wav`, name);
  await page.goto('/#/?ajouter=1');
  const list = page.getByRole('list', { name: 'Ordre des médias dans le Studio' });
  const titles = () => list.getByRole('listitem').evaluateAll(items => items.map(item => (item.querySelector('input[aria-label^="Titre"]') as HTMLInputElement | null)?.value ?? ''));
  await expect.poll(titles).toEqual(['A', 'B', 'C', 'D']);
  await page.getByLabel('Cocher C dans la playlist', { exact: true }).check();
  await page.getByLabel('Cocher D dans la playlist', { exact: true }).check();
  const bulk = page.getByRole('toolbar', { name: 'Actions sur la sélection' });
  await expect(bulk.getByText('2 sélectionnés')).toBeVisible();
  await bulk.getByRole('button', { name: 'En tête' }).click();
  await expect.poll(titles).toEqual(['C', 'D', 'A', 'B']);
  await expect(bulk).toBeHidden();
  await page.getByLabel('Cocher A dans la playlist', { exact: true }).check();
  await page.getByLabel('Cocher B dans la playlist', { exact: true }).check();
  await page.getByRole('toolbar', { name: 'Actions sur la sélection' }).getByRole('button', { name: 'Retirer' }).click();
  await expect.poll(titles).toEqual(['C', 'D']);
});

test('le mode découverte passe en plein écran et change de média d’un geste vertical', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await add(page, 'https://media.example.test/deux.wav', 'Second titre');
  await add(page, 'https://media.example.test/trois.wav', 'Troisième titre');
  await page.getByRole('button', { name: 'Mode découverte' }).click();
  const reader = page.locator('section[data-discover]');
  await expect(reader).toHaveCSS('position', 'fixed');
  await expect(reader.getByText('1 / 3')).toBeVisible();
  const swipe = reader.locator('.discover-swipe');
  const box = (await swipe.boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await swipe.dispatchEvent('pointerdown', { clientX: x, clientY: y, pointerId: 1, bubbles: true });
  await swipe.dispatchEvent('pointerup', { clientX: x, clientY: y - 150, pointerId: 1, bubbles: true });
  await expect(reader.getByText('2 / 3')).toBeVisible();
  await page.keyboard.press('ArrowDown');
  await expect(reader.getByText('3 / 3')).toBeVisible();
  await page.keyboard.press('ArrowUp');
  await expect(reader.getByText('2 / 3')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('section[data-discover]')).toHaveCount(0);
});

test('dans la file, un glissement vers la gauche retire le média et un appui long ouvre son menu', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await add(page, 'https://media.example.test/deux.wav', 'Second titre');
  const queue = page.getByRole('region', { name: 'File de lecture' });
  const row = (title: string) => queue.locator('li.gesture-row').filter({ hasText: title });
  const press = async (title: string, moveX: number, waitMs: number) => {
    const target = row(title);
    const box = (await target.boundingBox())!;
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await target.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: x, clientY: y, pointerId: 7, bubbles: true });
    if (waitMs) await page.waitForTimeout(waitMs);
    if (moveX) await target.dispatchEvent('pointermove', { pointerType: 'touch', clientX: x + moveX, clientY: y, pointerId: 7, bubbles: true });
    await target.dispatchEvent('pointerup', { pointerType: 'touch', clientX: x + moveX, clientY: y, pointerId: 7, bubbles: true });
  };
  await press('Second titre', 0, 650);
  await expect(page.getByRole('button', { name: 'Regarder plus tard : Second titre' })).toBeVisible();
  await page.keyboard.press('Escape');
  await press('Premier titre', -140, 0);
  await expect(row('Premier titre')).toHaveCount(0);
  await expect(row('Second titre')).toHaveCount(1);
});

test('la feuille Partager prévient que les fichiers de l’appareil ne seront pas partagés', async ({ page }) => {
  await setup(page);
  await page.getByLabel('Fichier audio ou vidéo').setInputFiles({ name: 'perso.wav', mimeType: 'audio/wav', buffer: silentWav() });
  await add(page, 'https://media.example.test/un.wav', 'En ligne');
  await page.getByLabel('Nom de la playlist').fill('Mixte');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  await page.goto('/#/partager');
  await page.getByRole('button', { name: 'Partager la playlist Mixte' }).click();
  const sheet = page.getByRole('dialog', { name: 'Partager « Mixte »' });
  await expect(sheet.getByText('1 fichier de ton appareil ne sera pas partagé.', { exact: false })).toBeVisible();
});

test('publie une médiathèque avec seulement les playlists cochées', async ({ page }) => {
  await setup(page);
  await page.getByRole('button', { name: 'Nouvelle médiathèque' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Sélection');
  await page.getByRole('button', { name: 'Créer la médiathèque' }).click();
  await expect(page.getByText('Médiathèque créée.')).toBeVisible();
  await add(page, 'https://media.example.test/a.wav', 'Piste a');
  await page.getByLabel('Nom de la playlist').fill('Gardée');
  await page.getByRole('button', { name: 'Enregistrer la playlist', exact: true }).click();
  await expect(page.getByText('Playlist enregistrée.')).toBeVisible();
  const buffer = await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url));
  await page.getByLabel('Fichier de playlist').setInputFiles({ name: 'playlist.mof', mimeType: 'application/json', buffer });
  await expect(page.getByRole('button', { name: 'Sélection 2 playlists', exact: true })).toBeVisible();
  const choice = page.getByRole('group', { name: 'Playlists à publier' });
  await choice.getByLabel('Découvertes').uncheck();
  await page.getByRole('button', { name: 'Publier la médiathèque', exact: true }).click();
  const ready = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le fichier public' }).click();
  const data = JSON.parse(await readFile(await (await ready).path(), 'utf8'));
  expect(data.playlists.map((item: { title: string }) => item.title)).toEqual(['Gardée']);
});

test('une playlist intégrée à un site garde la couleur, le logo et le fond de son auteur', async ({ context }) => {
  const address = 'https://catalog.example.test/marque-site.mof';
  const document = JSON.parse(await readFile(new URL('../packages/schemas/examples/playlist.mof', import.meta.url), 'utf-8'));
  document.playlist.branding = {
    accent: '#336699', logoUrl: 'https://brand.example.test/logo.png', backgroundUrl: 'https://brand.example.test/fond.png',
  };
  await context.route(address, route => route.fulfill({ json: document, headers: { 'access-control-allow-origin': '*' } }));
  const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const requested: string[] = [];
  await context.route('https://brand.example.test/**', route => {
    requested.push(route.request().url());
    return route.fulfill({ contentType: 'image/png', body: pixel });
  });
  const embedOrigin = 'https://player.example.test';
  await context.route(embedOrigin + '/**', route => {
    const path = new URL(route.request().url()).pathname;
    const asset = path.endsWith('/') ? path + 'index.html' : path;
    return route.fulfill({ path: new URL('../dist' + asset, import.meta.url).pathname });
  });
  const src = `${embedOrigin}/embed/#/open?` + new URLSearchParams({ src: address });
  const host = await context.newPage();
  await host.route('https://publisher.example.test/cours', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><title>Cours</title><iframe title="Playlist MyOpenFlux" src="${src}" width="640" height="560"></iframe>`,
  }));
  await host.goto('https://publisher.example.test/cours');
  const embed = host.frameLocator('iframe[title="Playlist MyOpenFlux"]');
  await expect(embed.getByRole('heading', { name: 'Découvertes', exact: true })).toBeVisible();
  // Bleu éclairci juste assez pour rester lisible sur le thème sombre de l'intégration.
  await expect.poll(() => host.frames()[1]?.evaluate(() => document.documentElement.style.getPropertyValue('--mof-accent'))).toBe('#638ab1');
  expect(requested).toEqual([]);
  await embed.getByRole('button', { name: 'Afficher le logo et le fond' }).click();
  await expect(embed.getByRole('img', { name: 'Logo de l’auteur' })).toBeVisible();
  await expect.poll(() => requested.length).toBe(2);
});

test('lit un fichier partagé depuis un serveur personnel (lien de téléchargement sans extension)', async ({ page }) => {
  await setup(page);
  // Forme d'un lien de partage public Nextcloud : le jeton est dans le chemin, pas dans la requête.
  const address = 'https://cloud.example.test/s/Ab12Cd34Ef56/download';
  await page.route(address, route => route.fulfill({ contentType: 'audio/wav', body: silentWav() }));
  await add(page, address, 'Mon serveur', 'audio');
  await page.getByRole('button', { name: 'Lire', exact: true }).click();
  await expect(page.locator('audio')).toHaveAttribute('src', address);
  await expect(page.getByRole('status')).toHaveText('Fin de la file.');
  await page.getByLabel('Lien du média').fill('http://192.168.1.20/musique/titre.mp3');
  await page.getByRole('button', { name: 'Ajouter à la file' }).click();
  await expect(page.getByText('Saisis une URL HTTPS sans identifiant ni mot de passe.')).toBeVisible();
});

test('la file s’affiche en liste ou en mosaïque avec une miniature par média, et retient le choix', async ({ page }) => {
  await setup(page);
  await add(page, 'https://media.example.test/un.wav', 'Premier titre');
  await add(page, 'https://youtu.be/abcdefghijk', 'Une vidéo');
  const queue = page.locator('ol.queue');
  await expect(queue).toHaveAttribute('data-view', 'list');
  await expect(queue.locator('.queue-thumb .thumb')).toHaveCount(2);
  // Sans accord, aucune image n'est demandée à YouTube : la vignette est dessinée sur place.
  await expect(queue.locator('.thumb img')).toHaveCount(0);
  await page.getByRole('group', { name: 'Affichage de la file' }).getByRole('button', { name: 'Mosaïque' }).click();
  await expect(queue).toHaveAttribute('data-view', 'grid');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.reload();
  // Un brouillon rouvre le parcours de création : on revient à la file.
  await closeStudio(page);
  await expect(queue).toHaveAttribute('data-view', 'grid');
});

test('après « Pas maintenant », une icône de la file repropose les aperçus', async ({ page }) => {
  await setup(page);
  await add(page, 'https://youtu.be/abcdefghijk', 'Une vidéo');
  const prompt = page.getByRole('note').filter({ hasText: 'Afficher les aperçus des vidéos' });
  await prompt.getByRole('button', { name: 'Pas maintenant' }).click();
  await expect(prompt).toHaveCount(0);
  await page.getByRole('button', { name: 'Afficher les aperçus des vidéos' }).click();
  await expect(prompt).toBeVisible();
});

test('le minuteur d’arrêt continue pendant la création d’une playlist', async ({ page }) => {
  await page.clock.install();
  await setup(page);
  await add(page, 'https://media.example.test/long.wav', 'Longue piste');
  await page.getByRole('button', { name: 'Minuteur d’arrêt', exact: true }).click();
  await page.getByRole('button', { name: '15 min', exact: true }).click();
  await page.getByRole('button', { name: 'Organiser', exact: true }).click();
  await closeStudio(page);
  await expect(page.getByRole('button', { name: 'Minuteur d’arrêt : 15 min' })).toBeVisible();
});

test('la file se réorganise sur place, par la poignée ou au clavier, et un retrait s’annule', async ({ page }) => {
  await setup(page);
  for (const name of ['Un', 'Deux', 'Trois']) await add(page, `https://media.example.test/${name}.wav`, name);
  const queue = page.getByRole('region', { name: 'File de lecture' });
  const titles = queue.locator('.queue-text strong');
  await expect(titles).toHaveText(['Un', 'Deux', 'Trois']);

  await queue.getByRole('button', { name: 'Déplacer Trois', exact: true }).press('ArrowUp');
  await expect(titles).toHaveText(['Un', 'Trois', 'Deux']);
  await expect(queue.getByRole('button', { name: 'Déplacer Trois', exact: true })).toBeFocused();

  const first = queue.locator('.queue > li').first();
  await first.scrollIntoViewIfNeeded();
  const box = (await first.boundingBox())!;
  await queue.getByRole('button', { name: 'Déplacer Deux', exact: true }).dragTo(first, { targetPosition: { x: box.width / 2, y: 4 } });
  await expect(titles).toHaveText(['Deux', 'Un', 'Trois']);

  await removeFromQueue(page, 'Un');
  await expect(titles).toHaveText(['Deux', 'Trois']);
  await expect(page.getByText('« Un » retiré.')).toBeVisible();
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(titles).toHaveText(['Deux', 'Un', 'Trois']);

  // Le média en cours, retiré puis remis, retrouve aussi sa place.
  await removeFromQueue(page, 'Deux');
  await page.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(titles).toHaveText(['Deux', 'Un', 'Trois']);
});

test('au doigt, la poignée déplace un média sans déclencher les gestes de la ligne', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile, 'Geste tactile.');
  await setup(page);
  for (const name of ['Un', 'Deux', 'Trois']) await add(page, `https://media.example.test/${name}.wav`, name);
  const queue = page.getByRole('region', { name: 'File de lecture' });
  const grip = queue.getByRole('button', { name: 'Déplacer Trois', exact: true });
  await grip.scrollIntoViewIfNeeded();
  const from = (await grip.boundingBox())!, to = (await queue.locator('.queue > li').first().boundingBox())!;
  const x = from.x + from.width / 2, y = from.y + from.height / 2;
  let send: (type: 'down' | 'move' | 'up', y: number) => Promise<unknown>;
  if (browserName === 'chromium') {
    // Vrai geste tactile, envoyé par le protocole de Chrome.
    const touch = await page.context().newCDPSession(page);
    const types = { down: 'touchStart', move: 'touchMove', up: 'touchEnd' } as const;
    send = (type, at) => touch.send('Input.dispatchTouchEvent', { type: types[type], touchPoints: type === 'up' ? [] : [{ x, y: at }] });
  } else {
    // Playwright ne sait pas faire glisser un doigt dans WebKit : on envoie les événements du geste à la poignée.
    // Un pointeur simulé ne peut pas être capturé, et n'en a pas besoin puisqu'il vise toujours la poignée.
    await page.evaluate(() => { Element.prototype.setPointerCapture = () => {}; });
    send = (type, at) => grip.dispatchEvent(`pointer${type}`, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x, clientY: at, bubbles: true });
  }
  // Sans cela, le navigateur ferait défiler la page au lieu de déplacer le média.
  await expect(grip).toHaveCSS('touch-action', 'none');
  await send('down', y);
  for (let step = 1; step <= 6; step++) await send('move', y + (to.y + 6 - y) * step / 6);
  await page.waitForTimeout(700); // au-delà de l'appui long : le menu « ⋯ » ne doit pas s'ouvrir
  await send('up', to.y + 6);
  await expect(queue.locator('.queue-text strong')).toHaveText(['Trois', 'Un', 'Deux']);
  await expect(queue.locator('.item-menu[open]')).toHaveCount(0);
});

test('la fenêtre de partage se ferme avec le « x » ou en cliquant à côté', async ({ page, hasTouch }) => {
  await setup(page);
  await add(page, 'https://media.example.test/maree.wav', 'Piste marée');
  await savePlaylistAs(page, 'Marée haute');
  await page.goto('/#/partager');
  const sheet = page.getByRole('dialog', { name: 'Partager « Marée haute »' });
  const open = page.getByRole('button', { name: 'Partager la playlist Marée haute' });
  const tap = (x: number, y: number) => hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);

  await open.click();
  const close = sheet.getByRole('button', { name: 'Fermer' });
  const box = (await sheet.boundingBox())!;
  const corner = (await close.boundingBox())!;
  expect(corner.x - box.x).toBeLessThan(24);
  expect(corner.y - box.y).toBeLessThan(24);
  await sheet.evaluate(element => { element.scrollTop = element.scrollHeight; });
  await expect(close).toBeInViewport({ ratio: 1 }); // reste visible quand la feuille défile
  await close.click();
  await expect(sheet).toBeHidden();
  await expect(open).toBeFocused();

  await open.click();
  await tap(box.x + 6, box.y + box.height / 2); // la marge intérieure ne ferme pas
  await expect(sheet).toBeVisible();
  if (!hasTouch) { // une sélection de texte qui déborde ne ferme pas non plus
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 8, box.y + box.height / 2);
    await page.mouse.up();
    await expect(sheet).toBeVisible();
  }
  await tap(box.x / 2, box.y + box.height / 2);
  await expect(sheet).toBeHidden();

  await open.click();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
});
