# Estándar de documentación de funciones (obligatorio)

**Regla**: toda función, método, *closure* con nombre, constructor y *handler* que el agente cree o modifique lleva documentación en la misma fusión que el código (Art. IX, 1.12.1), **incluidas las privadas**, en TypeScript, Go, Java y Rust (Java en el sidecar de la feature 014; Rust en el shell y el PDF). Una función sin documentar no pasa el `make verify` completo ni llega a `gerardo`. Los comentarios de línea y los nombres y comentarios de las pruebas no son documentación: los escribe quien escribe el código (Art. XVII).

Objetivo: que un desarrollador entienda **qué garantiza** la función, **qué le exige** al llamador, **cómo falla** y **por qué existe**, sin leer el cuerpo.

## Contenido mínimo (todos los lenguajes)

1. **Resumen** de una frase en voz activa («Lee el siguiente lote de filas…»). No repite el nombre.
2. **Contrato**: parámetros (unidades, rangos, si pueden ser vacíos/nulos), valor devuelto, y qué recibe el llamador si falla.
3. **Errores**: cada error esperado (por código/tipo) y cuándo ocurre; si puede dejar un efecto parcial (`commit_uncertain`) debe decirlo.
4. **Efectos**: E/S, tiempo, memoria (¿O(1)?), si es idempotente, si toca producción, si registra intención en la traza. **Complejidad** (015 FR-045): si un bucle, una recursión o una operación sobre colecciones depende de N, se dice la complejidad temporal y espacial y qué es N (`Complejidad: O(n) tiempo, O(1) memoria; n = columnas`); si es O(n²) o peor, se justifica en una oración. No se exige en funciones triviales.
5. **Invariantes y por qué**: la razón de una decisión no obvia (p. ej. «cadena y no número: evita perder precisión >2^53»). Cuando aplique, referencia a la sección del spec (`§9.6`) o al ADR.
6. **Ejemplo** si el uso no es evidente. En TS y Rust, que sea compilable/testeable.

Se documenta el **contrato y el porqué**, nunca una paráfrasis línea por línea del cuerpo (coherente con Art. IX: «explicar el porqué, no el cómo»). Un comentario que repite el código se considera defecto en revisión.

**Idioma de los comentarios**: **español de Argentina (`es-AR`)** (NC-011.2, revisada el 2026-12-13 por la feature 015): simples, claros, descriptivos y cortos. Los identificadores siguen en inglés. Los escribe el agente `doc-writer` (Haiku) o `doc-writer-arquitectura` (Sonnet), nunca Opus ni Fable.

## TypeScript — TSDoc

```ts
/**
 * Lee el siguiente lote de filas del chunk usando paginación por clave (keyset).
 *
 * @param chunk - Rango de claves a leer; `lower` exclusivo, `upper` inclusivo.
 * @param signal - Cancela la lectura; al abortar se libera el cursor del servidor.
 * @returns El lote (máx. `batchSize` filas) o `null` si el chunk terminó.
 * @throws {SourceReadError} Si el servidor corta la conexión (`retryable: false`).
 *
 * @remarks
 * Memoria O(batchSize): nunca acumula filas entre llamadas (Art. IV).
 * Los `bigint` viajan como `string` decimal (Art. III).
 */
```

- Una función `async` que lanza lleva `@throws` igual: su error sale como rechazo de la promesa. Un generador lleva `@yields` con descripción. Un `@override` suelto no alcanza: la herencia se escribe con `{@inheritDoc X.y}`.
- Herramienta: `eslint-plugin-jsdoc` con `require-jsdoc` activado para declaraciones, funciones flecha asignadas, métodos y constructores (**no solo exportados**), más `require-param`, `require-returns`, `require-throws`, `check-param-names`, `check-tag-names` y `eslint-plugin-tsdoc` para la sintaxis. Se evita repetir tipos en la doc (el tipo ya está en TS).

## Go — GoDoc

```go
// ReadBatch devuelve el siguiente lote de filas del chunk usando paginación por clave.
//
// Devuelve (nil, io.EOF) cuando el chunk terminó. Respeta ctx: al cancelarse libera
// el cursor del servidor y devuelve ctx.Err(). Memoria O(batchSize).
// Los enteros de 64 bits y decimales se entregan como texto decimal, nunca float64.
func (r *Reader) ReadBatch(ctx context.Context, chunk Chunk) (*Batch, error) {
```

- El comentario empieza con el **nombre** de la función (convención de GoDoc). Documentar también las funciones no exportadas.
- Herramientas: `revive` (regla `exported` y `package-comments`) cubre lo exportado; **para lo no exportado no hay regla estándar**, por lo que `check:docs` incluye un verificador propio basado en `go/ast` (T012). `go vet` y `staticcheck` siguen obligatorios.

## Java — Javadoc

