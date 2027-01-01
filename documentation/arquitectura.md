# Arquitectura de DBMigrator

**Para quién**: desarrolladores que entran al proyecto y necesitan ubicar cada proceso, capa y módulo antes de tocar código.
**Qué supone**: conocer Git, TypeScript y la idea de proceso hijo (sidecar). No hace falta haber leído las specs.
**Para qué**: dar la vista de conjunto que explica por qué el sistema está partido en procesos y capas, y dónde vive cada responsabilidad. El contrato de cada capa está en `CLAUDE.md` y en la constitución (`.specify/memory/constitution.md`).

> **Cómo leer los diagramas.** Línea llena: existe código en el repositorio. Línea punteada: es **diseño**, todavía sin código. El shell Tauri está escrito, pero **todavía no está en esta rama** (pendiente: 012 T001 y la parte Rust de T003), así que se dibuja punteado.

## Contexto del sistema (C4, nivel 1)

```mermaid
flowchart TB
  operador(["Persona que opera la migración"])
  app["DBMigrator<br/>app de escritorio"]
  origen[("Base de origen<br/>solo lectura")]
  destino[("Base de destino")]
  so["Almacén de claves del SO"]
  updates["Servidor de actualizaciones<br/>S3 y CloudFront"]

  operador --> app
  app -.-> origen
  app -.-> destino
  app -.-> so
  app -.-> updates

  classDef diseno stroke-dasharray: 5 5
  class origen,destino,so,updates diseno
```

Hoy la app **no se conecta a ninguna base**.

## Contenedores (C4, nivel 2)

Cada caja es un proceso o un almacén.

```mermaid
flowchart TB
  ui["UI<br/>Angular"]
  shell["Shell<br/>Rust, Tauri 2"]
  core["core<br/>Node 24"]
  engine["engine<br/>Node 24"]
  godrv["Driver Go"]
  jvmdrv["Driver Java"]
  appdb[("App DB<br/>SQLite")]
  trace[("TraceStore")]
  logs[("Archivos de log")]

  ui -. "comandos Tauri" .-> shell
  shell -. "stdin y stdout, tramas" .-> core
  core -- "stdin y stdout, tramas" --> engine
  engine -. "Protobuf enmarcado" .-> godrv
  engine -. "Protobuf enmarcado" .-> jvmdrv
  core --> appdb
  core -.-> trace
  core --> logs
  engine --> logs

  classDef diseno stroke-dasharray: 5 5
  class shell,godrv,jvmdrv,trace diseno
```

| Proceso | Hoy |
|---|---|
| UI | Tema, i18n, layout, atajos y componentes compartidos. Todavía no habla con `core`. |
| Shell | Pendiente en esta rama. |
| `core` | Arranca, abre la App DB, atiende `app:getInfo` y `log:write`, lanza y cierra `engine`. |
| `engine` | Late, vigila a su padre y atiende `Shutdown`. Ignora los comandos de un Run. |
| Drivers | Diseño (011 y 014). |

Por qué está partido así: el WebView no tiene Node, los secretos viven solo en `core` y un `engine` colgado se puede matar sin perder la App DB.

## Componentes (C4, nivel 3)

### Capas de `src/backend/`

```mermaid
flowchart TB
  main["main y engine-host"]
  infra["infrastructure"]
  plugins["plugins"]
  app["application"]
  domain["domain"]
  shared["shared"]
  lib["lib"]

  main --> app
  main --> infra
  main --> plugins
  infra --> app
  plugins --> app
  app --> domain
  app --> shared
  app --> lib
  infra --> lib
  plugins --> lib
  main --> lib

  classDef diseno stroke-dasharray: 5 5
  class plugins diseno
```

El diagrama muestra las reglas principales. Además: `domain` no importa nada, `lib` no importa nada de la app, `infrastructure` y `plugins` no se importan entre sí y el renderer solo importa `shared`. Las controla `depcruise`.

### `core`

```mermaid
flowchart LR
  index["index.ts"] --> root["composition-root.ts"]
  root --> startup["lifecycle/startup.ts<br/>y storage.ts"]
  root --> loop["core.ts<br/>runCore"]
  root --> channels["channels.ts"]
  startup --> router["ipc/router.ts"]
  startup --> appdb["infrastructure/app-db"]
  startup --> logging["infrastructure/logging"]
  startup --> vault["LockedSecretVault"]
  router --> ctrl["controllers<br/>app-info y log-write"]
  loop --> router
  loop --> shellp["shell-protocol.ts"]
  channels --> framed["FramedJsonChannel"]
  channels --> launcher["ChildProcessLauncher"]
  framed --> framing["lib/framing"]
```

