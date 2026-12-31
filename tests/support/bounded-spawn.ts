// Lanzador de procesos con tope para las pruebas de herramientas (ODD, corrida de CI 52918147002): `spawnSync` sin
// `timeout` deja el hilo de Vitest bloqueado si el hijo no termina, y ni `testTimeout` puede cortarlo. Acá el hijo corre
// en su propio grupo de procesos; al vencer el tope se mata el grupo entero (también los nietos que heredaron stdio) y
// se lanza un error con el comando y lo que había escrito. Sin reintentos: un cuelgue se muestra, no se esconde.
import { spawnSync, type SpawnSyncOptionsWithStringEncoding, type SpawnSyncReturns } from 'node:child_process';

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
// Primera unidad baja de un par sustituto UTF-16 (U+DC00) y la última (U+DFFF).
const LOW_SURROGATE_FIRST = 0xdc00;
const LOW_SURROGATE_LAST = 0xdfff;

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
 * hereda el entorno del proceso de Vitest. `timeoutMs` es el tope en milisegundos, un entero positivo (0 no quiere
 * decir «sin tope»: se rechaza); por defecto vale `DEFAULT_SPAWN_TIMEOUT_MS`.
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
 * Cubre un `timeoutMs` que no es un entero positivo, un argumento que Node rechaza (por ejemplo un byte NUL) y
 * `ENOENT` o `EACCES` (el binario no existe o no es ejecutable): en esos casos el texto empieza con «No arrancó el
 * proceso». Cubre también `ENOBUFS` (el hijo sí arrancó, escribió más de 64 MiB y fue cortado): ahí el texto dice que
 * pasó el máximo y trae la cola de la salida. El error de Node, si lo hay, queda en `cause`.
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
 * UTF-16; si cae en medio de un par sustituto, se descarta la mitad baja suelta, así el texto sigue bien formado.
 *
 * Complejidad: O(1); n = largo de `text`. Copia como máximo 4.000 caracteres, sin importar n.
 *
 * @param text - Texto completo de stdout o de stderr.
 * @returns El texto sin cambios si no supera 4.000 caracteres; si no, «…» seguido de sus últimos 4.000 caracteres
 * (3.999 si el primero era la mitad baja de un par).
 */
function tail(text: string): string {
  if (text.length <= OUTPUT_TAIL_CHARS) {
    return text;
  }
  const cut = text.slice(-OUTPUT_TAIL_CHARS);
  const first = cut.charCodeAt(0);
  const splitsPair = first >= LOW_SURROGATE_FIRST && first <= LOW_SURROGATE_LAST;
  return `…${splitsPair ? cut.slice(1) : cut}`;
}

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
 * Programa y argumentos de una corrida, agrupados para que todo mensaje de error los nombre igual.
 */
interface Invocation {
  readonly command: string;
  readonly args: readonly string[];
}

/**
 * Arma el mensaje de todo error de `runBounded`: el titular, el comando y, si el proceso llegó a arrancar, su salida.
 *
 * Es el único camino para armar esos mensajes, así todos nombran el comando de la misma forma.
 *
 * @param headline - Primera línea: qué pasó.
 * @param invocation - Programa y argumentos de la corrida.
 * @param output - Salida del proceso, si arrancó; sin ella no se agrega el bloque de stdout y stderr.
 * @returns El mensaje completo, en varias líneas.
 */
function failureMessage(
  headline: string,
  invocation: Invocation,
  output?: Pick<BoundedRun, 'stdout' | 'stderr'>,
): string {
  const where = describeCommand(invocation.command, invocation.args);
  return output === undefined ? `${headline}\n${where}` : `${headline}\n${where}\n${describeOutput(output)}`;
}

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

