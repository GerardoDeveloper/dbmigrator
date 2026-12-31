// Marca de los puertos que escriben, borran, truncan, renombran o alteran una base (001 T059, NC-001.9, Art. V). Todo
// puerto de ese tipo, de cualquier feature, extiende esta interfaz: así la prueba de arquitectura de
// `scripts/check-forbidden/operation-authorization.ts` reconoce qué casos de uso escriben y les exige llamar a
// `OperationAuthorizer`. Un puerto que escribe y no la extiende escapa del control: lo revisa `code-reviewer`.

// Clave de la marca. Solo existe en los tipos: no hay valor en tiempo de ejecución.
declare const databaseMutation: unique symbol;

/**
 * Marca de un puerto que cambia una base migrada (origen o destino), no la App DB ni el TraceStore. Patrón: interfaz
 * marcadora, porque la prueba de arquitectura necesita reconocer el efecto por el tipo y no por el nombre del método.
 *
 * El miembro es opcional y de tipo `never`: un adaptador no tiene que declararlo y ningún valor lo puede llevar.
 */
export interface DatabaseMutationPort {
  readonly [databaseMutation]?: never;
}