Hay código que **ya existe y `core` todavía no usa**: la autorización (`application/policies/`) y los Repository de borradores y configuración (`infrastructure/app-db/`).

### `engine`

```mermaid
flowchart LR
  emain["main.ts"] --> eroot["composition-root.ts"]
  eroot --> args["engine-args.ts"]
  eroot --> watchdog["ParentWatchdog<br/>y su worker"]
  eroot --> eloop["engine.ts<br/>runEngine"]
  eroot --> elog["infrastructure/logging"]
  eloop --> beat["heartbeat.ts"]
  eloop --> proto["protocol.ts"]
  eloop --> echan["FramedJsonChannel"]
  pool["worker-pool"]
  pipeline["Pipeline de migración"]
  plug["Plugins y drivers"]
  eloop -.-> pipeline
  pipeline -.-> pool
  pipeline -.-> plug

  classDef diseno stroke-dasharray: 5 5
  class pool,pipeline,plug diseno
```

## Arranque y cierre de `core`

```mermaid
sequenceDiagram
  participant S as Shell (pendiente)
  participant C as core
  participant E as engine

  S->>C: lanza con argumentos (ninguno es secreto)
  C->>C: reserva stdout y escucha SIGTERM
  C->>C: valida argumentos y SO
  C->>C: logs, carpeta con bloqueo, App DB, vault, router
  alt falla un paso
    C->>C: deshace lo arrancado
    C-->>S: StartupFailed (paso y condición)
    Note over C: sale con 2, sin lanzar engine
  else todo listo
    C->>E: lanza con --parent-pid y --logs-dir
    E-->>C: Heartbeat (al arrancar y cada 2 s)
    S->>C: Request
    C-->>S: Response
    S->>C: Shutdown o cierre de stdin
    C->>E: Shutdown y cierre de stdin
    alt no termina en 500 ms
      C->>E: SIGKILL
    end
    C->>C: vault, App DB, bloqueo, logs
  end
```

Reglas que explican el diseño:

- **Orden inverso.** Cada paso apila cómo deshacerse (`UndoStack`). El bloqueo de la carpeta se suelta después de cerrar la App DB.
- **Plazos.** El shell tiene que ver a `core` terminar en unos 2 s desde el cierre de stdin (012 FR-008). Por eso `engine` tiene tope y los logs pueden perder lo que no entre.
- **Sin cola infinita.** `core` atiende hasta 8 pedidos a la vez. El resto recibe `IPC_INTERNAL`.
- **Códigos de salida de `core`**: 0 cierre ordenado, 1 canal del shell roto, 2 no pudo arrancar.
- **Códigos de `engine`**: 0 ordenado, 1 canal roto o vigía perdido, 2 argumentos inválidos.

El reinicio de `engine` ante latidos vencidos es diseño (001 T025 (b)).

## Protocolo enmarcado

Cada mensaje es una trama: marca `FF 44 42 4D`, largo de 4 bytes (*big-endian*) y carga en JSON UTF-8. La carga no supera los 16 MiB. La marca empieza con `0xFF`, que no aparece en texto UTF-8: un texto colado en la tubería falla en el primer byte. Formato completo en [`lib/framing`](../src/backend/lib/framing/README.md).

Dentro va el sobre `{ protocolVersion, messageId, type, payload }`. Un mensaje inválido devuelve solo un código, sin repetir su contenido, porque puede traer credenciales.

| Sentido | Mensajes que existen |
|---|---|
| shell → `core` | `Request`, `Shutdown` |
| `core` → shell | `Response`, `StartupFailed` |
| `core` → `engine` | `Pause`, `Resume`, `Cancel`, `EmergencyStop`, `Shutdown`, `Ack` |
| `engine` → `core` | `Heartbeat`, `FatalError` |

El esquema del sobre shell ⇄ `core` está del lado TypeScript (`main/shell-protocol.ts`); el espejo en Rust va con el shell. El protocolo con los drivers es Protobuf y es diseño.

## Decisiones que sostienen la arquitectura

Índice de ADR en [`DECISIONS.md`](DECISIONS.md). Relacionadas con esta página: ADR-0002 (Tauri y sidecars Node), ADR-0003 (sidecar Java), ADR-0008 (procesos huérfanos), ADR-0019 (precedencia), ADR-0023 (módulos genéricos) y ADR-0034 (autorización, propuesto).
