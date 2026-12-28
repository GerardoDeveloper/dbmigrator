# ADR-0025: Correcciones de la reauditoría de la spec (constitución 1.10.1)

> Para quién: quien necesite saber qué cambió después de la reauditoría del 2026-12-19, por qué se eligió cada opción y dónde quedó escrita cada regla. Hace falta haber leído `.specify/memory/constitution.md` (Arts. II, VII y XVIII) y `.specify/memory/supersede.md`.

**Estado**: Aceptado (2026-12-19) · **Decisor**: Gerardo: «arreglá los 49 con la opción recomendada». Enmienda de parche (1.10.1): aclara redacción y reglas de borde; no cambia ni agrega principios.

## Contexto
Una reauditoría de la spec encontró 49 hallazgos, ordenados por nivel (N0 es lo más grave). Los más pesados tocan la integridad de los datos y la producción: un lote cuyo COMMIT queda en vuelo sin que nadie lo sepa, estrategias que borran sin pedir backup, reanudaciones automáticas sobre estados inciertos y motores que no tienen transacciones. Otros son contradicciones entre documentos (una `lib` que algunos textos dejaban importar y otros no) o huecos de proceso (órdenes de etapas, tareas sin dueño). Cada hallazgo tenía una opción recomendada y Gerardo aprobó todas. Este ADR junta las decisiones por tema, para que haya un solo lugar donde leer el porqué. El texto normativo vive en cada `spec.md`, en la constitución y en `supersede.md`.

## Opciones
1. **Corregir los 49 hallazgos caso por caso, sin dejar un registro común.** Descartada: cada cambio se lee suelto y se pierde el hilo (por ejemplo, por qué el protocolo de drivers y la parada de emergencia cambiaron a la vez).
2. **Un ADR por tema.** Descartada: son decisiones chicas y acopladas; seis ADR repetirían el mismo contexto.
3. **Un ADR resumen, con cada decisión apuntando a su NC o FR, y la regla escrita en su lugar normativo.** Elegida.

## Decisión
Se aplican los 49 hallazgos con la opción recomendada de cada uno. Se agrupan así.

