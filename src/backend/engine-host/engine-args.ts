// Argumentos de arranque de `engine` (012 FR-008): `core` le pasa su propio PID por `argv`. El vigía del padre compara
// `process.ppid` contra ese PID y no contra el que `engine` ve al arrancar: si `core` murió antes de que `engine` leyera
// su `ppid`, el padre visto ya sería `init` o un subreaper y el vigía no dispararía nunca. Uno de más, repetido o mal
// formado corta el arranque con un código fijo, sin citar lo recibido.
import { parseArgs } from 'node:util';

import { z } from 'zod';

import type { Result } from '@shared/result';

/** Argumentos ya validados. */
export interface EngineArgs {
  readonly parentPid: number;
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

const EngineArgsSchema = z.strictObject({ 'parent-pid': PID });

const OPTIONS = { 'parent-pid': { type: 'string' } } as const;

const INVALID: Result<never, EngineArgsError> = { ok: false, error: { code: 'ENGINE_INVALID_ARGS' } };

/**
 * Valida los argumentos de arranque de `engine` y devuelve el PID del padre que `core` le pasó.
 *
 * Porqué: el vigía compara `process.ppid` contra este PID y no contra el que ve `engine` al arrancar. Si `core` ya
 * hubiera muerto, el padre visto sería `init` y el vigía nunca dispararía. Por eso el valor sale de `argv` y no se
 * deduce del proceso.
 *
 * Contrato: exige exactamente una opción `--parent-pid=<pid>`, con un entero positivo y seguro. Cualquier otro
 * argumento, un valor repetido o mal formado es un error.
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
  // `parseArgs` se queda con el último valor de una opción repetida; acá una repetida es un argumento de más.
  if (parsed.tokens.filter((token) => token.kind === 'option').length !== 1) return INVALID;
  const valid = EngineArgsSchema.safeParse(parsed.values);
  if (!valid.success) return INVALID;
  return { ok: true, value: { parentPid: valid.data['parent-pid'] } };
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
