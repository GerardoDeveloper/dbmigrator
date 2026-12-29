# Tareas: CLI headless, programación de corridas y plantillas de plan

**Entrada**: `spec.md`, `plan.md`, ADR-0020 · **Prerrequisitos** (según `documentation/ROADMAP.md`, Etapa 12): cerradas las Etapas 5 y 6 (necesita 006, 007, 008, 009 y la UI) y el shell de 012 con el sidecar `core`. Orden interno de la etapa: 018 (comparador) → 019 (mapeo a destino existente) → **016** → 017 (NC-016.15). `compare` y `estimate` de la CLI, el origen «desde plantilla» del comparador y los pares de 019 en plantillas y CLI son tareas de esta feature (T065 a T069), porque 016 crea la CLI y las plantillas; 018 y 019 ya están entregadas cuando esta arranca. Cada tarea sigue el flujo de `CLAUDE.md`: código con pruebas → autocorrección → `test-breaker` → `doc-writer` → `make verify` → `code-reviewer`.

## Fase 0: Spike y decisiones — Etapa 0 de la feature
- [ ] T001 Registrar NC-016.1 a NC-016.17 (resueltas, pendientes de ratificar por Gerardo; NC-016.10 a NC-016.16 vienen de la reauditoría del 2026-12-19 y NC-016.17, del modelo `tla-ts` del 2026-12-20; NC-016.18 y NC-016.19, del Analyze del 2026-12-28; NC-016.20, del segundo Analyze del 2026-12-29) y el ADR-0020 en `documentation/DECISIONS.md`, y listarlas en «Aclaraciones pendientes de ratificación por Gerardo».
- [ ] T002 **Spike S1**: un `dbmigrator-cli` mínimo que (a) compile en el *workspace* de `src/backend/shell/` reutilizando los *crates* propios de la app de `src/backend/shell/app-crates/` (almacén de claves, lanzar `core`, manifiesto de integridad; `shell/crates/` es solo para módulos genéricos), (b) arranque en un contenedor Linux **sin** WebKitGTK ni entorno gráfico (`ldd` sin `libwebkit*`), (c) lance `core` y haga un ida y vuelta por la tubería enmarcada. Si hace falta, extraer un *crate* común sin dependencias de UI. Registrar el resultado real en `documentation/PROGRESS.md`.
- [ ] T003 Spike S2: bloqueo exclusivo del directorio de datos en Windows y Linux (qué primitiva, qué pasa si el proceso muere, qué pasa en un sistema de archivos de red) y cómo obtener quién lo tiene sin guardar datos personales.
- [ ] T004 Spike S3: manejo de SIGINT/SIGTERM en Linux y de Ctrl+C/Ctrl+Break en Windows, y paso de «pausa» a «cancelar» a `core` sin matar el proceso a mitad de un COMMIT.
- [ ] T005 Decidir con ADR corto (pedirlo a `doc-writer-arquitectura`) la dependencia de parseo de argumentos de Rust, con licencia permitida (001 FR-027) y versión fijada; si no se justifica, parseo propio mínimo.

**Salida**: S1 pasa (SC-001 viable) o el ADR-0020 se revisa; S2 y S3 con resultado real registrado; decisiones en `DECISIONS.md`.

