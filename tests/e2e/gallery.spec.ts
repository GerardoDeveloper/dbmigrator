// 010 T016 («Salida» de la Fase 2, FR-001, FR-002, FR-004 y FR-011): la galería de componentes muestra cada componente de
// shared-ui en sus estados, en claro y en oscuro, con axe-core (WCAG 2.2 AA) sin violaciones, consola limpia y sin
// desplazamiento horizontal a 1024×700 y con el equivalente a 200 % de zoom (512×350). Recorre con el teclado Reintentar,
// Cancelar y el detalle técnico, y comprueba que el foco no se pierde cuando desaparece la parte que lo tenía. La
// galería la arma support/global-setup.ts con su configuración de angular.json (`gallery`), sin advertencias, y acá se
// sirve desde el disco con la CSP estricta del WebView, como csp.spec.ts: no levanta servidor ni usa red. Deja en
// reports/ una captura por esquema y tamaño.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type Route, type TestInfo } from '@playwright/test';

import { builtBrowserDir, collectProblems, serveBuild } from './support/static-build.ts';

// Origen inventado: ningún pedido sale a la red porque page.route responde todo desde el disco.
const ORIGIN = 'http://dbm-gallery.test';
const SHARED_UI = join(import.meta.dirname, '../../src/frontend/shared-ui');
const COLOR_SCHEMES = ['light', 'dark'] as const;
// Tamaño de referencia de §27.3 y el mismo a 200 % de zoom: la mitad de píxeles CSS en cada eje (WCAG 1.4.4 y 1.4.10).
const VIEWPORT = { width: 1024, height: 700 };
const ZOOMED_VIEWPORT = { width: 512, height: 350 };
// Etiquetas de axe-core para WCAG 2.2 AA, con los niveles A y AA de las versiones previas (como web-shell.spec.ts).
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Tope de la espera a que la carga lenta muestre Cancelar: el plazo es de 2 s (SLOW_LOADING_MS); el resto es margen de
// una máquina cargada. No es una espera fija: el expect sondea y sigue apenas aparece.
const SLOW_LOADING_TIMEOUT_MS = 5_000;
// Tope de pulsaciones de Tab para llegar a un elemento: la galería tiene menos de 30 elementos en el orden de Tab.
const MAX_TABS = 60;
// Mide si la página se desplaza en horizontal. Va como texto porque las pruebas se compilan sin los tipos del DOM.
const HORIZONTAL_OVERFLOW = 'document.documentElement.scrollWidth - document.documentElement.clientWidth';

// Manejador de page.route que sirve el build de la galería de global-setup.ts.
const serveGallery: (route: Route) => Promise<void> = serveBuild(builtBrowserDir('gallery'), 'dbm-gallery');

/**
 * Carpetas de los componentes de shared-ui (`button`, `loading-state`…), leídas del disco.
 *
 * Porqué de los niveles: la lista sale de la carpeta y no de una lista fija, así un componente nuevo que no tiene sección
 * en la galería hace fallar la prueba en vez de pasar en silencio.
 *
 * @returns Los nombres, de todos los niveles (`atoms`, `molecules`, `organisms`, `templates`).
 * @throws {Error} Si falta alguna de las cuatro carpetas de nivel (ENOENT de `readdirSync`).
 * Efectos: lee el directorio de cada nivel de shared-ui; no escribe nada.
 * Complejidad: O(c); c = carpetas de shared-ui.
 */
function componentFolders(): string[] {
  return ['atoms', 'molecules', 'organisms', 'templates'].flatMap((level) =>
    readdirSync(join(SHARED_UI, level), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name),
  );
}

/**
 * Abre la galería con un esquema de color y un tamaño, y empieza a juntar los problemas de la consola y la red.
 *
 * @param page - Página recién abierta.
 * @param colorScheme - Esquema del sistema.
 * @returns La lista de problemas, que se llena mientras la página vive.
 * @throws Si el encabezado de la galería no aparece: la prueba falla en la espera, no en la lista.
 * Efectos: fija el tamaño de la ventana (`VIEWPORT`) y el esquema de color; registra los oyentes de `collectProblems`;
 * instala `page.route` para responder todo el origen `ORIGIN` desde el build. No sale a la red.
 */
async function openGallery(page: Page, colorScheme: (typeof COLOR_SCHEMES)[number]): Promise<string[]> {
  await page.setViewportSize(VIEWPORT);
  await page.emulateMedia({ colorScheme });
  const problems = await collectProblems(page);
  await page.route(`${ORIGIN}/**`, serveGallery);
  await page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await expect(page.getByRole('heading', { level: 1, name: 'Galería de componentes' })).toBeVisible();
  return problems;
}

/**
 * Comprueba el tamaño actual: sin desplazamiento horizontal y sin violaciones de axe-core; deja una captura.
 *
 * La captura se toma antes de las aserciones, así que existe aunque falle el layout o axe.
 *
 * @param page - Página de la galería, ya en el tamaño a revisar.
 * @param testInfo - Contexto de la prueba; recibe la captura como adjunto.
 * @param name - Nombre de la captura, sin extensión; define el archivo en la carpeta de salida de la prueba.
 * @throws Si hay desplazamiento horizontal o violaciones de axe-core (`WCAG_TAGS`): la falla es una aserción de Playwright.
 * Efectos: escribe una captura de página completa en la carpeta de salida de la prueba y la adjunta al reporte. Ejecuta
 * axe-core sobre la página actual; no cambia el tamaño ni el DOM.
 */
