// Argumentos de arranque de `core` (012 T002): el shell los pasa por `argv`. Ninguno es un secreto (FR-006: las
// credenciales nunca van por `argv`): la ruta de `engine`, la versión de la app, las carpetas de datos que elige el shell
// y el almacén de secretos que el shell pudo abrir (FR-007, NC-012.2). Se validan con Zod; uno de más o mal formado
// corta el arranque con un código fijo, sin citar lo recibido.
import { isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';

import { z } from 'zod';

import { AppInfo, type IpcResponse } from '@shared/contracts/ipc';
import type { Result } from '@shared/result';

/**
 * Dice si una ruta sirve como carpeta o archivo de arranque: absoluta y sin NUL.
 *
 * Porqué: una relativa dependería de la carpeta de trabajo con que el shell lance `core`, y con NUL el SO la corta o
 * `node:fs` lanza en vez de devolver un error; las dos son un argumento mal formado, no una carpeta inaccesible.
 *
 * Complejidad: O(l) tiempo y O(1) memoria; l = largo de la ruta.
 *
 * @param path - Ruta recibida por `argv`.
 * @returns `true` si es absoluta y no tiene NUL.
 */
function isUsablePath(path: string): boolean {
  return isAbsolute(path) && !path.includes('\u0000');
}

const CoreArgs = z.strictObject({
  'engine-entry': z.string().min(1).refine(isUsablePath),
  'app-version': AppInfo.shape.version,
  'user-data-dir': AppInfo.shape.dataPaths.shape.userData.refine(isUsablePath),
  'logs-dir': AppInfo.shape.dataPaths.shape.logs.refine(isUsablePath),
  'secrets-backend': AppInfo.shape.secretsBackend,
});

/** Argumentos ya validados. */
export interface CoreArgs {
  readonly engineEntry: string;
  readonly appVersion: string;
  readonly userDataDir: string;
  readonly logsDir: string;
  readonly secretsBackend: IpcResponse<'app:getInfo'>['secretsBackend'];
}

/** Error de arranque: solo el código. */
export interface CoreArgsError {
  readonly code: 'CORE_INVALID_ARGS';
}

const OPTIONS = {
  'engine-entry': { type: 'string' },
  'app-version': { type: 'string' },
  'user-data-dir': { type: 'string' },
  'logs-dir': { type: 'string' },
  'secrets-backend': { type: 'string' },
} as const;

/**
 * Valida los argumentos de arranque que el shell pasa por `argv`.
 *
 * Porqué: ninguno es secreto. Las credenciales nunca viajan por `argv` (012 FR-006). Un argumento de más, uno que falta,
 * uno repetido o uno mal formado corta el arranque. Repetido se rechaza porque `parseArgs` se queda con el último valor
 * y eso esconde un error del shell. `engine-entry` tiene que ser una ruta absoluta: una relativa dependería de la carpeta
 * desde donde el shell lanza `core`. El error de `parseArgs` cita el argumento recibido, así que se descarta.
 *
 * Errores: `CORE_INVALID_ARGS` si `parseArgs` rechaza el `argv` (opción desconocida, opción sin valor, posicional), si
 * una opción aparece dos veces, si una ruta es relativa o tiene NUL (`isUsablePath`) o si Zod rechaza algún valor. Nunca incluye lo recibido.
 *
 * Efectos: ninguno; no hace E/S. Complejidad: O(a) tiempo y memoria; a = cantidad de argumentos.
 *
 * @param argv - Argumentos de `core`, sin el ejecutable ni el script.
 * @returns Los argumentos validados, o `err` con `CORE_INVALID_ARGS`.
 */
export function parseCoreArgs(argv: readonly string[]): Result<CoreArgs, CoreArgsError> {
  let parsedArgv: ReturnType<typeof parseStrict>;
  try {
    parsedArgv = parseStrict(argv);
  } catch {
    // El error de parseArgs cita el argumento recibido: se descarta.
    return { ok: false, error: { code: 'CORE_INVALID_ARGS' } };
  }
  if (hasRepeatedOption(parsedArgv.tokens)) return { ok: false, error: { code: 'CORE_INVALID_ARGS' } };
  const parsed = CoreArgs.safeParse(parsedArgv.values);
  if (!parsed.success) return { ok: false, error: { code: 'CORE_INVALID_ARGS' } };
  const args = parsed.data;
  return {
    ok: true,
    value: {
      engineEntry: args['engine-entry'],
      appVersion: args['app-version'],
      userDataDir: args['user-data-dir'],
      logsDir: args['logs-dir'],
      secretsBackend: args['secrets-backend'],
    },
  };
}

/**
 * Parsea `argv` con `parseArgs` en modo estricto y con los tokens, para ver también las opciones repetidas.
 *
 * Porqué: `strict` rechaza lo desconocido y `tokens` deja ver cada aparición de una opción. Los nombres vienen de
 * `OPTIONS`, así que no hay alias ni posicionales.
 *
 * Errores: lanza el error de `parseArgs` si el `argv` no cumple el modo estricto. Quien llama lo captura y lo
 * descarta, porque ese error cita el argumento recibido.
 *
 * Efectos: ninguno. Complejidad: O(a) tiempo y memoria; a = cantidad de argumentos.
 *
 * @param argv - Argumentos sin el ejecutable ni el script.
 * @returns Valores y tokens que devuelve `parseArgs`.
 */
function parseStrict(argv: readonly string[]) {
  return parseArgs({ args: [...argv], options: OPTIONS, strict: true, allowPositionals: false, tokens: true });
}

/**
 * Dice si alguna opción aparece más de una vez en los tokens de `parseArgs`.
 *
 * Porqué: `parseArgs` se queda con el último valor de una opción repetida. Acá una repetida es un argumento de más, y
 * el arranque se rechaza.
 *
 * Errores: no lanza. Efectos: ninguno. Complejidad: O(a) tiempo; O(a) memoria para el conjunto de nombres vistos.
 *
 * @param tokens - Tokens de `parseArgs` con `tokens: true`.
 * @returns `true` si una opción aparece dos veces o más; `false` si cada una aparece como mucho una vez.
 */
function hasRepeatedOption(tokens: ReturnType<typeof parseStrict>['tokens']): boolean {
  // `parseArgs` se queda con el último valor de una opción repetida; acá una repetida es un argumento de más.
  const seen = new Set<string>();
  for (const token of tokens) {
    if (token.kind !== 'option') continue;
    if (seen.has(token.name)) return true;
    seen.add(token.name);
  }
  return false;
}
