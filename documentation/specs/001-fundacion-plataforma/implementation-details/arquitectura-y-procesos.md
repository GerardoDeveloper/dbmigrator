# Arquitectura de software, capas, patrones y modelo de procesos

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §4 (líneas 170–305).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 4. ARQUITECTURA DE SOFTWARE

### 3.4 Artefactos de distribución obligatorios
- Windows x64 y ARM64: instalador NSIS firmado, MSI opcional y portable; publicar hashes SHA-256 y archivo de actualización.
- Linux x64 y ARM64: AppImage como formato principal, `.deb` y `.rpm` cuando el target lo soporte; publicar hashes SHA-256.
- Builds en GitHub Actions sobre runners nativos de cada plataforma; no compilar módulos nativos de Windows desde WSL.
- Firmar instaladores y generar SBOM; bloquear release si fallan `npm audit --omit=dev`, verificación de firma, smoke test de instalación, arranque y desinstalación.
- Electron 44 requiere arquitecturas de 64 bits; Windows 7/8/8.1 quedan fuera de soporte. [web:38]

### 4.1 Estilo arquitectónico elegido
Se combina lo siguiente, en orden de importancia:

1. **Clean Architecture** (capas concéntricas con la *regla de dependencia*: el código solo puede depender hacia adentro).
2. **Arquitectura Hexagonal (Ports & Adapters)**: el dominio y los casos de uso definen *puertos* (interfaces); la infraestructura y los motores de BD los implementan como *adaptadores*.
3. **Microkernel / Plugins de dialecto**: cada motor de base de datos es un plugin autocontenido que se registra en un `DialectRegistry`. El núcleo nunca conoce motores concretos.
4. **Monolito modular**: un solo repositorio y un solo binario, pero con módulos con límites estrictos verificados en CI.
5. **DDD táctico liviano**: entidades, value objects, servicios de dominio y eventos de dominio para el lenguaje de la migración (Run, Table, Chunk, Batch, Checkpoint, Validation).
6. **Separación plano de control / plano de datos**:
   - Plano de control: UI + proceso main (planificación, confirmación, supervisión, trazas, reportes).
   - Plano de datos: proceso motor aislado (lectura, transformación, hash, escritura de datos).

Motivo: mantenibilidad a largo plazo, testabilidad sin BD reales en la mayoría del código, posibilidad de agregar motores sin modificar el núcleo (principio Open/Closed) y de reemplazar el plano de datos por un sidecar Go/Rust en el futuro.

### 4.2 Capas y regla de dependencia

```
                ┌────────────────────────────────────────────┐
                │  presentation  (renderer Angular, IPC, CLI)  │
                │   ┌────────────────────────────────────┐   │
                │   │  infrastructure / plugins          │   │
                │   │   ┌────────────────────────────┐   │   │
                │   │   │  application (use cases,   │   │   │
                │   │   │  ports)                    │   │   │
                │   │   │   ┌────────────────────┐   │   │   │
                │   │   │   │  domain (puro)     │   │   │   │
                │   │   │   └────────────────────┘   │   │   │
                │   │   └────────────────────────────┘   │   │
                │   └────────────────────────────────────┘   │
                └────────────────────────────────────────────┘
        Las flechas de dependencia apuntan SIEMPRE hacia el centro.
```

| Capa | Contiene | Puede importar | NO puede importar |
|---|---|---|---|
| `domain` | Entidades, value objects, servicios de dominio puros, eventos, errores de dominio, máquina de estados del Run, reglas de mapeo canónico | Nada externo (solo TS estándar) | Node APIs, drivers, Electron, React, Zod (la validación se hace en los bordes) |
| `application` | Casos de uso, **puertos** (interfaces), DTOs, políticas (retry, throttling, chunking) | `domain`, `shared` | Drivers, Electron, React, `fs`, `crypto` directamente |
| `infrastructure` | Adaptadores genéricos: trace store, secretos, sistema de archivos, crypto, logger, monitor de recursos, reloj | `application`, `domain`, `shared`, librerías Node | `plugins`, `renderer` |
| `plugins/<motor>` | Adaptadores específicos de cada motor implementando los puertos de dialecto | `application` (puertos), `domain`, `shared`, su driver | Otros plugins, `main`, `renderer` |
| `engine-host` | Proceso del plano de datos, pool de workers, protocolo con el supervisor | `domain`, `application`, infraestructura aprobada, `plugins`, `shared`, Node permitido y APIs mínimas verificadas de `utilityProcess` | `main`, `renderer`, `preload`, `BrowserWindow`, `ipcMain`, stores de Angular y servicios de UI |
| `main` | **Composition root** (inyección de dependencias), controladores IPC, ventanas, seguridad Electron, supervisor | Todo lo anterior | `renderer` |
| `renderer` | UI Angular por *features* | `shared` (contratos y tipos) | Cualquier otra capa |
| `shared` | Contratos IPC (Zod), tipo `Result`, utilidades puras sin efectos | Nada interno | Todo lo demás |

