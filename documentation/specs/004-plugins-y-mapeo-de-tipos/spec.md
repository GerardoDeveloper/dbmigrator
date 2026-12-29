# Especificación de Feature: Plugins de dialecto y mapeo de tipos

**Rama de feature**: `004-plugins-y-mapeo-de-tipos`
**Creada**: 2026-12-12
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§1.2, §7, §8, §16.3; Fases 3–5 y 14 de §18). Revisada 2026-12-12 contra el original.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Agregar un motor sin tocar el núcleo (Prioridad: P1)

Como desarrollador quiero implementar un plugin de dialecto que cumpla un contrato único con *capabilities* declaradas, para sumar un motor nuevo sin modificar `domain`, `application` ni la UI.

**Por qué esta prioridad**: es la base de la extensibilidad (constitución II); todos los motores y el pipeline dependen del contrato.

**Prueba independiente**: la suite de contract tests ejecutada contra un plugin falso y contra PostgreSQL/SQLite pasa; ningún `if (engine === …)` existe fuera de `src/backend/plugins`.

**Escenarios de aceptación**:
1. **Dado** un plugin que declara sus `capabilities`, **cuando** el planificador consulta, **entonces** adapta estrategias y UI solo según capacidades, no según el nombre del motor.
2. **Dado** un plugin nuevo, **cuando** corre la suite de contract tests, **entonces** valida lectura por *keyset*, escritura por lote, introspección, DDL y manejo de errores clasificados.
3. **Dado** el `PLUGIN_GUIDE.md`, **cuando** un desarrollador sigue la guía de §7.6 (copiar `src/backend/plugins/_template`, …, `npm run test:contract -- --plugin=<motor>`), **entonces** puede agregar un motor tocando solo `src/backend/plugins/<motor>` y `registry.ts`; el registro es explícito (sin carga dinámica de código desde disco).

---

### Historia de usuario 2 — Mapeo de tipos canónico con fidelidad explícita (Prioridad: P1)

Como operador quiero que cada columna se mapee a un tipo canónico y luego al tipo del destino con fidelidad `EXACT`/`LOSSY`/`UNSUPPORTED`, para saber qué se migra sin pérdida y qué requiere decisión.

**Escenarios de aceptación**:
1. **Dado** una columna de origen, **cuando** se mapea, **entonces** se obtiene tipo canónico, tipo destino, fidelidad y advertencias.
2. **Dado** una conversión `LOSSY`, **cuando** se genera el plan, **entonces** se exige reconocimiento explícito del usuario y queda en el reporte.
3. **Dado** una columna `UNSUPPORTED`, **cuando** se genera el plan, **entonces** se bloquea o se excluye según decisión del usuario, nunca en silencio.
4. **Dado** un par de motores iguales, **cuando** se migra, **entonces** el mapeo no degrada precisión (*passthrough* sin pérdida).

---

### Historia de usuario 3 — Conectores PostgreSQL, MySQL/MariaDB, SQL Server, Oracle y SQLite (Prioridad: P2)

Como operador quiero migrar entre los motores soportados con reglas por motor aplicadas (tipos de fecha, collations, identity/sequences, quoting), para obtener resultados correctos sin ajustes manuales.

**Escenarios de aceptación**:
1. **Dado** cada par origen→destino de la matriz de integración, **cuando** migro una base de prueba con todos los tipos canónicos, **entonces** los datos coinciden tras validar.
2. **Dado** reglas obligatorias de §7.2–7.4 (quoting, lectura segura, timeouts, cancelación, errores clasificados), **cuando** corren los contract tests, **entonces** cada conector las cumple.

---

### Historia de usuario 4 — MongoDB (Etapa 10) (Prioridad: P3)

Como operador quiero migrar colecciones MongoDB hacia o desde motores relacionales con estrategias de aplanado/documento, para cubrir bases no relacionales (Fase 14 del original, obligatoria en la Etapa 10 por `supersede.md`).

**Escenarios de aceptación**:
1. **Dado** una colección con esquema variable, **cuando** se inspecciona, **entonces** se infiere un esquema con cobertura y se reportan campos polimórficos.

### Casos límite

