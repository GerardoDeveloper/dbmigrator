// Identificadores tipados (001 T012, data-model.md §6.1): UUID v7 con branded types para que un RunId no se pueda pasar
// donde va un ChunkId. El dominio solo valida el formato; la generación entra por el puerto IdGenerator (001 T011) y
// la validación de los bordes, por Zod en shared/contracts. `domain` no importa nada (§4.2), tampoco `shared`: el
// rechazo se devuelve con la misma forma que `Result<T,E>` de shared/result.ts, que la capa de aplicación usa tal cual.

/**
 * Marca nominal sobre un tipo estructural (data-model.md §6.1): dos marcas distintas no son asignables entre sí.
 */
export type Brand<T, B extends string> = T & { readonly __brand: B };

/** Identificador de un Run. */
export type RunId = Brand<string, 'RunId'>;

/** Identificador de un chunk. */
export type ChunkId = Brand<string, 'ChunkId'>;

/** Identificador de un perfil de conexión. */
export type ProfileId = Brand<string, 'ProfileId'>;

/** Identificador de la confirmación de un plan: lo emite `plan:confirm` (006 T013, NC-006.4). */
export type ConfirmationId = Brand<string, 'ConfirmationId'>;

/** Identificador de una decisión de `OperationAuthorizer` (001 T059, NC-001.9): permiso o rechazo. */
export type AuthorizationId = Brand<string, 'AuthorizationId'>;

/**
 * Identificador de un borrador de plan guardado en la App DB (001 T042, §14). Es un UUID v7 canónico: el Repository
 * rechaza otro formato al escribir, y al leer marca como dañada la fila cuyo `id` no lo cumple.
 */
export type DraftId = Brand<string, 'DraftId'>;

/**
 * Catálogo de identificadores: nombre de la marca → tipo. Un identificador nuevo es una línea acá y su alias arriba.
 */
export interface Identifiers {
  readonly RunId: RunId;
  readonly ChunkId: ChunkId;
  readonly ProfileId: ProfileId;
  readonly ConfirmationId: ConfirmationId;
  readonly AuthorizationId: AuthorizationId;
  readonly DraftId: DraftId;
}

/** Nombre de un identificador del catálogo. */
export type IdentifierType = keyof Identifiers;

/**
 * Rechazo de un texto que no es un UUID v7 canónico. No lleva el texto rechazado: puede venir de cualquier lado y
 * terminar en un log.
 */
export interface InvalidIdentifierError {
  readonly code: 'INVALID_IDENTIFIER';
  readonly identifierType: IdentifierType;
}

/**
 * Resultado de {@link parseIdentifier}: estructuralmente igual a `Result<Identifiers[K], InvalidIdentifierError>`.
 */
export type ParsedIdentifier<K extends IdentifierType> =
  | { readonly ok: true; readonly value: Identifiers[K] }
  | { readonly ok: false; readonly error: InvalidIdentifierError };

// UUID v7 de RFC 9562 en su forma canónica: 8-4-4-4-12 dígitos hexadecimales en minúscula, versión 7 (primer dígito
// del tercer grupo) y variante 10 (primer dígito del cuarto grupo: 8, 9, a o b). Las mayúsculas se rechazan: el mismo
// identificador escrito de dos formas serían dos claves distintas en un Map o en un índice.
const UUID_V7 = /^[\da-f]{8}-[\da-f]{4}-7[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/u;

/**
 * Valida que `value` sea un string con un UUID v7 canónico y lo marca como el identificador `type`. Recibe `unknown`
 * porque puede llegar de un borde sin validar: cualquier otro tipo (objetos con `toString()`, arreglos, `String`
 * envuelto) se rechaza, nunca se convierte.
 *
 * Complejidad: O(1) en tiempo y memoria: la expresión está anclada en `^`, tiene largo fijo y no tiene alternativas
 * anidadas, así que lee a lo sumo 37 caracteres y no retrocede, aunque el texto sea enorme.
 *
 * @typeParam K - Nombre del identificador del catálogo, por ejemplo `RunId`. Fija la marca del resultado.
 * @param type - Identificador a marcar. Solo aparece en el error si el texto no es válido.
 * @param value - Valor a validar. Puede ser de cualquier tipo: nunca se convierte a texto.
 * @returns `{ ok: true, value }` con `value` marcado como `Identifiers[K]`, o `{ ok: false, error }` con el código
 * `INVALID_IDENTIFIER` y el `type` recibido.
 *
 * @remarks
 * Efectos: ninguno; función pura. No lanza: un valor inválido vuelve como `ok: false`.
 * Por qué: la función solo prueba la forma. Un UUID bien formado puede no existir; la existencia se comprueba donde
 * se busca el identificador, no acá.
 */
export function parseIdentifier<K extends IdentifierType>(type: K, value: unknown): ParsedIdentifier<K> {
  // `RegExp.test` convierte su argumento a texto: sin el `typeof`, un objeto cuyo `toString()` da un UUID saldría
  // marcado como identificador sin ser un string.
  if (typeof value !== 'string' || !UUID_V7.test(value)) {
    return { ok: false, error: { code: 'INVALID_IDENTIFIER', identifierType: type } };
  }
  // La marca solo existe en los tipos: el valor ya pasó la validación de formato.
  return { ok: true, value: value as Identifiers[K] };
}
