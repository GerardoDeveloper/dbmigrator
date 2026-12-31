import { DOCUMENT, ErrorHandler, Injectable, InjectionToken, inject } from '@angular/core';

import { showBootFailure } from './boot-failure';
import { describeError } from './describe-error';
import { UnexpectedErrorNotice } from './unexpected-error-notice';

/**
 * Canal de salida del diagnóstico: recibe la línea ya resumida por `describeError` (sin mensaje ni pila).
 *
 * Es la única costura de salida del manejador. Existe por dos motivos: las pruebas miran qué sale sin espiar la consola
 * global, y el lint del proyecto prohíbe nombrar `console`, así que el valor por defecto (`writeDiagnostic`) escribe por
 * el `ErrorHandler` de Angular.
 *
 * Pendiente: el canal al backend lo reemplazará en el composition root. El código lo asigna a 001 T045, pero en
 * `tasks.md` T045 es la prueba de redacción del `Logger`; ninguna tarea nombra todavía este canal.
 */
export const ERROR_DIAGNOSTICS = new InjectionToken<(line: string) => void>('ERROR_DIAGNOSTICS', {
  factory: () => writeDiagnostic,
});

/**
 * Escribe una línea de diagnóstico en la consola como error de Angular (`ERROR <línea>`).
 *
 * Usa un `ErrorHandler` nuevo y no el inyectado: si fuera el de la app, la línea volvería a entrar en `AppErrorHandler`
 * y el manejo se recursaría. Solo acepta texto, así que ningún error crudo llega a la consola por esta vía.
 *
 * Efectos: E/S a la consola; una línea por llamada. No guarda estado.
 *
 * @param line - Línea ya resumida por `describeError`; se escribe tal cual.
 */
export function writeDiagnostic(line: string): void {
  new ErrorHandler().handleError(line);
}

/**
 * `ErrorHandler` del renderer (001 T014). Lo registra `provideErrorHandling` y recibe los errores sin atrapar de Angular
 * y, con `provideBrowserGlobalErrorListeners`, los `error` y `unhandledrejection` de la ventana.
 *
 * Patrón: Adapter, porque implementa el `ErrorHandler` de Angular y delega el aviso (`UnexpectedErrorNotice`, o
 * `showBootFailure`) y la consola (`ERROR_DIAGNOSTICS`) en costuras inyectadas.
 *
 * Porqué no se muestra el mensaje ni la pila: pueden citar rutas, valores de filas o secretos. Por eso el usuario ve un
 * aviso fijo y la consola recibe solo `describeError`.
 *
 * Reglas:
 * - Antes del primer dibujo de la raíz, el aviso es el de arranque fallido (`showBootFailure`), que reemplaza la página.
 *   Después, el aviso de la raíz (`UnexpectedErrorNotice`): uno solo, aunque el error se repita.
 * - La consola recibe las ocurrencias 1, 2, 4, 8…: un bucle deja O(log n) líneas.
 * - Una llamada anidada (un error dentro de `report`) se ignora, para no recursionar.
 * - Si el propio manejador falla, queda roto y deja de manejar: desde ahí los errores no muestran aviso ni línea.
 *   Relanzar volvería a entrar por el evento `error` de la ventana, en bucle.
 *
 * Complejidad: O(1) tiempo y memoria por error; n = errores sin atrapar desde el arranque. En total escribe O(log n)
 * líneas en la consola.
 */
@Injectable()
export class AppErrorHandler implements ErrorHandler {
  private readonly notice = inject(UnexpectedErrorNotice);
  private readonly diagnostics = inject(ERROR_DIAGNOSTICS);
  private readonly document = inject(DOCUMENT);
  private occurrences = 0;
  private nextLogAt = 1;
  private handling = false;
  private broken = false;

  /**
   * Maneja un error sin atrapar. No devuelve nada y no lanza.
   *
   * Porqué no lanza: un `ErrorHandler` que lanza vuelve a entrar por el evento `error` de la ventana y el bucle no
   * termina. Si `report` falla, este método marca el manejador como roto (ver la clase).
   *
   * Efectos: cuenta una ocurrencia y, según `report`, escribe una línea y muestra un aviso. No es idempotente: cada llamada
   * cuenta.
   *
   * @param error - Lo que se lanzó; puede no ser un `Error`.
   */
  handleError(error: unknown): void {
    if (this.handling || this.broken) {
      return;
    }
    this.handling = true;
    try {
      this.report(error);
    } catch {
      // Último recurso: no hay a quién avisar sin volver a entrar acá. Se deja de manejar para cortar el bucle.
      this.broken = true;
    } finally {
      this.handling = false;
    }
  }

  /**
   * Cuenta el error, escribe la línea de diagnóstico si toca y muestra el aviso que corresponde.
   *
   * Efectos: suma una ocurrencia; en las ocurrencias 1, 2, 4, 8… llama a `ERROR_DIAGNOSTICS` con `describeError`. Muestra
   * `UnexpectedErrorNotice` si la raíz ya dibujó; si no, reemplaza la página con `showBootFailure` (idempotente).
   *
   * Errores: no captura ninguno. Lo que lance lo corta `handleError`.
   *
   * @param error - Lo que se lanzó.
   */
  private report(error: unknown): void {
    this.occurrences += 1;
    if (this.occurrences === this.nextLogAt) {
      this.nextLogAt *= 2;
      this.diagnostics(describeError(error, this.occurrences));
    }
    if (this.notice.rendered) {
      this.notice.show();
    } else {
      showBootFailure(this.document);
    }
  }
}