### 1. Integridad de lote y parada de emergencia (hallazgos 1, 3, 4, 5, 6, 20, 21, 22)
- **NC-011.7**: en `WriteBatch` y `CopyChunk` del protocolo de drivers viaja un bloque `batch{run_id, batch_id, idempotency_key, key_range, row_count, digest}` y un `ledger_write` (sentencia parametrizada que arma `engine` con el dialecto). El sidecar la ejecuta mecánicamente **dentro de la misma transacción** que las filas del lote; no decide nada, así que no suma lógica de negocio. Un mensaje `CommitState{batch_id, state: not_sent | sent_unacked | committed | rolled_back}` le dice a la parada de emergencia si hay un COMMIT en vuelo. Los contract tests compartidos por TS, Go y Java verifican «ledger y lote en la misma transacción» y `CommitState`. NC-007.12 remite a NC-011.7. Hay tareas nuevas en 011 (Go) y 014 (Java).
- **NC-007.14**: nueva transición `cancelling → commit_uncertain` cuando una parada o cancelación encuentra un lote en `sent_unacked`. Ninguna reanudación automática (`autoResume`, ventana de 009 T009, programación de 016, cadenas de 017) aplica a un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required`: se reanudan solo por una persona (UI con confirmación tipada; CLI con TTY interactiva, id del Run y contraseña maestra tipeada). Se aplica en NC-006.7, NC-009.7 y NC-016.14. Reanudar desde `paused` en producción reutiliza la aprobación solo si el hash del plan y la huella del destino coinciden y no venció.
- **NC-004.11 y NC-002.12 (motores sin transacción)**: `DialectCapabilities` suma `transactionalWrites: 'per_batch' | 'none'` y `supportsLedger`; el estado de lote suma `partial`. El `BatchReconciler` (Strategy) elige por *capabilities*. En motores `none`, la parada de emergencia espera la escritura del lote en curso hasta `EMERGENCY_COMMIT_WAIT_MS` (NC-009.7); si no termina, el lote queda `partial` y el Run `commit_uncertain`. Un lote `partial` o incierto en motor `none` se reanuda borrando por clave las filas del rango y recargándolo, solo si la tabla tiene PK o clave única; sin clave, `manual_intervention_required`. El ledger exige tabla transaccional (MySQL, `ENGINE=InnoDB`). El contrato de puertos está congelado: el cambio entra como fila de `supersede.md`.
- **NC-007.15**: tabla de clasificación por motor. `per_batch`: PostgreSQL, SQL Server, Oracle, MySQL/MariaDB con InnoDB, SQLite, Db2, Informix con log, SAP ASE, SAP HANA, Firebird, Teradata, MongoDB con replica set y las variantes en la nube de cada uno. `none`: MySQL MyISAM/Aria, Informix sin log, Access, dBase/FoxPro, MongoDB standalone y Excel. Excel como destino escribe un archivo temporal y lo renombra al final. MongoDB con replica set acota el lote con `MONGO_TXN_MAX_BYTES` y `MONGO_TXN_MAX_MS`.
- **NC-007.16**: sin ledger, el respaldo verifica por el **conjunto de claves** del lote cuando las colaciones difieren (por rango solo con colaciones compatibles). El ledger se llama `_dbm_batch_ledger` (prefijo de objetos auxiliares), se reutiliza si existe y lo limpia `results:dropOldTables`. El preflight verifica el permiso para crearlo; sin permiso, en no-producción hay advertencia con aceptación explícita y en producción bloquea y exporta el DDL para el DBA.

### 2. Estrategias destructivas y destino existente (hallazgos 2, 14, 23)
- **NC-007.13**: «estrategia destructiva» es toda la que borra, vacía o sobrescribe filas existentes del destino: `truncate_and_load`, `drop_create`, `upsert` y `staging_swap`. `append` no lo es. Una destructiva exige lo de 009 FR-003.
- **NC-019.12**: `truncate_and_load` y `upsert` sobre tablas emparejadas exigen backup verificado (nativo o copia `_dbm_bak_*`, exceptuada de FR-014 como objeto auxiliar), escrituras congeladas (bloqueo de tabla o confirmación tipada de que el otro sistema está detenido) y, en producción, todo lo de 009.
- **NC-007.17**: con `targetMode: existing`, para las tablas emparejadas se saltean las fases `schema`, `constraints_indexes`, `sequences` y `programmable_objects`, y no se resincronizan identity ni secuencias. Notas en 006 (NC-006.7) y en 008 (NC-008.8).
- **NC-008.8 y NC-019.13**: en un destino existente, L0 compara solo las filas cargadas por el Run, identificadas por el conjunto de claves del ledger (conteo y digest sobre ese conjunto). Con `truncate_and_load` vale el conteo total.

### 3. Integridad numérica, temporal y de texto (hallazgos 7, 8, 42)
- **NC-008.6**: dos claves distintas. La clave **por instalación** (en el vault) firma reportes y traza. La clave **HMAC por Run** firma los digests: se genera en `core`, se guarda cifrada en el vault asociada al `runId` y se borra con la retención del Run. 018 usa una clave por comparación con el mismo tratamiento. «Verificar reporte» usa la clave por instalación. Hallazgo 42: 008 dice «HMAC-SHA256 (NC-008.1)» donde decía «SHA-256».
- **NC-008.7 y `CANONICAL_ENCODING.md`**: el mapeo tiene `roundingMode` (por defecto `HALF_AWAY_FROM_ZERO`); toda baja de escala o precisión es LOSSY y se aprueba en la Revisión. Reglas nuevas del digest: `timestamptz → datetime` se convierte al reloj de pared en UTC antes del hash; en Oracle `''` es NULL; las fechas cero de MySQL se hashean como el token `zero-date`; `numeric` infinito y NaN usan los tokens `+inf`, `-inf` y `nan`; CHAR frente a VARCHAR recorta los espacios finales en ambos lados.

### 4. Uso de `lib` y fronteras de la arquitectura (hallazgos 9, 30, 31, 33)
- **Constitución 1.10.1** y adenda de ADR-0023: `application`, `infrastructure`, `plugins`, `engine-host` y `main` pueden importar `lib`; `domain`, `renderer` y `shared` no; `lib` no importa nada de la app. `Result<T,E>` queda en `shared`; el UUID v7 se genera en `lib/uuid` y el dominio solo valida el formato (puerto `IdGenerator` en `infrastructure`); la redacción de secretos es `lib/redaction`; el *pipeline* y el limitador se parten en `lib/pipeline` y `lib/rate-limit`, y `application/pipeline` (007) los compone. 001 T003 suma el alias `@lib/*`.
- **Adapter donde corre la tecnología** (hallazgo 30): la API de Tauri solo en el `renderer` (`tauri-bridge`) y en el shell Rust; `core` habla con el shell por el puerto `ShellChannel`. Se corrigió el ejemplo `KeystoreAdapter` de `patrones-de-diseno.md`.
- **Crates** (hallazgo 31): los crates propios de la app van en `src/backend/shell/app-crates/<crate>/`; `shell/crates/` es solo para módulos genéricos. La CLI de 016 reutiliza `app-crates`.

### 5. Programación, CLI y cadenas incrementales (hallazgos 13 a 19, 25 a 28, 38 a 41)
- **NC-016.10**: tabla de códigos de salida completa: 15 = `paused`, 25 = `cancelled` por `run cancel`, 65 = ejecución programada no realizada (`missed`, `SCHEDULE_INVALIDATED`, vault no disponible); `PLAN_CHANGED` y `TARGET_SCHEMA_CHANGED` salen con 60.
- **NC-016.11**: el comando generado para systemd o el Programador de tareas lleva `--schedule <id>` y `--not-after`; fuera de tolerancia, código 65 y estado `missed`. Sin almacén de claves del SO disponible, código 65 y motivo `vault_unavailable`; nunca se guarda la contraseña. La unidad systemd fija `KillMode=mixed` y `TimeoutStopSec = SCHEDULED_STOP_TIMEOUT_S`, mayor que `EMERGENCY_COMMIT_WAIT_MS` más el checkpoint.
- **NC-016.12**: comandos `profile add|import|list|remove` (secretos solo por TTY o `--password-fd`) y `plan confirm`, que muestra la Revisión de 006 en texto con confirmaciones tipadas.
- **NC-016.13**: `approval create` exige TTY interactiva, escribir el identificador del destino y la contraseña maestra tipeada. Riesgo residual anotado en ADR-0020: quien tiene la contraseña maestra y simula una TTY puede aprobar.
- **NC-016.14**: `run resume` respeta la regla del hallazgo 4.
- **NC-016.15**: el orden de la Etapa 12 queda 018 → 019 → 016 → 017. Las integraciones con la CLI y las plantillas se mueven a tareas de 016 (019 T028 y T029, 018 T024 y T033, y la parte de plantillas de 018 FR-002). Se corrigen los encabezados con el orden viejo (hallazgo 38).
- **NC-016.16**: una cadena incremental de 017 en producción usa una aprobación con alcance `chain`, atada al hash del plan, la huella del destino y el id de la cadena, que vence en la fecha de corte con tope `MAX_CHAIN_APPROVAL_DAYS` = 30. Cierra la contradicción abierta de 016 e 017 FR-023.
- **NC-017.9**: el `watermark` solo acepta columnas que cambian en cada UPDATE; cada delta fija un límite superior `hi` y relee una ventana de solapamiento con upsert por clave; `timestamp` sin zona se rechaza salvo que la persona declare UTC.
- **NC-017.10**: los digests esperados de `TARGET_DRIFT` se guardan por chunk en la App DB (por un Repository); los deltas no se permiten sobre destinos `transactionalWrites: none`.
- **NC-018.11**: las claves se muestran como HMAC si alguna columna de la clave es sensible; mostrar valores exige TTY y confirmación y nunca ocurre en CI.
- Hallazgos 29, 39, 40 y 41: NC-019.3 queda «ratificada por Gerardo 2026-12-19» sin «pendiente»; «solo `core` escribe en `trace.db`» en 017; `SCHEDULE_INVALIDATED` es un estado de `ScheduledRun`; el quickstart de 016 usa `--password-fd`, nunca una variable de entorno.

### 6. Plan, etapas y herramientas (hallazgos 10, 11, 12, 24, 34, 35, 36, 37, 43, 45, 46, 47, 49)
- **Control por lenguaje** (hallazgo 10): 015 T033 se parte en T033a (TS, Etapa 1), T033b (Go, con el primer código Go de producto), T033c (Java, con 014 T004) y T033d (Rust, con 012 T001); lo mismo para T029, T006 y T027. Regla: ningún código en la `lib` de un lenguaje antes de su control.
- **Orden del flujo por tarea** (hallazgo 11): el de la constitución 1.8.1, con `doc-writer` antes de `make verify`; el ROADMAP se alinea.
- **Skills de Spec-kit** (hallazgo 12): cada skill `speckit-*` aplica `supersede.md`, nunca edita un archivo congelado (si hace falta, escribe `research-vigente.md`) y deja la documentación a `doc-writer`.
- **007 T030, T031 y T032** (hallazgo 24): T030 depende de 008 T010 y va en la Etapa 5; T031 y T032 (MongoDB, dBase) van en la Etapa 10.
- **`check:forbidden`** (hallazgo 34): un directorio de driver exige su ADR en `documentation/adr/drivers/`; los nombres de motores se permiten en `plugins` y `drivers`.
- **Etapa 1 e 010** (hallazgo 35): incluye 010 T001 a T005 y T016.
- **Plans** (hallazgo 36): cada `plan.md` cita la constitución 1.10.1 y verifica los Arts. II (`lib`) y XVIII; la sección se llama «Verificación de la constitución».
- **Go 1.27.5** (hallazgo 37): tarea nueva en 011 para volver a medir `GODEBUG=tlsrsakex` y `x509negativeserial` antes de cerrar la Etapa 4 y actualizar ADR-0012.
- **Esqueletos** (hallazgos 43 y 45): 001 T009 crea los esqueletos de `SECURITY.md`, `arquitectura.md` y `TEST_MATRIX.md`; 015 T017, 015 T020 y 001 T052 los completan; 004 T015 deja su salida en una fila de la matriz. 001 T002 solo verifica `.gitattributes` y 001 T008 usa `docker/compose.yaml`.
- **Conteo de NC por opción recomendada** (hallazgo 46): sin número fijo; la lista vive en `DECISIONS.md`.
- **Plantillas de Spec-kit** (hallazgo 47): traducidas al es-AR sin cambiar su estructura ni los marcadores que usan las skills (`NEEDS CLARIFICATION`, `[x]`, `CHK###`, `[P]`, `[US#]`, `[###-…]`); «Constitution Check» pasa a «Verificación de la constitución».
- **Sidecar Java** (hallazgo 49): corre en el module path con una imagen `jlink` modular; los módulos de `lib` van como módulos con nombre; solo los JAR de drivers JDBC van en cargadores propios, así `module-info.java` se aplica en ejecución.
- Hallazgos 44 y 48: los hace el agente principal.

### Addendum 2026-12-28: bloqueo de tabla (NC-019.15, ADR-0030)
En NC-019.12, «escrituras congeladas» ya no admite el bloqueo de tabla. Solo vale la confirmación tipada de que el otro sistema está detenido, y la app avisa que no puede impedir escrituras ajenas. Ver NC-019.15. El texto de arriba queda como registro.

## Consecuencias
- La constitución queda en **1.10.1** (parche: aclaraciones, sin principios nuevos).
- Un lote deja de ser una caja negra para la parada de emergencia, y ninguna reanudación automática puede pasar por encima de una incertidumbre sin una persona.
- Costo: el protocolo de drivers crece en un bloque y un mensaje; hay que implementarlo en Go y Java y pasar la suite común. Los motores `none` son más lentos de recuperar y exigen clave.
- Costo: más tareas y NC para mantener sincronizadas; mitigado porque cada decisión cita su NC.
- Riesgo residual: quien conoce la contraseña maestra y simula una TTY puede crear aprobaciones (anotado en ADR-0020).
- Los archivos congelados no se tocaron: los cambios sobre ellos entran como NC en el `spec.md` vigente y fila de `supersede.md`.

## Condición de revisión
Se revisa si (a) aparece un motor que no encaja en `per_batch` ni `none` (por ejemplo, transacciones por tabla), (b) el protocolo de drivers cambia de versión mayor, (c) una auditoría posterior encuentra contradicciones nuevas entre la constitución y los `spec.md` que esta lista no cubría, o (d) Gerardo cambia alguna de las 49 opciones.

## Contradicciones encontradas
Ninguna por parte del grupo que escribió este ADR. Los textos de otros grupos (NC nuevas en 004, 006 a 009, 011, 014, 016 a 019, ROADMAP y `supersede.md`) se escribieron en paralelo y se citan aquí por su ID; si algún ID final difiere, manda el `spec.md` correspondiente.
