# Especificación de Feature: Mapeo a un destino existente (elegir tablas y columnas del origen y del destino)

**Rama de feature**: `019-mapeo-a-destino-existente`
**Creada**: 2026-12-19
**Estado**: Borrador — **añadida por pedido de Gerardo (2026-12-19); se entrega en la Etapa 12 de `documentation/ROADMAP.md`, segunda de las cuatro features de esa etapa (018 → 019 → 016 → 017). Las integraciones con plantillas y CLI (antes T028 y T029) pasaron a 016 T068 y T069 (NC-016.15)** (amplía 006 FR-003 y la Historia 2; ver `.specify/memory/supersede.md`)
**Entrada**: Gerardo pidió que, al elegir origen y destino, la persona pueda **elegir las tablas y las columnas en los dos lados**, porque a veces el destino no tiene los mismos nombres de tablas ni de columnas (el sistema se migró a otra tecnología o se renombraron campos). Se habilita en la interfaz con un check y la app avisa que **las columnas emparejadas deben ser del mismo tipo** (por ejemplo `varchar` con `varchar`, `integer` con `integer`).

> Se apoya en el plan, el mapeo y la Revisión de [006](../006-plan-mapeo-opciones-y-revision/spec.md), en la fidelidad `EXACT`/`LOSSY`/`UNSUPPORTED` y las *capabilities* de [004](../004-plugins-y-mapeo-de-tipos/spec.md), en el preflight, las estrategias de escritura y la huella de esquema de [007](../007-motor-de-migracion/spec.md), en la integridad de [008](../008-integridad-de-datos/spec.md), en el reporte de [002](../002-trazabilidad-y-reportes/spec.md) y en el concepto `ObjectPair` de [018](../018-comparador-y-estimador/spec.md) (FR-002). Decisión de diseño: [ADR-0024](../../adr/0024-mapeo-a-destino-existente.md).

## Escenarios de usuario y pruebas *(obligatorio)*

Ejemplo que usa toda la spec. Origen SQL Server, tabla `dbo.Clientes(ClienteID int, NombreCompleto varchar(80) NULL, Telefono varchar(20) NULL)`. Destino PostgreSQL, que ya existe y lo usa otro sistema: `public.customers(customer_id bigint, full_name varchar(120) NOT NULL, phone varchar(20), created_at timestamp DEFAULT now())`. Hoy 006 calcularía un destino `Clientes` y lo crearía; acá el destino ya está armado y tiene otros nombres.

### Historia 1 — Activar el modo y ver los dos lados (P1)
Como operador quiero marcar «Mapear a un destino existente» en el paso de mapeo y ver, lado a lado, lo que hay en el origen y lo que **ya hay** en el destino, para decidir qué va con qué.

**Por qué esta prioridad**: sin ver el destino real no se puede emparejar nada.

**Prueba independiente**: un origen y un destino de prueba con nombres distintos. Con el check apagado el paso de mapeo se comporta como hoy; con el check encendido aparecen las dos listas.

**Escenarios**:
1. **Dado** el paso de mapeo de un plan nuevo, **cuando** lo abro, **entonces** el check «Mapear a un destino existente» está **apagado** y todo funciona como en 006 (destino calculado desde el origen, renombrado libre, estrategias de 007).
2. **Dado** el check apagado, **cuando** abro el plan, **entonces** no hay ni una llamada de introspección del destino que antes no existiera (el modo es opt-in).
3. **Dado** el check encendido, **cuando** la app lee el destino, **entonces** lo hace de **solo lectura** (introspección de catálogo): no toma el `TargetLock`, no crea nada y muestra las tablas y columnas reales del destino.
4. **Dado** un perfil de destino sin permiso para leer el catálogo, **cuando** intento encender el check, **entonces** queda deshabilitado con el motivo; no se ofrece escribir los nombres a mano.
5. **Dado** el check encendido, **cuando** miro la pantalla, **entonces** veo el aviso: «Las columnas emparejadas deben ser del mismo tipo o de uno compatible sin pérdida (por ejemplo, `varchar(50)` a `varchar(100)` o `int` a `bigint`)».

### Historia 2 — Emparejar tablas y columnas con sugerencia y confirmación (P1)
Como operador quiero que la app me sugiera las parejas por nombre y poder confirmarlas o cambiarlas, para no armar todo a mano y no equivocarme.

**Por qué esta prioridad**: es el corazón de la feature; un emparejamiento mal hecho carga datos en la columna equivocada.

**Prueba independiente**: origen y destino con algunos nombres iguales (distinto uso de mayúsculas) y otros distintos. La app sugiere los iguales, deja los distintos sin pareja y no permite elegir algo que no existe en el destino.

