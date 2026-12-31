// Lanzador de procesos con tope para las pruebas de herramientas (ODD, corrida de CI 52918147002): `spawnSync` sin
// `timeout` deja el hilo de Vitest bloqueado si el hijo no termina, y ni `testTimeout` puede cortarlo. Acá el hijo corre
// en su propio grupo de procesos; al vencer el tope se mata el grupo entero (también los nietos que heredaron stdio) y
// se lanza un error con el comando y lo que había escrito. Sin reintentos: un cuelgue se muestra, no se esconde.
import { spawnSync, type SpawnSyncOptionsWithStringEncoding } from 'node:child_process';

// Menor que el testTimeout de 30 s de vitest.config.ts, para que gane este mensaje y no el genérico de Vitest.
/**
 * Tope por defecto, en milisegundos, de cada corrida de `runBounded`.
 *
 * Debe quedar por debajo del `testTimeout` de Vitest: así el error de este módulo, con el comando y la salida,
 * llega antes que el genérico de Vitest.
 */
export const DEFAULT_SPAWN_TIMEOUT_MS = 20_000;
// Lo que se muestra de stdout y de stderr en el error, desde el final: lo último escrito es lo que dice dónde quedó.
const OUTPUT_TAIL_CHARS = 4_000;
// Con 1 MiB (el valor por defecto) una salida larga de Vitest cortaría al hijo con ENOBUFS.
const MAX_BUFFER_BYTES = 64 * 1024 * 1024;

/**
 * Resultado de un proceso que terminó dentro del tope.
 *
 * Solo existe si el proceso arrancó y no venció el tope: los otros casos se lanzan como error. Por eso quien llama
 * no tiene que revisar un campo `error`. Si el proceso murió por una señal, `status` es `null` y `signal` dice cuál.
 * `stdout` y `stderr` llegan completos en memoria, como texto UTF-8.
 */
export interface BoundedRun {
  readonly status: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: string;
  readonly stderr: string;
}

/**
 * Opciones de `runBounded`. Todas son opcionales.
 *
 * `cwd` se pasa tal cual a `spawnSync`. `env`, si se da, reemplaza el entorno completo del hijo; si no se da, el hijo
 * hereda el entorno del proceso de Vitest. `timeoutMs` es el tope en milisegundos; por defecto vale
 * `DEFAULT_SPAWN_TIMEOUT_MS`.
 */
export interface BoundedSpawnOptions {
  readonly cwd?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly timeoutMs?: number;
}

/**
 * Error de un proceso que no terminó dentro del tope. Cuando se lanza, su grupo ya fue matado.
 *
 * Va aparte de `SpawnFailureError` para que una prueba distinga un cuelgue (puede haber un bug que bloquea) de un
 * binario que no existe. El mensaje trae el comando y la cola de stdout y stderr, que muestra dónde quedó el proceso.
 */
export class SpawnTimeoutError extends Error {
  override readonly name = 'SpawnTimeoutError';
}

/**
 * Error de un proceso que no se pudo correr, o que fue cortado por un error del sistema distinto del tope.
 *
 * Cubre `ENOENT` y `EACCES` (el binario no existe o no es ejecutable) y `ENOBUFS` (la salida pasó los 64 MiB y el hijo
 * fue cortado). El texto dice «No se pudo correr el proceso» también en el caso de `ENOBUFS`, aunque el proceso sí
 * haya arrancado: el mensaje original de Node es lo que distingue los casos.
 */
export class SpawnFailureError extends Error {
  override readonly name = 'SpawnFailureError';
}

/**
 * Devuelve el campo `code` de un error de Node, o `undefined` si no lo tiene.
 *
 * Permite comparar códigos del sistema (`ETIMEDOUT`, `ESRCH`) sin suponer la forma del valor, porque un `catch`
 * entrega `unknown`. No lanza.
 *
 * @param error - Valor atrapado. Puede ser cualquier cosa, incluido `undefined`.
 * @returns El valor de `code` si `error` es un `Error` que lo tiene; si no, `undefined`.
 */
const errorCode = (error: unknown): unknown => (error instanceof Error && 'code' in error ? error.code : undefined);

/**
 * Recorta un texto a sus últimos 4.000 caracteres y, si lo recortó, le antepone «…».
 *
 * Se muestra el final porque lo último que escribe un proceso colgado indica dónde quedó. El corte es por unidades
 * UTF-16: puede partir un par sustituto y dejar un carácter suelto. Se acepta, porque el texto es solo para leer.
 *
 * Complejidad: O(1); n = largo de `text`. Copia como máximo 4.000 caracteres, sin importar n.
 *
 * @param text - Texto completo de stdout o de stderr.
 * @returns El texto sin cambios si no supera 4.000 caracteres; si no, «…» seguido de sus últimos 4.000 caracteres.
 */
const tail = (text: string): string => (text.length > OUTPUT_TAIL_CHARS ? `…${text.slice(-OUTPUT_TAIL_CHARS)}` : text);

/**
 * Arma la línea que nombra el comando y sus argumentos para el mensaje de error.
 *
 * Usa `JSON.stringify` para que los argumentos con espacios o comillas se vean sin ambigüedad. No incluye `cwd` ni
 * `env`: el entorno puede traer secretos y no hace falta para reconocer el comando.
 *
 * @param command - Programa a correr, tal como se pasó a `runBounded`.
 * @param args - Argumentos del programa, en orden.
 * @returns Una línea que empieza con `comando:` y sigue con el arreglo JSON del programa y sus argumentos.
 */
const describeCommand = (command: string, args: readonly string[]): string =>
  `comando: ${JSON.stringify([command, ...args])}`;

