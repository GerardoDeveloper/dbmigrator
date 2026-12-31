import { DOCUMENT, ErrorHandler, Injectable, InjectionToken, inject } from '@angular/core';

import { showBootFailure } from './boot-failure';
import { describeError } from './describe-error';
import { UnexpectedErrorNotice } from './unexpected-error-notice';

/**
 * Salida de diagnóstico: recibe la línea ya resumida (sin mensaje ni pila, ver `describe-error.ts`).
 *
 * Es la única costura y se justifica hoy por dos motivos: las pruebas miran qué sale sin espiar la consola global, y la
 * consola se alcanza por el `ErrorHandler` de Angular (el destino oficial de los errores del renderer) en lugar de
 * nombrar `console`, que el lint del proyecto prohíbe. El canal al backend (001 T045) la reemplaza en el composition root.
 */
export const ERROR_DIAGNOSTICS = new InjectionToken<(line: string) => void>('ERROR_DIAGNOSTICS', {
  factory: () => writeDiagnostic,
});

/**
 * Escribe una línea de diagnóstico en la consola por el `ErrorHandler` de Angular (`ERROR <línea>`).
 *
 * @param line - Línea ya resumida.
 */
export function writeDiagnostic(line: string): void {
  new ErrorHandler().handleError(line);
}

/**
 * `ErrorHandler` del renderer (001 T014): todo error sin atrapar (de Angular y, con `provideBrowserGlobalErrorListeners`,
 * de `error` y `unhandledrejection` de la ventana) muestra un aviso accesible y deja una línea de diagnóstico.
 *
 * - Antes del primer dibujo de la raíz, el aviso es el de arranque fallido (`showBootFailure`).
 * - Después, el aviso de la raíz (`UnexpectedErrorNotice`): uno solo, aunque el error se repita.
 * - A la consola van las ocurrencias 1, 2, 4, 8…: un bucle deja O(log n) líneas y la memoria es O(1).
 * - Un error dentro del manejador no recursiona: una llamada anidada se ignora y, si el propio manejador falla, deja de
 *   manejar (relanzar volvería a entrar por el evento `error` de la ventana, en bucle).
 * Complejidad: O(1) por error en tiempo y memoria.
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
   * Maneja un error sin atrapar. Nunca lanza.
   *
   * @param error - Lo que se lanzó.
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
   * Cuenta, registra si toca y muestra el aviso que corresponde.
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