**Escenarios**:
1. **Dado** `Telefono` en el origen y `phone` en el destino, **cuando** abro el emparejamiento, **entonces** **no** hay sugerencia (los nombres no coinciden) y la columna espera que la persona elija una de las columnas **existentes** del destino.
2. **Dado** `NOMBRE` en el origen y `nombre` en el destino, **cuando** abro el emparejamiento, **entonces** se sugiere el par (nombre igual sin distinguir mayúsculas y sin el prefijo de esquema) y queda marcado «sugerido», **no** «confirmado».
3. **Dado** un par «sugerido», **cuando** intento confirmar el plan, **entonces** no puedo: hay que confirmar o cambiar cada sugerencia (una sugerencia nunca se acepta sola).
4. **Dado** dos tablas del destino que coinciden por nombre sin distinguir mayúsculas (`Users` y `USERS`), **cuando** se calculan las sugerencias, **entonces** **no** se sugiere ninguna: es ambiguo y la elige la persona.
5. **Dado** una tabla del destino ya emparejada con otra tabla del origen, **cuando** intento emparejarla con una segunda, **entonces** se rechaza: el emparejamiento es **1:1** en tablas y en columnas.
6. **Dado** el selector del destino, **cuando** lo abro, **entonces** solo ofrece objetos que existen en el destino; no hay texto libre.
7. **Dado** una persona que usa solo teclado o lector de pantalla, **cuando** empareja, **entonces** puede hacerlo sin arrastrar (selección por lista), con foco visible y anuncio del estado de cada par.

### Historia 3 — Compatibilidad de tipos: bloquear lo que pierde (P1)
Como operador quiero que la app me diga, par por par, si el tipo del destino aguanta el del origen, para no perder datos sin darme cuenta.

**Por qué esta prioridad**: el destino ya existe y no lo controlamos; un par incompatible corrompe o trunca datos de otro sistema.

**Prueba independiente**: una tabla de pares con resultado esperado (ver escenarios). La clasificación sale de la matriz de 004, sin `if` por motor.

**Escenarios**:
1. **Dado** `varchar(80)` en el origen y `varchar(120)` en el destino, **cuando** evalúo el par, **entonces** se acepta (el destino contiene al origen sin pérdida).
2. **Dado** `int` → `bigint` y `decimal(10,2)` → `decimal(12,2)`, **cuando** evalúo, **entonces** se aceptan.
3. **Dado** `varchar(120)` → `varchar(80)`, `bigint` → `int` o `decimal(10,2)` → `decimal(12,1)`, **cuando** evalúo, **entonces** el par se **bloquea** con el motivo (largo, rango, escala) y no se puede confirmar.
4. **Dado** `varchar` → `int` o `timestamp` → `date`, **cuando** evalúo, **entonces** el par se bloquea por tipo no soportado.
5. **Dado** una columna del origen que acepta `NULL` emparejada con una columna del destino `NOT NULL`, **cuando** evalúo, **entonces** el par se bloquea: la nulabilidad se trata como parte del tipo (NC-019.3).
6. **Dado** un par cuya compatibilidad el plugin no puede asegurar (por ejemplo, largo en bytes contra largo en caracteres), **cuando** evalúo, **entonces** se bloquea con el motivo «no verificable»; ante la duda, se bloquea.
7. **Dado** un par bloqueado, **cuando** miro la fila, **entonces** veo el motivo en lenguaje claro y no hay botón para «aceptar igual»: la pérdida no se reconoce, se corrige emparejando otra columna.

### Historia 4 — Columnas sin pareja y estrategia sobre una tabla existente (P1)
Como operador quiero saber qué pasa con las columnas que no emparejé y elegir cómo se carga en una tabla que ya existe, para no romper el destino ni pisar datos por error.

**Por qué esta prioridad**: define si el plan se puede ejecutar y si puede destruir datos.

**Escenarios**:
1. **Dado** una columna del origen sin pareja, **cuando** reviso el plan, **entonces** esa columna **no se migra** y la Revisión muestra una advertencia visible con su nombre.
2. **Dado** una columna del destino sin pareja que acepta `NULL`, tiene `DEFAULT`, es *identity* o autogenerada, o es calculada, **cuando** reviso el plan, **entonces** el plan sigue válido (`created_at` del ejemplo cae acá).
3. **Dado** una columna del destino sin pareja que es `NOT NULL`, sin `DEFAULT` y no autogenerada, **cuando** reviso el plan, **entonces** el plan queda **bloqueado** con el nombre de la columna y el motivo.
4. **Dado** una columna del destino *identity* o calculada, **cuando** intento elegirla como destino de una columna del origen, **entonces** se rechaza, salvo que el motor declare la *capability* de insertar explícitamente en ese tipo de columna; en ese caso se permite y la Revisión lo avisa.
5. **Dado** el modo activo, **cuando** elijo la estrategia de una tabla, **entonces** solo se ofrecen `append`, `upsert` y `truncate_and_load`. `create`, `drop_and_create` y `staging_swap` no aparecen porque reemplazan la estructura.
6. **Dado** `upsert`, **cuando** la clave de conflicto no está emparejada con una clave primaria o única del destino (mismo conjunto de columnas), **entonces** la estrategia no se ofrece y se explica por qué.
7. **Dado** `truncate_and_load` o `upsert` sobre una tabla emparejada, **cuando** confirmo, **entonces** se exige la confirmación reforzada de 006 Historia 4 (escribir el nombre de la base destino) y lo de NC-019.12: backup verificado, confirmación tipada de que el otro sistema está detenido (NC-019.15) y, en producción, todo lo de 009. La pantalla dice que la app no puede impedir escrituras ajenas. `truncate_and_load` vacía una tabla que ya tenía datos; `upsert` la sobrescribe (NC-007.13). `append` no exige backup (ajustado 2026-12-28, Analyze, AN-13).
8. **Dado** una tabla emparejada, **cuando** corre el Run, **entonces** no se ejecuta ningún DDL de estructura sobre ella (sin `CREATE`, `ALTER`, `DROP` ni renombrados).

