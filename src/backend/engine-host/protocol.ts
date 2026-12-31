// Protocolo core ⇄ engine (001 T025 (a), §12.2 ajustado por supersede §10.2/§12.2 y 012 FR-005): sobre versionado
// `{ protocolVersion, messageId, type, payload }` y uniones discriminadas estrictas por sentido. Solo están los
// mensajes cuyo payload queda definido hoy; los que llevan tipos de otra feature (StartRun, ResumeRun, TraceEvents,
// CriticalTraceEvent, Progress, RunFinished, UpdateGovernorLimits, UpdateLiveSettings) los suman sus tareas. Cada
// mensaje viaja como JSON UTF-8 dentro de una trama de lib/framing con FRAME_MAGIC y MAX_FRAME_PAYLOAD_BYTES (012 T003);
// el sobre de shell ⇄ core reusa versionedEnvelope y decodeVersioned con su propia versión. Un rechazo devuelve solo un código estable: StartRun lleva credenciales, así que
// nada del mensaje recibido vuelve en el error.
import { z } from 'zod';

import { err, ok, type Result } from '@shared/result';

/**
 * Versión del sobre que entiende este código. Un mensaje con otra versión se rechaza sin interpretar su payload.
 *
 * Porqué: si el sobre cambia de forma, un mensaje viejo se leería con esquemas nuevos y pasaría datos mal entendidos.
 * Subir el número es un cambio de contrato entre main y el engine.
 */
export const PROTOCOL_VERSION = 1;

// Tope del código de un FatalError: un identificador estable, no un texto libre que pueda citar datos.
const MAX_ERROR_CODE_LENGTH = 64;

const Empty = z.strictObject({});

/**
 * Marca fija de cada trama de `core ⇄ engine` y de `shell ⇄ core` (012 FR-005 (b)): `FF 44 42 4D`.
 *
 * Porqué: 0xFF nunca aparece en un texto UTF-8. Por eso cualquier texto que se cuele en la tubería falla en su primer
 * byte. «DBM» la identifica a la vista en un volcado.
 */
export const FRAME_MAGIC: readonly number[] = [0xff, 0x44, 0x42, 0x4d];

/**
 * Tope de la carga de una trama: 16 MiB (16 * 1024 * 1024 bytes).
 *
 * Porqué: alcanza para el plan más grande que viaja en un solo mensaje, y acota la memoria que un canal reserva por
 * trama. Un mensaje más grande es un error de diseño del protocolo, no de datos.
 */
export const MAX_FRAME_PAYLOAD_BYTES = 16 * 1024 * 1024;

/**
 * Arma el sobre estricto `{ protocolVersion, messageId, type, payload }` de un mensaje.
 *
 * Porqué: el sobre de `shell ⇄ core` es igual al de `core ⇄ engine`, con otra versión. Por eso la versión entra como
 * parámetro. `messageId` debe ser un UUID y el `strictObject` rechaza cualquier clave de más.
 *
 * Efectos: ninguno; arma un esquema Zod. Complejidad: O(1) tiempo y memoria.
 *
 * @typeParam V - Versión del sobre, como literal numérico.
 * @typeParam T - Nombre del tipo de mensaje, como literal.
 * @typeParam P - Esquema Zod del payload.
 * @param version - Versión que acepta el sobre.
 * @param type - Valor de `type` del mensaje.
 * @param payload - Esquema del payload.
 * @returns El esquema del sobre.
 */
export function versionedEnvelope<V extends number, T extends string, P extends z.ZodType>(
  version: V,
  type: T,
  payload: P,
) {
  return z.strictObject({
    protocolVersion: z.literal(version),
    messageId: z.uuid(),
    type: z.literal(type),
    payload,
  });
}

/**
 * Sobre de un mensaje del protocolo `core ⇄ engine`, con la versión `PROTOCOL_VERSION`.
 *
 * @typeParam T - Nombre del tipo de mensaje, como literal.
 * @typeParam P - Esquema Zod del payload.
 * @param type - Valor de `type` del mensaje.
 * @param payload - Esquema del payload.
 * @returns El esquema del sobre, listo para armar la unión discriminada.
 */
function envelope<T extends string, P extends z.ZodType>(type: T, payload: P) {
  return versionedEnvelope(PROTOCOL_VERSION, type, payload);
}

/**
 * Comandos que main envía al engine (sentido main → engine). Cada variante es un sobre estricto.
 *
 * `Ack` confirma que main guardó el `CriticalTraceEvent` con ese `messageId` (§12.2): main es el único escritor del
 * `TraceStore`.
 *
 * Mensajes pendientes, cada uno con la tarea que lo agrega en el sentido que le toca: `StartRun`, `ResumeRun` y
 * `RunFinished` (007 T003); `UpdateGovernorLimits` (007 T018); `Progress` (007 T020); `UpdateLiveSettings` (006 T015);
 * `CriticalTraceEvent` (001 T027); `TraceEvents` (002 T016). Hasta entonces no existen en este módulo.
 */
export const EngineCommand = z.discriminatedUnion('type', [
  envelope('Pause', Empty),
  envelope('Resume', Empty),
  envelope('Cancel', Empty),
  envelope('EmergencyStop', Empty),
  envelope('Shutdown', Empty),
  envelope('Ack', z.strictObject({ ackedMessageId: z.uuid() })),
]);

/**
 * Eventos que el engine envía a main (sentido engine → main). Cada variante es un sobre estricto.
 *
 * `Heartbeat` indica que el engine sigue vivo. `FatalError` lleva un código fijo, nunca un texto libre: un texto libre
 * podría citar datos, y en este canal no deben salir.
 */
