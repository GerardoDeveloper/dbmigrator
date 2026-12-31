// Contrato IPC renderer ⇄ core (001 T031, §12.1 ajustado por NC-012.5): mapa único `canal → { request, response }`.
// Los tipos, el router de `core` y los comandos de Tauri (012 T004) se derivan de este mapa; ningún nombre de canal se
// escribe suelto fuera de él. Los esquemas solo usan construcciones que `z.toJSONSchema` exporta (NC-012.5): nada de
// `transform`, `bigint` ni `undefined`. Hoy solo existe `app:getInfo`; cada feature suma sus canales en su tarea.
import { z } from 'zod';

// Un entero de 64 bits con o sin signo cabe en 20 dígitos.
const MAX_INTEGER_DIGITS = 20;
// Tope de un texto corto del contrato (versión, nombre de SO, arquitectura).
const MAX_SHORT_TEXT = 128;
// Tope de una ruta de archivo: el máximo de Linux (PATH_MAX) es el mayor de las plataformas soportadas.
const MAX_PATH_LENGTH = 4096;

// Forma canónica: sin ceros a la izquierda, sin `+` ni `-0`, así cada valor tiene una sola representación.
export const BigIntString = z.string().regex(new RegExp(`^(?:0|-?[1-9][0-9]{0,${String(MAX_INTEGER_DIGITS - 1)}})$`, 'u'));

const EmptyRequest = z.strictObject({});

const ShortText = z.string().min(1).max(MAX_SHORT_TEXT);

const FilePath = z.string().min(1).max(MAX_PATH_LENGTH);

export const AppInfo = z.strictObject({
  version: ShortText,
  os: z.strictObject({ platform: z.enum(['linux', 'windows']), release: ShortText, arch: ShortText }),
  dataPaths: z.strictObject({ userData: FilePath, logs: FilePath, temp: FilePath }),
  secretsBackend: z.enum(['os_keystore', 'master_password']),
});

export const IPC_CONTRACT = {
  'app:getInfo': { request: EmptyRequest, response: AppInfo },
} as const;

export type IpcChannel = keyof typeof IPC_CONTRACT;

export type IpcRequest<C extends IpcChannel> = z.output<(typeof IPC_CONTRACT)[C]['request']>;

export type IpcResponse<C extends IpcChannel> = z.output<(typeof IPC_CONTRACT)[C]['response']>;

// Lista cerrada de errores que cruzan el IPC: código → mensaje fijo. El borde (`safeHandler`) pone el mensaje y nunca
// reenvía uno recibido, así ningún texto armado con el payload o con `e.message` de un driver llega al renderer. Cada
// feature suma acá sus códigos, y cada código tiene su entrada de ayuda (010 FR-010). Los mensajes son de
// diagnóstico: el renderer muestra el texto del catálogo i18n según `code`.
export const IPC_ERROR_MESSAGES = {
  IPC_UNKNOWN_CHANNEL: 'Unknown IPC channel',
  IPC_INVALID_REQUEST: 'Invalid IPC request',
  IPC_INVALID_RESPONSE: 'Invalid IPC response',
  IPC_ABORTED: 'IPC request aborted',
  IPC_INTERNAL: 'Internal error',
} as const;

export type IpcErrorCode = keyof typeof IPC_ERROR_MESSAGES;

export const IPC_ERROR_CODES = {
  unknownChannel: 'IPC_UNKNOWN_CHANNEL',
  invalidRequest: 'IPC_INVALID_REQUEST',
  invalidResponse: 'IPC_INVALID_RESPONSE',
  aborted: 'IPC_ABORTED',
  internal: 'IPC_INTERNAL',
} as const satisfies Record<string, IpcErrorCode>;

// Lo que devuelve un handler como error esperado: solo el código de la lista y, si aplica, la ruta del campo. El
// mensaje no existe en este tipo a propósito: lo pone el borde.
export interface IpcHandlerError {
  readonly code: IpcErrorCode;
  readonly fieldPath?: string;
}

// Lo que recibe el renderer.
export interface IpcError {
  readonly code: IpcErrorCode;
  readonly message: string;
  readonly fieldPath?: string;
}

export type IpcResult<T> = { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: IpcError };

export function isIpcErrorCode(value: unknown): value is IpcErrorCode {
  // `Object.hasOwn` y no `in`, por la misma razón que en `isIpcChannel`.
  return typeof value === 'string' && Object.hasOwn(IPC_ERROR_MESSAGES, value);
}

export function isIpcChannel(value: unknown): value is IpcChannel {
  // `Object.hasOwn` y no `in`: `__proto__`, `constructor` o `toString` existen en la cadena de prototipos del mapa.
  return typeof value === 'string' && Object.hasOwn(IPC_CONTRACT, value);
}