### Historia 5 — Revisión, hash, reporte y re-validación antes de ejecutar (P2)
Como operador y como auditor quiero que los pares formen parte del plan, que se revaliden antes de escribir y que queden en el reporte, para que lo que revisé sea lo que se ejecuta.

**Escenarios**:
1. **Dado** un plan con pares confirmados, **cuando** lo reviso, **entonces** veo cada tabla emparejada con sus columnas, las columnas sin pareja de los dos lados, los avisos de identity/calculadas y la estrategia, todo dentro de la Revisión de 006.
2. **Dado** un plan con pares, **cuando** cambio un par, **entonces** el hash del plan cambia y exige nueva vista previa (006 FR-005).
3. **Dado** un plan confirmado, **cuando** alguien renombra o altera una columna emparejada del destino antes del preflight, **entonces** el preflight rechaza con `PLAN_CHANGED` (motivo `target_schema_changed`) y hay que revisar el plan; nunca se sigue con el emparejamiento viejo.
4. **Dado** una alteración del destino **durante** el Run (antes de empezar una tabla), **cuando** se recalcula la huella de esa tabla, **entonces** la tabla se detiene con `TARGET_SCHEMA_CHANGED` mostrando la diferencia y el Run sigue con las demás si la política de errores lo permite.
5. **Dado** un Run terminado, **cuando** abro el reporte de 002, **entonces** hay una sección con los pares (tabla y columna, origen y destino, quién los confirmó y cuándo), las columnas sin pareja y los avisos.
6. **Dado** un Run en modo destino existente, **cuando** corre la validación de integridad de 008, **entonces** compara por los **pares**, no por nombre, y solo sobre lo que cargó este Run: con `append` y `upsert`, lote por lote al confirmarlo (008 NC-008.11) (NC-019.11, NC-019.13) (ajustado 2026-12-29, segundo Analyze, ER-06).

### Historia 6 — Plantillas y CLI con destino existente (P2)
Como operador que automatiza quiero guardar estos pares en una plantilla y correrla sin pantalla, sin que nadie confirme nada a ciegas.

**Escenarios**:
1. **Dado** un plan con pares confirmados (lo implementa 016 T068), **cuando** lo guardo como plantilla de 016, **entonces** la plantilla guarda los pares **por nombre** y el modo; al instanciarla se introspecciona el destino y cada par se revalida.
2. **Dado** una plantilla cuyo par apunta a una columna que ya no existe en el destino, **cuando** la instancio, **entonces** el par queda sin resolver, el plan no se puede confirmar y la persona lo corrige en la UI.
3. **Dado** `dbmigrator-cli plan validate` sobre un plan con pares «sugeridos» sin confirmar, **cuando** corre, **entonces** falla con entrada inválida: la CLI **nunca** confirma sugerencias.

### Casos límite
- **Destino con datos previos**: `append` y `upsert` cargan sobre filas que ya existen; la Revisión muestra el conteo estimado del destino (`RowCounter`, 004) y avisa que la integridad compara solo lo cargado (NC-019.11, NC-019.13).
- **Tabla del destino con *triggers*, claves foráneas e índices**: se respetan. El orden de carga usa las FK del destino real. Esta feature no deshabilita restricciones.
- **Identity cargada explícitamente**: la app no ajusta secuencias ni contadores (sería DDL o un efecto fuera de lo cargado); la Revisión avisa que lo ajusta el DBA.
- **Tabla de origen sin pareja**: no se migra y la Revisión la lista. No hay «crear lo que falta» en este modo (eso es 006 normal).
- **Mismo nombre, otro significado**: la app solo mira nombres y tipos. Que `estado` del origen signifique lo mismo que `estado` del destino lo decide la persona; por eso la sugerencia exige confirmación.
- **Destino cambia entre el emparejamiento y la Revisión**: se vuelve a introspeccionar al abrir la Revisión y antes de confirmar; si difiere, se avisa y se invalidan los pares afectados.
- **Esquemas distintos con la misma tabla**: el prefijo de esquema no cuenta para sugerir, pero sí para elegir: el par apunta siempre a un objeto con esquema explícito.
- **Origen sin clave primaria**: sigue la regla de 006 (chunking alternativo o bloqueo). `upsert` exige clave, por lo que no se ofrece.
- **Vistas, procedimientos y *triggers***: fuera de alcance; solo se emparejan tablas y columnas.

