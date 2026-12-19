# ADR-0023: Módulos genéricos y agnósticos en el backend (enmienda 1.10.0)

> Para quién: quien necesite saber dónde va el código del backend que no depende del dominio de la migración, qué reglas cumple y cómo se controla en TypeScript, Go, Java y Rust. Hace falta haber leído `.specify/memory/constitution.md` (Arts. II, XII, XIII y XVIII) y el addendum 1.9.0 de `documentation/adr/0017-patrones-de-diseno.md`, que hizo lo mismo para la UI con Atomic Design.

**Estado**: Aceptado (2026-12-19) · **Decisor**: el usuario (Gerardo) pidió la regla.

## Contexto
Gerardo pidió que, en el backend, los agentes desarrollen **módulos totalmente genéricos y agnósticos** cuando sea posible, para reutilizarlos. Si más adelante un módulo hay que ajustarlo, el ajuste tiene que ser mínimo, porque cada requisito nuevo puede ser distinto. Pidió aplicarlo a todos los lenguajes del backend: TypeScript (Node, `core` y `engine`), Go y Java (sidecars de drivers) y Rust (shell de Tauri y PDF).

Es el equivalente de backend de lo que la 1.9.0 hizo para la UI con Atomic Design: una carpeta de componentes sin conocimiento del dominio y reglas que lo comprueban.

Hay dos tensiones con reglas vigentes:
- **YAGNI y KISS (Art. XIII)**: «genérico» mal entendido es sobrediseño. Un módulo con opciones para casos que nadie pidió es más caro de mantener que uno simple.
- **Art. XIII** exige un ADR para una capa o abstracción nueva. Una librería por lenguaje es una carpeta nueva con reglas de dependencia propias: **este ADR es ese ADR**.

## Opciones
1. **Un paquete o repositorio de librerías aparte y versionado** (por ejemplo, paquetes publicables por lenguaje). Descartada: suma infraestructura de publicación, versionado y compatibilidad para un solo producto. Un ajuste pasaría a ser dos cambios coordinados.
2. **Una carpeta `lib` por lenguaje, dentro del mismo repositorio, con reglas automáticas de dependencia.** Elegida: no suma paquetes ni publicación, y las reglas hacen verificable que el módulo no conoce la app.
3. **Solo una recomendación, sin control.** Descartada: sin una regla que falle, la separación se erosiona con el primer atajo.

## Decisión
Opción 2. El Art. II suma una viñeta *(aclaración 1.10.0)* y la matriz de dependencias suma la fila de `lib`. La feature 015 suma **FR-042**, **SC-012** y la tarea **T033**.

**Dónde vive cada librería**

| Lenguaje | Ubicación | Forma del módulo |
|---|---|---|
| TypeScript | `src/backend/lib/<módulo>/` | Carpeta con su `index.ts` como única entrada pública |
| Go | `src/backend/drivers/go/internal/lib/<módulo>/` | Paquete bajo `internal/lib/` |
| Java | `src/backend/drivers/jvm/lib/<módulo>/` | Subproyecto Gradle con `module-info.java` que exporta solo su API |
| Rust | `src/backend/shell/crates/<módulo>/` | Crate del *workspace* |

**Qué entra**: todo módulo que puede escribirse sin conocer el dominio de la migración (motores, planes, corridas, tablas). Ejemplos orientativos: codificador y decodificador de tramas del protocolo enmarcado, *pipeline* con *backpressure* y colas acotadas, limitador por *token bucket* (base del Load Governor), utilidades de cancelación (`AbortSignal`, `context.Context`), redacción de secretos en logs (`lib/redaction`), generador de UUID v7 con reloj inyectado (`lib/uuid`), la parte genérica del *pipeline* y del limitador (`lib/pipeline`, `lib/rate-limit`), supervisor de procesos hijos (Rust) y maquetación de tablas del PDF (Rust).

**Reglas de un módulo genérico**
- No importa ninguna capa de la app (`domain`, `application`, `infrastructure`, `plugins`, `engine-host`, `main`, `shared`, paquetes internos del sidecar, crates de la app ni Tauri) y no nombra motores. Un Adapter de una tecnología concreta (Tauri, driver, almacén de claves) vive donde corre esa tecnología, nunca en `lib` (ver adenda 1.10.1).
- Recibe todo lo variable por parámetros, interfaces o *traits* e inyección (reloj, logger, límites). Sin estado global.
- API pública chica, estable y documentada.
- Se extiende por composición (Strategy, opciones) sin modificarse (Open/Closed).
- Tiene su propia suite de pruebas, independiente de la app, y su `README.md` (015 FR-039).

**Genérico no es especulativo.** No se agregan opciones, parámetros ni abstracciones para casos que ninguna spec pide. El código que necesita conocer el dominio se queda en su capa, pero depende de puertos para que un cambio quede local.

