// 015 T022 (FR-030): abre el renderer servido por `make dev-web` en Chromium y exige consola limpia, red sin fallos y
// axe-core sin violaciones bloqueantes. Deja en reports/ la captura, la consola, la red y el informe de axe.
import { writeFile } from 'node:fs/promises';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

// Etiquetas de axe-core para WCAG 2.2 AA (Art. de UI de CLAUDE.md), con los niveles A y AA de las versiones previas.
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Violaciones que bloquean (010 SC-001): las graves y las críticas. El resto queda en el informe.
const BLOCKING_IMPACTS = new Set(['serious', 'critical']);
// Lo que cuenta como ruido en la consola: errores, advertencias y excepciones sin atrapar.
const NOISY_CONSOLE_TYPES = new Set(['error', 'warning', 'pageerror']);
// Un código HTTP desde 400 es una petición fallida.
const FIRST_HTTP_ERROR = 400;

interface ConsoleEntry {
  readonly type: string;
  readonly text: string;
  readonly url: string;
}

interface NetworkEntry {
  readonly method: string;
  readonly url: string;
  readonly status: number | null;
  readonly failure: string | null;
}

interface PageRecord {
  readonly console: ConsoleEntry[];
  readonly network: NetworkEntry[];
}

/**
 * Registra todo lo que la página escribe en la consola, sus errores sin atrapar y cada petición con su resultado.
 *
 * @param page - Página recién abierta, antes de navegar.
 * @returns El registro, que se llena mientras la página vive.
 */
function watch(page: Page): PageRecord {
  const record: PageRecord = { console: [], network: [] };
  page.on('console', (message) => {
    record.console.push({ type: message.type(), text: message.text(), url: message.location().url });
  });
  page.on('pageerror', (error) => {
    record.console.push({ type: 'pageerror', text: String(error), url: page.url() });
  });
  page.on('response', (response) => {
    const request = response.request();
    record.network.push({ method: request.method(), url: request.url(), status: response.status(), failure: null });
  });
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText ?? 'desconocido';
    record.network.push({ method: request.method(), url: request.url(), status: null, failure });
  });
  return record;
}

/**
 * Guarda un JSON en la carpeta de salida de la prueba (dentro de reports/) y lo adjunta al informe.
 *
 * @param testInfo - Contexto de la prueba.
 * @param name - Nombre del archivo.
 * @param data - Contenido serializable.
 */
async function saveJson(testInfo: TestInfo, name: string, data: unknown): Promise<void> {
  const path = testInfo.outputPath(name);
  await writeFile(path, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await testInfo.attach(name, { path, contentType: 'application/json' });
}

test('el renderer abre en Chromium con consola limpia, red sin fallos y sin violaciones de axe', async ({
  page,
  baseURL,
}, testInfo) => {
  expect(baseURL, 'Definí DBM_WEB_BASE_URL con la dirección de `make dev-web`').toBeTruthy();
  const record = watch(page);

  await page.goto('/', { waitUntil: 'load' });
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'DBMigrator' })).toBeVisible();
  await expect(page).toHaveTitle('DBMigrator');
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-AR');

  const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const screenshot = testInfo.outputPath('screenshot.png');
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach('screenshot.png', { path: screenshot, contentType: 'image/png' });
  await saveJson(testInfo, 'console.json', record.console);
  await saveJson(testInfo, 'network.json', record.network);
  await saveJson(testInfo, 'axe.json', axe.violations);

  const noisy = record.console.filter((entry) => NOISY_CONSOLE_TYPES.has(entry.type));
  expect.soft(noisy, 'errores o advertencias en la consola').toEqual([]);
  const failed = record.network.filter((entry) => entry.failure !== null || (entry.status ?? 0) >= FIRST_HTTP_ERROR);
  expect.soft(failed, 'peticiones fallidas').toEqual([]);
  const blocking = axe.violations.filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ''));
  expect(
    blocking.map((violation) => violation.id),
    'violaciones bloqueantes de axe-core',
  ).toEqual([]);
});