## Fase 1: CLI headless y salida (US1, P1) — Etapa 12
- [ ] T006 [P] Esquema Zod de la salida y de los errores con `cliOutputSchemaVersion` (`src/backend/application/`), y `ExitCode` como tipo cerrado con la tabla de FR-006.
- [ ] T007 [P] Mapeo puro de estado de Run y de errores a código de salida (30 sobre 20 sobre 10; `commit_uncertain`, `recovery_required` y `manual_intervention_required` → 30; `paused` → 15; `cancelled` → 25; `missed`, `SCHEDULE_INVALIDATED` y `vault_unavailable` → 65; `PLAN_CHANGED`, `TARGET_SCHEMA_CHANGED` y esquema distinto en modo lectura → 60), con pruebas de tabla que cubren **cada** código (SC-002, NC-016.10).
- [ ] T008 Crate `dbmigrator-cli`: patrón Command, un comando por subcomando de FR-004 con `parse → execute → ExitCode`; sin lógica de negocio; progreso a `stderr` y resultado a `stdout`; `--json`.
- [ ] T009 Verificar el manifiesto de integridad (012 FR-014) antes de lanzar `core`; si falla, no arranca (código 20 con mensaje claro, sin abrir ninguna conexión).
- [ ] T010 Puerto `InstanceLock` y su adaptador: bloqueo exclusivo del directorio de datos entre app y CLI; código 80 con proceso y hora (FR-010, NC-016.8).
- [ ] T011 Comandos `plan validate` y `plan preview` (muestra `previewHash`) sobre los casos de uso de 006.
- [ ] T012 Comandos `run start` y `run status|resume|cancel`, con `initiator = cli` y el usuario del SO en la traza (FR-011). No hay `run pause`. `run start` tiene dos formas excluyentes: `--plan <archivo>` (con `--confirm` o `--approval`) y `--schedule <id> [--not-after]` (plan, confirmación y aprobación salen del `ScheduleStore`); mezclarlas es código 40 (NC-016.19). `run status` es de solo consulta: implementa el **modo lectura de `core`** (sin migraciones, sin reconciliar Runs, sin limpiar huérfanos y sin tomar el bloqueo; con un esquema más nuevo o más viejo lo informa y sale con error, NC-016.20). Si el Run dejó *triggers* o restricciones desactivados, `run status` los lista y dice que se reactivan al reanudar, cancelar o desde la app (las restricciones, al cancelar o desde la app, solo sin lotes inciertos ni pendientes del Run); no reactiva nada (007 NC-007.20) (RI-3). `run resume` y `run cancel` toman el bloqueo y, con una instancia viva, salen con 80 y explican cómo mandar la señal; sin canal ni *socket* (NC-016.18). Tests primero: `run status` con otra instancia viva responde y no escribe en ninguna base; con un esquema distinto no lo migra y sale con error; `run resume` y `run cancel` dan 80; `run pause` es argumento desconocido (40); `run start --schedule` junto con `--plan`, `--confirm` o `--approval` da 40. La forma `--schedule` se prueba de punta a punta con T043, cuando existe el `ScheduleStore` (T035) (ajustado 2026-12-29, segundo Analyze, ER-32 y ER-34).
- [ ] T013 `--confirm <nombre-exacto-del-destino>` para destinos no productivos y estrategias no destructivas; rechazo de `--yes`, `--force` y equivalentes como argumentos desconocidos (código 40) (FR-012).
- [ ] T014 Comando `report export <runId> --format pdf|html|json --out <ruta>` con el generador de 002; no sobrescribe un archivo existente sin confirmación. `dbmigrator-cli` incluye el modo `--render-pdf` con los *crates* de 012 T020. **Salida**: en un contenedor sin WebKitGTK ni entorno gráfico, `report export --format pdf` genera el PDF (ajustado 2026-12-29, segundo Analyze, ER-35).
- [ ] T015 Señales: primera señal → pausa con checkpoint (código 15); segunda → cancelar con la semántica de 007/009 (código 25 si quedó cancelado limpio, 30 si quedó incierto); nunca matar a mitad de un COMMIT; 130 solo para un comando sin Run en curso (FR-007, NC-016.10).
- [ ] T016 Instaladores de Windows y Linux incluyen la CLI y se genera el `.tar.gz` para servidores Linux (FR-003); `make verify` falla si el `.tar.gz` no arranca sin WebKitGTK.

**Salida**: historia 1 demostrada de punta a punta contra bases de prueba; SC-001 y SC-002 con la salida real en `documentation/PROGRESS.md`.

## Fase 2: Vault sin secretos (US1, P1)
- [ ] T017 Desbloqueo con el almacén de claves del SO, como la app (reutiliza el *crate* del shell).
- [ ] T018 Contraseña maestra desde terminal sin eco y desde `--password-fd <n>`; el shell la trata como bytes opacos, se la pasa a `core` una vez y la pone en cero (Art. V, NC-012.9).
- [ ] T019 Rechazo de `--password` y de variables de entorno con secretos (lista de nombres y patrones) con código 40, sin imprimir el valor.
- [ ] T020 Referencia de conexiones por nombre de perfil del vault; perfil inexistente o vault que no desbloquea → código 50.
- [ ] T021 **Prueba de secretos** con un secreto centinela: no aparece en `argv`, entorno, `stdout`, `stderr`, logs, trazas, reportes ni en la salida de `ps` durante toda una corrida (SC-003). Se corre en `test-hardened`.