async function checkLayout(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  const screenshot = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach(`${name}.png`, { path: screenshot, contentType: 'image/png' });
  expect(await page.evaluate(HORIZONTAL_OVERFLOW), `desplazamiento horizontal (${name})`).toBe(0);
  const axe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const found = axe.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    nodes: violation.nodes.map((node) => node.target.join(' ')),
  }));
  expect(found, `violaciones de axe-core (${name})`).toEqual([]);
}

/**
 * Avanza con Tab hasta que el elemento tenga el foco.
 *
 * @param page - Página.
 * @param target - Elemento al que se quiere llegar.
 * @throws {Error} Si no llega en `MAX_TABS` pulsaciones: el elemento no está en el orden de Tab.
 * Efectos: manda pulsaciones de Tab a la página, una por una, y cada una puede mover el foco. El tope existe para que un
 * elemento fuera del orden de Tab haga fallar la prueba en vez de colgarla.
 */
async function tabTo(page: Page, target: Locator): Promise<void> {
  const focused = target.and(page.locator(':focus'));
  for (let presses = 0; presses < MAX_TABS; presses += 1) {
    if ((await focused.count()) > 0) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab no llegó a ${target.toString()} en ${String(MAX_TABS)} pulsaciones`);
}

test.describe('galería de componentes de shared-ui', () => {
  for (const colorScheme of COLOR_SCHEMES) {
    test(`tema ${colorScheme}: cada componente en sus estados, sin violaciones de axe ni desplazamiento horizontal`, async ({
      page,
    }, testInfo) => {
      const problems = await openGallery(page, colorScheme);

      for (const folder of componentFolders()) {
        const section = page.locator(`#gallery-${folder}`);
        await expect(section, `la galería no muestra shared-ui/*/${folder}`).toBeVisible();
        await expect(section.getByRole('heading', { level: 2 })).toBeVisible();
      }
      // La carga lenta: a los 2 s aparecen el texto y Cancelar. También cubre la ventana de observación de la consola.
      const loading = page.locator('#gallery-loading-state');
      await expect(loading.getByRole('button', { name: 'Cancelar' })).toBeVisible({ timeout: SLOW_LOADING_TIMEOUT_MS });
      await expect(loading.getByRole('status')).toHaveText('Leyendo el esquema: 120 de 450 tablas');
      await page.locator('#gallery-error-state summary').click();
      await expect(page.locator('#gallery-error-state details')).toHaveAttribute('open', '');

      await checkLayout(page, testInfo, `galeria-${colorScheme}-1024x700`);
      await page.setViewportSize(ZOOMED_VIEWPORT);
      await checkLayout(page, testInfo, `galeria-${colorScheme}-512x350`);
      expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
    });
  }

  // Las dos pruebas de teclado recorren la galería solo hacia adelante, en el orden del documento: no dependen de que
  // Tab dé la vuelta al final de la página.
  test('teclado: Reintentar, Cancelar y Cargar de nuevo, sin perder el foco cuando desaparece una parte', async ({
    page,
  }, testInfo) => {
    const problems = await openGallery(page, 'light');
    const flow = page.getByTestId('flow-stage');

    // Reintentar quita el estado de error con el foco adentro: el foco pasa al recuadro, no a <body>.
    await tabTo(page, flow.getByRole('button', { name: 'Reintentar' }));
    await page.keyboard.press('Enter');
    await expect(flow.locator('dbm-loading-state')).toBeVisible();
    await expect(flow).toBeFocused();

    // Cancelar (con Espacio) quita la carga con el foco adentro: el foco vuelve al recuadro.
    const cancel = flow.getByRole('button', { name: 'Cancelar' });
    await expect(cancel).toBeVisible({ timeout: SLOW_LOADING_TIMEOUT_MS });
    await tabTo(page, cancel);
    await page.keyboard.press('Space');
    await expect(flow.locator('dbm-empty-state')).toBeVisible();
    await expect(flow).toBeFocused();

    await tabTo(page, flow.getByRole('button', { name: 'Cargar de nuevo' }));
    await page.keyboard.press('Enter');
    await expect(flow.locator('dbm-loading-state')).toBeVisible();
    await expect(flow).toBeFocused();

    await checkLayout(page, testInfo, 'galeria-teclado-foco');
    expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
  });

  test('teclado: Cancelar de la carga lenta y el detalle técnico con Copiar y Reintentar', async ({
    page,
  }, testInfo) => {
    const problems = await openGallery(page, 'light');
    const status = page.getByTestId('gallery-status');

    // La carga lenta va antes que el error en la página. Cancelar aparece a los 2 s: se espera antes de tabular hasta él.
    const cancel = page.locator('#gallery-loading-state').getByRole('button', { name: 'Cancelar' });
    await expect(cancel).toBeVisible({ timeout: SLOW_LOADING_TIMEOUT_MS });
    await tabTo(page, cancel);
    await page.keyboard.press('Enter');
    await expect(status).toHaveText('Pediste cancelar la carga.');

    // El detalle técnico se abre con Enter y Copiar es el siguiente en el orden de Tab.
    const error = page.locator('#gallery-error-state');
    await tabTo(page, error.locator('summary'));
    await page.keyboard.press('Enter');
    await expect(error.locator('details')).toHaveAttribute('open', '');
    await page.keyboard.press('Tab');
    await expect(error.getByRole('button', { name: 'Copiar detalle' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(status).toHaveText('Copiaste el detalle técnico.');

    await tabTo(page, error.getByRole('button', { name: 'Reintentar' }));
    await page.keyboard.press('Enter');
    await expect(status).toHaveText('Pediste reintentar.');

    await checkLayout(page, testInfo, 'galeria-teclado-detalle');
    expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
  });
});
