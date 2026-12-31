// 010 T002 y T004: el build de producción del renderer funciona con una CSP sin `unsafe-eval` ni `unsafe-inline`, la que
// impone el WebView de Tauri. Prueba la i18n (los mensajes ICU no se compilan con `new Function`) y el tema (se aplica
// por CSSOM, no con `<style>` sin nonce). Corre contra el build de producción y no contra `make dev-web`: el cliente de
// recarga en caliente del servidor de desarrollo abre un WebSocket que no es de la app. La prueba arma el build en su
// carpeta de salida y lo sirve desde el disco bajo un origen propio con `page.route`: no levanta servidor ni usa red.
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, join, normalize } from 'node:path';

import { expect, test, type Page, type Route } from '@playwright/test';

const require = createRequire(import.meta.url);
// @angular/cli no exporta su binario: se ubica desde su package.json, como en scripts/component-tests.ts.
const NG = join(dirname(require.resolve('@angular/cli/package.json')), 'bin/ng.js');
// Origen inventado: ningún pedido sale a la red porque page.route responde todo desde el disco.
const ORIGIN = 'http://dbm-csp.test';
// Nonce fijo: va en la cabecera y en el atributo ngCspNonce del raíz, como hace Tauri con el suyo.
const NONCE = 'dbm-prueba-csp';
const POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  `style-src 'self' 'nonce-${NONCE}'`,
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
].join('; ');
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
};
const HTTP_NOT_FOUND = 404;
// Ventana de observación de la consola después de la carga, la misma definición que web-shell.spec.ts.
const CONSOLE_OBSERVATION_MS = 2_000;
// El build de producción tarda unos segundos; el tope solo corta un build colgado.
const BUILD_TIMEOUT_MS = 180_000;

// Código que corre en la página. Va como texto porque las pruebas se compilan sin los tipos del DOM
// (tsconfig.tooling.json). Cada violación de la CSP se escribe en la consola, donde la junta collectProblems.
const REPORT_VIOLATIONS = `document.addEventListener('securitypolicyviolation', (event) => {
  console.error('CSP: ' + event.violatedDirective + ' ' + event.blockedURI);
});`;
const READ_RADIUS = "getComputedStyle(document.documentElement).getPropertyValue('--dbm-radius')";
const INJECT_INLINE_STYLE = `(() => {
  const style = document.createElement('style');
  style.textContent = 'body { outline: 1px solid; }';
  document.head.append(style);
})()`;

let browserDir = '';

/**
 * Responde un pedido con el archivo del build; el documento lleva la CSP y el nonce en el raíz.
 *
 * @param route - Pedido interceptado.
 */
async function serveFromBuild(route: Route): Promise<void> {
  const path = new URL(route.request().url()).pathname;
  const file = normalize(join(browserDir, path === '/' ? 'index.html' : path));
  if (!file.startsWith(browserDir)) {
    await route.fulfill({ status: HTTP_NOT_FOUND });
    return;
  }
  const body = await readFile(file).catch(() => null);
  if (body === null) {
    await route.fulfill({ status: HTTP_NOT_FOUND });
    return;
  }
  const contentType = CONTENT_TYPES[extname(file)] ?? 'application/octet-stream';
  if (path !== '/') {
    await route.fulfill({ body, contentType });
    return;
  }
  const html = body.toString('utf8').replace('<dbm-root>', `<dbm-root ngCspNonce="${NONCE}">`);
  await route.fulfill({ body: html, contentType, headers: { 'content-security-policy': POLICY } });
}

/**
 * Registra en una lista los errores, las advertencias y las violaciones de la CSP de la página.
 *
 * @param page - Página antes de navegar.
 * @returns La lista, que se llena mientras la página vive.
 */
async function collectProblems(page: Page): Promise<string[]> {
  const problems: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      problems.push(message.text());
    }
  });
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('requestfailed', (request) => problems.push(`falló ${request.url()}`));
  page.on('response', (response) => {
    if (!response.ok()) {
      problems.push(`${String(response.status())} ${response.url()}`);
    }
  });
  await page.addInitScript({ content: REPORT_VIOLATIONS });
  return problems;
}

test.describe('build de producción con CSP estricta', () => {
  test.describe.configure({ timeout: BUILD_TIMEOUT_MS });

  test.beforeAll(() => {
    const outputPath = test.info().outputPath('dist');
    const build = spawnSync(process.execPath, [NG, 'build', '--output-path', outputPath], { encoding: 'utf8' });
    expect(build.status, `ng build falló:\n${build.stdout}\n${build.stderr}`).toBe(0);
    browserDir = join(outputPath, 'browser');
  });

  test('la pantalla funciona con una CSP sin unsafe-eval ni unsafe-inline', async ({ page }) => {
    const problems = await collectProblems(page);
    await page.route(`${ORIGIN}/**`, serveFromBuild);

    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });

    await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'DBMigrator' })).toBeVisible();
    await expect(page).toHaveTitle('DBMigrator');
    await page.waitForTimeout(CONSOLE_OBSERVATION_MS);
    const radius: unknown = await page.evaluate(READ_RADIUS);
    expect(radius, 'el tema se aplicó').toBe('6px');
    expect(problems, 'violaciones de la CSP, errores o pedidos fallidos').toEqual([]);
  });

  test('control: la misma CSP bloquea un estilo en línea sin nonce', async ({ page }) => {
    const problems = await collectProblems(page);
    await page.route(`${ORIGIN}/**`, serveFromBuild);
    await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });

    await page.evaluate(INJECT_INLINE_STYLE);

    await expect.poll(() => problems.some((problem) => problem.startsWith('CSP: style-src'))).toBe(true);
  });
});
