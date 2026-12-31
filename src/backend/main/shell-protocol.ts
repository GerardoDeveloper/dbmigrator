// Protocolo shell ⇄ core (012 FR-005, NC-012.5, NC-012.6): sobre versionado `{ protocolVersion, messageId, type,
// payload }`, el mismo de core ⇄ engine pero con su propia versión, en JSON UTF-8 dentro de una trama de lib/framing
// (FRAME_MAGIC, MAX_FRAME_PAYLOAD_BYTES). Solo lo que se usa hoy: el shell reenvía el pedido IPC del renderer
// (`Request`) y pide el cierre (`Shutdown`); `core` contesta cada pedido con `Response`, cuyo `requestId` es el
// `messageId` del `Request`. El canal y el pedido los valida el router de `core` (`IPC_CONTRACT`); este sobre solo
// garantiza la forma. El lado Rust implementa el espejo de estos esquemas.
import { z } from 'zod';

import { decodeVersioned, versionedEnvelope, type ProtocolError } from '@engine-host/protocol';
import type { Result } from '@shared/result';
import { isIpcErrorCode } from '@shared/contracts/ipc';

/** Versión del sobre shell ⇄ core. Cambiarla es un cambio de contrato con el shell. */
export const SHELL_PROTOCOL_VERSION = 1;

// Tope del nombre de canal que llega del renderer: los canales del contrato son cortos («app:getInfo»).
const MAX_CHANNEL_LENGTH = 128;

const Empty = z.strictObject({});

/** Mensajes del shell a `core`. `request` es el payload sin validar del renderer. */
export const ShellCommand = z.discriminatedUnion('type', [
  versionedEnvelope(
    SHELL_PROTOCOL_VERSION,
    'Request',
    z.strictObject({ channel: z.string().min(1).max(MAX_CHANNEL_LENGTH), request: z.unknown() }),
  ),
  versionedEnvelope(SHELL_PROTOCOL_VERSION, 'Shutdown', Empty),
]);

/** `IpcResult` tal como cruza la tubería: dato ya validado por el router, o error de la lista cerrada. */
const IpcResultSchema = z.discriminatedUnion('ok', [
  z.strictObject({ ok: z.literal(true), data: z.unknown() }),
  z.strictObject({
    ok: z.literal(false),
    error: z.strictObject({
      code: z.string().refine(isIpcErrorCode),
      message: z.string(),
      fieldPath: z.string().optional(),
    }),
  }),
]);

/** Mensajes de `core` al shell. */
export const CoreReply = z.discriminatedUnion('type', [
  versionedEnvelope(
    SHELL_PROTOCOL_VERSION,
    'Response',
    z.strictObject({ requestId: z.uuid(), result: IpcResultSchema }),
  ),
]);

/** Mensaje del shell ya validado. */
export type ShellCommand = z.output<typeof ShellCommand>;

/** Mensaje de `core` al shell. */
export type CoreReply = z.output<typeof CoreReply>;

/**
 * Decodifica un mensaje del shell a `core`.
 *
 * Contrato: no lanza. El payload `request` sale sin validar: lo valida el router de `core` contra el contrato IPC.
 *
 * Errores: `PROTOCOL_UNSUPPORTED_VERSION` o `PROTOCOL_INVALID_MESSAGE` (ver `decodeVersioned`).
 *
 * Efectos: ninguno. Complejidad: O(n) tiempo y memoria; n = tamaño del mensaje.
 *
 * @param raw - Mensaje sin validar.
 * @returns `ok` con el mensaje validado, o `err` con solo el código.
 */
export function decodeShellCommand(raw: unknown): Result<ShellCommand, ProtocolError> {
  return decodeVersioned(ShellCommand, SHELL_PROTOCOL_VERSION, raw);
}

/**
 * Decodifica un mensaje de `core` al shell. `core` no lo usa en producción: lo usan las pruebas de los sidecars. El shell
 * en Rust implementa el espejo de estos esquemas.
 *
 * Contrato: no lanza. El `IpcResult` que llega ya trae un código de la lista cerrada de errores IPC.
 *
 * Errores: `PROTOCOL_UNSUPPORTED_VERSION` o `PROTOCOL_INVALID_MESSAGE` (ver `decodeVersioned`).
 *
 * Efectos: ninguno. Complejidad: O(n) tiempo y memoria; n = tamaño del mensaje.
 *
 * @param raw - Mensaje sin validar.
 * @returns `ok` con la respuesta validada, o `err` con solo el código.
 */
export function decodeCoreReply(raw: unknown): Result<CoreReply, ProtocolError> {
  return decodeVersioned(CoreReply, SHELL_PROTOCOL_VERSION, raw);
}
