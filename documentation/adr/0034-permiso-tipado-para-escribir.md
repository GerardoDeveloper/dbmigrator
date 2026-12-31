# ADR-0034: Permiso tipado para escribir en una base

> Para quién: quien agregue un puerto que escribe en una base o una regla de autorización (features 004, 007, 009 y 016). Supone haber leído NC-001.9 (`documentation/specs/001-fundacion-plataforma/spec.md`).

**Estado**: Propuesto, por ratificar por Gerardo · **Fecha**: 2026-12-31 · **Feature**: 001, tarea T059

## Contexto

NC-001.9 y T059 piden que todo caso de uso que escribe, borra, trunca, renombra o altera una base llame a `OperationAuthorizer`. También piden que una prueba de arquitectura falle si alguno no lo hace.

El primer diseño buscaba esa llamada con una heurística sobre el código. `test-breaker` la evadió en varias categorías.

El problema en una oración: un caso de uso no tiene que poder escribir en una base sin un permiso ya concedido, y eso no puede depender de cómo esté escrito el código.

## Opciones

1. **Control heurístico por archivo.** Descartada: es el primer diseño. No sigue ayudantes de otros módulos ni el orden entre pedir y escribir.
2. **Comprobación solo en tiempo de ejecución.** Descartada: un camino sin prueba llega a producción sin control, y el error aparece cuando ya se está escribiendo.
3. **Chain of Responsibility para decidir.** Descartada: el orden de las reglas no cambia el resultado. Alcanza con una lista.
4. **Permiso tipado que exigen los puertos.** Elegida.

## Decisión

`authorize` devuelve un `Permit<A>`. El permiso queda congelado y atado a la acción, al destino y al Run del pedido. `Permit<'write'>` no sirve donde se pide `Permit<'truncate'>`.

Todo puerto que cambia una base migrada extiende la marca `DatabaseMutationPort`. Cada uno de sus miembros recibe `permit` como último parámetro. Los miembros se escriben como propiedades de tipo función, pero esa forma no cierra la bivarianza: un puerto asignado a un tipo sin la marca deja ver `permit` como `unknown`. La cierra el control `mutation-port-widened` de `check:forbidden`, que marca ese puerto cuando se asigna, se pasa o se devuelve sin la marca. Las lecturas van en otro puerto, sin la marca.

```ts
export interface RowWriter extends DatabaseMutationPort {
  readonly insert: (batch: Batch, signal: AbortSignal, permit: Permit<'write'>) => Promise<Result<void, WriteError>>;
}
```

(`RowWriter`, `Batch` y `WriteError` son ilustrativos.)

El compilador obliga a pedir el permiso antes, también a los ayudantes: tienen que recibirlo. `check:forbidden` cubre lo que el compilador no ve: un miembro sin permiso, la marca usada fuera de un `extends`, las aserciones que fabrican un permiso y los puertos que pierden la marca al asignarse a un tipo sin ella.

El autorizador (`RuleListAuthorizer`) cumple este contrato:

- Es una lista de reglas (`AuthorizationRule`). Se evalúan todas y basta un rechazo.
- Rechaza por defecto: sin reglas configuradas responde `NO_RULES`.
- Sin registro confirmado en auditoría no hay permiso.
- Si se cancela la señal responde `ABORTED`, sin permiso, y no promete que la decisión haya quedado registrada.

```mermaid
flowchart LR
  UC[Caso de uso] -->|authorize| A[OperationAuthorizer]
  A --> R[Reglas: todas]
  A --> L[Registro en security_event]
  A -->|Permit o Rejection| UC
  UC -->|miembro + permit| P[Puerto que escribe]
  P --> D[(Base)]
```

Patrón: puerto para el servicio e interfaz marcadora para los puertos que escriben, porque el efecto se reconoce por el tipo y no por el nombre del método.

## Consecuencias

- Queda fijada la forma de los puertos que escriben de las features 004, 007 y 016.
- Mientras no existan reglas (009 T005, 003 T016, 006 T013 y demás), el autorizador rechaza todo. 007 T013 necesita una regla permisiva en sus pruebas.
- El adaptador tiene que comprobar `permit.action` y el destino contra lo que va a tocar.
- Límites que mira la revisión, porque `check:forbidden` no los ve:
  - Un puerto que escribe sin extender la marca.
  - Un `Pick` de un puerto: pierde la marca, porque la propiedad de la marca no viene en el resultado.
  - Una aserción `x as T` con `T` genérico, fuera de `application/`.
  - Un `declare` que promete un `Permit`.
  - Dentro de `policies/` y `tests/support/`, las aserciones no se miran: ahí se arma el permiso.
  - Un adaptador que ignora el permiso.

## Queda por definir

- **007**: la vigencia y la granularidad del permiso (Run, tabla o lote). Hoy el permiso trae `decidedAt`, pero no vence.
- **009 T012**: cómo se audita la parada de emergencia sin que el autorizador pueda negarla (`/speckit-clarify`). La tarea dice que pasa por `OperationAuthorizer`, que rechaza sin reglas y sin registro. NC-009.1 exige que en menos de 10 s no se envíen lotes y se aborte lo no confirmado. NC-009.6 fija esos 10 s desde el clic de confirmación.

## Condición de revisión

Revisar si aparece una escritura que no se pueda expresar como miembro de un puerto marcado, si la revisión encuentra un puerto sin la marca, o si 007 muestra que pedir un permiso por unidad de trabajo cuesta demasiado.
