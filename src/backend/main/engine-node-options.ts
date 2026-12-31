// Opciones de Node que `core` pasa a `engine` (012 FR-006): solo las de la lista permitida, nunca `execArgv` entero.
// `--inspect*`, `--heapsnapshot-*`, `--cpu-prof`, `--report-*` o `--title` abrirían un depurador o volcarían memoria
// (con credenciales) del proceso que habla con los motores. `--import` queda: es el cargador con que el shell, o las
// pruebas, lanzan a `core`, y `engine` lo necesita para cargar el mismo código.

const ALLOWED_WITH_VALUE: ReadonlySet<string> = new Set(['--import']);

/**
 * Filtra las opciones de Node de `core` que pasan a `engine`: solo las de la lista permitida (hoy, `--import`).
 *
 * Porqué: `--inspect*`, `--heapsnapshot-*`, `--cpu-prof` y `--report-*` abrirían un depurador o volcarían memoria del
 * proceso que habla con los motores, con sus credenciales. Por eso no se pasa `execArgv` entero.
 *
 * Contrato: acepta la forma `--opción=valor` y la de dos tokens (`--opción valor`). Una opción permitida sin valor al
 * final se descarta. El orden de las opciones que quedan es el de `execArgv`.
 *
 * Errores: no lanza. Efectos: ninguno. Complejidad: O(a) tiempo y memoria; a = largo de `execArgv`.
 *
 * @param execArgv - Opciones de Node con que arrancó `core` (`process.execArgv`).
 * @returns Las opciones permitidas, listas para anteponerlas a la ruta de `engine`.
 */
export function engineNodeOptions(execArgv: readonly string[]): string[] {
  const kept: string[] = [];
  for (let index = 0; index < execArgv.length; index += 1) {
    const option = execArgv[index] ?? '';
    const separator = option.indexOf('=');
    if (separator > 0 && ALLOWED_WITH_VALUE.has(option.slice(0, separator))) {
      kept.push(option);
      continue;
    }
    const value = execArgv[index + 1];
    if (ALLOWED_WITH_VALUE.has(option) && value !== undefined) {
      kept.push(option, value);
      index += 1;
    }
  }
  return kept;
}
