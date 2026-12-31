// 010 T002 y T004: el build de producción del renderer funciona con una CSP sin `unsafe-eval` ni `unsafe-inline`, la que
// impone el WebView de Tauri. Prueba la i18n (los mensajes ICU no se compilan con `new Function`) y el tema (se aplica
// por CSSOM, no con `<style>` sin nonce). Corre contra el build de producción y no contra `make dev-web`: el cliente de
// recarga en caliente del servidor de desarrollo abre un WebSocket que no es de la app. El build lo arma
// support/global-setup.ts antes de las pruebas; acá se sirve desde el disco bajo un origen propio con `page.route`: no
// levanta servidor ni usa red.
import { expect, test, type Route } from '@playwright/test';

import { builtBrowserDir, collectProblems, serveBuild } from './support/static-build.ts';

// Origen inventado: ningún pedido sale a la red porque page.route responde todo desde el disco.
const ORIGIN = 'http://dbm-csp.test';
// Ventana de observación de la consola después de la carga, la misma definición que web-shell.spec.ts.
const CONSOLE_OBSERVATION_MS = 2_000;

// Código que corre en la página. Va como texto porque las pruebas se compilan sin los tipos del DOM
// (tsconfig.tooling.json).
const READ_RADIUS = "getComputedStyle(document.documentElement).getPropertyValue('--dbm-radius')";
const INJECT_INLINE_STYLE = `(() => {
  const style = document.createElement('style');
  style.textContent = 'body { outline: 1px solid; }';
  document.head.append(style);
})()`;

// Manejador de page.route que sirve el build de producción de global-setup.ts.
const serveFromBuild: (route: Route) => Promise<void> = serveBuild(builtBrowserDir('production'), 'dbm-root');

test.describe('build de producción con CSP estricta', () => {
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
