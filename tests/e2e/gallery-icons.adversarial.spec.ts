// Pruebas adversariales de los íconos en Chromium (010 T001, NC-010.1, §27.8): mientras la fuente Material Symbols no
// llegó, la ligadura no se ve como palabra ni ensancha la caja, y el lector de pantalla no lee el nombre; con colores
// forzados el símbolo sigue visible. El pedido de la fuente se retiene con page.route (sin esperas de reloj).
import { expect, test, type Route } from '@playwright/test';

import { openGallery } from './support/gallery-page.ts';

// Caja de mat-icon y textos de la página. Van como texto porque las pruebas se compilan sin los tipos del DOM.
const ICON_BOX_PX = 24;
const GLYPH_WIDTHS = `[...document.querySelectorAll('#gallery-icon dbm-icon mat-icon')].map((g) => g.getBoundingClientRect().width)`;
const FONT_LOADED = `document.fonts.check('24px "Material Symbols Outlined"')`;
const GLYPH_COLOR = `getComputedStyle(document.querySelector('#gallery-icon dbm-icon mat-icon')).color`;

test.describe('íconos sin la fuente todavía (adversarial)', () => {
  test('con la fuente retenida, cada ícono mide su caja y el árbol de accesibilidad no lee los nombres', async ({
    page,
  }) => {
    const held: Route[] = [];
    await openGallery(page, 'light');
    // Ruta registrada después: corre antes que la de la galería. Retiene la fuente; el resto sigue a la galería.
    await page.route('**/*.woff2', (route) => {
      held.push(route);
    });
    await page.reload({ waitUntil: 'load' });
    const section = page.locator('#gallery-icon');
    await expect(section.getByRole('img', { name: 'Advertencia' })).toBeVisible();

    expect(await page.evaluate(FONT_LOADED), 'la fuente sigue sin llegar').toBe(false);
    expect(await page.evaluate<number[]>(GLYPH_WIDTHS)).toEqual([ICON_BOX_PX, ICON_BOX_PX, ICON_BOX_PX]);
    const tree = await section.ariaSnapshot();
    for (const ligature of ['database', 'arrow_forward', 'warning']) {
      expect(tree).not.toContain(ligature);
    }
    await Promise.all(held.map((route) => route.abort()));
  });

  test('con colores forzados el símbolo toma un color del sistema y no queda transparente', async ({ page }) => {
    const problems = await openGallery(page, 'dark');
    await page.emulateMedia({ forcedColors: 'active' });

    expect(await page.evaluate<string>(GLYPH_COLOR)).not.toBe('rgba(0, 0, 0, 0)');
    expect(await page.evaluate<number[]>(GLYPH_WIDTHS)).toEqual([ICON_BOX_PX, ICON_BOX_PX, ICON_BOX_PX]);
    expect(problems).toEqual([]);
  });
});
