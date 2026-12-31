// 010 T016 («Salida» de la Fase 2, FR-001, FR-002, FR-004 y FR-011): la galería de componentes muestra cada componente de
// shared-ui en sus estados, en claro y en oscuro, con axe-core (WCAG 2.2 AA) sin violaciones, consola limpia y sin
// desplazamiento horizontal a 1024×700 y con el equivalente a 200 % de zoom (512×350). Recorre con el teclado Reintentar,
// Cancelar y el detalle técnico, y comprueba que el foco no se pierde cuando desaparece la parte que lo tenía. La
// galería la arma support/global-setup.ts con su configuración de angular.json (`gallery`), sin advertencias, y acá se
// sirve desde el disco con la CSP estricta del WebView, como csp.spec.ts: no levanta servidor ni usa red. Deja en
// reports/ una captura por esquema y tamaño.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

import { expect, test } from '@playwright/test';

import { COLOR_SCHEMES, ZOOMED_VIEWPORT, checkLayout, openGallery, tabTo } from './support/gallery-page.ts';

const SHARED_UI = join(import.meta.dirname, '../../src/frontend/shared-ui');
// Tope de la espera a que la carga lenta muestre Cancelar: el plazo es de 2 s (SLOW_LOADING_MS); el resto es margen de
// una máquina cargada. No es una espera fija: el expect sondea y sigue apenas aparece.
const SLOW_LOADING_TIMEOUT_MS = 5_000;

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
