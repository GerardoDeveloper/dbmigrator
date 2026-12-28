# Especificación de Feature: Migración incremental (carga inicial + deltas + corte)

**Rama de feature**: `017-migracion-incremental`
**Creada**: 2026-12-19
**Estado**: Borrador — **añadida por pedido de Gerardo (2026-12-19), Etapa 12 del `documentation/ROADMAP.md`** («Aplica también todas las mejoras a los spec»; amplía el §1.4 del spec original, que dejaba CDC fuera de v1; ver `.specify/memory/supersede.md`)
**Entrada**: Gerardo pidió poder migrar con poca caída: una carga completa al principio y después solo los cambios, hasta un corte corto. El origen sigue siendo solo lectura: DBMigrator no crea, altera ni configura nada en él.

> Orden interno de la Etapa 12: 018 (el comparador se usa acá para detectar borrados) → 019 → 016 → 017 (NC-016.15). El modo `log` de cada motor se entrega cuando ese motor ya existe.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — Cadena: carga base + deltas con `watermark` (P1)
Como operador quiero hacer una carga completa y después traer solo lo que cambió, para llegar al corte con el destino casi al día y poco tiempo de congelamiento.

**Prueba independiente**: con una tabla de 1 000 000 de filas y una columna monótona, hacer la carga base, modificar 1 000 filas en el origen, correr un delta y comprobar que el destino es idéntico a una carga completa nueva (L1/L2 de 008).

**Escenarios**:
1. **Dado** un Run base `completed`, **cuando** creo la cadena y corro el primer delta, **entonces** el delta tiene su propio `runId`, `baseRunId`, `previousRunId`, su traza y su HMAC, fija al empezar el límite superior `hi` (tiempo del origen menos el margen; en el último delta del corte, NC-017.12) y lee solo filas con `lo < marca <= hi`, además de releer una ventana de solapamiento del tamaño del margen (NC-017.9).
2. **Dado** un delta que relee filas ya aplicadas por el margen, **cuando** se aplican, **entonces** el resultado es el mismo (upsert idempotente por clave); no hay duplicados.
3. **Dado** una tabla de origen, **cuando** corre cualquier delta, **entonces** el origen recibe solo lecturas: ni escrituras ni DDL, y no se crea nada (tablas de control, triggers, slots).
4. **Dado** un delta en curso, **cuando** se pierde la respuesta de un `COMMIT` en el destino, **entonces** el lote queda `commit_uncertain` y se resuelve con el ledger `_dbm_batch_ledger` según NC-007.12 y NC-007.16, sin reintento automático.

### Historia 2 — Borrados en modo `watermark` (P1)
Como operador quiero que los registros borrados en el origen también se borren en el destino, aunque `watermark` no los vea.

**Prueba independiente**: borrar 50 filas en un origen de 1 000 000 y verificar que el delta las borra en el destino trayendo claves solo de los chunks que difieren.

**Escenarios**:
1. **Dado** un delta, **cuando** corre la detección de borrados, **entonces** compara por rango de clave los digests por chunk y el Merkle de 008 (el mismo motor del comparador de la feature 018) y solo en los chunks distintos trae las claves de ambos lados.
2. **Dado** un chunk distinto, **cuando** se traen las claves, **entonces** la memoria queda acotada al tamaño del chunk y se aplican borrados por clave; nunca se carga la lista completa de claves.
3. **Dado** una tabla sin clave, **cuando** reviso el plan, **entonces** Revisión avisa «sin clave: cada delta recarga toda la tabla» (NC-017.3).

### Historia 3 — Modo `log` desde objetos que ya preparó el DBA (P2)
Como operador de un origen grande quiero leer el registro de cambios que mi DBA ya dejó listo, para no recorrer las tablas en cada delta.

**Prueba independiente**: con SQL Server con Change Tracking ya habilitado por el DBA, correr un delta en modo `log` y comprobar que se aplican inserciones, cambios y borrados sin tocar el origen.

