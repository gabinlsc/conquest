import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de bout en bout : la vraie pile (serveur de jeu, site Next en production, proxy même origine) sur une base
 * de 7 villes. Lancement : `pnpm build && pnpm e2e` avec E2E_DATABASE_URL et E2E_REDIS_URL (bases vidées).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 150_000, // une partie de Réflexes dure 30 s, plus le démarrage du serveur pour le premier test
  fullyParallel: false, // une seule carte partagée : les tests s'enchaînent
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:8080',
    locale: 'fr-FR',
    trace: 'off',
    ...(process.env.PW_CHROMIUM
      ? { launchOptions: { executablePath: process.env.PW_CHROMIUM } }
      : {}),
  },
  projects: [
    {
      name: 'ordinateur',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } },
      testIgnore: /mobile\.spec\.ts/,
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: {
    command: 'bash e2e/start.sh',
    url: 'http://localhost:8080/api/health',
    timeout: 120_000,
    reuseExistingServer: false,
    stdout: 'pipe',
  },
});
