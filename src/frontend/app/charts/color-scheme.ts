import { DOCUMENT, DestroyRef, inject, signal, type Signal } from '@angular/core';

import type { ColorScheme } from '../theme';

// Consulta del esquema oscuro del sistema: la misma que decide `light-dark()` en los tokens (`color-scheme: light dark`).
const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * Esquema de color que pide el sistema, como señal que cambia en vivo.
 *
 * Porqué existe: los tokens se resuelven solos con `light-dark()`, pero lo que no es CSS (el tema de un gráfico de
 * ECharts, chart-theme.ts) necesita saber el esquema para elegir sus colores.
 *
 * Contrato: se llama en un contexto de inyección (constructor o campo de un componente). Sin `matchMedia` (fuera del
 * navegador) vale `light`. Efectos: escucha `change` de la consulta y deja de escuchar al destruirse el contexto.
 *
 * @returns La señal de solo lectura con el esquema actual.
 */
export function preferredColorScheme(): Signal<ColorScheme> {
  const view = inject(DOCUMENT).defaultView;
  // Una ventana sin `matchMedia` (fuera del navegador, o un doble de prueba) vale claro, igual que sin ventana.
  const query = typeof view?.matchMedia === 'function' ? view.matchMedia(DARK_QUERY) : undefined;
  const scheme = signal<ColorScheme>(query?.matches === true ? 'dark' : 'light');
  if (query !== undefined) {
    /**
     * Pasa la señal al esquema nuevo cuando el sistema cambia entre claro y oscuro.
     *
     * Porqué un oyente y no releer la consulta: el cambio llega en vivo, sin recargar la vista ni volver a pedir la señal.
     *
     * @param event - Cambio de `prefers-color-scheme`; `matches` indica si el sistema ahora pide oscuro.
     */
    const onChange = (event: MediaQueryListEvent): void => {
      scheme.set(event.matches ? 'dark' : 'light');
    };
    query.addEventListener('change', onChange);
    inject(DestroyRef).onDestroy(() => {
      query.removeEventListener('change', onChange);
    });
  }
  return scheme.asReadonly();
}