**Matriz de dependencias (TypeScript)**: `lib` no importa ninguna capa ni `shared`. La pueden importar `application`, `infrastructure`, `plugins`, `engine-host` y `main`. **No** la importan `domain` (que no importa nada) ni el `renderer`.

```mermaid
flowchart LR
    main --> lib
    engine["engine-host"] --> lib
    plugins --> lib
    infra["infrastructure"] --> lib
    app["application"] --> lib
    domain -. "prohibido" .-> lib
    renderer -. "prohibido" .-> lib
    lib -. "no importa ninguna capa" .-> app
```

### Cómo se verifica (015 FR-042, T033)
- **TypeScript**: reglas de `depcruise` (`src/backend/lib/**` no importa ninguna capa ni `shared`; `domain` y `renderer` no importan `lib`).
- **Go**: regla `depguard` de golangci-lint (`internal/lib/...` no importa otros paquetes internos del sidecar).
- **Java**: prueba de ArchUnit (los paquetes de `lib` no dependen de los de la app) más `module-info.java`.
- **Rust**: un control en `make verify` falla si un crate de `crates/` declara dependencia de `tauri` o de un crate de la app.
- **Los cuatro**: `check:forbidden` rechaza nombres de motores (`postgres`, `mysql`, `mssql`, `oracle`, etc.) dentro de las carpetas `lib`, y cada módulo de `lib` debe tener pruebas propias y `README.md`.

**Limitación declarada**: ningún control decide si algo «podía ser genérico»; eso lo juzga la revisión (`code-review-checklist.md`, punto «Módulos genéricos»), junto con la generalización especulativa.

## Consecuencias
- La constitución queda en **1.10.0** (menor: agrega una obligación de estructura sin cambiar ni eliminar principios).
- Los `plan.md` de las features 001, 011, 012 y 014 muestran la carpeta de su lenguaje y citan 1.10.0. Los demás `plan.md` re-verifican el Art. II en su próximo `/speckit-plan`.
- `.specify/memory/supersede.md` registra que la estructura de §5 (texto congelado) se amplía con `src/backend/lib/`, `drivers/go/internal/lib/`, `drivers/jvm/lib/` y `shell/crates/`.
- `code-review-checklist.md` suma el punto «Módulos genéricos» y `patrones-de-diseno.md` suma la sección 1.5.
- Costo: una carpeta, una prueba y un `README.md` por módulo, y más cuidado al diseñar su API. Se acepta a cambio de reutilización y de ajustes locales.
- Riesgo: extraer a `lib` antes de tiempo. La regla manda extraer solo lo que hoy existe y se puede escribir sin el dominio, no lo que quizá haga falta.

## Aclaraciones
- **Adapter en `lib`**: un módulo de `lib` nunca importa Tauri ni otra tecnología de la app; un Adapter de una tecnología concreta vive donde corre esa tecnología, no en `lib` (ver adenda).
- **`shared` en `lib`**: `lib` no importa `src/backend/shared/` (TypeScript), porque `shared` lleva los contratos de la app.

## Adenda 1.10.1 (reauditoría 2026-12-19, ADR-0025)
Aclara cuatro puntos sin cambiar la decisión. Decisor: Gerardo («arreglá los 49 con la opción recomendada»).
- **Quién importa `lib`** (hallazgo 33): la pueden importar `application`, `infrastructure`, `plugins`, `engine-host` y `main`; no `domain`, `renderer` ni `shared`. `lib` no importa nada de la app.
- **`Result<T,E>` no es de `lib`** (hallazgo 9): queda en `shared` (001 T010), porque el `renderer` también lo ve y `renderer` no importa `lib`. Un módulo de `lib` expone errores con tipos propios y la capa que lo usa los traduce a `Result`. El UUID v7 se genera en `lib/uuid`; el value object del dominio solo valida el formato y la generación entra por el puerto `IdGenerator` (implementado en `infrastructure` con `lib/uuid`). La redacción de secretos es `lib/redaction`, usada por `infrastructure/logging`. El *pipeline* y el limitador se parten: lo genérico en `lib/pipeline` y `lib/rate-limit`; `application/pipeline` (007) los compone.
- **Dónde vive un Adapter** (hallazgo 30): donde corre la tecnología. La API de Tauri solo en el `renderer` (`tauri-bridge`) y en el shell Rust. `core` habla con el shell por la tubería enmarcada mediante un puerto `ShellChannel` implementado en `infrastructure`; `core` no importa Tauri.
- **Crates de Rust** (hallazgo 31): los crates propios de la app van en `src/backend/shell/app-crates/<crate>/`; `shell/crates/` queda solo para módulos genéricos y es lo único que controla 015 T033(d).

## Condición de revisión
Revisar este ADR si las reglas de dependencia dan falsos positivos sobre módulos legítimos, si `code-reviewer` detecta generalización especulativa recurrente, si aparece un módulo que los cuatro lenguajes necesitan con el mismo contrato (y convenga generarlo desde un esquema común) o si una enmienda posterior cambia el Art. II o el Art. XIII.
