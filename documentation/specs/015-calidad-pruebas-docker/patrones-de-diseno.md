# Guía de patrones de diseño

> Para quién: cualquier persona o agente que diseñe un componente de DBMigrator, de junior a senior. Si recién empezás, leé las secciones 1 y 3. Si ya conocés los patrones, andá directo a las tablas de la sección 2. Regla de origen: Art. XVIII de la constitución (enmiendas 1.7.0, 1.7.1 y 1.9.0) y FR-037 y FR-041 de la feature 015; la decisión está en `documentation/adr/0017-patrones-de-diseno.md`. La sección 1.5 remite al Art. II (aclaración 1.10.0), FR-042 y ADR-0023.

## Qué es esta guía y qué no es

Un patrón de diseño es una solución conocida a un problema que se repite. Sirve para no reinventar y para que otra persona entienda tu código más rápido.

Esta guía **orienta, no impone**. No hay una lista de patrones obligatorios por componente. El agente elige el patrón que mejor resuelve el problema concreto, o ninguno si el código simple alcanza. KISS y YAGNI (Art. XIII) mandan: un patrón sin problema es sobrediseño y se rechaza en la revisión.

Los ejemplos de «dónde suele encajar» son orientaciones, no asignaciones. Si otro patrón encaja mejor, usalo y justificalo.

## 1. Cómo elegir

```mermaid
flowchart LR
    A["1. Escribí el problema<br/>en una oración"] --> B["2. Buscá en las tablas<br/>de la sección 2"]
    B --> C{"¿Alcanza con<br/>código simple?"}
    C -->|Sí| D["Sin patrón"]
    C -->|No| E["3. Elegí el más simple<br/>que lo resuelve"]
    E --> F["4. Nombralo con su porqué<br/>en el doc y en el PR"]
    D --> G["Seguí con el código"]
    F --> G
```

1. **Escribí el problema en una oración**: qué varía y qué tiene que quedar estable. Si no podés decirlo en una oración, todavía no entendiste el problema.
2. **Buscá en las tablas** de la sección 2 los patrones que resuelven ese problema.
3. **Elegí el más simple que lo resuelve, o ninguno.** Si una función o una interfaz chica alcanza, no agregues más.
4. **Nombralo con su porqué**: en la documentación de la clase o del módulo («Patrón: Strategy, porque…») y en la descripción del PR.

### Ejemplo paso a paso

Tarea: cargar datos al destino con distintas estrategias (`staging_swap`, carga directa).

1. Problema: *varía cómo se carga una tabla; tiene que quedar estable el orquestador de la corrida.*
2. La tabla de comportamiento propone **Strategy**.
3. Hay más de una forma de cargar y se elige por *capabilities* del destino. Una sola interfaz `LoadStrategy` con una implementación por forma lo resuelve. No hace falta Factory ni Builder.
4. Documentación de la interfaz: «Patrón: Strategy, porque la forma de carga varía y el orquestador no puede conocer cada una».

Contraejemplo: un componente que formatea un solo mensaje de error. No varía nada. Una función alcanza; ningún patrón.

## 1.1 Strategy: cuándo es pertinente

Desde la enmienda 1.7.1, Strategy es el patrón a usar cuando un algoritmo o una política tiene **dos o más variantes intercambiables** que se eligen por configuración, *capabilities* o en ejecución. Se implementa por **composición**, no por `if`/`switch` acumulados ni por herencia o Template Method.

**Señales de que hace falta**
- Las variantes crecen o se espera que crezcan.
- Hay `if`/`switch` sobre un tipo, un modo o una opción para elegir el algoritmo.
- La misma función recibe un *flag* que cambia el algoritmo.
- Las variantes se prueban por separado.

**Señales de que no**
- Hay una sola variante y no se prevé otra (KISS/YAGNI, Art. XIII).
- La diferencia es un dato y no un comportamiento: un parámetro alcanza.

