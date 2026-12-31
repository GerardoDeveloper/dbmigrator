// 010 T001 (NC-010.1): un gráfico mínimo de Apache ECharts con ngx-echarts se dibuja bajo la CSP estricta del WebView
// (sin unsafe-eval ni estilos en línea sin nonce), en claro y en oscuro, con los colores de los tokens. ECharts llega en
// un chunk diferido, no en el arranque. Corre sobre el build de la galería de global-setup.ts, servido desde el disco como
// gallery.spec.ts: no levanta servidor ni usa red.
import { expect, test } from '@playwright/test';

import { COLOR_SCHEMES, openGallery } from './support/gallery-page.ts';

// Barras del gráfico de ejemplo (chart-demo.ts): una por tabla.
const BARS = 4;
// Código que corre en la página. Va como texto porque las pruebas se compilan sin los tipos del DOM. Devuelve el color
// primario del tema resuelto por el navegador (`light-dark()` según el esquema) y el relleno calculado de cada trazo del
// SVG del gráfico, los dos en el mismo formato `rgb(…)`.
const CHART_COLORS = `(() => {
  const probe = document.createElement('span');
  document.body.append(probe);
  probe.style.color = 'var(--dbm-color-primary)';
  const primary = getComputedStyle(probe).color;
  probe.remove();
  const paths = [...document.querySelectorAll('[data-testid="gallery-chart"] svg path')];
  return { primary, fills: paths.map((path) => getComputedStyle(path).fill) };
})()`;

test.describe('gráfico de Apache ECharts con la CSP estricta', () => {
  for (const colorScheme of COLOR_SCHEMES) {
    test(`tema ${colorScheme}: dibuja en SVG con el color primario del tema, sin violaciones de la CSP`, async ({
      page,
    }) => {
      const scripts: string[] = [];
      page.on('request', (request) => {
        if (request.resourceType() === 'script') {
          scripts.push(new URL(request.url()).pathname);
        }
      });
      const problems = await openGallery(page, colorScheme);
      const chart = page.getByTestId('gallery-chart');
      await chart.scrollIntoViewIfNeeded();

      await expect(chart.locator('svg')).toBeVisible();
      await expect(page.getByRole('img', { name: /^Filas por tabla/u })).toBeVisible();
      await expect(chart.locator('svg text', { hasText: 'facturas' })).toBeVisible();
      await expect(chart.locator('svg text', { hasText: '3.000' })).toBeVisible();
      const { primary, fills } = await page.evaluate<{ primary: string; fills: string[] }>(CHART_COLORS);
      expect(fills.filter((fill) => fill === primary)).toHaveLength(BARS);
      expect(scripts.length, 'ECharts llega en un chunk aparte del arranque').toBeGreaterThan(1);
      expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
    });
  }
});
