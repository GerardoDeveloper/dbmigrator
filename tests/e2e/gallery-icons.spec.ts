// 010 T001 (NC-010.1): los íconos de Material Symbols se dibujan con la fuente que sirve la app, bajo la CSP estricta del
// WebView (font-src 'self', sin CDN), en claro y en oscuro. Corre sobre el build de la galería de global-setup.ts, servido
// desde el disco como gallery.spec.ts: no levanta servidor ni usa red.
import { expect, test } from '@playwright/test';

import { COLOR_SCHEMES, openGallery } from './support/gallery-page.ts';

// Código que corre en la página. Va como texto porque las pruebas se compilan sin los tipos del DOM.
const FONT_READY = `document.fonts.ready.then(() => document.fonts.check('24px "Material Symbols Outlined"'))`;
// Ancho de la ligadura dibujada: con la fuente cargada, un símbolo mide lo mismo que su caja (24 px); sin ella, el
// navegador escribiría la palabra («database») y mediría mucho más.
const GLYPH_WIDTH = `document.querySelector('#gallery-icon dbm-icon mat-icon').getBoundingClientRect().width`;
const ICON_BOX_PX = 24;
// El build de la galería no agrega hash a los nombres (outputHashing: none); el de producción, sí.

test.describe('íconos de Material Symbols con la CSP estricta', () => {
  for (const colorScheme of COLOR_SCHEMES) {
    test(`tema ${colorScheme}: la fuente se sirve desde la app y la ligadura se dibuja como símbolo`, async ({
      page,
    }) => {
      const requests: string[] = [];
      page.on('request', (request) => requests.push(new URL(request.url()).pathname));
      const problems = await openGallery(page, colorScheme);
      const section = page.locator('#gallery-icon');
      await expect(section.getByRole('img', { name: 'Advertencia' })).toBeVisible();

      expect(await page.evaluate(FONT_READY), 'la fuente Material Symbols Outlined cargó').toBe(true);
      expect(await page.evaluate(GLYPH_WIDTH)).toBe(ICON_BOX_PX);
      expect(requests.some((path) => /\/media\/material-symbols-outlined(?:-[^/]+)?\.woff2$/u.test(path))).toBe(true);
      // Los decorativos no tienen nombre: el lector de pantalla no lee «database» ni «arrow_forward».
      await expect(section.getByRole('img')).toHaveCount(1);
      expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
    });
  }
});
