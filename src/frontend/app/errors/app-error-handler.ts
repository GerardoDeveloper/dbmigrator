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
 * Todavía no hay canal al backend: cuando exista, se inyecta acá.
 */
export const ERROR_DIAGNOSTICS = new InjectionToken<(line: string) => void>('ERROR_DIAGNOSTICS', {
  /**
   * Valor por defecto del token: la consola, por `writeDiagnostic`.
   *
   * @returns `writeDiagnostic`.
   */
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
 * Implementa el gancho `ErrorHandler` de Angular y delega el aviso (`UnexpectedErrorNotice`, o `showBootFailure`) y la
 * consola (`ERROR_DIAGNOSTICS`) en costuras inyectadas.
 *
 * Porqué no se muestra el mensaje ni la pila: pueden citar rutas, valores de filas o secretos. Por eso el usuario ve un
 * aviso fijo y la consola recibe solo `describeError`.
 *
 * Reglas:
 * - Primero se avisa y después se registra: avisar no depende de registrar. Cada paso está aislado, así que una falla
 *   del diagnóstico no impide el aviso, y una falla puntual no deja de avisar los errores siguientes.
 * - Antes del primer dibujo de la raíz, el aviso es el de arranque fallido (`showBootFailure`), que reemplaza la página.
 *   Después, el aviso de la raíz (`UnexpectedErrorNotice`): uno solo, aunque el error se repita. Si mostrarlo falla, se
 *   cae al de arranque fallido: no queda un error sin aviso.
 * - La consola recibe las ocurrencias 1, 2, 4, 8…: un bucle deja O(log n) líneas. Si la salida de diagnóstico falla,
 *   esa línea se pierde y se vuelve a intentar en la próxima ocurrencia que toque; el aviso sigue.
 * - Una llamada anidada (un error dentro del aviso o del diagnóstico) se ignora, para no recursionar.
 * - Nunca lanza: relanzar volvería a entrar por el evento `error` de la ventana, en bucle.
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

  /**
   * Maneja un error sin atrapar: muestra el aviso y, si toca, escribe la línea de diagnóstico. No devuelve nada y no
   * lanza.
   *
   * @param error - Lo que se lanzó; puede no ser un `Error`.
   */
  handleError(error: unknown): void {
    if (this.handling) {
      return;
    }
    this.handling = true;
    try {
      this.notify();
      this.diagnose(error);
    } finally {
      this.handling = false;
    }
  }

  /**
   * Muestra el aviso que corresponde: el de la raíz si ya dibujó; si no, o si mostrarlo falla, el de arranque fallido.
   */
  private notify(): void {
    if (
      this.notice.rendered &&
      attempt(() => {
        this.notice.show();
      })
    ) {
      return;
    }
    attempt(() => showBootFailure(this.document));
  }

  /**
   * Cuenta el error y, en las ocurrencias 1, 2, 4, 8…, escribe su línea por `ERROR_DIAGNOSTICS`. Si la salida lanza, esa
   * línea se pierde y la próxima ocurrencia que toque vuelve a intentar: una falla pasajera no apaga el diagnóstico, y
   * el espaciado 1, 2, 4… acota los intentos a O(log n). El aviso no depende de esto.
   *
   * @param error - Lo que se lanzó.
   */
  private diagnose(error: unknown): void {
    this.occurrences += 1;
    if (this.occurrences !== this.nextLogAt) {
      return;
    }
    this.nextLogAt *= 2;
    attempt(() => {
      this.diagnostics(describeError(error, this.occurrences));
    });
  }
}

/**
 * Corre un paso del manejo de errores y absorbe lo que lance.
 *
 * Porqué absorbe: dentro de un `ErrorHandler` no hay a quién propagar sin volver a entrar por el evento `error` de la
 * ventana; cada paso falla solo, sin arrastrar a los demás.
 *
 * @param step - Paso a correr.
 * @returns `true` si terminó sin lanzar.
 */
function attempt(step: () => unknown): boolean {
  try {
    step();
    return true;
  } catch {
    return false;
  }
}