Verificación automática en CI con **dependency-cruiser** (o `eslint-plugin-boundaries`): cualquier import que viole la tabla rompe el build.

### 4.3 Principios SOLID aplicados (obligatorio, con ejemplos concretos)

- **S — Responsabilidad única**: cada clase tiene una sola razón de cambio. Ejemplo: en el plugin de PostgreSQL existen por separado `PgConnectionFactory`, `PgSchemaIntrospector`, `PgRowReader`, `PgCopyBulkWriter`, `PgDdlGenerator`, `PgTypeCodec`, `PgErrorClassifier`, `PgLoadProbe`. Prohibido un "PostgresConnector" monolítico con 40 métodos.
- **O — Abierto/Cerrado**: agregar un motor nuevo = crear `src/plugins/<motor>` y registrarlo en el registry. **No se modifica** ningún archivo de `domain`, `application`, `engine-host` ni `renderer`. Las diferencias de comportamiento se expresan con **capabilities** declarativas (Sección 7.1), no con `if (engine === ...)`.
- **L — Sustitución de Liskov**: todo plugin debe pasar la misma **suite de contract tests** (`tests/contract/`). Si un plugin no soporta algo, lo declara en sus capabilities; nunca lanza `NotImplemented` desde un método que dice soportar.
- **I — Segregación de interfaces**: los puertos son pequeños y específicos (`RowReader`, `BulkWriter`, `Upserter`, `ConstraintManager`, `SequenceManager`, `ServerSideHasher`, `LoadProbe`...). Un plugin implementa solo los que soporta; el núcleo consulta al registry si existe el puerto antes de usarlo.
- **D — Inversión de dependencias**: los casos de uso dependen de interfaces (`TraceStore`, `SecretVault`, `Clock`, `IdGenerator`, `RowReader`...). Las implementaciones concretas se inyectan en el composition root (`src/main/composition-root.ts` y `src/engine-host/composition-root.ts`).

### 4.4 Inyección de dependencias
- **DI manual por constructor** con funciones fábrica en el composition root. No usar contenedores con decoradores ni `reflect-metadata` (más magia, peor tipado, más difícil de depurar).
- Prohibidos los singletons globales mutables y los `import` de implementaciones concretas desde capas internas.
- En tests se inyectan *fakes* en memoria (`InMemoryTraceStore`, `FakeClock`, `FakeRowReader`).

### 4.5 Patrones de diseño a utilizar (y dónde)

| Patrón | Uso |
|---|---|
| **Abstract Factory** | `DialectPlugin` crea la familia completa de adaptadores de un motor |
| **Registry / Plugin** | `DialectRegistry` descubre y expone plugins por `EngineId` |
| **Strategy** | Estrategias de escritura (create, truncate, append, upsert, staging-swap), de chunking (PK, ctid, ROWID, _id), de consistencia, de validación |
| **Pipes and Filters** | Pipeline de datos: Reader → Decoder → Transformer → Hasher → Encoder → Writer |
| **State Machine** | Ciclo de vida del Run (Sección 4.7) con transiciones explícitas y validadas |
| **Chain of Responsibility / Specification** | Reglas de preflight y validaciones componibles (cada regla = una clase) |
| **Command** | Acciones de control del Run (Start, Pause, Resume, Cancel, Rollback) trazables |
| **Observer / Event Bus** | Eventos de dominio → TraceStore, UI, métricas (sin acoplar emisor y receptores) |
| **Unit of Work** | Transacción de destino por lote/chunk con su checkpoint |
| **Circuit Breaker + Retry Policy** | Conexiones a origen/destino |
| **Builder** | Construcción de SQL/DDL a partir de un AST mínimo por dialecto (nunca concatenación libre) |
| **Adapter** | Drivers nativos envueltos detrás de puertos |
| **Null Object** | Capacidades opcionales ausentes (`NoopLoadProbe`) para evitar `if` dispersos |
| **Result type** | Errores esperados devueltos como `Result<T, E>` en lugar de excepciones |
| **Read Model (CQRS liviano)** | Reportes y pantallas de historial leen vistas optimizadas del TraceStore; los casos de uso de escritura no dependen de ellos |

