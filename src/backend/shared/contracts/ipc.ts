// Contrato IPC renderer ⇄ core (001 T031, §12.1 ajustado por NC-012.5): mapa único `canal → { request, response }`.
// Los tipos, el router de `core` y los comandos de Tauri (012 T004) se derivan de este mapa; ningún nombre de canal se
// escribe suelto fuera de él. Los esquemas solo usan construcciones que `z.toJSONSchema` exporta (NC-012.5): nada de
// `transform`, `bigint` ni `undefined`. Hoy existen `app:getInfo` y `log:write`; cada feature suma sus canales en su
// tarea.
import { z } from 'zod';

// Un entero de 64 bits con o sin signo cabe en 20 dígitos.
const MAX_INTEGER_DIGITS = 20;
// Tope de un texto corto del contrato (versión, nombre de SO, arquitectura).
const MAX_SHORT_TEXT = 128;
// Tope de una ruta de archivo: el máximo de Linux (PATH_MAX) es el mayor de las plataformas soportadas.
const MAX_PATH_LENGTH = 4096;

/**
 * Entero de 64 bits como texto decimal, en forma canónica: sin ceros a la izquierda, sin `+` ni `-0`.
 *
 * Contrato: acepta `0` o un número de hasta 20 dígitos, con `-` opcional. Es una forma, no un rango: 20 dígitos
 * alcanzan para `uint64`, pero no rechazan un valor fuera de `int64`/`uint64`; ese rango lo valida quien lo usa.
 * Porqué: los `bigint` cruzan el IPC como texto para no perder precisión por encima de 2^53. La forma canónica da una
 * sola representación por valor, así dos pedidos iguales no se ven distintos. Nunca se convierte con `Number()`.
 */
export const BigIntString = z
  .string()
  .regex(new RegExp(`^(?:0|-?[1-9][0-9]{0,${String(MAX_INTEGER_DIGITS - 1)}})$`, 'u'));

const EmptyRequest = z.strictObject({});

const ShortText = z.string().min(1).max(MAX_SHORT_TEXT);

const FilePath = z.string().min(1).max(MAX_PATH_LENGTH);

// Mayor código de error de Angular en valor absoluto (`NG0` y hasta cuatro cifras), el mismo tope que usa el renderer.
const MAX_ERROR_CODE = 9_999;
// Tope de las veces que el renderer vio el mismo error: el mayor entero de 32 bits con signo.
const MAX_ERROR_COUNT = 2_147_483_647;

/**
 * Pedido de `log:write`: un aviso del renderer para su log (`renderer-YYYY-MM-DD.log`, 001 T046, §13).
 *
 * Contrato: solo datos de una lista cerrada, nunca texto libre. `event` elige el mensaje fijo que escribe `core`;
 * `errorKind` es el nombre de un tipo de error del código (`TypeError`, `DOMException`, `string`…), `errorCode` el
 * código numérico de Angular o `null`, y `count` cuántas veces lo vio el renderer.
 * Porqué: el mensaje, la pila y la causa de un error pueden citar valores de filas o un secreto (001 T014), así que no
 * cruzan este canal; `errorKind` acepta solo letras y dígitos, sin espacios, para que no lleve una frase.
 */
const RendererLogEntry = z.strictObject({
  event: z.enum(['unhandled-error']),
  errorKind: z.string().regex(/^[A-Za-z][A-Za-z0-9]{0,31}$/u),
  errorCode: z.int().min(-MAX_ERROR_CODE).max(MAX_ERROR_CODE).nullable(),
  count: z.int().min(1).max(MAX_ERROR_COUNT),
});

/**
 * Respuesta vacía de `log:write`: `core` responde `{}` también cuando descarta el aviso.
 *
 * Porqué: el renderer no reintenta ni necesita confirmación. Un rechazo por límite de tasa no es un error para el
 * renderer, y por eso el objeto queda vacío en todos los casos.
 */
const EmptyResponse = z.strictObject({});

/**
 * Respuesta de `app:getInfo`: versión, sistema operativo, rutas de datos y tipo de almacén de secretos.
 *
 * Porqué: el renderer muestra estos datos de diagnóstico. `secretsBackend` dice dónde viven las credenciales, pero la
 * respuesta nunca trae una credencial. `strictObject` rechaza campos de más, así un dato nuevo exige cambiar el contrato.
 */
export const AppInfo = z.strictObject({
  version: ShortText,
  os: z.strictObject({ platform: z.enum(['linux', 'windows']), release: ShortText, arch: ShortText }),
  dataPaths: z.strictObject({ userData: FilePath, logs: FilePath, temp: FilePath }),
  secretsBackend: z.enum(['os_keystore', 'master_password']),
});