**Salida**: SC-003 con la salida real; historia 1, escenario 3.

## Fase 3: Aprobación desatendida (US2, P1)
- [ ] T022 [P] Modelo `UnattendedApproval` y esquema Zod de `*.dbmapproval.json` (tamaño y profundidad acotados, sin claves duplicadas).
- [ ] T023 Puerto `ApprovalSigner` y su adaptador: HMAC-SHA256 con una clave del vault (`keyId` en el archivo, no la clave); verificación en tiempo constante.
- [ ] T024 `approval:create` y `approval create` interactivo: exige Revisión, checklist de producción (009 FR-010) y confirmación tipada (NC-003.1); nunca sin terminal interactiva; en la CLI exige además escribir el identificador del destino y tipear la contraseña maestra en la terminal (NC-016.13); validez 72 h por defecto y 30 días como máximo.
- [ ] T025 Validación en `core` en el orden de FR-014: (1) validar la aprobación sin abrir conexiones (firma, validez, perfil destino, identidad de origen y destino, `previewHash` recalculado, no consumida); (2) preflight, que solo lee y comprueba la huella del destino; (3) tomar el bloqueo del destino; (4) consumir (T026); (5) primera escritura de datos o DDL. El bloqueo puede escribir su tabla de control y no consume. Aprobación vencida, consumida o que no coincide (identidad y huella incluidas): 70 con `run start --plan`, `SCHEDULE_INVALIDATED` (65) con `--schedule` (ajustado 2026-12-29, revisión independiente, RI-12). Ningún rechazo (60, incluido `TARGET_LOCKED`; 65 ni 70) consume la aprobación, con test de cada caso en las dos formas (ajustado 2026-12-29, segundo Analyze, ER-33).
- [ ] T026 Puerto `ApprovalStore`: consumo atómico en la App DB con el `runId`, después del preflight y de tomar el bloqueo del destino y justo antes de la primera escritura de datos o DDL (FR-014); una aprobación consumida no se reusa. `run resume` del mismo Run no necesita otra **solo** si reanuda desde `paused`, el hash del plan y la huella del destino coinciden y la aprobación no venció; repite preflight y bloqueo. Desde `commit_uncertain`, `recovery_required` o `manual_intervention_required` no hay reanudación automática (FR-014, FR-044) (ajustado 2026-12-28, Analyze, AN-37).
- [ ] T027 Auditoría de creación, consumo y rechazo en `security_event` con cadena HMAC (FR-015).
- [ ] T028 Regla de ejecución: destino `production` o estrategia destructiva sin aprobación válida → código 70 con `run start --plan`, ninguna conexión al destino. Con `--schedule`, la vencida, consumida o que no coincide da `SCHEDULE_INVALIDATED` (65) (RI-12).
- [ ] T029 UI: crear y ver aprobaciones desde la pantalla de Revisión, con tokens, i18n, estados vacío, carga y error, WCAG 2.2 AA y confirmación sin clic único ni Enter (FR-040).
- [ ] T030 Pruebas adversariales de la aprobación: reuso, vencida, `notBefore` futuro, otro plan, otro origen, otro destino, otra huella del destino, otro `previewHash`, un byte alterado, clave rotada, dos Runs que la consumen en carrera (solo uno gana).

**Salida**: SC-004 con 100 % de los intentos inválidos en código 70 (`--plan`) o 65 (`--schedule`), sin ninguna escritura; historia 2 demostrada.

