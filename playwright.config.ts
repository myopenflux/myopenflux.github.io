import { defineConfig, devices } from '@playwright/test';

// Chromium may use a pre-installed binary (MOF_CHROMIUM_PATH); other engines use Playwright's own builds.
const chromiumLaunch = { executablePath: process.env.MOF_CHROMIUM_PATH };
// Outside Chromium, Playwright cannot route requests once the PWA service worker controls the page,
// so the mocked media and catalogs would hit the real network. Offline tests stay Chromium-only.
const withoutServiceWorker = { serviceWorkers: 'block' as const };

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    locale: 'fr-FR',
    // La présentation de la première ouverture est testée à part (tests/welcome.spec.ts).
    storageState: { cookies: [], origins: [{ origin: 'http://127.0.0.1:4173', localStorage: [{ name: 'mof-welcome-seen', value: '1' }] }] },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], launchOptions: chromiumLaunch } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], ...withoutServiceWorker } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], ...withoutServiceWorker } },
    { name: 'mobile-chrome', use: { ...devices['Pixel 7'], launchOptions: chromiumLaunch } },
    { name: 'mobile-safari', use: { ...devices['iPhone 15'], ...withoutServiceWorker } },
  ],
  webServer: {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
  },
});