/**
 * Arma el bloque de stdout y de stderr que acompaña al error, cada uno recortado con `tail`.
 *
 * Efectos: ninguno. Lo que imprime un proceso puede incluir secretos, y este bloque lo muestra tal cual: una prueba
 * que los imprima los deja en el mensaje de error.
 *
 * Complejidad: O(1); n = largo de la salida. Cada parte se recorta a 4.000 caracteres.
 *
 * @param output - Resultado con stdout y stderr. El resto de los campos se ignora.
 * @returns Dos secciones con sus encabezados `--- stdout ---` y `--- stderr ---`, cada una con su cola.
 */
function describeOutput(output: Pick<BoundedRun, 'stdout' | 'stderr'>): string {
  return `--- stdout ---\n${tail(output.stdout)}\n--- stderr ---\n${tail(output.stderr)}`;
}

// Mata con SIGKILL a todo el grupo cuyo líder es `pid`. ESRCH quiere decir que no quedó nadie vivo en el grupo.
/**
 * Mata con SIGKILL a todo el grupo de procesos cuyo líder tiene el `pid` dado.
 *
 * Matar solo al hijo no alcanza: un nieto que heredó la tubería de stdout puede seguir vivo, y Node espera hasta que
 * la tubería se cierre. Por eso se mata el grupo entero. Si `ESRCH` indica que no queda nadie en el grupo, no hay
 * nada que matar y no es un error; llamarla dos veces seguidas es seguro.
 *
 * Efectos: envía una señal a procesos del sistema. Depende de los grupos de procesos de POSIX.
 *
 * @param pid - Id del líder del grupo. Como el hijo corre con `detached`, es su propio pid.
 * @throws Cualquier error de `process.kill` que no sea `ESRCH`, por ejemplo `EPERM`. No se traga: un grupo que no
 * se puede matar tiene que verse en la prueba.
 */
function killGroup(pid: number): void {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    if (errorCode(error) !== 'ESRCH') {
      throw error;
    }
  }
}

/**
 * Corre un programa de forma síncrona con un tope de tiempo y, al terminar, mata su grupo de procesos.
 *
 * Por qué existe: un `spawnSync` sin tope bloquea el hilo de Vitest si el hijo no termina, y ni `testTimeout` puede
 * cortarlo. Por eso el hijo corre con `detached`, que en POSIX lo hace líder de su sesión y de su grupo, y al vencer
 * el tope se mata el grupo entero, con sus nietos.
 *
 * Por qué lanza en vez de devolver: con un nieto que retiene la tubería, `spawnSync` con tope devuelve `status` 0
 * junto con `ETIMEDOUT`. Ese 0 engaña, así que un tope vencido siempre se lanza como `SpawnTimeoutError`.
 *
 * El grupo se mata siempre que el proceso haya arrancado, también si terminó bien: un nieto que quedó con el stdio
 * heredado no debe sobrevivir a la llamada. No reintenta: un cuelgue se muestra, no se esconde.
 *
 * Efectos: crea un proceso y su grupo, y bloquea el hilo hasta que terminan o vence el tope. No escribe en disco.
 *
 * Complejidad: O(n) en tiempo y memoria; n = bytes de stdout y stderr del proceso, con tope de 64 MiB (`maxBuffer`).
 * Por eso la salida de una prueba debe ser corta.
 *
 * @param command - Programa a correr, como lo recibe `spawnSync`: un nombre que se busca en el PATH o una ruta.
 * @param args - Argumentos, en orden. No pasan por un shell, así que no hace falta escaparlos.
 * @param options - Directorio, entorno y tope. Ver `BoundedSpawnOptions`.
 * @returns Estado, señal, stdout y stderr, solo si el proceso arrancó y terminó dentro del tope.
 * @throws SpawnTimeoutError si el proceso no terminó dentro del tope.
 * @throws SpawnFailureError si no pudo arrancar o si su salida superó el tope de buffer.
 * @throws Lo que lance `killGroup` si no se pudo matar el grupo, por ejemplo por `EPERM`.
 */
export function runBounded(command: string, args: readonly string[], options: BoundedSpawnOptions = {}): BoundedRun {
  const timeoutMs = options.timeoutMs ?? DEFAULT_SPAWN_TIMEOUT_MS;
  // `detached` no figura en los tipos de spawnSync, pero Node lo aplica igual que en spawn: setsid, así el hijo
  // encabeza su grupo y su sesión, sin terminal de control, y el grupo entero se puede matar. Lo prueba
  // bounded-spawn.test.ts: sin él, el nieto sobrevive.
  const spawnOptions: SpawnSyncOptionsWithStringEncoding & { readonly detached: true } = {
    cwd: options.cwd,
    env: options.env,
    encoding: 'utf8',
    detached: true,
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    maxBuffer: MAX_BUFFER_BYTES,
  };
  const result = spawnSync(command, args, spawnOptions);
  // Siempre, también si terminó bien: un nieto que quedó con el stdio heredado no sobrevive a la llamada.
  if (result.pid > 0) {
    killGroup(result.pid);
  }
  // Con ETIMEDOUT `status` puede valer 0 (el hijo terminó y un nieto retuvo la tubería) o null: nunca es un resultado.
  if (errorCode(result.error) === 'ETIMEDOUT') {
    const where = `${describeCommand(command, args)}\n${describeOutput(result)}`;
    throw new SpawnTimeoutError(`El proceso no terminó en ${String(timeoutMs)} ms y se mató su grupo.\n${where}`);
  }
  // Si no arrancó (ENOENT, EACCES), spawnSync no trae stdout ni stderr aunque los tipos digan string.
  if (result.error !== undefined) {
    throw new SpawnFailureError(
      `No se pudo correr el proceso: ${result.error.message}\n${describeCommand(command, args)}`,
    );
  }
  return { status: result.status, signal: result.signal, stdout: result.stdout, stderr: result.stderr };
}