Aplica a `src/backend/drivers/jvm/` (feature 014 FR-009). Misma regla: todo método, constructor, clase, interfaz, `record` y *lambda* con nombre, **incluidos los privados y los de paquete**.

```java
/**
 * Lee el siguiente lote de filas del chunk usando paginación por clave.
 *
 * <p>Memoria O(batchSize): nunca acumula filas entre llamadas. Los enteros de 64 bits y los
 * decimales salen como texto decimal, nunca como {@code double}.
 *
 * @param chunk rango de claves a leer; {@code lower} exclusivo, {@code upper} inclusivo
 * @param signal cancela la lectura; al abortar se cierra el {@code ResultSet} del servidor
 * @return el lote (como máximo {@code batchSize} filas) o {@code null} si el chunk terminó
 * @throws SourceReadException si el servidor corta la conexión (no reintentable)
 */
Batch readBatch(Chunk chunk, CancellationSignal signal) throws SourceReadException {
```

- El primer párrafo es el resumen; después van el contrato, `@param`, `@return` y `@throws` para cada excepción (también las no verificadas que el código lanza a propósito). No se repiten los tipos.
- Herramientas: compilación con `-Xlint:all -Werror` y `javadoc -Xdoclint:all -private` (el grupo `missing` queda activo y alcanza a los miembros privados), más Checkstyle con `MissingJavadocMethod`, `MissingJavadocType`, `JavadocMethod` y `JavadocParagraph` en el análisis estático de Gradle (014 FR-010). Los ejemplos en `{@snippet}` se compilan en el build.
- Para las *lambdas* con nombre (asignadas a una variable o campo) la regla de Checkstyle no alcanza: se asigna a un método con nombre y se documenta el método.

## Rust — rustdoc

```rust
/// Lee el siguiente lote de filas del chunk usando paginación por clave.
///
/// Devuelve `Ok(None)` cuando el chunk terminó. Memoria O(`batch_size`).
///
/// # Errors
/// [`DriverError::SourceRead`] si el servidor corta la conexión (no reintentable).
///
/// # Panics
/// Nunca entra en pánico con entrada válida; un chunk inválido devuelve error.
pub async fn read_batch(&mut self, chunk: &Chunk) -> Result<Option<Batch>, DriverError> {
```

- Lints de documentación: `missing_docs` (público) **y** `clippy::missing_docs_in_private_items` (privado), más `clippy::missing_errors_doc`, `clippy::missing_panics_doc` y `clippy::undocumented_unsafe_blocks`. En la tabla de `scripts/rust/workspace-lints.toml` van en `warn`: `make verify` los apaga y `check:docs` los sube a `forbid` (con `--all-targets`). Todo `unsafe` lleva `// SAFETY:` con la razón.
- Los ejemplos `///` se ejecutan como *doctests* en `cargo test`.
- Estos lints de documentación ya se exigen en `make verify`: `scripts/dev/check-docs.sh --rust-root <raíz>` corre `scripts/dev/verify-rust.sh --docs`, que los sube a `forbid` desde `scripts/rust/workspace-lints.toml`.

## Documentación de nivel superior (también obligatoria)

- Cada paquete/módulo/directorio de motor: `README.md` con propósito, qué **no** hace, dónde está el ADR de lenguaje y cómo correr sus tests.
- Cada tipo y campo públicos del protocolo (`.proto`): comentario con unidades, nulabilidad y versión en que apareció.
- Cada decisión no obvia → ADR corto en `documentation/DECISIONS.md` (ya exigido por la constitución).

## Cómo se verifica (`check:docs`, parte de `make verify`)

| Lenguaje | Comprobación | Falla si… |
|---|---|---|
| TS | ESLint con las reglas de arriba | falta doc, falta `@param`/`@returns`/`@throws` declarado en el código |
| Go | `revive` + verificador `go/ast` propio | cualquier `func` sin comentario que empiece por su nombre |
| Java | `javadoc -Xdoclint:all -private` + Checkstyle (`MissingJavadocMethod`, `MissingJavadocType`, `JavadocMethod`) dentro de Gradle `check` (014 FR-009 y FR-010) | falta el Javadoc, falta `@param`/`@return`/`@throws` declarado en el código o un `{@snippet}` no compila |
| Rust | `cargo clippy -- -D warnings` con los lints de arriba + `cargo test --doc` | falta doc o el ejemplo no compila |
| Protocolo | verificador de `.proto` (T012) | mensaje o campo sin comentario |

**Límite honesto**: las herramientas detectan que la documentación **existe** y que es **sintácticamente coherente** con la firma; no pueden juzgar que sea **correcta ni útil**. Eso se revisa en el checklist de code review (Anexo D) con una pregunta fija: «¿un desarrollador nuevo podría usar esta función solo con su doc?». Los tests de ejemplos (doctests) son la mejor defensa contra documentación que miente.
