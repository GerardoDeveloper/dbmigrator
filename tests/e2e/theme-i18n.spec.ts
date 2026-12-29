// 010 T002 y T004: el tema y la i18n en Chromium, sobre el renderer de `make dev-web`. Comprueba que el tema sigue al
// esquema del sistema (claro y oscuro) sin violaciones de contraste, que Inter y el catálogo salen de la propia app (ningún
// pedido a otro origen). La CSP estricta se prueba sobre el build de producción, en csp.spec.ts. Deja en reports/ una
// captura por esquema.
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const COLOR_SCHEMES = ['light', 'dark'] as const;
// Luminancia relativa del fondo: por debajo de esto es oscuro y por encima de LIGHT_MIN es claro.
const DARK_MAX = 0.05;
const LIGHT_MIN = 0.85;

interface Surface {
  readonly background: string;
  readonly fontFamily: string;
  readonly interFaces: number;
}

// Código que corre en la página. Va como texto porque las pruebas se compilan sin los tipos del DOM (tsconfig.tooling.json):
// lee el fondo de <body>, la familia del encabezado y pide la cara de Inter del encabezado (si no estuviera empaquetada,
// la lista de caras vendría vacía).
const READ_SURFACE = `(async () => {
  await document.fonts.ready;
  const heading = document.querySelector('h1');
  const faces = await document.fonts.load('600 32px Inter', heading.textContent);
  return {
    background: getComputedStyle(document.body).backgroundColor,
    fontFamily: getComputedStyle(heading).fontFamily,
    interFaces: faces.length,
  };
})()`;

/**
 * Indica si lo que devolvió la página tiene la forma de `Surface`.
 *
 * @param value - Resultado de la página.
 * @returns `true` si tiene los tres campos con su tipo.
 */
function isSurface(value: unknown): value is Surface {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  return (
    'background' in value &&
    typeof value.background === 'string' &&
    'fontFamily' in value &&
    typeof value.fontFamily === 'string' &&
    'interFaces' in value &&
    typeof value.interFaces === 'number'
  );
}

/**
 * Lee el fondo de <body>, la familia tipográfica del encabezado y cuántas caras de Inter cargan para su texto.
 *
 * @param page - Página ya cargada.
 * @returns Lo leído, con los colores como los da `getComputedStyle`.
 * @throws {Error} Si la página devolvió otra cosa.
 */
async function readSurface(page: Page): Promise<Surface> {
  const surface: unknown = await page.evaluate(READ_SURFACE);
  if (!isSurface(surface)) {
    throw new Error(`La página devolvió ${JSON.stringify(surface)}`);
  }
  return surface;
}

/**
 * Luminancia relativa de WCAG de un color `rgb(r, g, b)`.
 *
 * @param rgb - Color como lo devuelve `getComputedStyle`.
 * @returns La luminancia, de 0 a 1.
 */
function luminance(rgb: string): number {
  const [r = 0, g = 0, b = 0] = (rgb.match(/\d+/g) ?? []).slice(0, 3).map((part) => {
    const channel = Number(part) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

for (const colorScheme of COLOR_SCHEMES) {
  test(`tema ${colorScheme}: sigue al sistema, con Inter local y sin fallas de contraste`, async ({
    page,
  }, testInfo) => {
    await page.emulateMedia({ colorScheme });
    await page.goto('/', { waitUntil: 'load' });
    await expect(page.getByRole('heading', { level: 1, name: 'DBMigrator' })).toBeVisible();

    const surface = await readSurface(page);
    const screenshot = testInfo.outputPath(`tema-${colorScheme}.png`);
    await page.screenshot({ path: screenshot, fullPage: true });
    await testInfo.attach(`tema-${colorScheme}.png`, { path: screenshot, contentType: 'image/png' });

    if (colorScheme === 'dark') {
      expect(luminance(surface.background)).toBeLessThan(DARK_MAX);
    } else {
      expect(luminance(surface.background)).toBeGreaterThan(LIGHT_MIN);
    }
    expect(surface.fontFamily).toMatch(/^"?Inter"?,/);
    expect(surface.interFaces).toBeGreaterThan(0);
    const contrast = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(contrast.violations.map((violation) => violation.id)).toEqual([]);
  });
}

test('el catálogo, la tipografía y el código salen del mismo origen que la app', async ({ page, baseURL }) => {
  const origin = new URL(baseURL ?? '').origin;
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));

  await page.goto('/', { waitUntil: 'load' });
  await expect(page.getByRole('heading', { level: 1, name: 'DBMigrator' })).toBeVisible();
  await page.evaluate('document.fonts.ready');

  const foreign = requests.filter((url) => !url.startsWith('data:') && new URL(url).origin !== origin);
  expect(foreign, 'pedidos a otros orígenes').toEqual([]);
  expect(requests.some((url) => /inter-latin-600-normal.*\.woff2/.test(url))).toBe(true);
});
