import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

test.use({ storageState: { cookies: [], origins: [] } });

// Aucun appel réel : les médias reçoivent un son court, le reste est bloqué et noté.
async function isolate(page: Page) {
  const calls: string[] = [];
  await page.route(url => url.protocol.startsWith('http') && url.hostname !== '127.0.0.1', route => {
    const url = route.request().url();
    calls.push(url);
    return /\.(?:mp3|wav)(?:\?|$)/.test(url)
      ? route.fulfill({ path: 'apps/web/public/examples/signal.wav', contentType: 'audio/wav' }) : route.abort();
  });
  return calls;
}

const say = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const savedCards = async (page: Page) => {
  await page.goto('/#/explorer');
  await expect(page.getByRole('heading', { name: 'Explorer' })).toBeVisible();
  return page.locator('.playlist-card');
};

test('la présentation mène aux quatre usages, et une histoire faite de bout en bout ne touche pas à la bibliothèque', async ({ page }) => {
  const calls = await isolate(page);
  await page.goto('/');
  for (let step = 0; step < 5; step++) await page.getByRole('button', { name: 'Suivant' }).click();
  const cards = page.getByRole('dialog', { name: 'À toi de jouer' }).getByRole('listitem');
  await expect(cards).toHaveText([/Mes vidéos, podcasts et audios/, /Mon cours/, /Mon projet/, /Ma médiathèque perso/]);
  await cards.nth(0).getByRole('link').click();
  await say(page, 'Colle un lien dans ta playlist. Un clip.');
  const add = page.getByRole('button', { name: 'Ajouter à la file' });
  await expect(page.getByLabel('Lien du média')).toHaveValue(/youtube\.com/);
  await add.click();
  await say(page, 'Un podcast.');
  await expect(page.getByLabel('Lien du média')).toHaveValue(/acast\.com/);
  await add.click();
  await say(page, 'Un audio perso.');
  // Revenir en arrière ne laisse pas de doublon.
  await page.getByRole('button', { name: 'Retour', exact: true }).click();
  await expect(page.locator('.tour-queue li')).toHaveCount(1);
  await add.click();
  await add.click();
  await say(page, 'Tout se lit au même endroit. À la suite.');
  await expect(page.locator('.queue li')).toHaveCount(3);
  await page.locator('.queue-play').nth(1).click();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await say(page, 'Sans compte. Sans inscription. Juste un lien.');
  await expect(page.getByRole('link', { name: 'Créer ma playlist' })).toBeVisible();
  await page.getByRole('link', { name: 'Essayer un autre usage' }).click();
  await say(page, 'À toi de jouer');
  await expect(await savedCards(page)).toHaveCount(0);
  expect(calls.filter(url => url.includes('is.gd'))).toEqual([]);
});

