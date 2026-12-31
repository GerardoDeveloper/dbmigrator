// 015 T022 (FR-030): abre el renderer servido por `make dev-web` en Chromium y exige consola limpia (también durante
// CONSOLE_OBSERVATION_MS después de la carga), red sin fallos y axe-core sin violaciones bloqueantes. Deja en reports/ la captura, la consola, la red y el informe de axe.
import { writeFile } from 'node:fs/promises';
import { request } from 'node:http';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

// Etiquetas de axe-core para WCAG 2.2 AA (Art. de UI de CLAUDE.md), con los niveles A y AA de las versiones previas.
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Violaciones que bloquean (010 SC-001): las graves y las críticas. El resto queda en el informe.
const BLOCKING_IMPACTS = new Set(['serious', 'critical']);
// Lo que cuenta como ruido en la consola: errores, advertencias, `console.assert` fallidos y excepciones sin atrapar.
const NOISY_CONSOLE_TYPES = new Set(['error', 'warning', 'assert', 'pageerror']);
// Ventana de observación: «consola limpia» significa sin ruido durante este tiempo después de que el renderer quedó
// visible, no solo hasta el evento load. Por qué: un error que dispara un temporizador, una suscripción o la primera
// respuesta del IPC llega después de la carga y la prueba tiene que verlo. No espera a nada en particular (no hay carrera
// que esconder): es la definición de la ventana; 2 s cubren los efectos diferidos de arranque sin alargar la suite.
const CONSOLE_OBSERVATION_MS = 2_000;
// Un código HTTP desde 400 es una petición fallida.
const FIRST_HTTP_ERROR = 400;
// Respuestas del servidor de desarrollo según la cabecera Host: acepta los nombres locales y rechaza los demás.
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;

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
    const sent = response.request();
    record.network.push({ method: sent.method(), url: sent.url(), status: response.status(), failure: null });
  });
  page.on('requestfailed', (failedRequest) => {
    const failure = failedRequest.failure()?.errorText ?? 'desconocido';
    record.network.push({ method: failedRequest.method(), url: failedRequest.url(), status: null, failure });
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

/**
 * Pide la raíz del servidor con una cabecera Host elegida, sin proxy ni redirecciones.
 *
 * @param base - Dirección del servidor (la de `make dev-web`).
 * @param host - Valor de la cabecera Host.
 * @returns El código HTTP de la respuesta.
 */
function statusWithHost(base: URL, host: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const options = { hostname: base.hostname, port: base.port, path: '/', headers: { host } };
    const req = request(options, (response) => {
      response.resume();
      resolve(response.statusCode ?? 0);
    });
    req.on('error', reject);
    req.end();
  });
}

test('el servidor de desarrollo acepta la cabecera Host local y rechaza otro nombre', async ({ baseURL }) => {
  expect(baseURL, 'Definí DBM_WEB_BASE_URL con la dirección de `make dev-web`').toBeTruthy();
  const base = new URL(baseURL ?? '');

  expect(await statusWithHost(base, `127.0.0.1:${base.port}`)).toBe(HTTP_OK);
  expect(await statusWithHost(base, `localhost:${base.port}`)).toBe(HTTP_OK);
  // Un nombre ajeno es la puerta del DNS rebinding: el servidor de Vite lo corta con 403.
  expect(await statusWithHost(base, `dbm-rebinding.example:${base.port}`)).toBe(HTTP_FORBIDDEN);
});

// Esquemas del sistema que se prueban (010 T004: el tema sigue a prefers-color-scheme).
const COLOR_SCHEMES = ['light', 'dark'] as const;