- Tipos sin equivalente (`geometry`, `interval`, `xml`, arrays) → fidelidad `UNSUPPORTED`/`LOSSY` explícita.
- Precisión temporal superior a la del destino (datetime2(7), `TIMESTAMP(9)`) → ver NC-004.4.
- Collations distintas que colapsan claves únicas → detección previa (ver NC-004.1).
- Identificadores demasiado largos o reservados → regla de renombrado determinista con registro.
- Motor sin transacciones DDL (MySQL) → el plan debe reflejarlo en la estrategia (`transactionalDdl`).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: Cada motor DEBE implementarse como plugin que cumple `DialectPlugin` y declara `DialectManifest` con `capabilities`; el núcleo NO DEBE contener lógica por nombre de motor. [§1.2, §7.0, §7.1]
- **FR-002**: El sistema DEBE ofrecer una suite compartida de *contract tests* que todo plugin debe pasar. [§7.1, §16.3]
- **FR-003**: Los conectores DEBEN cumplir las reglas obligatorias de §7.2–7.4 (quoting con el motor, lectura *keyset*, sin SQL por concatenación, timeouts, cancelación, errores clasificados, UTC). [§7.2–7.4]
- **FR-004**: El mapeo DEBE pasar por tipos canónicos (§8.1) con matriz de fidelidad (§8.2) y política de pérdida explícita (§8.3). [§8]
- **FR-005**: Los valores DEBEN representarse en la forma canónica de §6.5 para transporte entre origen y destino. [§6.5]
- **FR-006**: Las advertencias de mapeo `LOSSY`/`UNSUPPORTED` DEBEN exigir decisión del usuario antes de ejecutar. [§8.3]
- **FR-007**: Los conectores DEBEN aplicar las buenas prácticas por motor de §7.5. [§7.5]
- **FR-008**: Debe existir una guía y plantilla para agregar un motor (`PLUGIN_GUIDE.md`) y un registro de plugins sin modificar el núcleo. [§7.6]
- **FR-009**: El soporte de motores y versiones DEBE declararse solo si pasa la matriz de pruebas de integración. [§28.3 #35]
- **FR-010**: La suite de contract tests (`tests/contract`, §16.3) DEBE cubrir: introspección contra el snapshot esperado, *round-trip* de cada tipo canónico, `ChunkBoundaryProvider` (PK simple, compuesta, texto con colación y UUID, sin huecos ni solapamientos), `BulkWriter`, `Upserter` idempotente, `ErrorClassifier`, `LoadProbe` y un test por cada capability declarada. [§16.3]
- **FR-011** *(añadido: ANALISIS-DE-BRECHAS 1.1 y 2.3)*: `DialectPlugin` DEBE declarar dos *capabilities* nuevas con su puerto: `targetLock` (`acquire(runId)`, `renew()`, `release()`, `inspect()` → quién lo tiene) y `objectDependencies` (`introspectDependencies(scope)` → aristas objeto→objeto con tipo de acceso lectura/escritura/llamada cuando el motor lo informa). Fuentes: PostgreSQL `pg_depend`/`pg_rewrite`; SQL Server 2008+ `sys.sql_expression_dependencies`; Oracle `ALL_DEPENDENCIES`; MySQL/MariaDB y SQLite sin catálogo fiable → `objectDependencies: false`. La huella de esquema (007 FR-015) se calcula en el dominio a partir de la introspección existente; no requiere puerto nuevo. Se suma a la lista de NC-004.1.

### Entidades clave

- **DialectPlugin / DialectManifest / Capabilities**
- **CanonicalType** y **CanonicalValue**
- **TypeMapping** (origen, canónico, destino, fidelidad, advertencias)
- **SchemaModel** (tablas, columnas, índices, constraints)

## Criterios de éxito *(obligatorio)*

- **SC-001**: Un plugin falso y los reales pasan la suite de contract tests. [AC Fases 3–5]
- **SC-002**: Ningún nombre de motor aparece fuera de `src/backend/plugins` y `src/backend/drivers` (check automático; 001 T007). (ajustado 2026-12-28, Analyze)
- **SC-003**: La matriz de pares de motores migra la base de prueba de todos los tipos canónicos sin diferencias tras validar. Se cierra por etapas: en la Etapa 3, solo *contract tests* e ida y vuelta de tipos; en la 4, los pares migran y coinciden los conteos; en la 5, L1 y L2 sin diferencias. [AC Fases 4–5] (ajustado 2026-12-29, segundo Analyze, ER-21)
- **SC-004**: Agregar un motor de ejemplo siguiendo `PLUGIN_GUIDE.md` toca solo su carpeta y el registro. [§7.6]

## Supuestos

- Los drivers de cada motor se aíslan en su plugin y en el proceso motor.
- Las versiones soportadas son las de la matriz de CI; las demás se declaran «no probadas».

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-004.1 — Se amplía el contrato con puertos **opcionales**, cada uno detrás de una *capability* y con Null Object si falta (§4.5):
`SnapshotManager` (`begin(mode)` → token, `attach(token)` por worker, `release()`) · `BackupProvider` (`plan(tablas)`, `execute()`, `verify()`; el mecanismo por motor sigue en NC-007.6) · `AtomicRenamer` (`swap(stage, final, old)`, `undoSwap()`; materializa la capability `atomicRename`) · `QueryPlanInspector` (`explainChunkQuery(sql)` → usa índice, filas estimadas, plan crudo) · `RowCounter` (`count(tabla, filtro?)` → exacto o estimado) · `PermissionProbe` (`probe(lado, estrategia)` → privilegios faltantes) · `ProgrammableObjects` (`list()`, `exportDdl(obj)`, `deploy(obj)`) · `CollationInspector` (`findCollisions(origen, destino, muestra)`) · `StagingMerger` (`merge(stage, destino, claves, columnas)`), más `TargetLock` y `objectDependencies` (FR-011). Los de plano de datos (`SnapshotManager`, `RowCounter`, `StagingMerger`) se proyectan también al protocolo de la 011 para motores en Go.]
- [RESUELTO 2026-12-12: NC-004.2 — Se agrega `settings?: ReadonlyArray<SettingDescriptor>` a `DialectManifest`, con el esquema Zod que describe §11.12.2.]
- [RESUELTO 2026-12-12: NC-004.3 — `nchar` y `nvarchar` dejan de ser tipos canónicos: el texto canónico ya es Unicode. Un `varchar` no Unicode de SQL Server pasa a `varchar` con su página de códigos de origen como atributo (para transcodificar a UTF-8). Filas nuevas de la matriz §8.2 (PostgreSQL | MySQL | SQL Server | Oracle | SQLite): uuid = `uuid | char(36) | uniqueidentifier | raw(16) | text`; json = `jsonb | json | nvarchar(max)` (sin `CHECK ISJSON` en 2008) `| JSON o clob IS JSON | text`; xml = `xml | longtext | xml | XMLType | text`; interval = `interval | varchar` ISO-8601 `| varchar` ISO `| varchar2` ISO `| text`; geometry = `geometry` (PostGIS; si no está, `bytea` WKB) `| geometry | geometry | SDO_GEOMETRY | blob` WKB; enum = tipo enum `| enum | nvarchar + CHECK | varchar2 + CHECK | text + CHECK`; array = `array | json | nvarchar(max)` JSON `| clob` JSON `| text` JSON; unknown = `UNSUPPORTED` (el usuario excluye la columna o elige un mapeo). Un cambio de tipo que conserva el valor (array → json, interval → texto) se marca LOSSY de tipo. Representación en memoria (§6.5): char, xml y enum → `string`; array → lista de valores canónicos + dimensiones; geometry → `{ srid, wkb: Uint8Array }`; unknown → bytes + nombre del tipo nativo (solo *passthrough*).]
- [RESUELTO 2026-12-12: NC-004.4 — La fecha/hora canónica pasa a **nanosegundos**: timestamp = `{ epochNanos: bigint }`, timestamptz = `{ epochNanos: bigint, offsetMinutes }`, time = `{ h, mi, s, nanos }`, interval = `{ months, days, nanos: bigint }`. `datetime2(7)` y `TIMESTAMP(9)` no pierden nada; la columna es LOSSY solo si el destino tiene menos precisión (por ejemplo PostgreSQL, que llega a microsegundos), y el reporte lo explica. La codificación canónica sigue usando la precisión mínima común entre origen y destino.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-004.5 — Regla de §28.3 #35: solo se declara «soportado» lo que pasa la matriz. La matriz prueba el **mínimo y el máximo** de cada rango declarado (p. ej. PostgreSQL 12 y la última, MySQL 5.7 y 8.4, MariaDB 10.4 y 11.x). Las versiones intermedias se declaran soportadas por estar entre dos probadas. Oracle 12c y 19c necesitan VM (como SQL Server); mientras no estén, Oracle anterior a 23ai lleva la insignia «experimental».]
- [RESUELTO 2026-12-12 (opción recomendada): NC-004.6 — **MongoDB queda fuera de v1**: la Fase 14 es opcional y no hay tipo canónico de documento. Se quita de la lista de motores soportados de §1 y pasa a v2 junto con el tipo `document`.] (ajustado por `supersede.md`, 2026-12-21, tercera auditoría, H-18: MongoDB es obligatorio en la Etapa 10, con el tipo `document` y el driver Go de ADR-0012.) El lenguaje Go queda a confirmar con el ADR (013 T019) (ajustado 2026-12-29, tercer Analyze, TA-36).
- [RESUELTO 2026-12-12: NC-004.8 — Son dos cosas distintas. La *capability* dice qué mecanismos ofrece el motor; `consistency.mode` es la elección del usuario. Correspondencia: `global_snapshot` requiere la capability `global_snapshot` o `exported_snapshot` (esta última es cómo PostgreSQL comparte el snapshot entre workers); `flashback_scn` ↔ `flashback_scn`; `database_snapshot` ↔ `database_snapshot`; `per_chunk` ↔ `per_chunk`; `frozen_source` no requiere capability (es una garantía del operador, ver NC-009.2). Con la capability `none` solo se ofrecen `per_chunk` y `frozen_source`. La UI muestra solo los modos que el motor admite.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-004.9 — MariaDB va **dentro de `plugins/mysql`**, con detección de variante (`VERSION()`, `@@version_comment`) y *capabilities* propias por variante (JSON, secuencias, `RETURNING`). Comparten protocolo y la mayor parte del DDL; separar el plugin duplicaría código.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-004.10 — `DialectPlugin` se mantiene como **contrato único**. El plano de control (DDL, mapeo, *capabilities*) siempre es TS. Los puertos del plano de datos los implementa el plugin en proceso o un adaptador `SidecarDataPlane` que habla el protocolo de la 011 a través del puerto `DriverTransport` (NC-011.3). El resto de la app no sabe en qué lenguaje corre el driver.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 5 y 6): NC-004.11 — **Capabilities de escritura transaccional.** `DialectCapabilities` suma dos campos: `transactionalWrites: 'per_batch' | 'none'` y `supportsLedger: boolean`. `transactionalWrites` se evalúa **por tabla** donde el motor lo decide por tabla (por ejemplo, MySQL según el `ENGINE` de la tabla: InnoDB = `per_batch`, MyISAM/Aria = `none`); en el resto es del motor. La clasificación por motor está en NC-007.15. `supportsLedger` es `true` solo si el motor y la tabla admiten una transacción que cubra las filas del lote y la fila del ledger `_dbm_batch_ledger` (NC-007.16). El `BatchReconciler` (007, Strategy) elige la variante **por esas capabilities**, nunca por nombre de motor; con `none` no hay `COMMIT` atómico y el estado de lote `partial` (NC-002.12) y la parada de NC-009.7 aplican. El contrato de puertos (`contracts/puertos-del-plugin-de-dialecto.md`) es texto congelado: este cambio **ajusta** `DialectCapabilities` y consta en una fila nueva de `.specify/memory/supersede.md`. Suma además `supportsTriggerDisable: boolean`: `false` si el motor no sabe desactivar un *trigger* (MySQL, MariaDB, SQLite); ahí «desactivar» es quitarlo y «reactivar», crearlo de nuevo (007 NC-007.20 (5)). Los plugins declaran los tres campos y la suite de contract tests suma un caso por valor declarado (T021). (ajustado 2026-12-29, revisión independiente)]
- [RESUELTO 2026-12-12: NC-004.7 — Réplica *hot standby* de PostgreSQL (`pg_is_in_recovery()` = true): el preflight lee `max_standby_streaming_delay`, `max_standby_archive_delay` y `hot_standby_feedback`. Modo por defecto en réplica: `per_chunk` (transacción corta por chunk). `global_snapshot` en réplica solo si ambos *delay* son `-1` o mayores que la duración estimada del Run; si no, bloqueo con explicación y tres salidas: `per_chunk`, réplica dedicada con *delay* `-1`, o leer del primario. Con `hot_standby_feedback = on` se advierte que puede inflar tablas en el primario y el Load Governor vigila el lag. Si el servidor cancela una consulta por conflicto con *recovery*: en `per_chunk` se reintenta el chunk; en `global_snapshot` la tabla se reinicia con un snapshot nuevo, se avisa y el reporte dice que esa tabla ya no comparte la consistencia global. Ese reinicio sigue 007 NC-007.20 y NC-007.23: en una tabla creada por el Run, o con `truncate_and_load`, se descarta y se recarga con `generation` + 1; con `upsert` se repite sin borrar; con `append` sobre una tabla preexistente queda en `manual_intervention_required` (ajustado 2026-12-29, segundo Analyze, ER-05). Los conflictos por *locks* replicados (`ACCESS EXCLUSIVE`) pueden cancelar consultas incluso con `hot_standby_feedback`.]
