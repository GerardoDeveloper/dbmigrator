# Estado vigente de DBMigrator (una página)

> Punto de entrada. Resume lo que **rige hoy** después de todas las features y aclaraciones. **Es un resumen no normativo**: si algo de acá difiere de `.specify/memory/supersede.md`, de la constitución, de un anexo, de un `spec.md`, `plan.md` o `tasks.md`, el que está mal es este resumen y se corrige (orden completo en «Precedencia»).

## Qué es

Aplicación de escritorio para migrar bases de datos entre motores con trazabilidad completa, verificación de integridad y protecciones para producción. Interfaz en español de Argentina (`es-AR`, con voseo). Plataformas: Windows 10 1809+/11 y Server 2016+ (x64 y ARM64) y Linux con WebKitGTK 4.1 (x64 y ARM64).

## Arranque de la Etapa 1 (2026-12-29)

La Etapa 1 arranca en Linux x64 con las brechas N0 abiertas (decisión de Gerardo). Los ADR-0005 a ADR-0015 están aceptados para Linux x64. Lo que falta medir frena solo las tareas que lo usan y ninguna se marca hecha en una plataforma sin medirla ahí (tabla en `documentation/ANALISIS-DE-BRECHAS.md`). Las compras y las claves frenan solo la firma y la publicación. Siguen sin decidir: el formato de Linux del updater (`deb`/`rpm` o AppImage), `Channel` en lugar de eventos globales, PAC y proxy autenticado, y la revisión legal de `ojdbc`.

## Procesos

| Proceso | Lenguaje | Qué hace |
|---|---|---|
| Shell | Rust (Tauri 2, mínimo) | Ventana, capacidades, almacén de claves del SO, updater firmado, supervisa `core`; renderiza PDF como proceso hijo `--render-pdf` |
| UI | Angular 22 + TypeScript 6.0.x | Solo presentación; habla con `core` por comandos Tauri tipados |
| `core` | Node 24.21.0 (sidecar) | Raíz de composición, único escritor del TraceStore, bóveda, autorización de operaciones |
| `engine` | Node 24.21.0 (sidecar) + `worker_threads` | Planifica y ejecuta la migración; lanza y supervisa los drivers |
| `dbm-driver-go` | Go (binario estático) | SQL Server (todas las versiones, con SSPI/Kerberos/NTLM), SAP HANA, Firebird |
| `dbm-driver-jvm` | Java 25 LTS (`jlink`) | Db2/Informix, SAP ASE, Teradata, Oracle anterior a 12.1, Access, Excel |

`engine` ⇄ drivers: Protobuf enmarcado sobre `stdin`/`stdout`; `stdout` es solo del protocolo. El bombeo directo (`CopyChunk`) se usa por tabla solo si la misma instancia de sidecar atiende origen y destino y se cumplen las demás condiciones de NC-007.24.

## Correcciones del Analyze (2026-12-28, ADR-0030)

Las NC citadas están pendientes de ratificación por Gerardo.

- **Integridad**: en una tabla que el Run no creó, nunca se trunca ni se borra por rango (NC-007.20). `staging_swap` valida el *staging* antes del intercambio (NC-007.21). Pausa y reinicio no son recuperación (NC-007.22). El lote lleva `generation` (NC-007.23).
- **Validación**: cubos con tope (NC-008.9) y el tipo canónico lo fija el plan (NC-008.10).
- **Incremental y destino existente**: último delta del corte, deriva con clave por cadena, `delta_apply` destructiva y estados de la cadena (NC-017.12 a 15). La app no puede frenar escrituras ajenas: la persona confirma que detuvo el otro sistema (NC-019.15).
- **Plataforma**: una sola derivación de la contraseña maestra, scrypt + AES-256-GCM en `core` (NC-003.6). El filtro SQL libre rechaza las subconsultas (NC-006.9). `targetMode` es `derived` o `existing`.
- **CLI**: no hay `run pause`; `run status` y `schedule list` solo leen; un Run vivo se controla con señales (NC-016.18, 16.19).
- **Calidad**: *mutation score* de 70 % en Go, Java y Rust (80 % en `lib`; NC-015.8). La documentación llega en la misma fusión que el código (NC-015.9).
- **Informix** va con Informix JDBC y plugin propio, sin DRDA.

