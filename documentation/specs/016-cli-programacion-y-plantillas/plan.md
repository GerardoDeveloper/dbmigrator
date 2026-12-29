# Plan de implementación: CLI headless, programación de corridas y plantillas de plan

**Feature**: `016-cli-programacion-y-plantillas` · **Spec**: `spec.md` · **ADR**: `documentation/adr/0020-cli-headless-y-aprobacion-desatendida.md`

## Resumen
Tres capacidades sobre lo que ya existe, sin lógica de negocio nueva en el shell:
1. **CLI headless**: un binario Rust chico, `dbmigrator-cli`, que lanza `core` y le habla por la misma tubería enmarcada que la app.
2. **Programación**: un Run con estado `scheduled`, un ejecutor en la app y archivos generados para el planificador del SO.
3. **Plantillas**: un plan sin conexiones atadas, con ranuras y parámetros tipados, que al instanciarse vuelve a pasar por Revisión.

La regla de fondo: la CLI y el programador son **otra puerta** a los mismos casos de uso. No hay un segundo camino que saltee preflight, confirmación ni traza.

## Contexto técnico
- **Dónde vive cada pieza** (matriz de 011: decisiones en TS, SO y shell en Rust, UI en Angular):

| Pieza | Capa y carpeta | Lenguaje |
|---|---|---|
| `dbmigrator-cli` (parseo, terminal sin eco, `--password-fd`, códigos de salida, señales, bloqueo de instancia) | crate nuevo del *workspace* de `src/backend/shell/` | Rust |
| Almacén de claves, lanzar y supervisar `core`, manifiesto de integridad, `--render-pdf` | *crates* propios de la app en `src/backend/shell/app-crates/<crate>/` (se extraen si hoy están dentro del binario de la app; ver spike S1). `shell/crates/` queda para módulos genéricos (Art. II 1.10.1) | Rust |
| Pedido al SO de no suspender el equipo | `src/backend/shell/` | Rust |
| Aprobación (crear, firmar, validar, consumir) | `src/backend/application/` + `domain/` | TS |
| Programación (estado, tolerancia, revalidación) y mapeo de estado a código de salida | `src/backend/application/` + `domain/` | TS |
| Plantillas (modelo, instanciar, importar, migrar versiones) | `src/backend/application/` + `domain/` | TS |
| Biblioteca de plantillas, programaciones y consumo de aprobaciones | `src/backend/infrastructure/` (App DB) | TS |
| Generador de XML de Programador de tareas y unidad/*timer* de `systemd --user` | `src/backend/application/` (genera texto), el SO no se toca | TS |
| Pantallas de programar, aprobar y biblioteca | `src/frontend/` | Angular |

- **Puertos nuevos** (`application/ports`, propuestos): `Clock` (reloj inyectable, para pruebas), `ApprovalSigner` (firma y verificación HMAC con una clave del vault), `ApprovalStore` (consumo atómico), `ScheduleStore`, `TemplateRepository`, `InstanceLock`, `SleepInhibitor` (implementado por el shell).
- **Canales IPC nuevos** (propuestos, validados con Zod en cada handler como los de 006/007): `approval:create`, `approval:verify`, `schedule:create`, `schedule:list`, `schedule:cancel`, `schedule:export-os` (devuelve texto, no registra), `template:export`, `template:import`, `template:instantiate`, `template:list`, `template:delete`. La CLI usa el mismo protocolo de `core`: no hay un protocolo paralelo.
- **Estados nuevos** en 007: `scheduled`, `missed` y `SCHEDULE_INVALIDATED` (los tres son estados, FR-017; `cancelled` ya existe). `preflight → SCHEDULE_INVALIDATED` vale solo para Runs programados. La cruz con 007 es una nota, no una reescritura.
- **Programación y ocurrencia** (NC-016.20): la programación es `active | cancelled | invalidated | finished` y cada ocurrencia es un Run nuevo. `missed` no frena la serie; `SCHEDULE_INVALIDATED` sí. `run cancel` cancela solo esa ocurrencia; una `once` cuya ocurrencia se cancela pasa a `cancelled`, salvo por `trace_rotated` (002 NC-002.13). Cada ocurrencia se reclama una sola vez por (`scheduleId`, instante UTC) antes del preflight (NC-016.21). Una destructiva fuera de producción se programa con confirmación tipada guardada (NC-016.22) (ajustado 2026-12-29, tercer Analyze, TA-07, TA-09 y TA-11).
- **Modo lectura de `core`** (NC-016.20): `run status` y `schedule list` no migran, no reconcilian, no limpian huérfanos ni toman el bloqueo.
- **PDF sin la app**: la CLI incluye el modo `--render-pdf` con los *crates* de 012 T020.
- **Integraciones movidas a esta feature** (NC-016.15): `compare` y `estimate` de 018 y los pares de 019 en plantillas y CLI (T065 a T069). Orden de la Etapa 12: 018 → 019 → 016 → 017.
- **Reutiliza**: preflight y `previewHash` (006/007), huella de esquema (007 FR-015), bloqueo del destino (007 FR-014), ventanas (009 FR-008), checklist (009 FR-010), confirmación tipada (NC-003.1), traza con HMAC (002), exportación de perfiles sin secretos (003 FR-012), ledger de lotes (NC-007.12).

## Arquitectura

```
Terminal / CI / planificador del SO
        │  argv (sin secretos) · --password-fd · terminal sin eco
        ▼
dbmigrator-cli (Rust, sin WebView)        App Tauri (WebView + shell)
   │  verifica manifiesto, lanza core        │  mismo shell, mismos crates
   └───────────────┬─────────────────────────┘
                   ▼
         core (sidecar Node)  ◄── único escritor de trace.db · bloqueo de instancia
   ┌───────────────┼──────────────────────────────┐
   ▼               ▼                              ▼
 Approval        Scheduler (estado `scheduled`)   Templates
 (HMAC, uso      reloj inyectable, tolerancia,    (ranuras, parámetros tipados,
  único)         revalida preflight               importación no confiable)
   └───────────────┴───────────────┬──────────────┘
                                   ▼
        casos de uso existentes: plan:confirm → run:start → preflight → Run
                                   ▼
                      engine / drivers Go y Java (sin cambios)
```

Estados de un Run programado (State; ver «Verificación de la constitución»):

```
confirmed → scheduled → preflight → …(007)
              │            └→ SCHEDULE_INVALIDATED (solo Runs programados)
              │  ├→ cancelled   (la persona lo cancela)
              │  ├→ missed      (pasó la tolerancia)
              │  └→ SCHEDULE_INVALIDATED (estado: cambió previewHash, esquema, identidad, huella del destino o aprobación)
```

Ninguna de estas reanudaciones ni la programación toca un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required` (NC-016.14).

Flujo de la aprobación desatendida:

```
Revisión → checklist 009 → confirmación tipada → approval create → archivo firmado
CLI/Programador: run start --approval → core valida (firma, validez, perfil, identidad, previewHash)
                 → preflight (solo lee; huella del destino) → bloqueo del destino
                 → consume (atómico, con runId) → primera escritura de datos o DDL
```

## Verificación de la constitución
Versión de referencia: constitución **1.12.2**, Arts. I a XX (ajustado 2026-12-29, segundo Analyze).

| Artículo | Estado | Nota |
|---|---|---|
| II (1.10.x). Módulos genéricos y capas | ✅ | Los *crates* propios de la app van en `shell/app-crates/`, no en `shell/crates/`. Lo genérico que surja (por ejemplo, un parser de recurrencia o un generador de texto de planificador sin dominio) va en la `lib` de su lenguaje, sin importar capas; el reloj se inyecta |
| I–II. Integridad y origen solo lectura | ✅ | Ninguna parte de esta feature lee ni escribe datos: solo orquesta casos de uso existentes. El origen sigue de solo lectura |
| IV. Memoria O(1) | ✅ | Plantillas y aprobaciones se leen con tope de tamaño y de profundidad; no se carga ningún dato migrado |
| V. Seguridad por defecto | ✅ con excepción de forma | Sin secretos en `argv`, entorno, logs, trazas ni reportes; el shell solo pasa bytes opacos de la contraseña (NC-012.9). La aprobación **adelanta** la confirmación tipada: ver «Contradicciones» de la spec |
| VI. Trazabilidad | ✅ | `initiator = cli` o `scheduler`; solo `core` escribe en `trace.db`; intención antes de cada efecto |
| VII. Producción segura / fallas ambiguas | ✅ | Código 30 para `commit_uncertain`, `recovery_required` y `manual_intervention_required`; nunca reintento; `missed` en vez de correr tarde; aprobación de uso único |
| XII. Lenguajes por fortaleza | ✅ | CLI y SO en Rust (permitido: shell, SO, PDF); decisiones en TS; ningún driver nuevo, así que no hay ADR de driver |
| XIII–XVI. Docker, pruebas y revisión | ✅ | Pruebas en Docker; `test-hardened` para las corridas de punta a punta; `test-breaker` y `code-reviewer` por tarea |
| XIII. Eficiencia algorítmica (015 FR-045) | ✅ | Dependen de N: listar programaciones y plantillas (paginado, O(n) en registros), validar plantilla y pares (O(n) u O(n log n) en tablas y columnas, con `Map`/`Set`) y `report export` (lectura paginada, memoria O(1) respecto de los eventos). `run status` lee el estado del Run, no filas |
| XX. Equipo de agentes (015 FR-044) | ✅ | Implementan `expert-shell-rust` la CLI; `expert-core-ts`, aprobación, programación y plantillas; `expert-frontend-angular`, las pantallas; `expert-migration`, los estados de 007 y el modelo `tla-ts` |
| XVII. Documentación | ✅ | Documentación por función y ADR-0020 escrito por `doc-writer-arquitectura` |
| XVIII. Patrones de diseño | ✅ | **Command**: cada subcomando de la CLI es un comando con `parse → execute → ExitCode` (alta cohesión, sin `switch` gigante). **State**: el Run programado y sus transiciones. **Strategy**: los generadores de archivos del SO (`WindowsTaskXml`, `SystemdUnit`) con la misma suite de contrato; y las variantes de migración de versión de plantilla. **Adapter**: `SleepInhibitor` por SO. Sin Singleton: el reloj y el bloqueo se inyectan desde el *composition root* |
| XIX. SDD/ODD | ✅ | Funcionalidad nueva: va por SDD; un defecto posterior de la CLI va por ODD salvo que cambie un contrato (códigos de salida, esquema JSON) |
| Dependencias y licencias (001 FR-027) | ⏳ | El parseo de argumentos en Rust puede sumar una dependencia: se decide en el spike S1, con licencia permitida y versión fijada en `tools.lock`/`Cargo.lock` |
| 015 FR-036 (gratis y local) | ✅ | Sin servicios externos; todo se valida en local |

## Riesgos
- **R-1**: Que `dbmigrator-cli` arrastre WebKitGTK por una dependencia transitiva de los *crates* del shell. Mitigación: spike S1 en la Etapa 0, con `ldd` en un contenedor limpio; si falla, extraer un *crate* sin la UI.
- **R-2**: Un servidor sin *secret service* obliga a la contraseña maestra en cada corrida. Mitigación: `--password-fd` y la terminal; no se guarda la contraseña (NC-016.9).
- **R-3**: Un archivo de aprobación robado antes de usarse. Mitigación: uso único, validez corta, atado a plan, destino y `previewHash`; se firma con una clave del vault que el atacante no tiene; crearla exige terminal interactiva, el identificador del destino y la contraseña maestra tipeada (NC-016.13). Riesgo residual: quien tiene la contraseña maestra y simula una terminal puede aprobar (ADR-0020).
- **R-4**: Relojes y husos: horario de verano, reloj desfasado. Mitigación: instante UTC más zona IANA, reloj inyectable, pruebas con horas inexistentes y repetidas.
- **R-5**: Que los códigos de salida se vuelvan un contrato que no se puede cambiar. Es intencional: se prueban todos (SC-002) y un cambio sube `cliOutputSchemaVersion`.
- **R-6**: Una plantilla maliciosa (SQL interpolado, secretos, JSON gigante). Mitigación: importación como entrada no confiable y corpus adversarial (SC-007).
- **R-7**: Una persona que instala el archivo del planificador con una aprobación que ya venció. Mitigación: el aviso al generar y, al correr con `--schedule`, `SCHEDULE_INVALIDATED` (65) (ajustado 2026-12-29, revisión independiente, RI-12).
- **R-8**: Dos instancias sobre el mismo directorio de datos si el bloqueo del SO falla en un sistema de archivos de red. Mitigación: documentar que el directorio de datos debe ser local; prueba de exclusión mutua.