for (const colorScheme of COLOR_SCHEMES) {
  test(`el renderer abre en Chromium con consola limpia, red sin fallos y sin violaciones de axe (${colorScheme})`, async ({
    page,
    baseURL,
  }, testInfo) => {
    expect(baseURL, 'Definí DBM_WEB_BASE_URL con la dirección de `make dev-web`').toBeTruthy();
    await page.emulateMedia({ colorScheme });
    const record = watch(page);

    await page.goto('/', { waitUntil: 'load' });
    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'DBMigrator' })).toBeVisible();
    await expect(page).toHaveTitle('DBMigrator');
    await expect(page.locator('html')).toHaveAttribute('lang', 'es-AR');
    await page.waitForTimeout(CONSOLE_OBSERVATION_MS);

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
}

// 001 T014: layout base (§27.3) y manejador global de errores del renderer.

// Texto que imita lo que un error podría citar (ruta, dato, secreto): nunca tiene que llegar a la pantalla ni a la consola.
const SECRET = '/home/ana/clientes.csv password=hunter2';
// Tamaño mínimo de la ventana (§27.3) y su equivalente en píxeles CSS con zoom de 200 % (§27.8).
const MIN_WINDOW = { width: 1024, height: 700 };
const ZOOM_200 = 2;
// Errores lanzados en bucle para comprobar que no se apilan avisos.
const LOOP_ERRORS = 200;

/**
 * Lanza errores sin atrapar desde un temporizador de la página (no desde Playwright), como lo haría código de la app.
 *
 * @param page - Página abierta.
 * @param times - Cuántos errores lanzar.
 */
async function throwUncaught(page: Page, times = 1): Promise<void> {
  // Va como texto porque las pruebas se compilan sin los tipos del DOM (tsconfig.tooling.json).
  await page.evaluate(`(() => {
    for (let i = 0; i < ${String(times)}; i += 1) {
      setTimeout(() => { throw new Error(${JSON.stringify(SECRET)}); });
    }
  })()`);
}

/**
 * Indica si la página tiene desplazamiento horizontal.
 *
 * @param page - Página abierta.
 * @returns `true` si el contenido es más ancho que la ventana.
 */
function hasHorizontalScroll(page: Page): Promise<boolean> {
  return page.evaluate<boolean>('document.documentElement.scrollWidth > document.documentElement.clientWidth');
}

test('el layout base tiene landmarks, «Saltar al contenido» y barra lateral colapsable por teclado', async ({
  page,
}) => {
  await page.goto('/', { waitUntil: 'load' });
  await expect(page.getByRole('banner')).toContainText('DBMigrator');
  await expect(page.getByRole('navigation', { name: 'Navegación principal' })).toBeVisible();

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Saltar al contenido' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();

  const toggle = page.getByRole('button', { name: 'Menú' });
  await toggle.focus();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('link', { name: 'Inicio' })).toBeHidden();
  await page.keyboard.press('Space');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
});

for (const zoom of [1, ZOOM_200]) {
  test(`sin desplazamiento horizontal a 1024×700 con zoom ${String(zoom * 100)} %, expandida, colapsada y con aviso`, async ({
    page,
  }) => {
    // Un zoom de 200 % deja la mitad de píxeles CSS en la misma ventana.
    await page.setViewportSize({ width: MIN_WINDOW.width / zoom, height: MIN_WINDOW.height / zoom });
    await page.goto('/', { waitUntil: 'load' });
    expect(await hasHorizontalScroll(page)).toBe(false);

    await page.getByRole('button', { name: 'Menú' }).click();
    expect(await hasHorizontalScroll(page)).toBe(false);

    await throwUncaught(page);
    await expect(page.getByRole('alert')).toContainText('Qué pasó');
    expect(await hasHorizontalScroll(page)).toBe(false);
  });
}

// Duración de la transición del botón del aviso (Angular Material anima sus botones). Va como texto: sin tipos del DOM.
const NOTICE_BUTTON_TRANSITION =
  "getComputedStyle(document.querySelector('[role=alert] dbm-button button')).transitionDuration";

// Con «reduce» la transición se apaga; sin preferencia sigue: ese control prueba que el 0s de «reduce» no es casual.
const MOTION_CASES = [
  ['no-preference', false],
  ['reduce', true],
] as const;

