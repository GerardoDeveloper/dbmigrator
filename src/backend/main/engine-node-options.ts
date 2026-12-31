// Opciones de Node que `core` pasa a `engine` (012 FR-006): solo las de la lista permitida, nunca `execArgv` entero.
// `--inspect*`, `--heapsnapshot-*`, `--cpu-prof`, `--report-*` o `--title` abrirían un depurador o volcarían memoria
// (con credenciales) del proceso que habla con los motores. `--import` queda: es el cargador con que el shell, o las
// pruebas, lanzan a `core`, y `engine` lo necesita para cargar el mismo código.

const ALLOWED_WITH_VALUE: ReadonlySet<string> = new Set(['--import']);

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