## Correcciones del segundo Analyze (2026-12-29, ADR-0031, aceptado)

Gerardo aceptó el ADR entero el 2026-12-29. Sus NC quedaron ratificadas, incluidas 007.12, 007.20, 007.25, 007.26, 017.13, 017.14 y 017.15.

- **Recuperación** (NC-007.20): una tabla es «creada por el Run» solo con la intención **y** su resultado confirmado. Con intención y sin resultado, se mira la base: si el objeto no existe, se repite; un auxiliar con el sufijo del Run es suyo; una tabla con el nombre definitivo queda en `manual_intervention_required`. Índices, objetos programáticos, `DROP` y renombrados tienen su regla por caso. Un `DROP` cortado en un rollback deja el Run `rollback_failed` y el reintento vuelve a contar y a confirmar.
- **Rollback** (NC-007.25): depende de la estrategia. `append` sobre una tabla preexistente es siempre «no reversible». Si la tabla no existía antes del Run, se borra la que creó el Run. Todo rollback que descarta o reemplaza una tabla pide **siempre** confirmación tipada y avisa que se pierde todo lo escrito desde el backup o el intercambio, con su hora. El aviso suma si el conteo cambió o falta. `drop_and_create` guarda el DDL completo antes del `DROP` y el rollback recrea la tabla con él; sin DDL exportable es «no reversible» y en producción se bloquea. `captureBeforeImages` no se ofrece.
- **Ledger** (NC-007.12): que falte la fila prueba «no confirmado» solo si una sonda (`LedgerProbe`) muestra que la transacción anterior ya no puede confirmar. Ante cualquier clave duplicada en un reenvío (de los datos o del ledger), se revierte entero y se vuelve a consultar el ledger: si el lote está, cuenta como confirmado; si no está, sigue la regla de su estrategia (`row_reject` en una carga; 017 FR-011 en un delta). `manual_intervention_required` queda para cuando no hay ledger o no se puede consultar. Un chunk releído con cero filas envía igual un lote vacío.
- **Nombres auxiliares** (NC-007.26): `_dbm_stage_`, `_dbm_old_` y `_dbm_bak_` terminan en un sufijo del Run. Si el nombre está ocupado, el preflight bloquea. El ledger conserva su nombre fijo.
- **Estado por tabla** (NC-007.27 y NC-007.1): una tabla en `manual_intervention_required` no frena a las demás y el Run no llega a `completed`. Antes de detenerse, el Run valida las tablas sanas y genera el reporte. Una pausa con el proceso y el cursor vivos no es una interrupción. `rerunFailedTables` rechaza un `append` preexistente con lotes confirmados. Al reanudar, el Run pasa directo a `manual_intervention_required` solo si no queda ninguna tabla que seguir ni validar. Una tabla fallada por `TARGET_ROWS_CHANGED` antes de escribir se reprocesa con un conteo nuevo y confirmación (019 NC-019.15). Al reanudar, una tabla sin efectos sigue comparando con `rowsBefore`; `drop_and_create` lo compara antes del `DROP`. Tras una caída, `preflight` y `ready_to_run` pasan a `failed` y `rollback_pending` vuelve a su estado previo.
- **Generación** (NC-007.23): vive por *chunk* y sube cada vez que se descartan y recargan sus filas. En un motor `none`, un lote parcial o incierto recarga el *chunk* entero (NC-007.15 (c)).
- **Reproceso y swap**: `rerunFailedTables` rehace el backup si la estrategia lo exige y conserva el `_dbm_old_*` original. Lo ajeno que el swap quita (FK, vistas, permisos) queda registrado antes para recrearlo. La limpieza del ledger no borra filas de Runs sin cerrar o con lotes inciertos.
- **Validación por lote** (NC-008.11): con `append` o `upsert` sobre una tabla preexistente, y en `delta_apply`, se valida al confirmar cada lote. En los demás lotes, `validation_status` queda `NULL` («no aplica»). Con `append` sin clave, menos filas que las esperadas es `mismatch` y filas de más, `verified_with_warnings` (019 NC-019.11).
- **Bombeo directo** (NC-011.7): el sidecar completa conteo y digest del ledger; sin ledger, con `append` o `upsert` sobre una tabla preexistente, o en `delta_apply`, se usa la ruta normal. `CommitState{committed}` devuelve conteo y digest. Con ledger, el borrado de una re-migración viaja como `pre_write`, en la misma transacción que las filas. Sin ledger va aparte y antes del primer lote, y se comprueba que el rango quedó vacío. `pre_write` lleva también el borrado previo de un intercambio de claves únicas en `delta_apply` (017 FR-011 (b)), con o sin ledger.
- **Incremental** (NC-017.13 a 017.16): la cadena se declara antes de la carga base (`base_loading`) y el límite superior de cada delta depende del tipo de marca. `appendOnly` exige números asignados en orden. La posición avanza por tabla y solo si cerró el delta sin fallas ni filas rechazadas (en un delta no hay `row_reject`). Mientras una tabla no cierre no arranca otro delta: se corre `rerunFailedTables` con el mismo `lo` y `hi`, o se hace otra base. La base admite solo `create`, `staging_swap`, `drop_and_create` y `truncate_and_load`; una base nueva usa `staging_swap` (recomendada) o `truncate_and_load`. Si el orden de la clave difiere, la deriva y los borrados usan cubos por *hash*; antes de borrar una fila se comprueba en el origen que no existe, y si no se puede, la tabla se recarga con `staging_swap`. Cada delta hace upsert primero (de padres a hijas) y borra después (de hijas a padres). Ante `CASCADE` o `SET NULL` con hijas, o un choque de clave única sin resolución segura (también un intercambio repartido en chunks o lotes distintos), la tabla queda `failed`. El primer y el último rango se parten si crecen de más. Los *triggers* migrados se despliegan después del último delta; los ya activos en el destino se desactivan durante la base, los deltas y el rollback. Si tras una caída quedan desactivados, la app avisa al arrancar y ofrece «reactivar», con confirmación, en la pantalla de ejecución (`run status` lo informa); vale para cualquier Run. Si no se pueden desactivar, la operación no empieza. Si no se pueden reactivar, el Run termina con advertencia (o en su estado final, si es rollback o cancelación), el aviso queda pendiente y no arranca otro delta ni, si es un *trigger*, una base nueva. Una FK o `CHECK` que no valida deja `failed` las tablas involucradas: frena el delta, no una base nueva que las recargue. Al reanudar, los *triggers* y restricciones se vuelven a desactivar antes de escribir. Con `staging_swap` y `drop_and_create` (en toda migración) los *triggers* propios se recrean en la tabla nueva; si no se puede, el preflight rechaza la tabla. Donde el nombre del *trigger* es único por esquema, pasan de la vieja a la nueva en el intercambio (y vuelven en el rollback). Donde el motor no sabe desactivarlos, se quitan y se crean de nuevo. «Reactivar» *triggers* se ofrece cuando ningún Run escribe; las restricciones, solo sin lotes inciertos ni pendientes del Run (un `partial` cuenta como pendiente). En una cadena `cancelled` los pendientes se descartan, el delta no se reanuda, los inciertos se resuelven y «reactivar» restricciones se ofrece siempre; si no validan, queda el aviso (rollback de la cadena o corrección a mano). El rollback de la cadena desactiva y reactiva también las restricciones. «Delta aplicado» es el que tiene al menos un lote confirmado o incierto. Tras resolver en `cutover` un *trigger* pendiente, siempre se repiten el último delta y la validación, con una confirmación nueva del congelamiento. Si al cerrar falla el despliegue de uno migrado, la cadena queda `completed_with_warnings`; si no se puede reactivar uno que ya existía, sigue en `cutover`. El rollback se ofrece con deltas aplicados y sin Run en curso, nunca desde `base_loading`; desde `paused` o `blocked_uncertain` hay que cerrar antes el Run del delta. Una cadena `failed` en el corte, o `cancelled` con al menos un delta aplicado, conserva su backup y ofrece rollback hasta que la persona lo descarte; al cancelar se avisa. El borrado del `_dbm_old_*` anterior se autoriza al confirmar la cadena. La base pasa a `active` si sus avisos son solo `LOSSY`, deriva del origen o columnas no verificables aceptadas; en el corte, la deriva del origen no se admite.
- **Estimador** (NC-018.12): la escritura sale solo de la calibración histórica; con 0 muestras, «sin medir»; con 1 a 4, «pocas muestras»; con 5 o más, calibrado (NC-018.6). Cada muestra guarda filas, bytes y tiempo de escritura.
- **Aprobación desatendida** (016 FR-014): se ata al plan, a la identidad de origen y destino y a la huella del destino. Orden: validar, preflight, bloqueo del destino, consumo y primera escritura; ningún rechazo la consume. Con `run start --plan`, una aprobación que no vale da 70; con `--schedule`, `SCHEDULE_INVALIDATED` (65).
- **Confirmación** (NC-006.4): queda atada al `previewHash` y a la identidad de origen y destino; si cambia, `run:start` y `run:resume` rechazan con `PLAN_CHANGED`.
- **Snapshot de SQL Server** (005 US3 AC3): se conserva en `paused`, `commit_uncertain`, `recovery_required` y `manual_intervention_required`; se borra al completar, fallar, cancelar o revertir. Si falta al reanudar (siempre desde `failed` o `cancelled`), la persona decide.
- **CLI y programación** (NC-016.19 y 016.20): `run start` usa `--plan` o `--schedule`, nunca los dos. Una ocurrencia perdida (`missed`) no frena la serie; `SCHEDULE_INVALIDATED` sí (también por cambio de identidad o de huella del destino). `run cancel` cancela una ocurrencia; `schedule cancel`, la serie (una `once` cancelada queda `cancelled`). Los comandos de solo consulta no escriben nada.

