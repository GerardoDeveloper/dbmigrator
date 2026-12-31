// 010 T019 (FR-012, FR-013, NC-010.5 y NC-010.6): dbm-tabs en la galería, conectado al servicio de atajos real. Recorre
// Ctrl+N, Ctrl+Tab y Ctrl+Shift+Tab, las flechas con activación manual, que AltGr+2 en un campo no cambie de pestaña
// (en Windows AltGr llega como Ctrl+Alt), que lo tipeado se conserve, y axe-core sin violaciones a 1024×700, a 512×350 y
// con colores forzados. Playwright despacha las teclas a la página: en Chrome el navegador podría tomar Ctrl+1…Ctrl+9
// (NC-010.5), en el WebView de Tauri no.
import { expect, test, type Locator, type Page } from '@playwright/test';

import { ZOOMED_VIEWPORT, checkLayout, openGallery, tabTo } from './support/gallery-page.ts';

/**
 * Pestaña de un grupo de la galería por su nombre accesible (número y etiqueta).
 *
 * @param page - Página de la galería.
 * @param group - `data-testid` del grupo.
 * @param name - Nombre accesible exacto.
 * @returns El localizador.
 */
function tab(page: Page, group: string, name: string): Locator {
  return page.getByTestId(group).getByRole('tab', { name, exact: true });
}

test.describe('pestañas numeradas en la galería (FR-013)', () => {
  test('Ctrl+N, flechas, Enter y Ctrl+Tab con el puente conectado; lo tipeado se conserva', async ({
    page,
  }, testInfo) => {
    const problems = await openGallery(page, 'light');
    const field = page.getByTestId('tabs-field');

    await field.fill('origen-ventas');
    await page.keyboard.press('Control+2');
    await expect(
      tab(page, 'tabs-primary', '2 Seguridad y certificados de la conexión de origen con verificación completa'),
    ).toBeFocused();
    await expect(
      tab(page, 'tabs-primary', '2 Seguridad y certificados de la conexión de origen con verificación completa'),
    ).toHaveAttribute('aria-selected', 'true');
    await expect(field).toBeHidden();

    // La 3 está deshabilitada: Ctrl+3 no la activa. La flecha la saltea y Enter activa la 4.
    await page.keyboard.press('Control+3');
    await expect(tab(page, 'tabs-primary', '3 Proxy')).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'tabs-primary', '4 Avanzado')).toBeFocused();
    await expect(tab(page, 'tabs-primary', '4 Avanzado')).toHaveAttribute('aria-selected', 'false');
    await page.keyboard.press('Enter');
    await expect(tab(page, 'tabs-primary', '4 Avanzado')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('End');
    await page.keyboard.press('Home');
    await page.keyboard.press('Space');
    await expect(tab(page, 'tabs-primary', '1 General')).toHaveAttribute('aria-selected', 'true');
    await expect(field).toHaveValue('origen-ventas');

    // En el grupo largo, Ctrl+9 y después Ctrl+Tab llegan a la 10, que no lleva número; Ctrl+Mayús+Tab vuelve.
    await tabTo(page, tab(page, 'tabs-many', '1 Tabla 1'));
    await page.keyboard.press('Control+9');
    await expect(tab(page, 'tabs-many', '9 Tabla 9')).toBeFocused();
    await page.keyboard.press('Control+Tab');
    await expect(tab(page, 'tabs-many', 'Tabla 10')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Control+Shift+Tab');
    await expect(tab(page, 'tabs-many', '9 Tabla 9')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'tabs-primary', '1 General')).toHaveAttribute('aria-selected', 'true');

    // Con el foco fuera de todo grupo, Ctrl+N va al principal (NC-010.6).
    await page.getByRole('heading', { level: 1 }).click();
    await page.keyboard.press('Control+4');
    await expect(tab(page, 'tabs-primary', '4 Avanzado')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'tabs-many', '9 Tabla 9')).toHaveAttribute('aria-selected', 'true');

    await checkLayout(page, testInfo, 'galeria-pestanas');
    expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
  });

  test('AltGr+2 (Ctrl+Alt+2) en un campo no cambia de pestaña ni se come la tecla', async ({ page }) => {
    const problems = await openGallery(page, 'light');
    const field = page.getByTestId('tabs-field');
    await field.focus();
    // El oyente queda registrado antes de pulsar: el `evaluate` termina recién después de agregarlo, y la promesa espera
    // en `window` (con `void`, para que el `evaluate` no la espere) hasta que se lee después de la tecla.
    await page.evaluate(
      `void (window.dbmAltGrPrevented = new Promise((resolve) => document.addEventListener('keydown', (e) => setTimeout(() => resolve(e.defaultPrevented)), { once: true })))`,
    );

    await page.keyboard.press('Control+Alt+Digit2');

    expect(await page.evaluate('window.dbmAltGrPrevented')).toBe(false);
    await expect(field).toBeFocused();
    await expect(tab(page, 'tabs-primary', '1 General')).toHaveAttribute('aria-selected', 'true');
    expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
  });

  test('etiquetas largas a 512×350 y con colores forzados: sin desplazamiento horizontal ni violaciones de axe', async ({
    page,
  }, testInfo) => {
    const problems = await openGallery(page, 'dark');
    await page.setViewportSize(ZOOMED_VIEWPORT);
    await page.getByTestId('tabs-primary').scrollIntoViewIfNeeded();
    await checkLayout(page, testInfo, 'galeria-pestanas-512x350');

    await page.emulateMedia({ forcedColors: 'active' });
    await checkLayout(page, testInfo, 'galeria-pestanas-colores-forzados');
    expect(problems, 'errores, advertencias, violaciones de la CSP o pedidos fallidos').toEqual([]);
  });
});
