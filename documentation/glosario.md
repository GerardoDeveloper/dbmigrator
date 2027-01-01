# Glosario vivo

**Para quién**: cualquiera que lea el código o la documentación.
**Qué supone**: nada.

Este glosario **suma** al original, [`04-glosario.md`](04-glosario.md), que está congelado y no se edita. Buscá ahí: *keyset pagination*, *checkpoint*, *dry-run*, LOSSY, canónico, *chunk*, puerto y adaptador, plugin de dialecto, *capabilities*, Load Governor, *staging-swap*, árbol de Merkle, *drift*, TraceStore, Run, digest multiset, *mutation testing*, *property-based testing*, revelación progresiva y colación. *Fuses* es de Electron, que ya no se usa.

Un término se usa igual en todo el proyecto. «Diseño» quiere decir que todavía no tiene código.

## Procesos y comunicación

| Término | Qué significa |
|---|---|
| **Shell** | Proceso de la app de escritorio, en Rust con Tauri 2. Mínimo y sin lógica de negocio. Su código todavía no está en el repositorio compartido. |
| **Renderer** | La UI en Angular (`src/frontend/`). Solo presenta. |
| **Sidecar** | Proceso hijo que acompaña a la app. |
| **`core`** | Sidecar Node que manda: arranca, guarda datos propios, atiende el IPC y lanza `engine`. Su código está en `src/backend/main/`. |
| **`engine`** | Sidecar Node que planificará y ejecutará las migraciones (`src/backend/engine-host/`). Hoy solo late y atiende el cierre. |
| **Driver** | Sidecar Go o Java que habla con un motor de base de datos. Diseño. |
| **IPC** | Pedidos del renderer a `core`, por canales declarados en `shared/contracts/ipc.ts`. |
| **Trama enmarcada** | Mensaje en una tubería: marca fija, largo y carga. Módulo `lib/framing`. |
| **Sobre** | Envoltorio de cada mensaje: `{ protocolVersion, messageId, type, payload }`. |
| **Latido** (`Heartbeat`) | Aviso que `engine` manda al arrancar y cada 2 s para decir que sigue vivo. |
| **Vigía del padre** | Hilo de `engine` que mata al proceso si `core` muere, aunque el bucle esté bloqueado. |
| **Guarda de stdout** | Lo primero que hacen `core` y `engine`: reservan `stdout` para el protocolo y mandan el resto a `stderr`. |

## Código y datos

| Término | Qué significa |
|---|---|
| **Composition root** | El único lugar de cada proceso donde se crean las implementaciones y se inyectan. |
| **App DB** | Base SQLite propia de la app (`dbmigrator.db`, en la carpeta de datos). No es una base migrada. |
| **TraceStore** | Almacén de la trazabilidad. Solo `core` escribe. Diseño. |
| **Repository** | Puerto por el que se accede a los datos propios persistentes. |
| **Vault** | Bóveda de secretos. Hoy es `LockedSecretVault`, siempre bloqueada. |
| **`lib`** | Módulos genéricos que no conocen el dominio (`src/backend/lib/`). |
| **`DatabaseMutationPort`** | Marca de un puerto que cambia una base migrada. |
| **`OperationAuthorizer`** | Quien decide si una operación que escribe está autorizada. |
| **`Permit`** | Valor tipado que entrega `OperationAuthorizer`. Los puertos que escriben lo piden como parámetro: sin él, no compila. |
| **Vector dorado** | Caso con entrada y salida esperada que comparten varios lenguajes (`tests/golden/`). |
| **Atomic Design** | Componentes de `shared-ui/` en niveles: átomos, moléculas, organismos y *templates*. No conocen el dominio. |
| **Página** | Componente de una feature que conecta el *store* y la Facade. |
| **Facade** | Punto único por el que una página usa su feature. |

## Pruebas y calidad

| Término | Qué significa |
|---|---|
| **`make verify`** | El control paraguas. Corre en Docker. |
| **`check:docs`** | Control de documentación por función. |
| **`check:forbidden`** | Control de prácticas prohibidas. |
| **`SKIP_DOCS=1`** | Omite `check:docs`. Solo en el árbol de un experto. |
| **Perfil endurecido** | Bases de prueba configuradas como en producción (`test-hardened`). Diseño. |
| **AWS Emulator** | Emulador local de AWS que usan las pruebas. Nunca AWS real. |
| **Prueba de escala** | Cuenta operaciones con N y 10·N, sin reloj. |
| **Modelo `tla-ts`** | Modelo que recorre los intercalados de un diseño concurrente. |

## Proceso de trabajo

| Término | Qué significa |
|---|---|
| **SDD** | *Spec-Driven Development*: spec, plan, tareas, implementación. |
| **ODD** | Flujo de corrección de un defecto. El nombre es del proyecto. |
| **FR / SC** | Requisito funcional y criterio de éxito de una spec. |
| **NC-x.y** | Aclaración resuelta de una spec (`[RESUELTO: NC-x.y]`). La `x` es la feature. Algunas esperan ratificación ([DECISIONS](DECISIONS.md)). |
| **ADR** | Registro de una decisión de arquitectura. |
| **`supersede.md`** | Índice de qué texto viejo quedó reemplazado. Manda sobre todo lo demás. |
| **Texto congelado** | Archivo original que no se edita. |
| **Etapa** | Tramo del [ROADMAP](ROADMAP.md). |
| **Spike** | Exploración corta para quitar una duda. No es producto. |
| **Brecha (N0 a N3)** | Pendiente clasificado por nivel en el [análisis de brechas](ANALISIS-DE-BRECHAS.md). |
| **Orquestador** | Agente que reparte, hace probar y junta. |
| **Experto** | Agente `expert-*` que escribe el código de una especialidad. |
| **Encargo** | El pedido completo que recibe un experto. |
| **Árbol** | *Worktree* de Git propio de un encargo. |
| **Lección** | Regla aprendida de una falla (`L-NNN`, en `CLAUDE.md`). |
