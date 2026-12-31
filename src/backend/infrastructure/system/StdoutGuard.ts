// Guarda de stdout de los sidecars (012 FR-005 (a)): stdout es solo del protocolo. Al arrancar, `core` y `engine` toman
// el stdout real para el canal y desvían a stderr todo lo demás: `process.stdout` pasa a devolver stderr y `console`
// pasa a ser una consola que escribe solo en stderr. Así un `console.log` o un `process.stdout.write` de una dependencia
// no mete bytes en la tubería del protocolo. Una escritura directa al descriptor 1 no se puede interceptar desde acá:
// el decodificador del otro lado la detecta como marca inválida y el canal falla (FR-005 (b)).
import { Console } from 'node:console';
import type { Writable } from 'node:stream';

/** Lo que la guarda toca del proceso: sus dos flujos de salida. */
export interface StdioOwner {
  readonly stdout: Writable;
  readonly stderr: Writable;
}

/** Dueño de la consola global: `globalThis` en producción, un objeto de prueba en las pruebas. */
export interface ConsoleHost {
  console: Console;
}

/**
 * Toma el stdout real para el protocolo y desvía a stderr todo lo demás del proceso.
 *
 * Porqué: en `core` y `engine` stdout es solo del protocolo. Un `console.log` o un `process.stdout.write` de una
 * dependencia en ese canal rompe el decodificador del otro lado. Por eso `process.stdout` pasa a apuntar a stderr, y
 * `console` escribe solo en stderr. Una escritura directa al descriptor 1 no se puede interceptar desde acá: el otro
 * lado la detecta por la marca de la trama.
 *
 * Contrato: llamarla una sola vez, al arrancar el proceso. Una segunda llamada tomaría stderr como protocolo.
 *
 * Efectos: redefine `owner.stdout` y reemplaza `host.console`. Es una mutación global del proceso. Complejidad: O(1).
 *
 * @param owner - Proceso, o doble de prueba, cuyo `stdout` se redefine.
 * @param host - Objeto cuya `console` se reemplaza; en producción, `globalThis`.
 * @returns El stdout real, el único flujo por el que viaja el protocolo.
 */
export function claimStdout(owner: StdioOwner, host: ConsoleHost): Writable {
  const protocol = owner.stdout;
  const diagnostics = owner.stderr;
  Object.defineProperty(owner, 'stdout', {
    configurable: true,
    enumerable: true,
    /**
     * Devuelve stderr en lugar del stdout real, así un `process.stdout.write` ajeno no llega al protocolo.
     *
     * @returns El flujo de diagnóstico del proceso.
     */
    get: () => diagnostics,
  });
  host.console = new Console({ stdout: diagnostics, stderr: diagnostics });
  return protocol;
}