## Motores

| Motor | Driver | Etapa (`documentation/ROADMAP.md`) |
|---|---|---|
| PostgreSQL, MySQL/MariaDB, SQLite, Oracle 12.1+ | TS (`pg`, `mysql2`, `better-sqlite3`, `oracledb` Thin) | 3 |
| SQL Server 2008 a 2025 | Go (`go-mssqldb`) | 4 |
| Variantes en la nube de los anteriores | Igual que su motor | 7 |
| Db2/Informix, SAP ASE, Oracle anterior a 12.1 | Java (JCC, jConnect, `ojdbc8`) | 8 |
| Firebird, SAP HANA / Teradata | Go / Java | 9 |
| Access, Excel / dBase-FoxPro / MongoDB | Java / según gates de 011 / según gates de 011 | 10 |

## Etapa 12 (features 016, 017, 018 y 019, añadidas 2026-12-19)

Automatización, comparación, mapeo a un destino existente e incremental, antes de la campaña final (Etapa 11). **016**: CLI headless `dbmigrator-cli` (binario Rust sin WebView, códigos de salida fijos, vault sin secretos en argumentos ni entorno, aprobación desatendida firmada para producción), programación de corridas y plantillas de plan. **017**: migración incremental **solo lectura** (carga inicial, deltas por `watermark` o por `log` ya preparado por el DBA, corte con validación completa; sin replicación continua ni modo log de PostgreSQL). **018**: comparador de esquemas y datos sin migrar (valores ocultos por defecto) y estimador de tiempo y volumen como rango p50/p90. **019**: modo opt-in «Mapear a un destino existente» (apagado por defecto) en el paso de mapeo: la persona elige tablas y columnas del origen y del destino real, 1:1, con sugerencia por nombre que debe confirmar; solo se aceptan tipos iguales o que contienen al origen sin pérdida (regla de tipos NC-019.3 ratificada por Gerardo el 2026-12-19); estrategias solo `append`, `upsert` y `truncate_and_load`, sin DDL de estructura sobre las tablas emparejadas; sin transformaciones. Orden interno 018 → 019 → 016 → 017; las integraciones con la CLI y las plantillas (`compare`, `estimate`, pares de 019) son tareas de 016. Detalle en `documentation/ROADMAP.md`.