### 4.6 Modelo de procesos (aislamiento para que nada "crashee")

```
┌──────────── Proceso MAIN (plano de control) ───────────────────────┐
│ Composition root · IPC controllers · Supervisor · TraceStore writer │
│ SecretVault · Settings · ReportBuilder                              │
└───────────────▲─────────────────────────────┬──────────────────────┘
                │ MessagePort (mensajes Zod)  │ heartbeat cada 2 s
┌───────────────┴─────────────────────────────▼──────────────────────┐
│ Proceso ENGINE (Electron utilityProcess, plano de datos)            │
│ Orquestador del Run · Planificador de chunks · Load Governor        │
│  ├─ Worker thread 1: pipeline de chunk (tabla A, chunk 17)          │
│  ├─ Worker thread 2: pipeline de chunk (tabla B, chunk 3)           │
│  └─ Worker thread N ...                                             │
└────────────────────────────────────────────────────────────────────┘
┌──────────── Proceso RENDERER (sandbox, sin Node) ──────────────────┐
│ Angular UI — solo habla con main vía window.api                       │
└────────────────────────────────────────────────────────────────────┘
```

- El motor corre en **`utilityProcess`** de Electron (proceso Node separado), **no** dentro de main. Si un driver nativo provoca un segfault o un OOM, muere solo el proceso motor: main y la UI siguen vivos, el Supervisor lo detecta y aplica el plan de contingencia (Sección 15).
- Dentro del proceso motor, `worker_threads` ejecutan pipelines de chunks en paralelo (trabajo CPU: decodificación, transformación, hashing).
- El renderer puede recargarse ante un crash sin afectar la migración en curso.
- Comunicación por `MessagePort` con mensajes validados por Zod y versionados (`protocolVersion`).

### 4.7 Máquina de estados del Run (dominio)

```
draft → validated → confirmed → preflight → running ⇄ paused
                                    │          │  ↘
                                    │          │   throttled ⇄ running
                                    ▼          ▼
                                 failed ← cancelling → cancelled
                                    │
running → validating → completed | completed_with_warnings | failed
failed | cancelled → resuming → running        (reanudación desde checkpoint)
completed* | failed | cancelled → rolling_back → rolled_back | rollback_failed
```
- Las transiciones válidas se definen en una tabla en `domain/run/RunStateMachine.ts`. Una transición no permitida lanza `InvalidStateTransitionError` (bug, nunca error de usuario).
- **Cada transición se persiste** en `run_state_transition` (Sección 23) antes de ejecutar sus efectos (write-ahead intent).

### 4.8 Flujo de un Run
1. El renderer arma un `MigrationPlan` en el wizard.
2. Caso de uso `ValidatePlan` → `PreviewPlan` (DDL, estimaciones, chunks estimados, advertencias, impacto en producción).
3. El usuario confirma en Revisión. `ConfirmPlan` revalida en main, congela el plan como `plan_version` inmutable con su hash SHA-256 y registra las confirmaciones.
4. `StartRun` crea el `migration_run`, captura el entorno (host, versiones, operador) y pide al Supervisor que lance el proceso motor.
5. El motor ejecuta las fases (Sección 9.2), emite eventos de dominio → TraceStore y UI.
6. `ValidateRun` → `BuildReport` → la pantalla de Resultados muestra el reporte (Sección 24).