## Requisitos *(obligatorio)*

### Requisitos funcionales
**Modo y emparejamiento**
- **FR-001** (opt-in): El paso de mapeo del wizard (006 FR-009) DEBE ofrecer el check «Mapear a un destino existente», **apagado por defecto**. Con el check apagado el comportamiento DEBE ser idéntico al de 006 y 007 (NC-019.1).
- **FR-002** (destino real, solo lectura): Con el check encendido, la app DEBE introspeccionar el destino con el puerto de introspección del plugin (004) en **solo lectura** y mostrar sus tablas y columnas. No toma `TargetLock`, no crea objetos ni modifica estadísticas. Si el perfil no puede leer el catálogo, el check queda deshabilitado con el motivo.
- **FR-003** (1:1 y solo objetos existentes): El emparejamiento DEBE ser **tabla de origen → tabla de destino** y **columna de origen → columna de destino**, ambos 1:1. Solo se pueden elegir objetos que existen en el destino; no hay texto libre. Los identificadores van siempre por `quoteIdent` sobre la lista blanca introspectada; ahora esa lista incluye el destino introspectado, nunca texto de la persona.
- **FR-004** (sugerencia): La app DEBE sugerir parejas cuando el nombre coincide **sin distinguir mayúsculas y sin el prefijo de esquema**, sin sugerir cuando hay más de una coincidencia. Cada par DEBE tener un origen: `suggested` o `confirmed`. Un plan con algún par `suggested` NO DEBE poder confirmarse (NC-019.2).
- **FR-005** (accesible): El emparejamiento DEBE poder hacerse solo con teclado y sin arrastrar (WCAG 2.2, 2.5.7), con el estado de cada par anunciado a lectores de pantalla.

**Tipos y columnas**
- **FR-006** (compatibilidad de tipos): Un par se DEBE aceptar solo si el tipo destino es el mismo o **contiene** al del origen sin pérdida según la matriz de fidelidad de 004. Un par `LOSSY` o `UNSUPPORTED` se DEBE bloquear con el motivo (tipo, largo, precisión, escala o nulabilidad), sin opción de «aceptar igual». Una compatibilidad que el plugin no pueda asegurar se bloquea (NC-019.3).
- **FR-007** (aviso en pantalla): La UI DEBE mostrar de forma visible el aviso de que las columnas emparejadas deben ser del mismo tipo o de uno compatible sin pérdida, con ejemplos.
- **FR-008** (nulabilidad): Origen que acepta `NULL` con destino `NOT NULL` DEBE bloquear el par (NC-019.3).
- **FR-009** (columnas sin pareja): Una columna del origen sin pareja DEBE omitirse y advertirse en Revisión. Una columna del destino sin pareja DEBE aceptar `NULL`, tener `DEFAULT`, ser *identity*/autogenerada o calculada; si no, DEBE bloquear el plan (NC-019.4).
- **FR-010** (identity y calculadas): Una columna del destino *identity* o calculada NO DEBE poder elegirse como destino, salvo que el plugin declare la *capability* `writableGeneratedColumns` para ese tipo de columna; en ese caso se permite y se avisa en Revisión (NC-019.4).

**Estrategias**
- **FR-011** (estrategias permitidas): En este modo solo DEBEN ofrecerse `append`, `upsert` y `truncate_and_load`. `create`, `drop_and_create` y `staging_swap` NO DEBEN ofrecerse. La estrategia por defecto es `append` (NC-019.5).
- **FR-012** (upsert): `upsert` DEBE exigir que las columnas de la clave de conflicto estén emparejadas con una clave primaria o única del destino, con el mismo conjunto de columnas.
- **FR-013** (destructiva): `truncate_and_load` y `upsert` sobre tablas emparejadas son estrategias destructivas (NC-007.13). DEBEN exigir la confirmación reforzada de 006 Historia 4, figurar en rojo en Revisión y cumplir NC-019.12 (backup verificado, confirmación tipada de que el otro sistema está detenido, NC-019.15, y, en producción, todo lo de 009). `rowsBefore` se toma una vez por tabla y se compara antes del primer efecto, también al reanudar una tabla que todavía no tiene ninguno; si cambió, rechaza esa tabla con `TARGET_ROWS_CHANGED`: no se escribe nada en ella, queda `failed` y las demás siguen; `rerunFailedTables` vuelve a tomarlo y pide otra vez la confirmación (NC-019.15). Al reanudar rige NC-019.15. `append` no es destructiva (ajustado 2026-12-28, Analyze, AN-13; ajustado 2026-12-29, segundo Analyze, ER-06).
- **FR-014** (sin DDL de estructura): Ningún DDL de estructura (`CREATE`, `ALTER`, `DROP`, renombrados) DEBE ejecutarse sobre las tablas emparejadas. Las tablas auxiliares del Run (ledger `_dbm_batch_ledger`, NC-007.12 y NC-007.16; tablas de control; la copia de respaldo `_dbm_bak_*` de NC-019.12) siguen sus propias reglas, quedan exceptuadas de esta regla como objetos auxiliares y no cuentan como estructura emparejada. Con `targetMode: existing` se saltean además las fases `schema`, `constraints_indexes`, `sequences` y `programmable_objects` y no se resincronizan identity ni secuencias en las tablas emparejadas (NC-007.17).
- **FR-015** (sin transformaciones): No se unen ni parten columnas ni tablas y no hay expresiones. Es 1:1 (NC-019.6).