**Escenarios**:
1. **Dado** un origen sin la configuración necesaria, **cuando** corre el preflight, **entonces** muestra qué falta y el script para que lo corra el DBA; DBMigrator no lo ejecuta.
2. **Dado** una carga base que arranca, **cuando** empieza, **entonces** la posición inicial (LSN, archivo y posición del binlog, SCN o versión de CT) se toma antes de leer la primera fila y se guarda en el TraceStore.
3. **Dado** un perfil de PostgreSQL, **cuando** elijo modo `log`, **entonces** no está disponible y la app explica por qué y ofrece `watermark` (NC-017.1).
4. **Dado** MySQL/MariaDB con binlog en formato `ROW` y un usuario con los permisos de réplica, **cuando** corre un delta, **entonces** lee el binlog por el protocolo de réplica y no escribe nada.

### Historia 4 — Corte con congelamiento y validación completa (P1)
Como operador quiero cerrar la cadena con un corte seguro: congelar el origen, aplicar el último delta y validar todo antes de dar el destino por bueno.

**Prueba independiente**: ejecutar el corte con una diferencia sembrada en el destino y comprobar que la cadena no pasa a `completed`.

**Escenarios**:
1. **Dado** una cadena lista para el corte, **cuando** inicio el corte, **entonces** debo confirmar el congelamiento de escrituras en el origen (casilla de la checklist de 009 y paso del runbook de 009 FR-012) con la confirmación tipada de NC-003.1.
2. **Dado** el congelamiento confirmado y sin transacciones abiertas en el origen, **cuando** corre el último delta, **entonces** `hi` es la hora del origen tomada después del congelamiento, sin restar el margen (NC-017.12), y a continuación corre la validación completa L1/L2 de 008 sobre todas las tablas de la cadena (ajustado 2026-12-28, Analyze, AN-15).
3. **Dado** una validación con diferencias, **cuando** termina, **entonces** la cadena queda `failed` si hay diferencias sin explicar y `completed_with_warnings` si son solo diferencias `LOSSY` explicadas; nunca `completed` (NC-017.15) (ajustado 2026-12-28, Analyze, AN-50).
4. **Dado** un corte exitoso, **cuando** termina, **entonces** el reporte cubre la cadena entera: base, deltas, corte y validación.

### Historia 5 — Deriva del destino entre deltas (P1)
Como operador quiero enterarme si alguien tocó el destino entre deltas, y que la cadena no lo pise en silencio.

**Prueba independiente**: modificar una fila del destino entre dos deltas. En `watermark`, el siguiente delta se detiene. En `log`, se detiene si el delta toca el chunk de esa fila; si no lo toca, lo detecta la verificación completa del corte (NC-017.13) (ajustado 2026-12-28, Analyze, AN-17).

**Escenarios**:
1. **Dado** una cadena entre deltas, **cuando** la huella de esquema o los digests del destino de un chunk verificado (NC-017.13) no son los esperados, **entonces** la cadena se detiene con `TARGET_DRIFT`, antes de aplicar ningún borrado o upsert en ese chunk, y pide decisión (NC-017.5) (ajustado 2026-12-28, Analyze, AN-17).
2. **Dado** `TARGET_DRIFT`, **cuando** la persona decide, **entonces** puede cancelar la cadena o iniciar una nueva carga base; no existe «continuar de todas formas».
3. **Dado** un cambio de esquema en el origen entre deltas, **cuando** corre el preflight del delta, **entonces** la tabla se detiene con `SOURCE_SCHEMA_CHANGED` (007 FR-015); nunca se sigue con el plan viejo.

### Casos límite
- **Transacción larga con marca vieja**: una transacción abierta puede confirmar filas con marca menor que la última leída. El margen de solapamiento (y, en SQL Server, `MIN_ACTIVE_ROWVERSION()`) las cubre; el reporte muestra el margen usado.
- **Reloj desfasado** entre el servidor de origen y el equipo: la marca se toma siempre del servidor de origen, nunca del reloj local; el margen cubre el desfase de columnas de fecha.
- **Tabla sin clave**: solo recarga completa en cada delta (NC-017.3).
- **Cambio de esquema entre deltas**: `SOURCE_SCHEMA_CHANGED`; la tabla se detiene.
- **Binlog rotado o purgado antes de leerlo**: la posición ya no existe, la cadena no puede seguir y exige una **nueva carga base**. No se adivina ni se salta (FR-015).
- **Change Tracking con retención vencida**: la versión guardada es menor que la mínima válida; mismo tratamiento: nueva carga base.
- **Caída a mitad de un delta**: rigen las reglas de 007: `recovery_required`, reanudación iniciada por el operador, ledger y, sin ledger, conteo y digest L1 del rango (NC-007.12). Nunca se reenvía dentro de la misma ejecución.
- **Otro Run tiene el bloqueo del destino**: el preflight del delta falla con `TARGET_LOCKED` (007 FR-014).