## Fase 4: Programación de corridas (US3, P2)
- [ ] T031 [P] Puerto `Clock` inyectable y su fake de pruebas.
- [ ] T032 Modelos `Schedule` (`active | cancelled | invalidated | finished`; `finished` es solo para una `once` ya ejecutada o perdida) y `ScheduledRun` (cada ocurrencia es un Run nuevo) y máquina de estados (State): `confirmed → scheduled → preflight`, `scheduled → cancelled`, `scheduled → missed`, `scheduled → SCHEDULE_INVALIDATED`, `preflight → SCHEDULE_INVALIDATED` (solo Runs programados); `missed` no frena una serie (una `once` pasa a `finished`), `run cancel` cancela solo esa ocurrencia (una `once` cuya ocurrencia se cancela pasa a `cancelled`) y `SCHEDULE_INVALIDATED` la pasa a `invalidated` (NC-016.20); transiciones inválidas imposibles por tipos; nota de cruce en 007 (ajustado 2026-12-29, segundo Analyze, ER-33).
- [ ] T033 [P] Recurrencia `once`, `daily` y `weekly` con días; resolución de instante UTC desde zona IANA; rechazo de horas locales inexistentes o repetidas al guardar; sin RRULE.
- [ ] T034 Validación contra ventanas (009 FR-008) cuando `respectMaintenanceWindows = true`: no se puede guardar fuera de una ventana; cada ocurrencia se valida.
- [ ] T035 `ScheduleStore` en la App DB y canales `schedule:create|list|cancel`.
- [ ] T036 Ejecutor en la app (app abierta o en la bandeja): al llegar la hora, revalida y pasa a `preflight`; espera el vault dentro de la tolerancia.
- [ ] T037 Tolerancia (15 min por defecto, máximo 60) y estado `missed` con aviso (FR-020); nunca arrancar tarde. `missed` afecta solo a esa ocurrencia: la siguiente se programa igual (NC-016.20). **Salida**: con reloj simulado, una serie semanal con una ocurrencia perdida arranca la siguiente.
- [ ] T038 Revalidación al arrancar: `previewHash`, huella de esquema (007 FR-015), identidad de origen y destino (NC-006.4), huella del destino (en el preflight) y aprobación; si algo cambió → `SCHEDULE_INVALIDATED`, la programación queda `invalidated`, no se crean más ocurrencias y hay aviso (FR-024, NC-016.20). **Salida**: con reloj simulado, después de una invalidación ninguna ocurrencia posterior arranca; una aprobación vencida, consumida o que no coincide, con `--schedule`, sale con 65 y no con 70 (RI-12).
- [ ] T039 Destino `production`: exigir aprobación con validez que cubra la hora; solo `once` (FR-023, NC-016.6).
- [ ] T040 Puerto `SleepInhibitor` y su adaptador en el shell (Windows y Linux) mientras corre un Run programado; se suelta al terminar o fallar (FR-025).
- [ ] T041 [P] Generadores (Strategy) `WindowsTaskXml` y `SystemdUnit` con la misma suite de contrato: comando de la CLI (`run start --schedule <id>`, sin `--plan`; `--not-after <ISO-8601 UTC>` solo en `once`, NC-016.19) y archivo listo, con las instrucciones de instalación; la unidad de systemd con `KillMode=mixed` y `TimeoutStopSec` = `SCHEDULED_STOP_TIMEOUT_S` = 60; **no registran nada** (FR-021, SC-009, NC-016.11, NC-016.19). La CLI calcula el límite de cada ocurrencia desde el ScheduleStore, con test de una segunda ocurrencia semanal (ajustado 2026-12-28, Analyze, AN-26).
- [ ] T042 UI de programación: hora con zona, recurrencia, tolerancia, vista de estados y exportación para el SO; estados vacío, carga y error; accesible.
- [ ] T043 `schedule list|cancel` en la CLI y `initiator = scheduler` en la traza (FR-026, FR-027). `schedule list` usa el modo lectura de `core` de T012; `schedule cancel` toma el bloqueo y cancela la programación (`cancelled`) (NC-016.18, NC-016.20). Depende de T012 y T035.
- [ ] T044 Pruebas con reloj simulado: dentro y fuera de tolerancia, cambio de horario de verano, hora inexistente, vault bloqueado, dos Runs en el mismo destino (`TARGET_LOCKED`), app cerrada y reabierta, equipo apagado a mitad de un Run (queda en recuperación, no se relanza).

**Salida**: SC-005 y SC-009; historia 3 demostrada.