/**
 * Mata con SIGKILL a todo el grupo de procesos cuyo líder tiene el `pid` dado.
 *
 * Matar solo al hijo no alcanza: un nieto que heredó la tubería de stdout puede seguir vivo, y Node espera hasta que
 * la tubería se cierre. Por eso se mata el grupo entero. Si `ESRCH` indica que no queda nadie en el grupo, no hay
 * nada que matar y no es un error; llamarla dos veces seguidas es seguro.
 *
 * Ventana conocida: tras un final normal, el hijo ya fue recogido y su pid podría reutilizarse. Para que este `kill`
 * alcance a un extraño, un proceso nuevo tendría que recibir ese mismo pid, ser líder de su propio grupo y aparecer
 * entre la recogida y el `kill`; eso exige que el contador de pids dé la vuelta entera (`pid_max`). Se acepta ese riesgo.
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
 * Llama a `spawnSync` y convierte en `SpawnFailureError` lo que Node lanza antes de arrancar el proceso.
 *
 * `spawnSync` lanza de forma síncrona (en vez de devolver `error`) cuando rechaza un argumento, por ejemplo un byte
 * NUL en el comando, en un argumento o en el entorno. Ese error no nombra el comando; acá se envuelve con él y el
 * original queda en `cause`. Cuando lanza, no hay proceso ni grupo que matar.
 *
 * @param invocation - Programa y argumentos.
 * @param spawnOptions - Opciones ya armadas por `runBounded`.
 * @returns El resultado de `spawnSync`, con o sin `error`.
 * @throws SpawnFailureError si `spawnSync` lanzó.
 */
function spawnRejectingInvalidArgs(
  invocation: Invocation,
  spawnOptions: SpawnSyncOptionsWithStringEncoding,
): SpawnSyncReturns<string> {
  try {
    return spawnSync(invocation.command, invocation.args, spawnOptions);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new SpawnFailureError(failureMessage(`No arrancó el proceso: ${reason}`, invocation), { cause: error });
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
 * @throws SpawnFailureError si `timeoutMs` no es un entero positivo, si no pudo arrancar o si su salida superó el
 * tope de buffer.
 * @throws Lo que lance `killGroup` si no se pudo matar el grupo, por ejemplo por `EPERM`.
 */
export function runBounded(command: string, args: readonly string[], options: BoundedSpawnOptions = {}): BoundedRun {
  const invocation: Invocation = { command, args };
  const timeoutMs = options.timeoutMs ?? DEFAULT_SPAWN_TIMEOUT_MS;
  // spawnSync toma 0 como «sin tope» y lanza un RangeError crudo con NaN, negativos o fraccionarios.
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) {
    throw new SpawnFailureError(
      failureMessage(`No arrancó el proceso: tope inválido ${String(timeoutMs)} ms.`, invocation),
    );
  }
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
  const result = spawnRejectingInvalidArgs(invocation, spawnOptions);
  // Siempre, también si terminó bien: un nieto que quedó con el stdio heredado no sobrevive a la llamada.
  if (result.pid > 0) {
    killGroup(result.pid);
  }
  // Con ETIMEDOUT `status` puede valer 0 (el hijo terminó y un nieto retuvo la tubería) o null: nunca es un resultado.
  if (errorCode(result.error) === 'ETIMEDOUT') {
    const headline = `El proceso no terminó en ${String(timeoutMs)} ms y se mató su grupo.`;
    throw new SpawnTimeoutError(failureMessage(headline, invocation, result), { cause: result.error });
  }
  // ENOBUFS: arrancó y escribió; spawnSync trae la salida hasta el máximo.
  if (errorCode(result.error) === 'ENOBUFS') {
    const headline = `El proceso escribió más del máximo de ${String(MAX_BUFFER_BYTES)} bytes y se cortó.`;
    throw new SpawnFailureError(failureMessage(headline, invocation, result), { cause: result.error });
  }
  // Si no arrancó (ENOENT, EACCES), spawnSync no trae stdout ni stderr aunque los tipos digan string.
  if (result.error !== undefined) {
    const headline = `No arrancó el proceso: ${result.error.message}`;
    throw new SpawnFailureError(failureMessage(headline, invocation), { cause: result.error });
  }
  return { status: result.status, signal: result.signal, stdout: result.stdout, stderr: result.stderr };
}
