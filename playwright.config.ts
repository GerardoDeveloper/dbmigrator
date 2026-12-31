// Playwright (001 T006, §16.6): E2E de tests/e2e. La app real se maneja con tauri-driver en el perfil test-e2e
// (015 T011, pendiente); Chromium sirve para el renderer de `make dev-web`. El IPC simulado todavía no existe: nace con 001 T020. Sin reintentos silenciosos (§16.9).
// 015 T022: la dirección del renderer llega en DBM_WEB_BASE_URL (la exige la prueba, no se adivina) y el Chromium fijado
// de la imagen en DBM_CHROMIUM; sin ella, Playwright usa el navegador que instaló él.
import { defineConfig } from '@playwright/test';

const baseURL = process.env['DBM_WEB_BASE_URL'];
const chromium = process.env['DBM_CHROMIUM'];
const launchOptions = chromium === undefined || chromium === '' ? {} : { executablePath: chromium };

export default defineConfig({
  testDir: 'tests/e2e',
  // Los builds de csp.spec.ts y gallery.spec.ts, una vez y en serie (010 T016).
  globalSetup: './tests/e2e/support/global-setup.ts',
  forbidOnly: true,
  retries: 0,
  fullyParallel: false,
  outputDir: 'reports/playwright/results',
  reporter: [['list'], ['html', { outputFolder: 'reports/playwright/html', open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    browserName: 'chromium',
    launchOptions,
    ...(baseURL === undefined || baseURL === '' ? {} : { baseURL }),
  },
});