for (const [reducedMotion, expectsNoTransition] of MOTION_CASES) {
  test(`prefers-reduced-motion=${reducedMotion}: transición apagada = ${String(expectsNoTransition)}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto('/', { waitUntil: 'load' });
    await throwUncaught(page);
    await expect(page.getByRole('alert').getByRole('button', { name: 'Cerrar aviso' })).toBeVisible();

    const duration = await page.evaluate<string>(NOTICE_BUTTON_TRANSITION);

    expect(duration === '0s').toBe(expectsNoTransition);
  });
}

for (const colorScheme of COLOR_SCHEMES) {
  test(`un error sin atrapar muestra un solo aviso accesible sin el mensaje original (${colorScheme})`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme });
    const record = watch(page);
    await page.goto('/', { waitUntil: 'load' });

    await throwUncaught(page, LOOP_ERRORS);
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('Algo no salió como esperábamos');
    await expect(alert.locator('dt')).toHaveText(['Qué pasó', 'Por qué puede ser', 'Qué hacer']);
    await expect(alert.locator('dbm-problem-message')).toHaveCount(1);
    await expect(page.locator('body')).not.toContainText('hunter2');

    const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    const screenshot = testInfo.outputPath('error-notice.png');
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach('error-notice.png', { path: screenshot, contentType: 'image/png' });
    await saveJson(testInfo, 'console.json', record.console);

    // `pageerror` no cuenta como fuga: Playwright lo arma por CDP con el error crudo que lanzó la página, no es algo que
    // la app escribió en la consola. Lo que se controla es lo que sale por `console.*`.
    const leaked = record.console.filter((entry) => entry.type !== 'pageerror' && entry.text.includes('hunter2'));
    expect.soft(leaked, 'la consola repite el mensaje original').toEqual([]);
    const diagnostics = record.console.filter((entry) => entry.text.includes('dbm: unhandled error'));
    // 200 errores dejan las ocurrencias 1, 2, 4, …, 128: O(log n) líneas, no una por error.
    expect.soft(diagnostics).toHaveLength(Math.floor(Math.log2(LOOP_ERRORS)) + 1);
    const blocking = axe.violations.filter((violation) => BLOCKING_IMPACTS.has(violation.impact ?? ''));
    expect(blocking.map((violation) => violation.id)).toEqual([]);

    await alert.getByRole('button', { name: 'Cerrar aviso' }).press('Enter');
    await expect(alert.locator('dbm-problem-message')).toHaveCount(0);
    await expect(page.getByRole('main')).toBeFocused();
  });
}

// Ventana chica (la mitad de la mínima con zoom de 200 %) y textos largos sin espacios, el peor caso para el ajuste de
// línea. Se escriben en el DOM porque los catálogos de hoy no tienen textos de ese largo.
const SMALL_WINDOW = { width: 512, height: 350 };
const LONG_TEXT_LENGTH = 400;
// Va como texto porque las pruebas se compilan sin los tipos del DOM (tsconfig.tooling.json).
const LONG_SHELL_TEXTS = `(() => {
  const long = 'Textolargo'.repeat(${String(LONG_TEXT_LENGTH / 10)});
  for (const selector of ['.skip-link', '.toggle-label', '.brand', '.nav-link']) {
    document.querySelector(selector).textContent = long;
  }
})()`;

test('sin desplazamiento horizontal a 512×350 con textos largos, expandida y colapsada', async ({ page }) => {
  await page.setViewportSize(SMALL_WINDOW);
  await page.goto('/', { waitUntil: 'load' });
  await page.evaluate(LONG_SHELL_TEXTS);
  expect(await hasHorizontalScroll(page), 'expandida').toBe(false);

  await page.getByRole('button', { name: /^(Textolargo)+$/ }).click();
  expect(await hasHorizontalScroll(page), 'colapsada').toBe(false);

  await page.locator('.skip-link').focus();
  expect(await hasHorizontalScroll(page), 'con foco en «Saltar al contenido»').toBe(false);
});