**Cómo implementarla en DBMigrator**
- La interfaz vive en `application/ports` o en el módulo dueño del algoritmo.
- Las implementaciones se inyectan por constructor; la selección ocurre en el composition root, por *capabilities* o por un registro. Nunca por un `if` de motor (Art. II).
- Todas las variantes cumplen el mismo contrato y pasan una **suite de contract tests compartida** (Liskov, Art. II).

**Por lenguaje**
- TypeScript: clases u objetos que implementan la interfaz.
- Go: interfaz chica o tipo función.
- Java: interfaz.
- Rust: trait.

**Dónde suele encajar** (orientativo, no es una asignación): estrategia de carga (`staging_swap` y otras), modos de consistencia, conversión de tipos, política del Load Governor, verificación de integridad por chunk y formato de reporte.

```ts
/** Patrón: Strategy, porque la forma de carga varía y el orquestador no debe conocerlas. */
interface LoadStrategy {
  readonly id: string;
  supports(caps: TargetCapabilities): boolean;
  load(table: TableRef, chunks: AsyncIterable<Chunk>, signal: AbortSignal): Promise<Result<void, LoadError>>;
}

/** Elige por capabilities, nunca por motor; el registro llega inyectado. */
function selectLoadStrategy(all: readonly LoadStrategy[], caps: TargetCapabilities): LoadStrategy | undefined {
  return all.find((s) => s.supports(caps));
}
```

## 1.2 Atomic Design en la UI

Desde la aclaración 1.9.0, la UI Angular se arma con **Atomic Design** (FR-041): componentes chicos, agnósticos y reutilizables, organizados por nivel de composición.

```mermaid
flowchart BT
    A["atoms/<br/>botón, ícono, campo"] --> M["molecules/<br/>campo con etiqueta y error"]
    M --> O["organisms/<br/>tabla, formulario, diálogo"]
    O --> T["templates/<br/>esqueleto de pantalla"]
    T --> P["features/&lt;feature&gt;/pages/<br/>página: conoce el dominio"]
    S["Store NgRx Signals + Facade"] --> P
```

**Reglas**
- Los componentes reutilizables viven en `src/frontend/shared-ui/{atoms,molecules,organisms,templates}/`. Las **páginas** viven en `src/frontend/features/<feature>/pages/` y son las únicas que conocen el dominio: conectan el store y la Facade con los componentes de abajo.
- Átomos, moléculas, organismos y templates reciben datos solo por `input()`/`model()`, avisan solo por `output()` y componen con `ng-content`. No inyectan stores, Facades, servicios de dominio ni `tauri-bridge`.
- Cada nivel compone solo niveles inferiores. Todos usan `ChangeDetectionStrategy.OnPush`. Solo tokens, y textos ya traducidos o claves de i18n.
- Cada componente tiene su prueba aislada: render, entradas, salidas, estados vacío/carga/error cuando apliquen, teclado y `axe-core`.

**Señales de que hace falta**: un elemento visual se repite en dos pantallas; un componente mezcla presentación con acceso al store.

**Señales de que no**: un fragmento de plantilla que se usa una sola vez y conoce el dominio. Va en su feature, no en `shared-ui/`.

**Cómo en DBMigrator**: `depcruise` prohíbe que `shared-ui/**` importe `features/**`, `@ngrx/signals`, Facades o `tauri-bridge.ts`, y que un nivel importe uno superior. Una regla propia de ESLint (NC-015.12) exige `OnPush`. Un control de `make verify` pide un archivo de prueba por componente (T032, SC-011).

```ts
/** Patrón: Atomic Design (átomo), porque el botón se repite y no debe conocer el dominio. */
@Component({
  selector: 'dbm-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<button [disabled]="disabled()" (click)="pressed.emit()"><ng-content /></button>`,
})
export class ButtonComponent {
  readonly disabled = input(false);
  readonly pressed = output<void>();
}

