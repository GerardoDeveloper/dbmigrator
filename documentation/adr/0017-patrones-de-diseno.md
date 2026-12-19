# ADR-0017: Patrones de diseño elegidos por el problema (enmiendas 1.7.0, 1.7.1 y 1.9.0)

> Para quién: quien necesite saber por qué la constitución exige elegir patrones de diseño por el problema y no por una lista fija, y cómo convive esa regla con la prohibición de singletons globales. Hace falta haber leído `.specify/memory/constitution.md` (Arts. II, XIII y XVIII) y `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`.

**Estado**: Aceptado (2026-12-14) · **Decisor**: el usuario pidió la regla.

## Contexto
El usuario pidió que la especificación obligue a los agentes a usar patrones de diseño (creacionales, estructurales y de comportamiento; sus ejemplos fueron Singleton, Factory, Repository y CQRS) y aclaró que el agente debe elegir **el más acorde a la solución e implementación**. No pidió una lista fija por componente.

Hay dos tensiones con reglas vigentes:
- **Art. II** prohíbe los singletons globales mutables. Singleton figura entre los ejemplos del usuario.
- **Art. XIII** dice que una capa, patrón o abstracción nueva necesita un problema concreto y un ADR. Con un ADR por patrón, la regla nueva sería impracticable.

La regla de enmienda (Gobernanza) exige ADR, actualización de la constitución con incremento de versión y revisión de los `plan.md` afectados.

## Opciones
1. **Lista fija de patrones por componente.** Descartada: el usuario pidió que el agente elija el más acorde, y una lista fija empuja al sobrediseño (patrones sin problema que los pida).
2. **Elección por problema, con guía orientativa y formas prohibidas.** Elegida. El agente escribe el problema en una oración, elige del catálogo el patrón más simple que lo resuelve, o ninguno, y lo nombra con su porqué.
3. **No regular.** Descartada: es el pedido del usuario.

## Decisión
Opción 2. Se agrega el **Art. XVIII** a la constitución (versión **1.7.0**, menor: agrega un principio sin cambiar los existentes) y el **FR-037** a la feature 015.

- Antes de diseñar un componente, el agente escribe en una oración el problema (qué varía y qué tiene que quedar estable) y elige del catálogo (creacionales, estructurales, de comportamiento, y los de arquitectura y datos: Repository, CQRS, Unit of Work, Pipeline) el patrón más acorde, o ninguno si alcanza con código simple (KISS y YAGNI, Art. XIII). La guía orienta: se puede elegir otro patrón si encaja mejor, con justificación.
- El patrón se nombra con su porqué en la documentación de la clase o del módulo y en la descripción del PR. `code-reviewer` verifica el encaje, que no haya patrón sin problema y que no haya formas prohibidas.
- **Formas prohibidas**: Singleton como estado global (`getInstance()`, instancia estática mutable, variable global de paquete en Go); Service Locator; Active Record o cualquier patrón que meta E/S en `domain`; Decorator o Proxy que reintente ante una falla ambigua (Art. VII); Factory con `switch`/`if` por motor; herencia profunda o Template Method cuando Strategy por composición resuelve lo mismo.
- **ADR**: los patrones del catálogo no lo requieren. Sí lo requieren los que agregan una capa, un almacén o un mecanismo de infraestructura: CQRS con modelo o base de lectura separada, Event Sourcing, bus de mensajes, Mediator global.
- **Por lenguaje**: en Go y Rust, forma idiomática (interfaces chicas, funciones como estrategia, opciones funcionales, traits); en Java y TypeScript, clases e interfaces; en Angular, servicios inyectables.

### Cómo convive Singleton con el Art. II
La prohibición de singletons globales mutables **se mantiene**. Lo que está permitido es una **instancia única** (escritor único de `trace.db`, App DB, pool de workers): se crea una vez en el composition root y se inyecta por constructor. La diferencia es quién controla la instancia: el composition root, no la propia clase. `providedIn: 'root'` de Angular también está permitido: es una instancia única por inyector, no estado global.

## Consecuencias
- La constitución queda en **1.7.0**. `spec.md` y `plan.md` de la 015 y `documentation/handoff.md` deben citar esa versión.
- **Art. XIII** deja de exigir ADR para cada patrón del catálogo. Lo sigue exigiendo para los que agregan una capa, un almacén o un mecanismo de infraestructura, y para una abstracción que no sea un patrón del catálogo.
- **Art. II** queda sin cambios.
- La 015 suma **FR-037** (elegir el patrón por el problema, nombrarlo con su porqué y evitar las formas prohibidas) y **SC-010** (ningún singleton global mutable pasa `verify`; todo patrón queda nombrado con su porqué).
- Tarea **T029**: regla de lint o `check:forbidden` contra singletons globales: `getInstance` e instancia estática en TypeScript y Java, `gochecknoglobals` en golangci-lint, `static mut` y `lazy_static` mutable en Rust.
- `code-review-checklist.md` incorpora un punto de patrones (encaje, sin patrón sin problema, sin formas prohibidas).
- Los `plan.md` verificados contra 1.6.2 re-verifican el Art. XVIII en su próximo `/speckit-plan`.
- La guía de uso está en `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`.

