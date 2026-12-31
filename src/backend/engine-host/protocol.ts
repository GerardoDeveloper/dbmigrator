// Protocolo core ⇄ engine (001 T025 (a), §12.2 ajustado por supersede §10.2/§12.2 y 012 FR-005): sobre versionado
// `{ protocolVersion, messageId, type, payload }` y uniones discriminadas estrictas por sentido. Solo están los
// mensajes cuyo payload queda definido hoy; los que llevan tipos de otra feature (StartRun, ResumeRun, TraceEvents,
// CriticalTraceEvent, Progress, RunFinished, UpdateGovernorLimits, UpdateLiveSettings) los suman sus tareas. El
// enmarcado de bytes es de 012 T003. Un rechazo devuelve solo un código estable: StartRun lleva credenciales, así que
// nada del mensaje recibido vuelve en el error.
import { z } from 'zod';

import { err, ok, type Result } from '@shared/result';

export const PROTOCOL_VERSION = 1;

// Tope del código de un FatalError: un identificador estable, no un texto libre que pueda citar datos.
const MAX_ERROR_CODE_LENGTH = 64;

const Empty = z.strictObject({});

/**
 * Arma el sobre estricto de un mensaje con su `type` literal y su payload.
 */
function envelope<T extends string, P extends z.ZodType>(type: T, payload: P) {
  return z.strictObject({
    protocolVersion: z.literal(PROTOCOL_VERSION),
    messageId: z.uuid(),
    type: z.literal(type),
    payload,
  });
}

// main → engine.
export const EngineCommand = z.discriminatedUnion('type', [
  envelope('Pause', Empty),
  envelope('Resume', Empty),
  envelope('Cancel', Empty),
  envelope('EmergencyStop', Empty),
  envelope('Shutdown', Empty),
  // Confirma que main persistió el CriticalTraceEvent con ese `messageId` (§12.2, escritor único del TraceStore).
  envelope('Ack', z.strictObject({ ackedMessageId: z.uuid() })),
]);

// engine → main.
export const EngineEvent = z.discriminatedUnion('type', [
  envelope('Heartbeat', Empty),
  envelope(
    'FatalError',
    z.strictObject({
      code: z
        .string()
        .max(MAX_ERROR_CODE_LENGTH)
        .regex(/^[A-Z][A-Z0-9_]*$/),
    }),
  ),
]);

export type EngineCommand = z.output<typeof EngineCommand>;

export type EngineEvent = z.output<typeof EngineEvent>;

export const PROTOCOL_ERROR_CODES = {
  unsupportedVersion: 'PROTOCOL_UNSUPPORTED_VERSION',
  invalidMessage: 'PROTOCOL_INVALID_MESSAGE',
} as const;

export interface ProtocolError {
  readonly code: (typeof PROTOCOL_ERROR_CODES)[keyof typeof PROTOCOL_ERROR_CODES];
}

export function decodeEngineCommand(raw: unknown): Result<EngineCommand, ProtocolError> {
  return decode(EngineCommand, raw);
}

export function decodeEngineEvent(raw: unknown): Result<EngineEvent, ProtocolError> {
  return decode(EngineEvent, raw);
}

function decode<S extends z.ZodType>(schema: S, raw: unknown): Result<z.output<S>, ProtocolError> {
  // Un solo `try`: una trampa de Proxy o un getter que lanza en cualquier nivel es un mensaje inválido.
  try {
    const own = ownDataFields(raw);
    if (own === undefined || !Object.hasOwn(own, 'protocolVersion')) return err({ code: PROTOCOL_ERROR_CODES.invalidMessage });
    // La versión se mira antes que el resto: un mensaje de otra versión no se interpreta con estos esquemas.
    if (own['protocolVersion'] !== PROTOCOL_VERSION) return err({ code: PROTOCOL_ERROR_CODES.unsupportedVersion });
    const parsed = schema.safeParse(own);
    return parsed.success ? ok(parsed.data) : err({ code: PROTOCOL_ERROR_CODES.invalidMessage });
  } catch {
    return err({ code: PROTOCOL_ERROR_CODES.invalidMessage });
  }
}

/**
 * Complejidad: O(k) en tiempo y memoria; k = claves propias del sobre.
 */
function ownDataFields(raw: unknown): Record<string, unknown> | undefined {
  // Se copia una vez cada propiedad propia de datos: lo heredado no existe y un getter no se ejecuta, así que el
  // esquema valida exactamente lo que se leyó. Las claves de más siguen en la copia para que el sobre estricto las vea.
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const own: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  for (const key of Reflect.ownKeys(raw)) {
    const descriptor = Reflect.getOwnPropertyDescriptor(raw, key);
    if (typeof key !== 'string' || descriptor === undefined || !('value' in descriptor)) return undefined;
    own[key] = descriptor.value;
  }
  return own;
}