## Seguridad

Los secretos viven solo en `core`; el shell Rust toca únicamente la clave maestra del vault (la lee del almacén del SO, se la pasa a `core` una vez por proceso `core` y la pone en cero; tras un reinicio de `core` la vuelve a leer o a pedir) y, como bytes opacos de paso, lo que el usuario tipea (NC-012.9, ADR-0010). Credenciales en el almacén del SO con contraseña maestra de respaldo; HMAC-SHA256 con dos claves: la de instalación firma la traza y los reportes, y la de cada Run, los digests (NC-008.6); manifiesto de integridad con *hashes*; updater con firma; bloqueo del destino y huella de esquema; *staging-swap* con backup `_dbm_bak_*` y backup nativo opcional. OWASP ASVS 5.0 nivel 2, Top 10:2025, CWE Top 25 y CIS (`documentation/SECURITY.md`, pendiente: se crea en 015 T017; esqueleto en 001 T009). Las claves de firma, la clave del updater y la aprobación de releases son de **una persona, nunca de un agente** (NC-011.6).

**Privacidad del usuario**: nunca se envía el email ni otro dato personal del usuario en el `User-Agent`, en ninguna cabecera, URL o cuerpo de una petición a un servicio externo. Rige para los agentes y para la app (updater y cualquier cliente HTTP); se usa un nombre genérico de cliente, `DBMigrator/<versión>` (015 FR-035).