export const EngineEvent = z.discriminatedUnion('type', [
  envelope('Heartbeat', Empty),
  envelope(
    'FatalError',
    z.strictObject({
      code: z
        .string()
        .max(MAX_ERROR_CODE_LENGTH)
        .regex(/^[A-Z][A-Z0-9_]*$/u),
    }),
  ),
]);

/** Comando del protocolo ya validado: una variante de `EngineCommand`. */
export type EngineCommand = z.output<typeof EngineCommand>;

/** Evento del protocolo ya validado: una variante de `EngineEvent`. */
export type EngineEvent = z.output<typeof EngineEvent>;

/**
 * Códigos estables de rechazo de un mensaje del protocolo.
 *
 * Porqué: un código fijo no cita el mensaje recibido, que en `StartRun` trae credenciales.
 */
export const PROTOCOL_ERROR_CODES = {
  unsupportedVersion: 'PROTOCOL_UNSUPPORTED_VERSION',
  invalidMessage: 'PROTOCOL_INVALID_MESSAGE',
} as const;

/**
 * Error de decodificación de un mensaje. Solo lleva el código: no el mensaje ni sus datos.
 */
export interface ProtocolError {
  readonly code: (typeof PROTOCOL_ERROR_CODES)[keyof typeof PROTOCOL_ERROR_CODES];
}

/**
 * Decodifica un mensaje recibido por el engine como comando (main → engine).
 *
 * No lanza: un valor de cualquier forma, incluso con getters o Proxies que fallan, responde un `err`.
 *
 * Complejidad: O(n) tiempo y memoria; n = tamaño del mensaje, que recorre el esquema.
 *
 * @param raw - Mensaje sin validar.
 * @returns `ok` con el comando validado, o `err` con `PROTOCOL_UNSUPPORTED_VERSION` o `PROTOCOL_INVALID_MESSAGE`.
 */
export function decodeEngineCommand(raw: unknown): Result<EngineCommand, ProtocolError> {
  return decodeVersioned(EngineCommand, PROTOCOL_VERSION, raw);
}

/**
 * Decodifica un mensaje recibido por main como evento (engine → main).
 *
 * No lanza: un valor de cualquier forma, incluso con getters o Proxies que fallan, responde un `err`.
 *
 * Complejidad: O(n) tiempo y memoria; n = tamaño del mensaje, que recorre el esquema.
 *
 * @param raw - Mensaje sin validar.
 * @returns `ok` con el evento validado, o `err` con `PROTOCOL_UNSUPPORTED_VERSION` o `PROTOCOL_INVALID_MESSAGE`.
 */
export function decodeEngineEvent(raw: unknown): Result<EngineEvent, ProtocolError> {
  return decodeVersioned(EngineEvent, PROTOCOL_VERSION, raw);
}

/**
 * Decodifica `raw` con el esquema de un sentido del protocolo.
 *
 * Porqué: lee solo propiedades propias y de datos, y copia cada una una vez. Así lo heredado no entra, un getter no se
 * ejecuta y el esquema valida exactamente lo que se leyó. La versión se mira antes que el resto: un mensaje de otra
 * versión no se interpreta con estos esquemas. Los mensajes rechazados no hacen eco de nada del mensaje recibido.
 *
 * Errores: `PROTOCOL_INVALID_MESSAGE` si falta `protocolVersion`, si el valor no es un objeto, si hay propiedades
 * que no son de datos o si el esquema no cumple. `PROTOCOL_UNSUPPORTED_VERSION` si la versión no es la de este código.
 *
 * @typeParam S - Esquema Zod del sentido.
 * @param schema - Esquema de la unión del sentido.
 * @param version - Versión del sobre que acepta este código; un mensaje con otra se rechaza.
 * @param raw - Mensaje sin validar.
 * @returns `ok` con el dato validado, o `err` con solo el código.
 */
export function decodeVersioned<S extends z.ZodType>(
  schema: S,
  version: number,
  raw: unknown,
): Result<z.output<S>, ProtocolError> {
  // Un solo `try`: una trampa de Proxy o un getter que lanza en cualquier nivel es un mensaje inválido.
  try {
    const own = ownDataFields(raw);
    if (own === undefined || !Object.hasOwn(own, 'protocolVersion'))
      return err({ code: PROTOCOL_ERROR_CODES.invalidMessage });
    // La versión se mira antes que el resto: un mensaje de otra versión no se interpreta con estos esquemas.
    if (own['protocolVersion'] !== version) return err({ code: PROTOCOL_ERROR_CODES.unsupportedVersion });
    const parsed = schema.safeParse(own);
    return parsed.success ? ok(parsed.data) : err({ code: PROTOCOL_ERROR_CODES.invalidMessage });
  } catch {
    return err({ code: PROTOCOL_ERROR_CODES.invalidMessage });
  }
}

/**
 * Copia las propiedades propias de un objeto, una sola vez, como registro sin prototipo.
 *
 * Devuelve `undefined` si `raw` no es un objeto (un arreglo cuenta como no objeto), si tiene una clave que no es
 * cadena o si alguna propiedad propia es un accesor (getter o setter). Porqué: un accesor puede devolver un valor
 * distinto cada vez, y eso rompe la validación.
 *
 * Complejidad: O(k) tiempo y memoria; k = claves propias del sobre. Los valores anidados no se copian: los recorre el
 * esquema.
 *
 * @param raw - Mensaje sin validar.
 * @returns Copia de las propiedades propias de datos, o `undefined` si el mensaje no sirve.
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
