// Página de la galería de componentes para las pruebas E2E (010 T016 y T019): la abre desde el build de disco con la CSP
// estricta, junta los problemas de consola y red, revisa el layout con axe-core y recorre el orden de Tab. La comparten
// gallery.spec.ts y gallery-tabs.spec.ts.
import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, type Route, type TestInfo } from '@playwright/test';

import { builtBrowserDir, collectProblems, serveBuild } from './static-build.ts';

// Origen inventado: ningún pedido sale a la red porque page.route responde todo desde el disco.
const ORIGIN = 'http://dbm-gallery.test';
export const COLOR_SCHEMES = ['light', 'dark'] as const;
// Tamaño de referencia de §27.3 y el mismo a 200 % de zoom: la mitad de píxeles CSS en cada eje (WCAG 1.4.4 y 1.4.10).
const VIEWPORT = { width: 1024, height: 700 };
export const ZOOMED_VIEWPORT = { width: 512, height: 350 };
// Etiquetas de axe-core para WCAG 2.2 AA, con los niveles A y AA de las versiones previas (como web-shell.spec.ts).
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// Tope de pulsaciones de Tab para llegar a un elemento: la galería tiene menos de 40 elementos en el orden de Tab.
const MAX_TABS = 60;
// Mide si la página se desplaza en horizontal. Va como texto porque las pruebas se compilan sin los tipos del DOM.
const HORIZONTAL_OVERFLOW = 'document.documentElement.scrollWidth - document.documentElement.clientWidth';

// Manejador de page.route que sirve el build de la galería de global-setup.ts.
const serveGallery: (route: Route) => Promise<void> = serveBuild(builtBrowserDir('gallery'), 'dbm-gallery');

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
export async function openGallery(page: Page, colorScheme: (typeof COLOR_SCHEMES)[number]): Promise<string[]> {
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
export async function checkLayout(page: Page, testInfo: TestInfo, name: string): Promise<void> {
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
export async function tabTo(page: Page, target: Locator): Promise<void> {
  const focused = target.and(page.locator(':focus'));
  for (let presses = 0; presses < MAX_TABS; presses += 1) {
    if ((await focused.count()) > 0) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Tab no llegó a ${target.toString()} en ${String(MAX_TABS)} pulsaciones`);
}