**Plan, revalidación e integridad**
- **FR-016** (el par forma parte del plan): `TableMapping` y `ColumnMapping` (006) DEBEN llevar el destino elegido y el origen del emparejamiento (`suggested`/`confirmed`). El plan DEBE guardar `targetMode` (`derived` por defecto o `existing`). Todo esto entra al hash del plan, al export JSON (con `planSchemaVersion` subido; un plan viejo sin el campo se lee como `derived`) y a las plantillas de 016 (NC-019.8).
- **FR-017** (revalidación): Antes de ejecutar, el preflight de 007 DEBE volver a introspeccionar el destino. Si cambió una tabla o columna emparejada, DEBE rechazar con `PLAN_CHANGED` (motivo `target_schema_changed`). Antes de empezar cada tabla DEBE recalcularse su huella de destino; si cambió, la tabla se detiene con `TARGET_SCHEMA_CHANGED` (NC-019.7).
- **FR-018** (integridad por pares): La validación de 008 DEBE comparar por los pares y solo sobre lo cargado por este Run, según la estrategia (NC-019.11; en `append` y `upsert`, por lote según 008 NC-008.11) (ajustado 2026-12-29, segundo Analyze, ER-06).
- **FR-019** (reporte): El reporte de 002 DEBE incluir una sección con los pares, las columnas sin pareja, los avisos y quién confirmó cada par.
- **FR-020** (Revisión): La Revisión DEBE mostrar los pares, las columnas sin pareja de los dos lados y los avisos de la Historia 4, y bloquear la confirmación mientras haya un par `suggested`, un par bloqueado o una columna del destino sin pareja que no se pueda dejar así.
- **FR-021** (plantillas y CLI): La plantilla de 016 DEBE guardar los pares por nombre; al instanciar se revalidan. La CLI NO DEBE confirmar sugerencias: un plan con pares `suggested` es entrada inválida (NC-019.8).

**Transversales**
- **FR-022** (arquitectura): La sugerencia por nombre y la evaluación de compatibilidad DEBEN vivir en `domain`/`application`, sin `if/switch` por motor; la compatibilidad sale de la matriz de 004 y de las *capabilities* del plugin (NC-019.9).
- **FR-023** (UI): Los componentes reutilizables DEBEN ir en `src/frontend/shared-ui/` (agnósticos, `OnPush`, con prueba aislada y `axe-core`) y solo la página de la feature conecta el store y la Facade. Tokens e i18n, estados vacío/carga/error y WCAG 2.2 AA. Ninguna acción destructiva con un clic ni con Enter.
- **FR-024** (contratos y memoria): Los canales IPC DEBEN validarse con Zod. La introspección del destino y la evaluación de pares DEBEN tener memoria acotada: listas paginadas, nunca todo el catálogo en un solo mensaje cuando el catálogo es grande. Toda operación acepta `AbortSignal`.

### Entidades clave
- **ObjectPair** (de 018 FR-002): objeto de origen, objeto de destino y pares de columnas. Esta feature **reutiliza** el mismo tipo y agrega el origen del emparejamiento (`suggested`/`confirmed`).
- **TableMapping / ColumnMapping** (006): ganan el destino elegido y el origen del emparejamiento.
- **PairVerdict**: resultado de evaluar un par de columnas (`accepted`, `blocked`, con motivos: tipo, largo, precisión, escala, nulabilidad, «no verificable»).
- **TargetSchemaSnapshot**: introspección del destino y su huella (la normalización de 007 FR-015).
- **TargetMode**: `derived` (hoy) o `existing`.

## Criterios de éxito *(obligatorio)*
- **SC-001**: Con el check apagado, la suite de 006 y 007 pasa **sin cambios** y el plan exportado es equivalente salvo `planSchemaVersion` y `targetMode: derived`.
- **SC-002**: La tabla de pares de la Historia 3 (aceptados y bloqueados) da el resultado esperado en el 100 % de los casos, en todos los pares de motores de la matriz de pruebas.
- **SC-003**: Ninguna sugerencia se acepta sola: un plan con un par `suggested` no se confirma en el 100 % de los casos, ni desde la UI ni desde la CLI.
- **SC-004**: Con el modo activo, el registro de sentencias de la prueba tiene **cero** DDL de estructura sobre las tablas emparejadas y **cero** escrituras antes de la confirmación.
- **SC-005**: Un cambio en una tabla o columna emparejada entre la Revisión y el preflight produce `PLAN_CHANGED` en el 100 % de los casos.
- **SC-006**: **Propiedad**: para un par origen-destino aceptado y una carga con `truncate_and_load`, la validación de 008 da `verified` y los valores en las columnas emparejadas son iguales a los del origen en todos los pares de la matriz.
- **SC-007**: El paso con 1.000 tablas y 100 columnas por tabla sugiere y evalúa en menos de 2 s en el hardware de referencia (NC-007.9) *(meta provisoria; se mide y se registra en `documentation/DECISIONS.md`)*.