test('« Mon cours » : ordre, lien complet sans is.gd, page de l’élève, puis démo gardée', async ({ page }) => {
  const calls = await isolate(page);
  await page.addInitScript(() => {
    // Copie refusée : le lien doit rester accessible à l'écran.
    Object.defineProperty(navigator, 'clipboard', { value: { write: () => Promise.reject(new Error()), writeText: () => Promise.reject(new Error()) } });
  });
  await page.goto('/#/parcours?histoire=cours');
  await say(page, 'Prépare un cours avec tes médias.');
  const rows = page.locator('.studio-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText('Google Drive');
  await page.getByRole('button', { name: /^Monter Progresser/ }).click();
  await expect(rows.nth(1)).toContainText('Progresser');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Copier le lien' }).click();
  await expect(page.getByLabel('Lien de la playlist')).toHaveValue(/^http:\/\/127\.0\.0\.1:4173\/.+/);
  const link = await page.getByLabel('Lien de la playlist').inputValue();
  await page.getByRole('button', { name: 'Continuer' }).click();
  await say(page, 'Ton élève l’ouvre. Sans compte, sans rien installer.');
  await page.locator('.queue-play', { hasText: 'Mon cours filmé' }).click();
  await expect(page.getByText('Exemple : c’est ici que s’ouvrira ton fichier Google Drive.')).toBeVisible();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByRole('button', { name: 'Garder cette démo' }).click();
  await expect(page.getByText('Démo gardée.')).toBeVisible();
  const cards = await savedCards(page);
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Anglais, semaine 1');
  await expect(cards).toContainText('3 médias');
  expect(calls.filter(url => url.includes('is.gd'))).toEqual([]);

  // Le lien copié s'ouvre vraiment, sans le fichier Drive fictif.
  await page.goto('about:blank');
  await page.goto(link);
  await expect(page.getByText(/Talking about the office/).first()).toBeVisible();
  await expect(page.getByText('Mon cours filmé')).toHaveCount(0);
});

test('« Mon projet » : nom, couleurs et logo changent la page tout de suite', async ({ page }) => {
  const calls = await isolate(page);
  await page.goto('/#/parcours?histoire=projet');
  await page.getByLabel('Nom du projet').fill('Mon récif');
  await page.getByRole('button', { name: 'Créer la page' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Mon récif' })).toBeVisible();
  await page.getByRole('button', { name: 'Lagon', exact: true }).click();
  const background = () => page.evaluate(() => document.documentElement.style.getPropertyValue('--mof-background'));
  expect(await background()).toBe('#e3f5f6');
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByRole('button', { name: 'Ajouter le logo' }).click();
  await say(page, 'En ligne, à ton image.');
  await expect.poll(() => page.locator('.shared-hero .shared-cover img').evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.locator('.shared-card').first().click();
  await expect(page.locator('.queue li')).toHaveCount(7);
  expect(calls).toEqual([]);
  await page.getByRole('link', { name: 'Quitter le parcours' }).click();
  await expect(page.getByRole('heading', { name: 'Explorer' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await background()).toBe('');
});

test('« Ma médiathèque perso » : copier, retirer, renommer, garder', async ({ page }) => {
  await isolate(page);
  await page.goto('/#/parcours?histoire=mediatheque');
  await page.getByRole('button', { name: 'Copier dans ma bibliothèque' }).click();
  await say(page, 'Garde l’utile.');
  await page.getByRole('button', { name: /^Retirer La vie à Mafate/ }).click();
  await expect(page.locator('.studio-row')).toHaveCount(7);
  await page.getByRole('button', { name: 'Continuer' }).click();
  await page.getByLabel('Nom de la médiathèque').fill('Mon volcan');
  await page.getByRole('button', { name: 'Renommer' }).click();
  await say(page, 'Ta version est prête. À partager à ton tour.');
  await expect(page.getByRole('heading', { level: 2, name: 'Mon volcan' })).toBeVisible();
  await page.getByRole('button', { name: 'Terminer' }).click();
  await page.getByRole('button', { name: 'Garder cette démo' }).click();
  await expect(page.getByText('Démo gardée.')).toBeVisible();
  await expect(await savedCards(page)).toContainText('Mon volcan');
});

test('l’accueil mène à l’essai en un geste, et l’essai à l’histoire en images', async ({ page }) => {
  await isolate(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByRole('dialog', { name: 'Envoie-le avec un lien.' })).toBeVisible();
  await page.getByRole('link', { name: 'Essayer' }).click();
  await say(page, 'Prépare un cours avec tes médias.');
  await expect(page.locator('.studio-row')).toHaveCount(4);
  await page.getByRole('link', { name: 'Voir en images' }).click();
  await expect(page.locator('.film-art')).toBeVisible();
  for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Suivant' }).click();
  await page.getByRole('link', { name: 'Essayer moi-même' }).click();
  await expect(page.locator('.studio-row')).toHaveCount(4);
});

test('une histoire avance seule, se met en pause et se parcourt au clavier', async ({ page }) => {
  const calls = await isolate(page);
  await page.goto('/#/parcours?histoire=projet&film=1');
  await say(page, 'Crée la page de ton projet.');
  // La fin de la barre de temps fait passer à la scène suivante.
  const finish = () => page.locator('.film-segments i').evaluate(bar => bar.getAnimations()[0].finish());
  await finish();
  await say(page, 'Choisis ses couleurs.');
  await page.getByRole('button', { name: 'Pause' }).click();
  expect(await page.locator('.film').evaluate(film => film.getAnimations({ subtree: true }).filter(item => item instanceof CSSAnimation && item.playState === 'running').length)).toBe(0);
  await page.getByRole('button', { name: 'Reprendre' }).click();
  await page.keyboard.press('ArrowRight');
  await say(page, 'Ajoute son logo.');
  await page.keyboard.press('ArrowLeft');
  await say(page, 'Choisis ses couleurs.');
  for (let step = 0; step < 3; step++) await page.getByRole('button', { name: 'Suivant' }).click();
  await expect(page.getByRole('link', { name: 'Créer ma playlist' })).toBeVisible();
  await page.getByRole('link', { name: 'Voir « Ma médiathèque perso »' }).click();
  await say(page, 'On t’a partagé une médiathèque ? Copie-la.');
  await page.getByRole('link', { name: 'Quitter le parcours' }).click();
  await expect(page.getByRole('heading', { name: 'Explorer' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(calls).toEqual([]);
});

const ids = ['medias', 'cours', 'projet', 'mediatheque'];

for (const locale of ['fr-FR', 'en-US']) {
  test(`« Continuer » suffit pour aller au bout, sans débordement ni défaut d’accessibilité (${locale})`, async ({ browser }) => {
    test.slow();
    const context = await browser.newContext({ locale, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await isolate(page);
    for (const id of ids) {
      await page.goto('/#/parcours?histoire=' + id);
      const next = page.locator('.tour-nav button').last();
      await expect(next).toBeVisible();
      const steps = await page.locator('.tour-top .welcome-dots span').count();
      for (let step = 0; step <= steps; step++) {
        await expect(page.locator('.tour-top .welcome-dots')).toHaveAttribute('aria-label', step === steps ? /terminé|finished/ : new RegExp(` ${step + 1} `));
        expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${id} ${step}`).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(violations.map(({ id: rule, nodes }) => ({ rule, step: `${id} ${step}`, targets: nodes.map(node => node.target.join(' ')) }))).toEqual([]);
        // L'interface seule : les titres des médias gardent leur langue d'origine.
        if (locale === 'en-US') await expect(page.locator('.tour-guide')).not.toContainText(/[àâéèêëîïôûùç’]\w* (?:ta|ton|tes|un|une|de|la)\b|Démo|Continuer|Retour/);
        if (step < steps) await next.click();
      }
    }
    await context.close();
  });
}

for (const [locale, width, height] of [['fr-FR', 320, 568], ['en-US', 390, 780], ['en-US', 1280, 720], ['fr-FR', 740, 360]] as const) {
  test(`l’accueil et les histoires tiennent à l’écran, animations réduites (${locale}, ${width} × ${height})`, async ({ browser }) => {
    test.slow();
    const context = await browser.newContext({ locale, reducedMotion: 'reduce', viewport: { width, height } });
    const page = await context.newPage();
    await isolate(page);
    for (const id of ['accueil', ...ids]) {
      await page.goto(id === 'accueil' ? '/' : `/#/parcours?histoire=${id}&film=1`);
      const next = page.locator('.film-next');
      await expect(next).toBeVisible();
      // Animations réduites : rien n'avance sans la personne, donc pas de bouton Pause.
      await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0);
      const steps = await page.locator('.film-segments > span').count();
      for (let step = 0; step <= steps; step++) {
        const where = `${id} ${step}`;
        expect(await page.locator('.film').evaluate(film => film.scrollWidth - film.clientWidth), where).toBeLessThanOrEqual(0);
        if (width > 320) expect(await page.locator('.film').evaluate(film => film.scrollHeight - film.clientHeight), where).toBeLessThanOrEqual(0);
        const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(violations.map(({ id: rule, nodes }) => ({ rule, where, targets: nodes.map(node => node.target.join(' ')) }))).toEqual([]);
        if (locale === 'en-US') await expect(page.locator('.film-say')).not.toContainText(/[àâéèêëîïôûùç’]\w* (?:ta|ton|tes|un|une|de|la)\b|Essayer|Créer/);
        if (step < steps) await next.click();
      }
    }
    await context.close();
  });
}