/** La página es la única que conoce el dominio: conecta el store con el átomo. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<dbm-button [disabled]="store.running()" (pressed)="facade.start()">{{ 'run.start' | t }}</dbm-button>`,
})
export class RunPageComponent { readonly store = inject(RunStore); readonly facade = inject(RunFacade); }
```

## 1.3 Repository: cuándo es pertinente

Repository aísla el acceso a datos propios de la app detrás de una interfaz de colección.

**Señales de que hace falta**
- La lógica de `application` necesita guardar o leer datos de la App DB, el TraceStore, plantillas o configuración guardada.
- Hay SQL de persistencia mezclado con reglas de negocio.
- Querés probar el caso de uso con un repositorio en memoria.

**Señales de que no**
- El «repositorio» solo reexpone el cliente SQL sin ocultar nada.
- Es un lector o escritor de las bases que se migran: eso es el plugin del motor, no un Repository.

**Cómo en DBMigrator**: el puerto vive en `application/ports`, la implementación con better-sqlite3 en `infrastructure`. Las lecturas devuelven iteradores o páginas, nunca listas completas (Art. IV).

```ts
/** Patrón: Repository, porque la corrida se guarda en SQLite y `application` no debe conocerlo. */
interface RunRepository {
  save(run: Run): Promise<Result<void, StorageError>>;
  findById(id: RunId): Promise<Result<Run | undefined, StorageError>>;
  /** Página, nunca la lista completa (Art. IV). */
  listPage(cursor: Cursor | undefined, limit: number): Promise<Result<Page<RunSummary>, StorageError>>;
  /** Iterador para recorrer sin cargar todo en memoria. */
  iterateEvents(id: RunId, signal: AbortSignal): AsyncIterable<RunEvent>;
}
```

## 1.4 Adapter: cuándo es posible y necesario

Adapter hace que una tecnología externa cumpla un puerto propio, para que el núcleo no dependa de ella (Art. II).

**Señales de que hace falta**
- Entra una tecnología externa: driver, sidecar, API de Tauri, almacén de claves del SO, sistema de archivos, reloj o librería de terceros.
- Querés cambiar o simular esa tecnología sin tocar `application`.

**Señales de que no**
- La interfaz de lo externo ya coincide con el puerto: no envuelvas por envolver.
- Es código de `domain` puro, que no usa tecnología externa.

**Cómo en DBMigrator**: el puerto vive en `application/ports`, el Adapter en `infrastructure` (o en `src/backend/plugins` para un motor), inyectado en el composition root. El Adapter vive donde corre la tecnología (1.10.1): la API de Tauri solo la tocan el `renderer` (`tauri-bridge`) y el shell Rust; `core` habla con el shell por la tubería enmarcada a través del puerto `ShellChannel`. Sin reintentos escondidos en el Adapter ante una falla ambigua (Art. VII).

```ts
/** Patrón: Adapter, porque el almacén de claves del SO vive en el shell Rust y `core` no debe conocer la tubería ni a Tauri. */
class KeystoreAdapter implements KeystorePort {
  constructor(private readonly shell: ShellChannel) {}