## Supuestos
- Las features 004, 006, 007, 008 y la UI de 010 están entregadas (Etapas 3 a 6 de `documentation/ROADMAP.md`).
- La **estructura** del destino la mantiene otro sistema o una persona: esta feature solo carga datos.
- Un Run migra de un origen a un destino por vez (007); los pares valen para ese par de bases.
- El plugin del destino sabe llevar el tipo nativo de una columna introspeccionada a su tipo canónico (004 FR-004); T004 lo verifica.

## Aclaraciones (todas resueltas)
- [RESUELTO 2026-12-19: NC-019.1 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* El modo es un **check opt-in** («Mapear a un destino existente») en el paso de mapeo del wizard, **apagado por defecto**. El plan guarda `targetMode`. Sin el check, todo sigue como hoy; ninguna spec anterior cambia su comportamiento por defecto.]
- [RESUELTO 2026-12-19: NC-019.2 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Con el check, el destino se introspecciona (solo lectura) y la persona ve dos listas: tablas y columnas del origen y del destino real. Empareja tabla a tabla y columna a columna, 1:1, y solo elige objetos existentes. La sugerencia inicial es por nombre igual sin distinguir mayúsculas y sin prefijo de esquema; con más de una coincidencia no se sugiere. Un par sugerido queda `suggested` hasta que la persona lo confirma; un plan con pares `suggested` no se confirma.]
- [RESUELTO 2026-12-19: NC-019.3 — *(**ratificada por Gerardo el 2026-12-19** en la tarjeta de decisión: «Compatible y sin pérdida»)* Regla de tipos: se acepta un par si el tipo destino es el mismo o **contiene** al del origen sin pérdida según la matriz de 004 (`varchar(50)` → `varchar(100)`, `int` → `bigint`, `decimal(10,2)` → `decimal(12,2)`). `LOSSY` y `UNSUPPORTED` **bloquean** el par con el motivo (tipo, largo, precisión, escala, nulabilidad); no hay «aceptar igual». Nulabilidad: origen que acepta `NULL` con destino `NOT NULL` se bloquea siempre (sin excepciones por filtro o perfil de datos, para mantenerlo simple).]
- [RESUELTO 2026-12-19: NC-019.4 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Columna del origen sin pareja: no se migra y se advierte en Revisión. Columna del destino sin pareja: debe aceptar `NULL`, tener `DEFAULT`, ser *identity*/autogenerada o calculada; si no, bloquea el plan. Una columna del destino *identity* o calculada no se puede elegir como destino salvo que el motor declare la *capability* `writableGeneratedColumns` (insertar explícito); entonces se permite y se avisa.]
- [RESUELTO 2026-12-19: NC-019.5 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Estrategias permitidas (destructivas y requisitos: NC-019.12): solo `append`, `upsert` y `truncate_and_load` (cargan sobre una tabla existente sin recrearla). `create`, `drop_and_create` y `staging_swap` no se ofrecen porque reemplazan la estructura. Por defecto `append`, la única que no borra ni pisa datos. `upsert` exige la clave de conflicto emparejada con una PK o única del destino. `truncate_and_load` es destructiva: confirmación reforzada de 006 Historia 4. Ningún DDL de estructura sobre las tablas emparejadas; las tablas auxiliares del Run siguen sus reglas.]
- [RESUELTO 2026-12-19: NC-019.6 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Sin transformaciones: no se unen ni parten columnas ni tablas y no hay expresiones. La idea queda separada en `documentation/IDEAS.md` (I-010).]
- [RESUELTO 2026-12-19: NC-019.7 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Revalidación: el hash del plan incluye la huella del destino de cada tabla emparejada (la normalización de 007 FR-015 aplicada al destino). El preflight vuelve a introspeccionar; si difiere, `PLAN_CHANGED` con motivo `target_schema_changed`. Como 007 hace con el origen, antes de empezar cada tabla se recalcula la huella del destino y, si cambió, esa tabla se detiene con `TARGET_SCHEMA_CHANGED`. Se reutiliza `PLAN_CHANGED` en vez de un código nuevo para el preflight; el único código nuevo es el de por tabla.]
- [RESUELTO 2026-12-19: NC-019.8 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Contrato del plan: `TableMapping` y `ColumnMapping` ganan `target` (objeto elegido) y `pairOrigin` (`suggested`/`confirmed`, con quién y cuándo confirmó). Se reutiliza `ObjectPair` de 018 FR-002 como tipo de la pareja (objeto de origen, objeto de destino, pares de columnas); 019 solo le agrega `pairOrigin`. Entra al `previewHash`, al export JSON (`planSchemaVersion` + 1; un plan viejo se lee como `derived`), a las plantillas de 016 (pares por nombre, revalidados al instanciar) y al reporte de 002. 018 puede comparar «desde un plan» usando esos mismos pares. La CLI nunca confirma sugerencias.]
- [RESUELTO 2026-12-19: NC-019.9 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Arquitectura (Art. II 1.10.0, Art. XVIII 1.9.0): la evaluación de compatibilidad es una función pura de `domain` con **Strategy por composición**, una variante por familia de tipo canónico (texto, entero, decimal, fecha/hora, binario), con la misma suite de *contract tests*; la compatibilidad de tipos nativos sale de la matriz y las *capabilities* del plugin, sin `if/switch` por motor. El algoritmo de sugerencia por nombre es genérico: módulo `src/backend/lib/name-pairing/` (recibe la función de normalización por parámetro, no conoce tablas ni motores). La UI usa Atomic Design: molécula de fila de emparejamiento y organismo de dos listas en `shared-ui/`; la página de la feature conecta el store. Contratos IPC con Zod. **Sin dependencias nuevas.**]
- [RESUELTO 2026-12-19: NC-019.10 — *(opción recomendada; ratificada por Gerardo el 2026-12-26)* Ubicación: **Etapa 12**, segunda feature (018 → **019** → 016 → 017). Necesita 004, 006, 007, 008 y la UI de 010 (Etapas 3 a 6) y reutiliza `ObjectPair` de 018. Va antes de 016 porque las plantillas y la CLI de 016 tienen que guardar y validar los pares desde el principio, y no depende de 017 (que hoy no usa este modo; ver «Contradicciones encontradas»). Entra en la Etapa 12 y no en una etapa propia porque comparte dependencias y la campaña final (Etapa 11) con 016 a 018.]
- [RESUELTO 2026-12-19: NC-019.11 — *(opción recomendada; ratificada por Gerardo el 2026-12-26; agregada por el agente al detectar que 008 supone un destino creado por el Run)* Integridad con datos previos en el destino. El preflight guarda el conteo del destino antes de empezar (`rowsBefore`, una vez por tabla salvo el caso de reproceso de NC-019.15, en `run_table.target_rows_before`). `truncate_and_load`: igual que hoy (L0 y digests sobre toda la tabla). `append` y `upsert`: se valida cada lote al confirmarlo, comparando por los pares (008 NC-008.11). Sin clave en el destino (`append` sobre una tabla sin PK, o sin ninguna clave única completa entre las columnas emparejadas, 008 NC-008.11): solo el conteo delta. Se compara el conteo final con `rowsBefore` + filas cargadas. **Menor** → `mismatch`. **Mayor** → `verified_with_warnings` («hay filas de más; pueden ser escrituras ajenas»). Igual → el resultado máximo también es `verified_with_warnings`. Si esa tabla no tiene PK ni clave única, Revisión avisa «no se puede reanudar» y una interrupción la deja en `manual_intervention_required` (007 NC-007.20 (b)) (ajustado 2026-12-28, Analyze, AN-01). Requiere una enmienda de 008 (tarea T003). Ajustada por NC-019.13 (reauditoría): en `append` y `upsert`, L0 compara solo las filas cargadas por el Run (ajustado 2026-12-21, tercera auditoría, H-08; ajustado 2026-12-28, Analyze) (ajustado 2026-12-29, segundo Analyze, ER-06).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría): NC-019.12 — Estrategias destructivas sobre tablas emparejadas (hallazgo 2): según NC-007.13, `truncate_and_load` y `upsert` (sobrescribe) son destructivas; `append` no. Sobre tablas emparejadas exigen (a) **backup verificado**, nativo o copia `_dbm_bak_*` (la copia queda exceptuada de FR-014 como objeto auxiliar, igual que el ledger); (b) **congelar las escrituras**: siempre, la confirmación tipada de la persona de que el otro sistema está detenido (NC-019.15); (c) en producción, todo lo de 009 (FR-003 de 009: backup verificado o `staging_swap`, que acá no se ofrece, así que backup). `append` no exige backup. El rollback sigue 007 NC-007.25: `truncate_and_load` y `upsert` restauran el backup verificado, tras comparar el conteo con `run_table.target_rows_final` y pedir confirmación tipada si cambió o falta; `append` es «no reversible». (ajustado 2026-12-28, Analyze, AN-13) (ajustado 2026-12-29, segundo Analyze, ER-13)]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría): NC-019.13 — Integridad en destino existente (hallazgo 23): L0 y los digests comparan solo las filas cargadas por el Run, no por rango. Con `append` y `upsert`, la comprobación por conjunto de claves es la de 008 NC-008.11: por lote, al confirmarlo, con sus claves todavía en memoria, porque ni el ledger ni ningún registro guarda claves por fila. Con `truncate_and_load`, como la persona confirmó que el otro sistema está detenido (NC-019.12, NC-019.15), vale el conteo total. Sin clave, con `append`, rige la comparación de conteo de NC-019.11: menos filas es `mismatch` y filas de más es `verified_with_warnings`. Ver NC-008.8, NC-008.11 y NC-007.17. (ajustado 2026-12-21, tercera auditoría, H-08; ajustado 2026-12-28, Analyze, AN-13) (ajustado 2026-12-29, segundo Analyze, ER-06)]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría): NC-019.14 — Enmiendas a 006, 007 y 008 (hallazgo 14): con `targetMode: existing` el Run saltea las fases `schema`, `constraints_indexes`, `sequences` y `programmable_objects` para las tablas emparejadas y no resincroniza identity ni secuencias; el paso de mapeo y la Revisión muestran el modo. Escritas como NC-006.7, NC-007.17 y NC-008.8.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-13; pendiente de ratificar por Gerardo): NC-019.15 — **Congelar es una confirmación, no un bloqueo.** `TargetLock` (007 FR-014) es cooperativo: no frena a otro sistema. Para `truncate_and_load` y `upsert` sobre tablas emparejadas se exige **siempre** la confirmación tipada de que el otro sistema está detenido, registrada en `run_confirmation`. La app dice en pantalla que no puede impedir escrituras ajenas. `rowsBefore` se toma **una vez por tabla** y se compara **solo antes del primer efecto** de esa tabla. Si cambió, el código es `TARGET_ROWS_CHANGED`: la tabla no escribe nada, queda `failed` y las demás siguen. Si una tabla quedó así **antes del primer efecto**, `rerunFailedTables` vuelve a tomar `rowsBefore` y pide otra vez la confirmación tipada de que el otro sistema está detenido. **Al reanudar**, una tabla sin ningún efecto registrado (ninguna intención de truncar, de descartar ni de cargar) sigue comparando con `rowsBefore`. Una tabla con efectos no usa esa comparación. Con `truncate_and_load` (en `existing` y en `derived`), antes de volver a truncar o de seguir se resuelven los lotes inciertos y se compara el conteo actual con las filas confirmadas de la generación vigente. Si el `TRUNCATE` quedó con intención y sin resultado, son válidos el conteo confirmado de la generación anterior, `rowsBefore` (solo si era el primer truncado) y 0. Si el descarte de un chunk quedó con intención y sin resultado, vale todo conteo entre «sin las filas de ese chunk» y «con las de la generación anterior». Si difiere: aviso y confirmación tipada; en modo desatendido no hay a quién preguntar, así que la tabla queda `failed` con `TARGET_ROWS_CHANGED`. Con `append` y `upsert`, en una tabla con efectos, el conteo no se compara al reanudar: lo cubre la validación por lote de 008 NC-008.11. Límite declarado: el conteo no detecta cambios que no alteran la cantidad de filas. (ajustado 2026-12-29, segundo Analyze, ER-06)]