/**
 * Mapa único `canal → { request, response }` del IPC. Es la fuente de verdad: los tipos, el router de `core` y los
 * comandos de Tauri (012 T004) salen de acá.
 *
 * Porqué: un solo lugar evita que dos listas de canales se desfasen. Para sumar un canal se agrega una entrada aquí y el
 * compilador exige su handler en el router. Hoy existen `app:getInfo` y `log:write`; las demás features suman sus
 * canales en su tarea (pendiente: 006 T004 para los `plan:*` y `presets:*`).
 */
export const IPC_CONTRACT = {
  'app:getInfo': { request: EmptyRequest, response: AppInfo },
  'log:write': { request: RendererLogEntry, response: EmptyResponse },
} as const;

/** Nombre de un canal del contrato: unión literal de las claves de `IPC_CONTRACT`. */
export type IpcChannel = keyof typeof IPC_CONTRACT;

/**
 * Pedido ya validado del canal `C`: el tipo de salida de su esquema `request`.
 *
 * @typeParam C - Canal del contrato.
 */
export type IpcRequest<C extends IpcChannel> = z.output<(typeof IPC_CONTRACT)[C]['request']>;

/**
 * Respuesta validada del canal `C`: el tipo de salida de su esquema `response`.
 *
 * @typeParam C - Canal del contrato.
 */
export type IpcResponse<C extends IpcChannel> = z.output<(typeof IPC_CONTRACT)[C]['response']>;

/**
 * Lista cerrada de errores que cruzan el IPC: código → mensaje fijo de diagnóstico.
 *
 * Porqué: el borde (`safeHandler`) pone el mensaje y nunca reenvía uno recibido. Así ningún texto armado con el payload
 * ni con `e.message` de un driver llega al renderer, y una contraseña del payload no se repite en la respuesta. Cada
 * feature suma acá sus códigos, y cada código necesita su entrada de ayuda (010 FR-010). El renderer muestra el texto
 * del catálogo i18n según `code`, no este mensaje.
 */
export const IPC_ERROR_MESSAGES = {
  IPC_UNKNOWN_CHANNEL: 'Unknown IPC channel',
  IPC_INVALID_REQUEST: 'Invalid IPC request',
  IPC_INVALID_RESPONSE: 'Invalid IPC response',
  IPC_ABORTED: 'IPC request aborted',
  IPC_INTERNAL: 'Internal error',
} as const;

/** Código de error del IPC: unión literal de las claves de `IPC_ERROR_MESSAGES`. */
export type IpcErrorCode = keyof typeof IPC_ERROR_MESSAGES;

/**
 * Error esperado que devuelve un handler: el código de la lista cerrada y, si aplica, la ruta del campo.
 *
 * Porqué: el mensaje no existe en este tipo a propósito. Lo pone el borde, así un handler no puede reenviar texto suyo
 * ni del payload al renderer. La ruta la filtra `safeHandler` contra el esquema del pedido.
 */
export interface IpcHandlerError {
  readonly code: IpcErrorCode;
  readonly fieldPath?: string;
}

/**
 * Error que recibe el renderer: código, mensaje fijo de diagnóstico y, si aplica, la ruta del campo declarado.
 */
export interface IpcError {
  readonly code: IpcErrorCode;
  readonly message: string;
  readonly fieldPath?: string;
}

/**
 * Resultado de un canal: `ok: true` con el dato, o `ok: false` con el error. Es discriminado para que el renderer no
 * pueda leer el dato sin mirar antes `ok`.
 *
 * @typeParam T - Tipo del dato de éxito.
 */
export type IpcResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: IpcError };

/**
 * Dice si `value` es un código de la lista cerrada `IPC_ERROR_MESSAGES`.
 *
 * @param value - Valor sin validar, de cualquier tipo.
 * @returns `true` solo si es una cadena y clave propia de `IPC_ERROR_MESSAGES`.
 *
 * Efectos: ninguno. No lanza con ningún valor de entrada.
 */
export function isIpcErrorCode(value: unknown): value is IpcErrorCode {
  // `Object.hasOwn` y no `in`, por la misma razón que en `isIpcChannel`.
  return typeof value === 'string' && Object.hasOwn(IPC_ERROR_MESSAGES, value);
}

/**
 * Dice si `value` es un canal del contrato `IPC_CONTRACT`.
 *
 * @param value - Nombre de canal sin validar, de cualquier tipo; viene del renderer.
 * @returns `true` solo si es una cadena y clave propia de `IPC_CONTRACT`.
 *
 * Efectos: ninguno. No lanza con ningún valor de entrada.
 */
export function isIpcChannel(value: unknown): value is IpcChannel {
  // `Object.hasOwn` y no `in`: `__proto__`, `constructor` o `toString` existen en la cadena de prototipos del mapa.
  return typeof value === 'string' && Object.hasOwn(IPC_CONTRACT, value);
}
