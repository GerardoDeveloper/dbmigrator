// Playwright (001 T006, §16.6): E2E de tests/e2e. La app real se maneja con tauri-driver en el perfil test-e2e
// (015 T011 y T022); Chromium con el IPC simulado sirve para `make dev-web`. Sin reintentos silenciosos (§16.9).
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: true,
  retries: 0,
  fullyParallel: false,
  outputDir: 'reports/playwright/results',
  reporter: [['list'], ['html', { outputFolder: 'reports/playwright/html', open: 'never' }]],
  use: { trace: 'retain-on-failure' },
});