  /** Solo informa el estado: la clave maestra nunca viaja al WebView (NC-012.9, ADR-0010). */
  async status(): Promise<Result<KeystoreStatus, KeystoreError>> {
    const raw = await this.shell.request<KeystoreStatus>('keystore_status');
    return raw.ok ? ok(raw.value) : err(new KeystoreError(raw.error));
  }
}
```

## 1.5 Módulos genéricos del backend

Desde la aclaración 1.10.0 del Art. II (FR-042, ADR-0023), lo que puede escribirse sin conocer el dominio de la migración va a la librería `lib` de su lenguaje, como módulo genérico y agnóstico. No es un patrón del catálogo: es una regla de estructura. Se combina con Strategy y Adapter, y manda KISS: **genérico no es especulativo**, no agregues opciones para casos que ninguna spec pide.

```ts
// src/backend/lib/rate-limit/token-bucket.ts
/** Limitador por token bucket. No sabe de motores ni de corridas: el reloj llega inyectado. */
export function createTokenBucket(opts: { capacity: number; refillPerSecond: number; clock: () => number }) {
  let tokens = opts.capacity;
  let last = opts.clock();
  return {
    /** Devuelve true si había un token y lo consumió; nunca espera ni reintenta. */
    tryTake(): boolean {
      const now = opts.clock();
      tokens = Math.min(opts.capacity, tokens + ((now - last) / 1000) * opts.refillPerSecond);
      last = now;
      if (tokens < 1) return false;
      tokens -= 1;
      return true;
    },
  };
}
```

El Load Governor (en `application`) usa este módulo y decide qué límite aplicar; el módulo no conoce al Governor.

| Lenguaje | Dónde | Forma idiomática |
|---|---|---|
| TypeScript | `src/backend/lib/<módulo>/` | Funciones y clases con interfaces e inyección por parámetros |
| Go | `src/backend/drivers/go/internal/lib/<módulo>/` | Interfaces chicas y opciones funcionales; `context.Context` en lo cancelable |
| Java | `src/backend/drivers/jvm/lib/<módulo>/` | Subproyecto Gradle con `module-info.java` que exporta solo su API |
| Rust | `src/backend/shell/crates/<módulo>/` | Crate del *workspace* con *traits*; sin depender de `tauri` ni de crates de la app (los crates propios de la app van en `shell/app-crates/<crate>/`) |

## 2. Catálogo

Las cuatro tablas siguen las mismas columnas. La columna «Dónde suele encajar» es un ejemplo, no una obligación.

### 2.1 Creacionales

| Patrón | Problema que resuelve | Dónde suele encajar en DBMigrator | Cuándo NO usarlo |
|---|---|---|---|
| Factory Method / Abstract Factory | Crear familias de objetos sin que el cliente conozca la clase concreta | Cada plugin de motor crea su lector, escritor, mapeador de tipos e introspector. El registro de plugins elige la fábrica por id de motor, sin `switch` | Cuando hay un solo producto, o cuando la fábrica terminaría con un `if`/`switch` por motor (prohibido, Art. II) |
| Builder | Armar un objeto complejo por pasos, con validación al final | SQL/DDL con `quoteIdent` sobre la lista blanca; plan de migración; mensajes del protocolo enmarcado; reporte PDF. En Go, opciones funcionales | Objetos con pocos campos: alcanza un constructor o un objeto literal |
| Singleton (solo como instancia única del composition root) | Garantizar una sola instancia de un recurso compartido | Escritor único de `trace.db` en main, App DB, pool de workers. Se crea **una vez** en el composition root y se **inyecta por constructor** | Siempre que implique estado global (`getInstance()`, instancia estática mutable, variable global de paquete): está prohibido, ver sección 3 |
| Object Pool | Reutilizar objetos caros de crear, con un tope | Pool de `worker_threads` y de conexiones, acotado por el presupuesto de memoria (Art. IV) | Objetos baratos de crear, o un pool sin tope |
| Prototype | Crear objetos copiando uno existente | Rara vez: copiar un perfil de opciones como «Seguro para producción» para derivar otro | Cuando alcanza con construir de cero o con un spread de objeto |

### 2.2 Estructurales

| Patrón | Problema que resuelve | Dónde suele encajar en DBMigrator | Cuándo NO usarlo |
|---|---|---|---|
| Adapter | Hacer que una interfaz existente cumpla la que espera el cliente | Base de la arquitectura hexagonal: cada adaptador implementa un puerto de `application/ports`. Los sidecars Go/Java van detrás de un puerto | Cuando la interfaz ya coincide; no envuelvas por envolver |
| Facade | Dar una interfaz simple a un subsistema complejo | Servicios de aplicación que `core` expone por IPC a la UI; cliente de un sidecar | Si la fachada solo reenvía llamadas sin simplificar nada |
| Proxy | Controlar el acceso a otro objeto con su misma interfaz | Sesión de solo lectura del origen que lanza `SourceWriteForbiddenError`; stub del sidecar remoto | Si el proxy reintenta ante una falla ambigua (Art. VII) |
| Decorator | Sumar comportamiento a un objeto sin tocarlo | Traza `intent → done`, métricas o Load Governor alrededor de un escritor | **Nunca** para reintentos. Tampoco si apilás tantos decoradores que no se entiende el orden |
| Composite | Tratar igual a un objeto y a un grupo de objetos | Árbol plan → tablas → chunks; esquema introspectado | Estructuras planas: una lista alcanza |
| Bridge | Separar una abstracción de su implementación para que varíen aparte | Rara vez: formato de reporte separado del contenido | Cuando solo hay una variante de cada lado |

### 2.3 De comportamiento

| Patrón | Problema que resuelve | Dónde suele encajar en DBMigrator | Cuándo NO usarlo |
|---|---|---|---|
| Strategy | Intercambiar algoritmos detrás de una interfaz | Estrategias de carga como `staging_swap`; modos de consistencia `per_chunk`/`global_snapshot`; conversiones de tipos. Se eligen por *capabilities*, nunca por `if` de motor | Si hay una sola variante y no se espera otra |
| State | Cambiar el comportamiento según el estado | Ciclo de vida de una corrida, incluidos `commit_uncertain`, `recovery_required`, `manual_intervention_required` | Dos estados simples: un booleano o un enum alcanza |
| Command | Convertir una acción en un objeto con datos propios | Acciones con efecto que registran la intención antes de ejecutarse, con `idempotencyKey`; comandos de CQRS | Acciones sin efecto ni trazabilidad: una función alcanza |
| Chain of Responsibility | Pasar una solicitud por una cadena de manejadores | Validaciones previas del plan; autorización operativa (`OperationAuthorizer`) | Cuando el orden no importa y alcanza con una lista de reglas |
| Observer | Notificar cambios a quienes se suscriben | Eventos de progreso core → UI, NgRx Signals, con *backpressure* | Sin *backpressure* ni tope de suscriptores; o si un llamado directo alcanza |
| Iterator | Recorrer una colección sin exponer su estructura | Lectura por chunks con iteradores asíncronos: memoria O(1) (Art. IV) | Nunca lo reemplaces por una lista completa en memoria |
| Memento | Guardar y restaurar el estado de un objeto | Checkpoint y reanudación de una corrida desde el TraceStore | Si el estado a guardar es enorme: guardá solo lo necesario para reanudar |
| Visitor | Agregar operaciones a una estructura sin tocar sus nodos | Rara vez: recorrer el árbol de tipos para el mapeo | Estructuras que cambian seguido: cada nodo nuevo obliga a tocar todos los visitantes |
| Template Method | Fijar el esqueleto de un algoritmo en una clase base | Evitarlo: preferí Strategy por composición | Casi siempre: genera herencia profunda (sección 3) |
| Mediator | Centralizar la comunicación entre objetos | Solo con ADR (sección 4) | Como bus global: se vuelve un nudo difícil de seguir |

### 2.4 Arquitectura y datos

| Patrón | Problema que resuelve | Dónde suele encajar en DBMigrator | Cuándo NO usarlo |
|---|---|---|---|
| Repository | Aislar el acceso a datos detrás de una interfaz de colección | Puertos de persistencia en `application/ports` para App DB y TraceStore, implementados con better-sqlite3 en `infrastructure`. Las lecturas devuelven iteradores o páginas, nunca listas completas (Art. IV) | Si el «repositorio» solo reexpone el cliente SQL sin ocultar nada |
| CQRS | Separar lo que cambia estado de lo que solo consulta | En los casos de uso de `application`: comandos (cambian estado, registran intención) y consultas (sin efectos). Los reportes ya leen solo del TraceStore | Una base de lectura separada o Event Sourcing es sobrediseño para una app de escritorio y exige ADR |
| Unit of Work | Agrupar cambios en una sola transacción | Transacción por chunk en el destino; escrituras de la App DB | Cuando una sola escritura no necesita transacción |
| Pipeline / Pipes and Filters | Encadenar etapas que procesan un flujo | Leer → convertir → escribir con *backpressure* de punta a punta | Si las etapas necesitan ver todo el conjunto a la vez (rompería la memoria O(1)) |
| Ports and Adapters | Aislar el núcleo de la tecnología externa | Es la arquitectura del proyecto (Art. II), no una opción | No aplica «no usarlo»: es obligatorio |

## 3. Formas prohibidas

| Forma prohibida | Por qué | Artículo | Qué hacer en su lugar |
|---|---|---|---|
| Singleton como estado global: `getInstance()`, instancia estática mutable, variable global de paquete en Go | Oculta dependencias, rompe las pruebas y hace que el orden de arranque importe | II, XIII | Crear la instancia una vez en el composition root e inyectarla por constructor |
| Service Locator | Las dependencias dejan de verse en el constructor | II | Inyección por constructor |
| Active Record o cualquier patrón que meta E/S en `domain` | `domain` es puro: sin Node, drivers ni Tauri | II | Repository en `application/ports`, implementado en `infrastructure` |
| Decorator o Proxy que reintente ante una falla ambigua | Una falla ambigua jamás se resuelve con reintento automático | VII | Clasificar como `commit_uncertain` o `recovery_required` |
| Factory con `switch`/`if` por motor | Cada motor nuevo obligaría a tocar código genérico | II | Registro de plugins que elige la fábrica por id |
| Herencia profunda o Template Method cuando Strategy por composición resuelve lo mismo | Acopla subclases al esqueleto y cuesta seguir el flujo | XIII | Strategy por composición |
| Patrón sin problema que lo justifique | Complejidad sin beneficio | XIII | Código simple (KISS/YAGNI) |

`providedIn: 'root'` en Angular es una instancia única por inyector. Está **permitido**: la crea y la inyecta el framework, no es estado global.

## 4. Cuándo hace falta un ADR

Los patrones del catálogo **no** requieren ADR: alcanza con nombrarlos con su porqué (sección 1).

Sí requieren ADR los que agregan una capa, un almacén o un mecanismo de infraestructura:

- CQRS con modelo o base de lectura separada.
- Event Sourcing.
- Bus de mensajes.
- Mediator global.

Dónde se registra: `documentation/adr/` y una fila en `documentation/DECISIONS.md`, antes de escribir el código.

## 5. Por lenguaje

- **TypeScript y Angular**: clases e interfaces, dependencias por constructor. En Angular, servicios inyectables (`providedIn: 'root'` es una instancia única por inyector, permitida).
- **Go**: forma idiomática. Interfaces chicas definidas del lado de quien las usa, funciones como estrategia, opciones funcionales en lugar de un Builder con clases. Sin variables globales de paquete (`gochecknoglobals`).
- **Java**: clases e interfaces; composición antes que herencia. Sin `getInstance()` ni campos estáticos mutables.
- **Rust**: traits y tipos que codifican el estado (State); builders con tipos propios solo si el constructor se vuelve largo. Sin `static mut` ni `lazy_static` mutable.

## 6. Qué revisa `code-reviewer`

El agente `code-reviewer` (punto agregado a `code-review-checklist.md`) verifica:

1. **Encaje**: el patrón nombrado resuelve el problema que el PR dice resolver.
2. **Sin patrón sin problema**: ninguna abstracción nueva que no tenga un problema concreto detrás.
3. **Nombrado con su porqué**: aparece en la documentación de la clase o módulo y en la descripción del PR.
4. **Sin formas prohibidas** (sección 3).
5. **ADR cuando corresponde** (sección 4).

Un patrón mal elegido es motivo de corrección; uno que agrega complejidad sin problema puede ser veredicto «rehacer» (FR-034).

Verificación automática (FR-037, SC-010, tarea T029): `check:forbidden` y las reglas de lint detectan singletons globales (`getInstance`/instancia estática en TypeScript y Java, `gochecknoglobals` en golangci-lint, `static mut` y `lazy_static` mutable en Rust). Lo que no se puede automatizar lo revisa el agente.