## Reglas de calidad

Código en inglés; comentarios y documentación en `es-AR`. SOLID, Clean Code y la arquitectura más simple que cumpla (constitución **1.12.2**). **Patrones de diseño** (Art. XVIII, constitución 1.10.0): en el backend, **módulos genéricos y agnósticos** en la `lib` de cada lenguaje (Art. II, ADR-0023); en la UI, **Atomic Design** (`shared-ui/` agnóstico por niveles, páginas que conectan stores, `OnPush`, prueba aislada por componente); Repository para los datos propios y Adapter para toda tecnología externa cuando son pertinentes; creacionales, estructurales y de comportamiento, más Repository o CQRS; Strategy por composición cuando un algoritmo o política tiene variantes intercambiables; el agente elige el más acorde a cada problema, o ninguno, y lo nombra con su porqué; prohibido el Singleton global (guía en `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`). Todo corre en Docker; `make verify` es el comando paraguas (`documentation/docker-excepciones.md` lista lo que no corre en Docker). Para desarrollo, `make dev` muestra la app en el navegador con noVNC, en la PC o en un servidor opcional, en los dos casos con Docker Engine 28 o posterior (015 FR-016, NC-015.10; falta 015 T003). El puerto 6080 se publica solo en `127.0.0.1`, al servidor se entra por túnel SSH y se usan solo bases de prueba; los usuarios finales instalan la app de forma nativa. Flujo por tarea (constitución 1.8.0): **ciclo de autocorrección** (`/autocorregir`, máximo 5 intentos por falla), **«Rigor, no parches»** (una solución mediocre se descarta y se rehace desde la especificación, una vez por tarea), `test-breaker` intenta romper cada cambio, `doc-writer` documenta las funciones **antes** del `make verify` completo (lo exige `check:docs`; el experto verifica su árbol con `SKIP_DOCS=1`, que todavía no existe: 015 T008), `code-reviewer` aprueba, y la documentación la escriben solo Haiku o Sonnet. La casilla de `tasks.md` es la fuente de verdad de si una tarea está hecha; `PROGRESS.md` guarda la evidencia. El agente principal **delega** las tareas aisladas en subagentes (`verify-runner`, `test-breaker`, `code-reviewer`, `doc-writer`) y recibe conclusiones, no logs. **Memoria viva**: las fallas corregidas dejan una lección en `CLAUDE.md` y una fila en `documentation/handoff.md`. Documentación en cada función (TS, Go, Java, Rust). **Verificación formal** (015 FR-043, ADR-0026, aceptado): solo para diseños con concurrencia, fallas parciales o reanudación (ledger de lotes, parada de emergencia, ciclo de vida de procesos, bloqueo y señales, marca de agua), con modelos `tla-ts` 0.0.22 en `src/backend/tla-tsTest/` y `make test-tla` dentro de `make verify`; los agentes corrigen el diseño, el código o el modelo según el código de salida, sin debilitar propiedades.