## Requisitos *(obligatorio)*

### Requisitos funcionales
- **FR-001** (origen solo lectura): Ningún modo ni ninguna etapa de la cadena DEBE ejecutar sentencias de escritura ni DDL en el origen, ni crear, alterar o configurar nada en él: ni *slots*, ni tablas de control, ni *triggers*, ni habilitar CDC o Change Tracking. Solo lecturas y, en modo `log`, lectura de lo que el DBA ya preparó.
- **FR-002** (cadena): Una cadena (`SyncChain`) DEBE constar de un Run base (007) y de Runs delta encadenados con `baseRunId` y `previousRunId`. Cada uno tiene su traza (002) con HMAC. El reporte final cubre la cadena.
- **FR-003** (puerto): La captura de cambios DEBE pasar por el puerto `ChangeSource` (`application/ports`) con dos implementaciones por Strategy: `WatermarkChangeSource` y `LogChangeSource`. Sin `if/switch` por motor.
- **FR-004** (capability): Cada plugin DEBE declarar la *capability* `incrementalCapture` con los modos que soporta (`watermark`, `log`) y qué ofrece cada uno (tipo de marca, margen mínimo). Sin la *capability*, el motor solo permite carga completa.
- **FR-005** (`watermark`): El modo `watermark` DEBE leer filas con `lo < marca <= hi` y releer una ventana de solapamiento configurable (NC-017.2, NC-017.9), cubriendo transacciones largas y relojes desfasados. El último delta del corte fija `hi` según NC-017.12 (ajustado 2026-12-28, Analyze, AN-15). La columna de marca solo puede ser una que cambia en cada UPDATE (NC-017.9). En SQL Server puede usar `rowversion` con `MIN_ACTIVE_ROWVERSION()`; en otros motores, columnas de fecha o numéricas monótonas con margen. Todo son lecturas.
- **FR-006** (borrados): En `watermark`, los borrados DEBEN detectarse comparando por rango de clave los digests por chunk y el Merkle de 008, con el comparador de la feature 018. Solo en los chunks distintos se traen las claves de ambos lados, con memoria acotada al tamaño del chunk. Antes de aplicar borrados o upserts en un chunk se verifica su deriva (NC-017.13). Se aplican borrados por clave (ajustado 2026-12-28, Analyze, AN-17).
- **FR-007** (`log`): El modo `log` DEBE leer el registro de cambios solo desde objetos que el DBA ya preparó: SQL Server con Change Tracking (`CHANGETABLE`) o CDC (`cdc.*`), solo `SELECT`; MySQL/MariaDB con binlog `ROW` por el protocolo de réplica (permisos `REPLICATION SLAVE`/`REPLICATION CLIENT`); Oracle con LogMiner y *supplemental logging* ya activo.
- **FR-008** (preflight del modo `log`): El preflight DEBE verificar la configuración y, si falta algo, mostrar el script para que lo corra el DBA. DBMigrator nunca lo ejecuta.
- **FR-009** (posición inicial): La posición inicial (`ChangePosition`: LSN, archivo y posición del binlog, SCN o versión de CT) DEBE tomarse al inicio de la carga base, antes de leer la primera fila, y guardarse en el TraceStore con la cadena. Es una cadena opaca, nunca un número de JavaScript.
- **FR-010** (PostgreSQL): PostgreSQL NO DEBE ofrecer el modo `log`. Usa `watermark` (NC-017.1).
- **FR-011** (`delta_apply`): La estrategia `delta_apply` (upsert + borrado por clave) DEBE aplicar lotes idempotentes con el ledger `_dbm_batch_ledger` de NC-007.12 y NC-007.16 (007 FR-017). Requiere clave primaria o índice único sin nulos en el destino. Los deltas **no se permiten** sobre tablas destino con `transactionalWrites: none` (NC-004.11): el preflight las rechaza (NC-017.10). `delta_apply` es destructiva (007 NC-007.13): en producción exige el backup de NC-017.14 (ajustado 2026-12-28, Analyze, AN-18).
- **FR-012** (sin clave): Las tablas sin clave DEBEN tratarse solo con recarga completa en cada delta, siempre con `staging_swap` (NC-017.14), y Revisión DEBE avisarlo (NC-017.3, NC-008.4). Si el destino no admite `staging_swap` para una de ellas, el preflight DEBE dejarla fuera de la cadena con un mensaje claro que indique migrarla con un Run completo aparte (ajustado 2026-12-28, Analyze, AN-18).
- **FR-013** (deriva): Entre deltas, si la huella de esquema del destino o los digests no son los esperados, la cadena DEBE detenerse con `TARGET_DRIFT` y pedir decisión. Nunca pisa en silencio (NC-017.5). Los digests esperados se guardan por chunk en la App DB después de cada delta, con la clave HMAC de la cadena. Antes de aplicar, se comparan con el destino actual en todo chunk que el delta vaya a tocar y en todo chunk que el comparador marque distinto; en el corte, la verificación es completa (NC-017.10, NC-017.13) (ajustado 2026-12-28, Analyze, AN-16 y AN-17).
- **FR-014** (esquema del origen): Un cambio de esquema del origen entre deltas DEBE detener la tabla con `SOURCE_SCHEMA_CHANGED` (007 FR-015).
- **FR-015** (cadena imposible): Si la posición guardada ya no existe en el origen (binlog purgado, retención de CT vencida, SCN fuera del archivo), la cadena DEBE detenerse con `CHAIN_POSITION_LOST` y exigir una nueva carga base. No se salta ni se estima la posición.
- **FR-016** (bloqueo y carga): Cada delta DEBE tomar el bloqueo del destino (007 FR-014) y respetar el Load Governor y las ventanas de mantenimiento (009).
- **FR-017** (corte): Cerrar la cadena DEBE exigir: confirmación tipada del congelamiento de escrituras (NC-003.1; casilla de 009 y runbook de 009 FR-012), último delta (con `hi` según NC-017.12) y validación completa L1/L2 de 008 sobre todas las tablas. La cadena pasa a `completed` solo si esa validación termina sin diferencias (NC-017.4, NC-017.15) (ajustado 2026-12-28, Analyze, AN-15 y AN-50).
- **FR-018** (fallas ambiguas): Un delta DEBE seguir las reglas de 007: `commit_uncertain` y `recovery_required`, sin reintento automático, resolución con ledger o, sin él, con conteo y digest L1 del rango.
- **FR-019** (memoria): Ningún delta DEBE cargar una tabla, un conjunto de claves ni un registro de cambios completos. La memoria depende del tamaño del lote o del chunk, no de la tabla.
- **FR-020** (números y fechas): Filas, bytes y posiciones son `bigint` o cadenas decimales; las marcas de fecha migradas nunca usan `Date`.
- **FR-021** (secretos): Las credenciales de lectura del origen (incluidas las de réplica) viven solo en `core`; nunca en trazas, reportes, argumentos ni entorno.
- **FR-022** (Revisión y reporte): Revisión DEBE mostrar el modo por tabla, el margen, las tablas sin clave y que el origen no se modifica. El reporte DEBE listar la cadena, el margen usado, los borrados aplicados y el resultado del corte.
- **FR-023** (integración con 016): Un delta DEBE poder programarse con recurrencia y correrse desde la CLI, con el mismo preflight completo. En producción usa una aprobación de alcance `chain` (atada al hash del plan, la huella del destino y el id de la cadena, con vencimiento y tope `MAX_CHAIN_APPROVAL_DAYS` = 30; 016 NC-016.16), no una aprobación de uso único por delta. Ninguna programación ni cadena reanuda un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required` (NC-016.14).
- **FR-024** (pruebas): Las pruebas corren en `test-hardened` con inyección de fallas, con propiedades y con un usuario de solo lectura en el origen.
- **FR-025** *(añadido: pedido de Gerardo, 2026-12-20; 015 FR-043, ADR-0026)*: La marca de agua (`watermark`) y la posición de la cadena DEBEN tener un **modelo `tla-ts`** en `src/backend/tla-tsTest/` (`incremental-watermark.tla.ts`) que recorra el intercalado entre el escritor del origen (con transacciones largas que confirman tarde), la carga base, los deltas, la relectura de la ventana de solapamiento y las caídas entre deltas, y que verifique: (a) la **posición confirmada es monótona** (FR-009, FR-010, FR-005); (b) **sin huecos**: todo cambio confirmado en el origen antes de `hi` termina aplicado en el destino al cerrar el delta (FR-005, NC-017.9; SC-002), **bajo el supuesto declarado** de que ninguna transacción del origen dura más que el margen de NC-017.2 (en SQL Server, `MIN_ACTIVE_ROWVERSION()` elimina el supuesto); el modelo acota la duración de las transacciones a ≤ margen y el reporte advierte que el supuesto no se verifica (ajustado 2026-12-21, tercera auditoría, H-09); (c) **sin duplicados**: reaplicar la ventana solapada no duplica ni revierte filas (FR-011, NC-017.2, NC-017.7); (d) una **caída entre deltas** no mueve la posición hacia atrás ni la salta (NC-017.7, FR-017, NC-017.8; FR-015 solo para «no se salta»). Se usa porque la correctitud depende del intercalado entre transacciones largas del origen y la ventana de lectura, que las pruebas de propiedades de T016 solo muestrean. Los resultados los evalúan los agentes según 015 FR-043.

### Entidades clave
- **SyncChain**: `chainId`, modo, `baseRunId`, estado (NC-017.15), posición confirmada, tablas, perfil de origen y de destino.
- **DeltaRun**: Run (007) con `chainId`, `baseRunId`, `previousRunId`, número de secuencia, rango leído.
- **ChangePosition**: valor opaco por motor (LSN, archivo y posición del binlog, SCN, versión de CT, marca `watermark`) y su tipo.
- **ChangeSource**: puerto de lectura de cambios (`WatermarkChangeSource`, `LogChangeSource`).
- **OverlapMargin**: margen de solapamiento por tabla y modo.
- **CutoverRecord**: confirmación de congelamiento, último delta, resultado de la validación.

## Criterios de éxito *(obligatorio)*
- **SC-001**: En las pruebas con un usuario de solo lectura, el origen recibe 0 sentencias de escritura o DDL en toda la cadena, en todos los modos y motores.
- **SC-002**: Para secuencias aleatorias de inserciones, cambios y borrados, aplicar base + deltas deja un destino igual al de una carga completa (L1/L2 de 008 sin diferencias), bajo el supuesto declarado de FR-025 (ninguna transacción del origen dura más que el margen).
- **SC-003**: El 100 % de los cortes con una diferencia sembrada termina sin marcar la cadena `completed`.
- **SC-004**: Con una falla inyectada en cada punto de un delta (lectura, lote, `COMMIT`, ledger, fin), no hay filas duplicadas ni perdidas y ningún lote incierto se reenvía en la misma ejecución.
- **SC-005**: La memoria máxima de un delta no crece al multiplicar por 10 el tamaño de la tabla.
- **SC-006**: Una posición perdida (binlog purgado, retención de CT vencida) se detecta el 100 % de las veces y nunca se sigue en silencio.

## Aclaraciones (todas resueltas)
- [RESUELTO 2026-12-19: NC-017.1 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* PostgreSQL en modo `log` queda **fuera**. Consumir un *slot* lógico exige avanzarlo (cambia el estado del servidor de origen) y un *slot* abandonado retiene WAL y puede llenar el disco de producción. PostgreSQL usa `watermark`. La idea queda en `documentation/IDEAS.md` para decidir más adelante.]
- [RESUELTO 2026-12-19: NC-017.2 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* El margen de solapamiento es configurable por tabla, con un mínimo declarado por el plugin y un valor por defecto de 10 minutos para columnas de fecha. Releer de más es seguro porque `delta_apply` es idempotente; leer de menos pierde cambios.]
- [RESUELTO 2026-12-19: NC-017.3 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Las tablas sin clave se tratan **solo con recarga completa** en cada delta. Sin clave no hay upsert ni borrado por clave seguros (NC-008.4, punto 5). Revisión lo avisa.]
- [RESUELTO 2026-12-19: NC-017.4 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* El corte **exige** validación L1/L2 completa de todas las tablas antes de marcar la cadena `completed`. No se puede saltear ni limitar a una muestra.]
- [RESUELTO 2026-12-19: NC-017.5 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* `TARGET_DRIFT`: si el destino cambió entre deltas, la cadena se detiene y la persona elige entre cancelar o iniciar una nueva carga base. No hay «continuar de todas formas».]
- [RESUELTO 2026-12-19: NC-017.6 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* El modo `log` solo lee lo que el DBA ya preparó. Si falta configuración, el preflight muestra el script y no sigue. El modo `watermark` es el único que no requiere nada del DBA.]
- [RESUELTO 2026-12-19: NC-017.7 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* El ledger `_dbm_batch_ledger` de un delta se rige por 007 FR-017 (se eliminan las filas de ese delta al terminarlo, si no quedó ningún lote incierto; la tabla la borra `dropOldTables` cuando queda vacía, NC-007.16; ajustado 2026-12-21, tercera auditoría, H-38). Las claves de idempotencia incluyen `chainId` y el número de secuencia del delta, para que no se crucen entre deltas.]
- [RESUELTO 2026-12-19: NC-017.8 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Si la posición se pierde (`CHAIN_POSITION_LOST`), la cadena no puede seguir: la única salida es una nueva carga base. No hay reconstrucción parcial.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría): NC-017.9 — Columna de marca del `watermark` (hallazgo 19): solo se aceptan columnas que cambian en cada UPDATE (`rowversion`, `timestamp` mantenido por el motor o por un trigger). Una columna numérica creciente solo si la persona declara la tabla `appendOnly`. Cada delta fija al empezar el límite superior `hi` (tiempo del origen menos el margen de NC-017.2) y lee `lo < marca <= hi`; además relee una ventana de solapamiento del tamaño del margen y deduplica con upsert por clave. Un `timestamp` sin zona se rechaza en el preflight salvo que la persona declare que guarda UTC. El último delta del corte no resta el margen (NC-017.12) (ajustado 2026-12-28, Analyze, AN-15).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría): NC-017.10 — Deriva y borrados (hallazgo 27): los digests esperados de `TARGET_DRIFT` se guardan por chunk en la App DB, por un Repository, después de cada delta; antes de aplicar se verifican los chunks que el delta va a tocar y los que el comparador marque distintos (NC-017.13); en el corte, verificación completa (ajustado 2026-12-28, Analyze, AN-17). Los deltas no se permiten sobre tablas destino con `transactionalWrites: none` (NC-004.11; el preflight las rechaza). En un lote de borrados, `row_count` es la cantidad de filas borradas y el digest es sobre las claves borradas.]
- [RESUELTO 2026-12-20 (opción más segura y simple elegida por el agente; ratificada por Gerardo el 2026-12-26): NC-017.11 — **Alcance del modelo `tla-ts` de la marca de agua** (FR-025). Se modela solo el modo `watermark` (el modo `log` depende del motor y de su ADR, T002 a T004, y queda fuera). La marca es un entero acotado y el margen de solapamiento, un número fijo de pasos; las transacciones largas se modelan como una confirmación que llega con una marca **menor** a la ya leída. El modelo **no** prueba que un motor real asigne marcas con esa semántica (eso es T005 y las pruebas por motor), solo que el algoritmo de NC-017.9 con ese supuesto no pierde ni duplica. **Supuesto declarado** (ajustado 2026-12-21, tercera auditoría, H-09): ninguna transacción del origen dura más que el margen de NC-017.2 (en SQL Server, `MIN_ACTIVE_ROWVERSION()` elimina el supuesto); el modelo acota la duración a ≤ margen, no se debilita la propiedad «sin huecos» y el reporte advierte que el supuesto no se verifica. Si el supuesto del margen no alcanza para un caso que la spec exige, es un defecto de diseño: se corrige el diseño (margen, `hi`), no el modelo. Si el modelo y NC-017.9 divergen, manda NC-017.9. El modelo suma el último delta del corte (NC-017.12) (ajustado 2026-12-28, Analyze, AN-15).]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-15; pendiente de ratificar por Gerardo): NC-017.12 — **Último delta del corte.** Tras la confirmación de congelamiento, `hi` es la hora del origen tomada **después** del congelamiento, sin restar el margen. Antes se verifica que no queden transacciones abiertas en el origen; mientras queden, no se toma `hi`. Si el usuario no tiene permiso para verlo, se espera un margen completo (NC-017.2) antes de tomar `hi`.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-16 y AN-17; pendiente de ratificar por Gerardo): NC-017.13 — **Deriva.** Los digests esperados de deriva usan una **clave HMAC por cadena**, generada en `core`, cifrada en el vault y borrada con la retención de la cadena (como NC-008.6); la clave del Run no se usa para esto. La deriva se verifica en todo chunk que el delta vaya a tocar y en todo chunk que el comparador marque distinto: se compara el destino actual con su digest esperado **antes** de aplicar cualquier borrado o upsert en ese chunk. En `watermark` eso cubre todos los chunks en cada delta. En `log`, solo los tocados; el resto se verifica en el corte.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-18; pendiente de ratificar por Gerardo): NC-017.14 — **`delta_apply` es destructiva.** Se suma a la lista de 007 NC-007.13 y a 009 FR-003. En producción exige un backup verificado, tomado después de la carga base y antes del primer delta. Vale mientras la cadena esté activa y cada delta comprueba que sigue existiendo; si falta, el delta no arranca. Las tablas sin clave se recargan **siempre** con `staging_swap`. Si el destino no admite `staging_swap` para una tabla sin clave, el preflight la deja fuera de la cadena con un mensaje claro; se migra con un Run completo aparte.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-50; pendiente de ratificar por Gerardo): NC-017.15 — **Estados de la cadena.** `SyncChain` tiene `active`, `paused`, `blocked_drift`, `blocked_position_lost`, `blocked_uncertain`, `cutover` y los terminales `completed`, `completed_with_warnings`, `failed` y `cancelled`. Cualquier transición fuera de la tabla es un error de programación. `blocked_drift` no admite «continuar de todas formas»: la decisión registrada que la devuelve a `active` es iniciar una nueva carga base (NC-017.5); la otra opción es cancelar. Si el último delta queda incierto, la cadena sigue en `cutover` hasta que el Run se resuelva.

  | Desde | Hacia | Cuándo |
  |---|---|---|
  | `active` | `paused` | pausa |
  | `paused` | `active` | reanudación |
  | `active` | `blocked_drift` | `TARGET_DRIFT` |
  | `active` | `blocked_position_lost` | `CHAIN_POSITION_LOST` |
  | `active` | `blocked_uncertain` | un Run de la cadena queda incierto |
  | `blocked_drift` | `active` | decisión registrada de la persona |
  | `blocked_position_lost` | `active` | solo tras una recarga completa |
  | `blocked_uncertain` | `active` | el Run incierto quedó resuelto |
  | `active` | `cutover` | la persona inicia el corte |
  | `cutover` | `completed` | sin diferencias |
  | `cutover` | `completed_with_warnings` | solo diferencias `LOSSY` explicadas |
  | `cutover` | `failed` | diferencias sin explicar |
  | todo estado no terminal | `cancelled` | cancelación |
]

## Contradicciones encontradas
- **Solo `SELECT` y LogMiner**: el brief dice que el modo `log` es solo lectura, pero LogMiner exige ejecutar procedimientos de paquete en la sesión del origen para abrir los archivos. No cambian datos ni configuración del origen, pero no son un `SELECT`. FR-001 los permite solo si no escriben; falta que Gerardo lo ratifique y que el ADR de Oracle lo confirme.
- **Binlog y réplica**: leer el binlog por el protocolo de réplica registra una conexión de réplica visible en el servidor de origen (no es una escritura de datos ni de configuración). Está en FR-007; conviene confirmarlo con Gerardo.
- **Ledger por delta**: 007 FR-017 (`007-motor-de-migracion/spec.md:130`) elimina las filas del ledger al final del Run (el nombre vigente es `_dbm_batch_ledger` y la tabla la borra `dropOldTables`, NC-007.16). NC-017.7 lo aplica por delta; no se contradice, pero queda como punto a ratificar.
