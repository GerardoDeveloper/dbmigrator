// Marca de los puertos que escriben, borran, truncan, renombran o alteran una base (001 T059, NC-001.9, Art. V). Todo
// puerto de ese tipo, de cualquier feature, la extiende en su `extends`, y cada uno de sus miembros recibe como último
// parámetro `permit: Permit<'acción'>` (ports/OperationAuthorizer.ts): así un caso de uso no puede escribir sin el
// permiso de OperationAuthorizer, porque no compila. Las lecturas van en otro puerto, sin la marca (segregación de
// interfaces). `scripts/check-forbidden/operation-authorization.ts` controla que cada miembro declare el permiso; un
// puerto que escribe y no extiende la marca escapa del control: lo revisa `code-reviewer`.

// Clave de la marca. Solo existe en los tipos: no hay valor en tiempo de ejecución.
declare const databaseMutation: unique symbol;

/**
 * Marca de un puerto que cambia una base migrada (origen o destino), no la App DB ni el TraceStore. Patrón: interfaz
 * marcadora, porque el control necesita reconocer el efecto por el tipo y no por el nombre del método.
 *
 * El miembro es opcional y de tipo `never`: un adaptador no tiene que declararlo y ningún valor lo puede llevar.
 */
export interface DatabaseMutationPort {
  readonly [databaseMutation]?: never;
}