**Eficiencia algorítmica** (Art. XIII, constitución 1.12.0, 015 FR-045, ADR-0029): en todos los lenguajes y SQL, la menor complejidad temporal y espacial que cumpla la spec, después de lo correcto y seguro. Cada función que depende del volumen o del esquema declara su complejidad; O(n²) o peor necesita justificación aceptada. Se comprueba con pruebas de escala, prueba de heap en Node, lint y revisión (015 T036).

**Metodología** (Art. XIX, constitución 1.8.0, ADR-0018): funcionalidad nueva, cambio de comportamiento o de contrato → **SDD** (spec, plan, tareas, implementación). Defecto contra la spec vigente, en un solo módulo y sin tocar contratos → **ODD**: prueba que reproduce el fallo, fix mínimo, mismas puertas de calidad y registro breve en `documentation/PROGRESS.md`. Si cruza el corte o la spec está mal, pasa a SDD. Ante la duda, SDD.

**Equipo de agentes** (Art. XX, constitución 1.11.0, 015 FR-044, ADR-0028): las tareas de implementación se arrancan con `claude --agent orchestrator`. El orquestador (Fable 5.1) reparte, hace probar, devuelve los hallazgos y junta; no escribe código de producto. Ocho expertos `expert-*` (Opus 5.5) escriben el código, cada uno en su árbol y con archivos exclusivos. `test-breaker` usa Opus 5.5 y `code-reviewer` Fable 5.1. La documentación la siguen escribiendo Haiku o Sonnet. El ciclo todavía no se probó de punta a punta (015 T035).

## Flujo de ramas

Los agentes empujan siempre a la rama `gerardo`. Gerardo fusiona `gerardo` → `develop`; `master` es la rama estable y predeterminada, y los tags de release `v*.*.*` los crea una persona desde `master`. CI corre en los PR y en cada push a `gerardo`, `develop` y `master`. El *rollback* se dispara desde un ref de tag. Las sesiones nuevas de los agentes parten de la rama predeterminada, que puede tener reglas viejas: Gerardo fusiona `gerardo` → `develop` → `master` seguido (o cambia la rama predeterminada) para que arranquen con las reglas vigentes. Mientras tanto, cada sesión hace `git fetch origin gerardo` y trabaja desde `origin/gerardo`.

## CI/CD

GitHub Actions (`.github/workflows/`): CI en cada PR, análisis de seguridad semanal, nightly con motores fuera de Docker, release por tag con firma, SBOM y procedencia SLSA, y publicación en AWS S3 + CloudFront por OIDC con aprobación humana. Las pruebas que tocan AWS corren contra **AWS Emulator**, nunca contra una cuenta real (015 FR-026). Detalle en `documentation/ci-cd.md`.

**Desarrollo sin costo** (decisión del usuario, 2026-12-13): los builds salen sin firmar hasta el primer release público (el certificado Authenticode se compra entonces); los runners propios son PC del usuario, solo para `nightly.yml`; las cuentas de nube usan créditos gratuitos; el presupuesto de minutos de Actions (~2.000 por mes) está en `documentation/ci-cd.md`. Todo (la app y las pruebas) corre en el PC del usuario; GitHub se usa solo para versionar (rama `gerardo`) y Actions es un espejo que no hace falta para validar (015 FR-036).

## Orden de lectura

1. Este archivo.
2. `.specify/memory/constitution.md` (reglas no negociables).
3. `documentation/ROADMAP.md` (qué se construye y en qué orden).
4. `.specify/memory/supersede.md` (qué texto viejo quedó reemplazado).
5. `CLAUDE.md` (reglas para agentes) y `documentation/DECISIONS.md` (ADRs).
6. El `spec.md`, `plan.md` y `tasks.md` de la feature en la que vas a trabajar.

## Precedencia

Orden lineal, de mayor a menor (constitución 1.12.2, ADR-0019):

1. `.specify/memory/supersede.md`, en lo que marca como reemplazado o ajustado.
2. La constitución con todas sus enmiendas (Arts. I–XX). Una enmienda siempre prevalece sobre un texto más viejo de un anexo.
3. Los anexos A–E.
4. El `spec.md` de la feature.
5. El `plan.md`.
6. El `tasks.md`.

Este archivo no está en la lista: es un resumen no normativo. Si difiere de algo de arriba, se corrige este archivo.