## Fase 5: Plantillas de plan (US4, P2)
- [ ] T045 [P] Modelo `PlanTemplate`, ranuras, parámetros tipados y esquema Zod de `.dbmtemplate.json` con `templateSchemaVersion`, autor, descripción y SHA-256 del contenido canónico.
- [ ] T046 Exportar plan → plantilla: quita perfiles y hosts, generaliza a ranuras y patrones; nunca emite credenciales (FR-028, FR-030).
- [ ] T047 Importación como entrada no confiable: tamaño, profundidad, claves duplicadas, Zod, filtros solo del AST restringido (NC-006.1); cualquier campo de credenciales rechaza el archivo completo (FR-033, NC-016.7).
- [ ] T048 Parámetros: ligadura **siempre** como valores parametrizados, nunca interpolados; tipo desconocido o valor inválido → error de entrada (FR-029).
- [ ] T049 Instanciar: elegir perfiles (motor y rango de versiones de la ranura) y ligar parámetros; el resultado es un plan normal que pasa por validación, Revisión y confirmación (FR-032).
- [ ] T050 SQL libre del modo avanzado: marcar la plantilla y exigir revisión explícita al instanciar (FR-034).
- [ ] T051 Migración de `templateSchemaVersion` viejas con funciones puras y una prueba por salto; versión futura rechazada con un mensaje (FR-035).
- [ ] T052 Biblioteca en la App DB (alta, baja, listado, búsqueda por motor) y canales `template:*`.
- [ ] T053 UI de plantillas: biblioteca, importar, exportar, instanciar, SHA-256 visible y marca de SQL libre; accesible.
- [ ] T054 `template export|import|instantiate` de la CLI sobre los mismos casos de uso (FR-036).
- [ ] T055 Corpus adversarial de plantillas (secretos, SQL interpolado, JSON gigante o profundo, claves repetidas, versión futura, ranura con motor distinto) y prueba de ida y vuelta con el mismo `previewHash` en un plan `targetMode: derived` (SC-007, SC-008, NC-006.10).

**Salida**: SC-007 y SC-008; historia 4 demostrada.

## Fase 6: Pruebas de punta a punta, documentación y cierre
- [ ] T056 Integración de la CLI contra bases de prueba en `test-hardened`: migración completa por la CLI con TLS, usuario de mínimo privilegio y auditoría; verificar traza con `initiator = cli`.
- [ ] T057 E2E de `tauri-driver` (`make test-e2e`): crear aprobación, programar y exportar archivos del SO desde la UI; y E2E de la CLI en un contenedor sin entorno gráfico.
- [ ] T058 Prueba de señales: Ctrl+C en 50 puntos aleatorios incluido el COMMIT; el Run queda clasificado en el 100 % (SC-006).
- [ ] T059 Prueba de exclusión mutua: app y CLI, dos CLI, y proceso muerto que deja el bloqueo (se libera); `run status` y `schedule list` funcionan con el bloqueo tomado, no escriben, no migran, no reconcilian ni limpian huérfanos, y con un esquema más nuevo o más viejo lo informan y salen con código 60 (NC-016.18, NC-016.20; ajustado 2026-12-29, segundo Analyze, ER-34).
- [ ] T060 Documentación por función, método y closure con nombre, en TS y en Rust (rustdoc), con el porqué (FR-038); `check:docs` en verde.
- [ ] T061 Ayuda por código de error nuevo y por código de salida (010 FR-010), con el test de CI que falla si falta una entrada de ayuda en `src/frontend/assets/help/es/errores/` (y viceversa), y `axe` del panel.
- [ ] T062 Actualizar `README.md` (uso de la CLI y requisitos de servidores) y las notas de cruce de 006, 007 y 009 (`scheduled`, `missed`, aprobación desatendida, `initiator = cli`) sin reescribir sus requisitos.
- [ ] T063 Registrar en `documentation/DECISIONS.md` la ratificación (o el cambio) de cada NC-016.x que decida Gerardo; si cambia una, pasa por `/speckit-clarify`.
- [ ] T064 `make verify` completo en verde y entrada final en `documentation/PROGRESS.md` con comando, código de salida y extracto real.

