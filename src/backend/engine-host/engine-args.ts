// Argumentos de arranque de `engine` (012 FR-008): `core` le pasa su propio PID por `argv`. El vigía del padre compara
// `process.ppid` contra ese PID y no contra el que `engine` ve al arrancar: si `core` murió antes de que `engine` leyera
// su `ppid`, el padre visto ya sería `init` o un subreaper y el vigía no dispararía nunca. Uno de más, repetido o mal
// formado corta el arranque con un código fijo, sin citar lo recibido. `core` le pasa también la carpeta de logs
// (001 T046, §13: `engine` escribe su propio archivo); sin ella, `engine` registra solo en stderr.
import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import { AppInfo } from '@shared/contracts/ipc';
import type { Result } from '@shared/result';

/** Argumentos ya validados. */
export interface EngineArgs {
  readonly parentPid: number;
  /** Carpeta de logs, la misma que recibió `core`; `undefined` si no vino. */
  readonly logsDir: string | undefined;
}

/** Error de arranque: solo el código. */
export interface EngineArgsError {
  readonly code: 'ENGINE_INVALID_ARGS';
}

// Decimal sin ceros a la izquierda ni signo: un PID del SO, siempre positivo.
const PID = z
  .string()
  .regex(/^[1-9][0-9]*$/)
  .transform(Number)
  .refine((pid) => Number.isSafeInteger(pid));

// La misma forma que valida `core` para su `--logs-dir` (absoluta y sin NUL): `core` le pasa el valor que recibió.
// `engine-host` no importa `main`, así que la regla se repite acá.
const LOGS_DIR = AppInfo.shape.dataPaths.shape.logs.refine((path) => isAbsolute(path) && !path.includes('\u0000'));

const EngineArgsSchema = z.strictObject({
  'parent-pid': PID,
  'logs-dir': LOGS_DIR.optional(),
});

const OPTIONS = { 'parent-pid': { type: 'string' }, 'logs-dir': { type: 'string' } } as const;

const INVALID: Result<never, EngineArgsError> = { ok: false, error: { code: 'ENGINE_INVALID_ARGS' } };

/**
 * Valida los argumentos de arranque de `engine` y devuelve el PID del padre que `core` le pasó.
 *
 * Porqué: el vigía compara `process.ppid` contra este PID y no contra el que ve `engine` al arrancar. Si `core` ya
 * hubiera muerto, el padre visto sería `init` y el vigía nunca dispararía. Por eso el valor sale de `argv` y no se
 * deduce del proceso.
 *
 * Contrato: exige una vez `--parent-pid=<pid>`, con un entero positivo y seguro, y acepta una vez `--logs-dir=<ruta>`,
 * absoluta y sin NUL. Cualquier otro argumento, un valor repetido o mal formado es un error.
 *
 * Errores: devuelve `{ ok: false }` con `ENGINE_INVALID_ARGS` y nada más. No lanza y no repite lo recibido: el error de
 * `parseArgs` cita el argumento, así que se descarta.
 *
 * Efectos: ninguno; no hace E/S. Complejidad: O(k) tiempo y memoria; k = cantidad de argumentos.
 *
 * @param argv - Argumentos de línea de comandos, sin el ejecutable ni el script.
 * @returns El PID del padre validado, o el error de arranque.
 */
export function parseEngineArgs(argv: readonly string[]): Result<EngineArgs, EngineArgsError> {
  let parsed: ReturnType<typeof parseStrict>;
  try {
    parsed = parseStrict(argv);
  } catch {
    // El error de parseArgs cita el argumento recibido: se descarta.
    return INVALID;
  }
  if (hasRepeatedOption(parsed.tokens)) return INVALID;
  const valid = EngineArgsSchema.safeParse(parsed.values);
  if (!valid.success) return INVALID;
  return { ok: true, value: { parentPid: valid.data['parent-pid'], logsDir: valid.data['logs-dir'] } };
}

/**
 * Parsea `argv` en modo estricto: rechaza opciones desconocidas y argumentos posicionales.
 *
 * Porqué: `parseArgs` en modo laxo ignoraría un `--parent-pid` mal escrito y `engine` arrancaría sin vigía válido. Con
 * `tokens: true` se puede contar cuántas veces aparece la opción.
 *
 * Errores: lanza el error de `parseArgs` si hay una opción desconocida o un posicional. Quien la llama lo captura y lo
 * descarta, porque ese mensaje cita el argumento recibido.
 *
 * Efectos: ninguno; no hace E/S. Complejidad: O(k) tiempo y memoria; k = cantidad de argumentos.
 *
 * @param argv - Argumentos de línea de comandos, sin el ejecutable ni el script.
 * @returns Valores y tokens que devuelve `parseArgs`.
 */
function parseStrict(argv: readonly string[]) {
  return parseArgs({ args: [...argv], options: OPTIONS, strict: true, allowPositionals: false, tokens: true });
}

/**
 * Dice si alguna opción aparece más de una vez.
 *
 * Porqué: `parseArgs` se queda con el último valor de una opción repetida; acá una repetida es un argumento de más.
 *
 * Complejidad: O(k) tiempo y memoria; k = cantidad de tokens.
 *
 * @param tokens - Tokens de `parseArgs`.
 * @returns `true` si una opción se repite.
 */
function hasRepeatedOption(tokens: ReturnType<typeof parseStrict>['tokens']): boolean {
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    if (seen.has(token.name)) return true;
    seen.add(token.name);
  }
  return false;
}