## Contradicciones encontradas
- **`LOSSY` bloquea, no se reconoce** (NC-019.3, ratificada por Gerardo el 2026-12-19): 006 Historia 2.2 y 004 FR-006 permiten continuar reconociendo explícitamente una conversión `LOSSY`. Este modo la bloquea porque el pedido de Gerardo exige el mismo tipo. Es una excepción de este modo, ya decidida; no queda nada pendiente.
- **Renombrado de 006**: 006 Historia 2.3 describe el renombrado como edición libre validada contra colisiones. Con el modo activo, el nombre del destino **se elige** de lo que existe y no se escribe. Con el modo apagado sigue valiendo 006 sin cambios. Hace falta anotarlo en 006 (hecho como nota «ampliado» en FR-003) y aclararlo en `/speckit-clarify` (T003).
- **Estrategias de 006/007**: 006 Historia 2.1 dice que por tabla se ofrecen «las estrategias que soporta el destino», con `staging_swap` recomendada. En este modo la recomendada es `append` y tres estrategias no se ofrecen. Es un recorte por modo, no por motor; anotado en NC-006.8 (ampliada, tercera auditoría, H-11).
- **007 NC-007.12 (caso 5)**: para destinos sin ledger resuelve un lote incierto con «rango vacío en una tabla o *staging* creado por este Run → no confirmado». En este modo las tablas **no** las crea el Run, así que ese caso cae en `manual_intervention_required`. Enmendado en NC-007.19 (007, tercera auditoría, H-11); queda para la prueba de caos.
- **007 FR-015**: la huella de esquema solo está definida para el origen. Esta feature la aplica también al destino emparejado (NC-019.7); confirmado en NC-007.19 (007, tercera auditoría, H-11).
- **008**: la spec supone que el destino de una tabla lo creó el Run (L0 compara conteos totales) y no menciona pares. NC-019.11 propone la regla y pide una enmienda.
- **017**: una cadena incremental (carga inicial y deltas) sobre un destino existente no está prevista en 017. 019 no la cubre: 017 sigue con `derived` hasta que se aclare por `/speckit-clarify`.
- **Nombre de la huella**: 007 FR-015 la llama «huella de esquema»; 018 FR-003 usa «introspección normalizada». Se usan como sinónimos; no hay conflicto de fondo.