## Condición de revisión
Revisar este ADR si `code-reviewer` o `test-breaker` detectan sobrediseño recurrente por patrones sin problema, si las reglas de T029 dan falsos positivos sobre instancias únicas del composition root, o si una enmienda posterior cambia el Art. II o el Art. XIII.

## Addendum 1.7.1 (2026-12-18)

**Contexto**: Gerardo pidió que los agentes, al desarrollar, usen el patrón Strategy cuando sea necesario y pertinente, además de los otros patrones ya definidos.

**Decisión**: el Art. XVIII nombra explícitamente a Strategy como el patrón a usar cuando un algoritmo o una política tiene dos o más variantes intercambiables que se eligen por configuración, *capabilities* o en ejecución. Se implementa por composición: interfaz común, una implementación por variante y selección en el composition root o por registro/*capabilities*, en lugar de `if`/`switch` acumulados o de herencia/Template Method. No se usa con una sola variante sin otra prevista (KISS/YAGNI). Las variantes cumplen el mismo contrato y comparten una suite de pruebas de contrato (Liskov, Art. II). La guía está en la sección 1.1 de `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`.

**Por qué es parche (1.7.1)**: precisa el Art. XVIII sin cambiar obligaciones de otros artículos, y Strategy ya estaba en el catálogo. No agrega capa, almacén ni infraestructura, así que no requiere ADR propio.

## Addendum 1.9.0 (2026-12-19)

**Contexto**: Gerardo pidió dos cosas. Primero, que los agentes desarrollen las interfaces con **Atomic Design**, para que cada componente sea genérico, agnóstico y reutilizable. Segundo, que se sumen **Repository** y **Adapter** «cuando sea posible y necesario», igual que se hizo con Strategy en la 1.7.1. Repository y Adapter ya estaban en el catálogo; Atomic Design no tenía regla y la UI quedaba sin estructura obligatoria.

**Opciones consideradas**
1. **Carpeta `shared-ui/` con reglas de `depcruise` y de lint.** Elegida: es lo más simple, no suma paquete ni herramienta, y las reglas hacen verificable la separación.
2. **Librería de UI en un paquete aparte** (por ejemplo, un workspace publicable). Descartada: suma configuración, versionado y build para un solo consumidor; alcanza con una carpeta y reglas de `depcruise` (KISS, Art. XIII).
3. **Storybook obligatorio** como catálogo y prueba de componentes. Descartada: las pruebas aisladas por componente cubren el objetivo sin sumar una dependencia (Art. XIII). Queda como idea en `documentation/IDEAS.md` si más adelante hace falta un catálogo visual.

**Decisión**: opción 1. El Art. XVIII suma tres viñetas *(aclaración 1.9.0)*:
- **Atomic Design en la UI**: componentes reutilizables en `src/frontend/shared-ui/{atoms,molecules,organisms,templates}/`; páginas en `src/frontend/features/<feature>/pages/`, únicas que conocen el dominio. Los componentes de `shared-ui/` son agnósticos (`input()`/`model()`, `output()`, `ng-content`; sin stores, Facades, servicios de dominio ni `tauri-bridge`), componen solo niveles inferiores, son `OnPush` y tienen su prueba aislada. Se verifica con `depcruise`, angular-eslint y un control de pruebas por componente (015 FR-041, SC-011, T032).
- **Repository cuando es pertinente**: el acceso a datos persistentes propios de la app pasa por un puerto en `application/ports`, implementado en `infrastructure`, con lecturas por iterador o página; no un Repository genérico que reexpone el cliente SQL, y los lectores y escritores de las bases migradas no son Repository.
- **Adapter cuando es posible y necesario**: toda tecnología externa entra por un Adapter que implementa un puerto propio; no se envuelve lo que ya coincide con el puerto.
La guía está en las secciones 1.2, 1.3 y 1.4 de `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`.

**Por qué es menor (1.9.0)**: a diferencia de la 1.7.1, agrega una obligación nueva de estructura para la UI (carpetas, reglas de dependencia y una prueba por componente), que antes no existía. No cambia ni elimina ningún principio. No agrega capa, almacén ni infraestructura de ejecución, así que no requiere ADR propio más allá de este addendum.

**Consecuencias**
- La constitución queda en **1.9.0**; `spec.md` y `plan.md` de la 015 y de la 010 citan esa versión.
- La 015 suma **FR-041**, **SC-011** y la tarea **T032** (reglas de `depcruise`, regla `prefer-on-push-component-change-detection` y control de pruebas por componente). La 010 suma **FR-011** y la tarea **T016**.
- `code-review-checklist.md` incorpora los puntos de Atomic Design y de Repository y Adapter.
- Los `plan.md` verificados contra una versión anterior re-verifican el Art. XVIII en su próximo `/speckit-plan`.
- Costo: más archivos y una prueba por componente; se acepta a cambio de reutilización y de una separación comprobable.

**Condición de revisión**: revisar si las reglas de `depcruise` dan falsos positivos sobre componentes legítimos, si la cantidad de niveles resulta excesiva para el tamaño de la UI, o si hace falta un catálogo visual (Storybook).

## Niveles
Son los cinco niveles de Atomic Design: átomos, moléculas, organismos y templates viven en `src/frontend/shared-ui/`; las páginas, el quinto nivel, viven en `src/frontend/features/<feature>/pages/` porque son las únicas que conocen el dominio.
