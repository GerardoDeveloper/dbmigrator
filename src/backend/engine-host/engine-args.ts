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

function parseStrict(argv: readonly string[]) {
  return parseArgs({ args: [...argv], options: OPTIONS, strict: true, allowPositionals: false, tokens: true });
}