## Fase 7: Integraciones movidas y agregados de la reauditoría (2026-12-19)
Tareas nuevas, numeradas a continuación de T064 sin renumerar (NC-016.12 a NC-016.16).
- [ ] T065 Comando `dbmigrator-cli compare` (texto y `--json`, códigos de NC-018.9 dentro de la tabla de FR-006), sobre el caso de uso de 018; nunca con secretos en argumentos ni entorno. *(Movida desde 018 T024.)*
- [ ] T066 Comando `dbmigrator-cli estimate` (texto y `--json`, con la etiqueta «estimación» y el rango p50/p90). *(La parte de CLI de 018 T033; la pantalla del preflight sigue en 018.)*
- [ ] T067 Origen «desde una plantilla» del comparador: `compare` acepta una plantilla instanciada (ranuras ya ligadas a perfiles) como fuente de pares (018 FR-002). *(Movida desde la parte de plantillas de 018 FR-002.)*
- [ ] T068 Plantillas con pares de 019: guardar los pares por nombre y el modo `targetMode`; al instanciar, reintrospeccionar y revalidar cada par; un par sin resolver impide confirmar. *(Movida desde 019 T028.)*
- [ ] T069 CLI y pares de 019: `plan validate` y `plan preview` entienden `targetMode: existing`; un par `suggested` es entrada inválida (código 40); la CLI nunca confirma sugerencias. *(Movida desde 019 T029.)*
- [ ] T070 Comandos `profile add|import|list|remove`: secretos solo por terminal sin eco o `--password-fd`, nunca por argumentos ni entorno; `list` sin secretos; prueba con secreto centinela (FR-041, NC-016.12).
- [ ] T071 Comando `plan confirm`: muestra la Revisión de 006 en texto con secciones fijas y `[DESTRUCTIVA]`; cada casilla es una confirmación tipada (nombre de la tabla en las destructivas); exige terminal interactiva (FR-042, NC-016.12).
- [ ] T072 Aprobación de alcance `chain` para 017: atada al hash del plan, la huella del destino y el id de la cadena; vence en la fecha de corte con tope `MAX_CHAIN_APPROVAL_DAYS` = 30; cada delta respeta las ventanas; cualquier cambio la invalida; pruebas adversariales (FR-043, NC-016.16).
- [ ] T073 Regla de no reanudación automática: `autoResume`, apertura de ventana (009 T009), programación y cadenas no reanudan un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required`; la reanudación manual exige confirmación tipada en la UI o terminal, id del Run y contraseña maestra tipeada en la CLI; desde `paused` en producción se reutiliza la aprobación solo si plan y destino coinciden y no venció (FR-044, NC-016.14).

- [ ] T074 Modelo `src/backend/tla-tsTest/instance-lock-signals.tla.ts` (015 FR-043, FR-046, NC-016.17; pedido de Gerardo, 2026-12-20): dos procesos que compiten por el bloqueo, muerte del dueño, Run con `COMMIT` en vuelo y hasta dos señales; un lector en modo lectura no toma el bloqueo ni escribe (NC-016.20); invariantes y vivacidad de FR-046, cada una con TSDoc que cita su FR/NC. Corre con `make test-tla`; los agentes evalúan el resultado según 015 FR-043 (un contraejemplo corrige el diseño o el código y después el modelo, nunca la propiedad). **Depende de 015 T034 y de T010 y T015** (bloqueo y señales, el diseño que modela; T003 fija la primitiva). **Salida**: `make test-tla` en verde con el modelo y su extracto real en `documentation/PROGRESS.md`.

**Salida**: SC-001 a SC-009 demostrados con la salida real; Etapa 12 lista para 017.

## Dependencias
Fase 0 → Fase 1 → Fase 2 (la CLI usa el vault desde la primera corrida real) → Fase 3 → Fases 4 y 5 en paralelo (la 4 usa la aprobación de la 3) → Fase 7 (T065 a T069 necesitan 018 y 019 entregadas y las Fases 1 y 5; T070 y T071 necesitan la Fase 2; T072 y T073 la Fase 3 y la 4) → Fase 6 (cierre). 017 usa la programación y la CLI de esta feature.
