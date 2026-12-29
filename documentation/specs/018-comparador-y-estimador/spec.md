# Especificación de Feature: Comparador de esquemas y datos, y estimador de tiempo y volumen

**Rama de feature**: `018-comparador-y-estimador`
**Creada**: 2026-12-19
**Estado**: Borrador — **añadida por pedido de Gerardo (2026-12-19); se entrega en la Etapa 12 de `documentation/ROADMAP.md`, primera de las cuatro features de esa etapa (018 → 019 → 016 → 017)** (amplía el alcance del spec original; ver `.specify/memory/supersede.md`)
**Entrada**: Gerardo pidió aplicar a los spec las mejoras que se le propusieron. Esta feature cubre dos: (5) un **comparador** de esquemas y datos entre origen y destino, sin migrar nada, y (6) un **estimador** de tiempo y volumen que se calcula en el preflight, antes de arrancar.

> Se apoya en la integridad de [008](../008-integridad-de-datos/spec.md) (digests por chunk, Merkle, codificación canónica), en el motor y el preflight de [007](../007-motor-de-migracion/spec.md), en las reglas de producción de [009](../009-produccion-segura/spec.md) y en el generador de reportes y la traza de [002](../002-trazabilidad-y-reportes/spec.md). Decisión de diseño: [ADR-0022](../../adr/0022-comparador-y-estimador.md).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — Comparar el esquema de origen y destino (P1)
Como operador quiero ver qué difiere entre el esquema del origen y el del destino sin migrar nada, para saber qué falta, qué sobra y qué cambió antes de decidir.

**Por qué esta prioridad**: es lo más barato de comparar y evita sorpresas. Además es la base de las historias siguientes.

**Prueba independiente**: dos bases con diferencias conocidas (una columna de más, un tipo distinto, un índice faltante). El reporte las lista todas y ninguna más.

**Escenarios**:
1. **Dado** una columna que existe en el origen y no en el destino, **cuando** comparo, **entonces** aparece como `only_in_source` con su tipo y su nulabilidad.
2. **Dado** `varchar(50)` en el origen y `text` en el destino, **cuando** comparo, **entonces** la diferencia se clasifica con la matriz de compatibilidad de 004 (`compatible` si es seguro, `different` si hay pérdida) y dice por qué.
3. **Dado** un procedimiento almacenado que está en un lado y no en el otro, **cuando** comparo, **entonces** se informa solo su **presencia**; no se compara el cuerpo (cada motor lo escribe distinto).
4. **Dado** dos esquemas idénticos, **cuando** comparo, **entonces** el resultado es «sin diferencias» y lo dice de forma explícita (no una lista vacía muda).

### Historia 2 — Comparar los datos por niveles (P1)
Como operador quiero comparar los datos de origen y destino por niveles, de lo barato a lo caro, y llegar hasta la fila que difiere sin ver los valores.

**Por qué esta prioridad**: responde «¿está igual?» sin migrar, y es el mismo motor que 017 usa para detectar borrados.

**Prueba independiente**: migrar una tabla, alterar 1 valor en el destino y comprobar que el comparador localiza esa fila por su clave, sin mostrar el valor.

**Escenarios**:
1. **Dado** dos tablas con el mismo conteo, **cuando** corro el nivel L0, **entonces** informa «conteos iguales» y sigue con L1/L2; con conteos distintos informa la diferencia y **igual** sigue (no se corta en el conteo).
2. **Dado** un chunk cuyo digest difiere, **cuando** corre el diff por fila, **entonces** lista las claves **faltantes** (en origen y no en destino), **sobrantes** (en destino y no en origen) y **distintas** (en ambos, con distinto contenido), con los **nombres de las columnas** que difieren.
3. **Dado** que no activé la opción de valores, **cuando** abro el reporte, **entonces** veo claves y nombres de columna, nunca valores.
4. **Dado** una columna marcada como sensible, **cuando** activo la opción de valores, **entonces** esa columna sigue sin mostrar valores.
5. **Dado** una tabla sin clave primaria, **cuando** comparo, **entonces** se aplica NC-008.4: digest por cubos (con el tope de NC-008.9) y comparación de multiconjuntos de hashes de fila (se informan filas sobrantes y faltantes con conteo, sin clave).
6. **Dado** una comparación recién hecha sobre una migración recién validada (008), **cuando** comparo, **entonces** el resultado es **cero diferencias**.

### Historia 3 — Dejar constancia: traza, reporte y borrador de plan (P1)
Como operador y como auditor quiero que cada comparación quede registrada y que genere un reporte, y poder pedir un plan para cerrar las diferencias.

**Escenarios**:
1. **Dado** una comparación terminada, **cuando** miro la traza, **entonces** hay una operación `compare` con su intención registrada antes del primer efecto y su HMAC (002).
2. **Dado** una comparación terminada, **cuando** exporto, **entonces** obtengo HTML, PDF o JSON con el generador de 002.
3. **Dado** diferencias de datos en tablas con clave, **cuando** pido «generar borrador de plan», **entonces** obtengo un plan de sincronización que **no se ejecuta solo**: entra a Revisión y a la confirmación normales (006).
4. **Dado** un script de CI, **cuando** corre `dbmigrator-cli compare`, **entonces** obtiene el resultado en texto o `--json` y un código de salida (NC-018.9). El comando lo implementa 016 (016 T065).

### Historia 4 — Estimar tiempo y volumen antes de arrancar (P2)
Como operador quiero saber cuánto va a tardar, cuántos bytes mueve y cuánto espacio necesita el destino, y cuándo terminaría con mis ventanas de mantenimiento, para decidir con datos.

**Por qué esta prioridad**: ayuda a decidir, pero la migración funciona sin ella.

**Prueba independiente**: un plan de prueba con estadísticas conocidas; la estimación da filas, bytes y un rango de duración coherentes, y una fecha de fin que respeta las ventanas.

**Escenarios**:
1. **Dado** un plan de 40 tablas, **cuando** corre el preflight, **entonces** muestra por tabla las filas, los bytes y el espacio necesario en el destino, incluyendo el *staging* y las copias `_dbm_bak_*` según la estrategia.
2. **Dado** una estimación, **cuando** la leo, **entonces** es siempre un **rango** (p50 y p90) con la etiqueta «estimación»; nunca un número único.
3. **Dado** ventanas de mantenimiento de 22:00 a 06:00, **cuando** la duración p50 es de 14 horas, **entonces** la app muestra la fecha y la hora estimadas de fin en mi zona horaria, contando las pausas entre ventanas.
4. **Dado** una estrategia que no puede pausar y una estimación que no entra en la ventana, **cuando** corre el preflight, **entonces** muestra un aviso (no un bloqueo).
5. **Dado** un espacio insuficiente en el destino, **cuando** corre el preflight, **entonces** lo bloquea el chequeo que ya existe (007); el estimador solo aporta el número.

### Historia 5 — Calibrar el estimador con corridas reales (P2)
Como operador quiero que el estimador aprenda de mis corridas anteriores, para que cada estimación se parezca más a lo que pasa en mi red y en mis servidores.

**Escenarios**:
1. **Dado** un Run terminado, **cuando** cierra, **entonces** se guarda en la App DB la duración real contra la estimada, las filas y los bytes escritos y el tiempo de escritura, por par de motores y por equipo (ajustado 2026-12-29, revisión independiente, RI-13).
2. **Dado** al menos cinco muestras para un par de motores en este equipo, **cuando** estimo otra corrida de ese par, **entonces** se aplica un factor de corrección simple y la estimación lo indica («calibrada con N corridas»).
3. **Dado** menos de cinco muestras, **cuando** estimo, **entonces** no se aplica el factor de corrección. Con 0 muestras la etiqueta dice «sin medir»; con 1 a 4, «pocas muestras» (NC-018.6) (ajustado 2026-12-29, revisión independiente, RI-14).

### Casos límite
- **Sistema vivo**: origen o destino cambian mientras se compara. No es una foto atómica. El reporte lo dice y ofrece volver a leer **solo** los chunks distintos (NC-018.4).
- **Tabla sin clave**: NC-008.4 (cubos y multiconjuntos); el diff no puede dar «claves», da conteos de filas sobrantes y faltantes.
- **Tipos no verificables** (tipo desconocido, XML que un lado no canonicaliza igual): NC-008.5; esa columna no se compara byte a byte, la tabla queda como máximo `verified_with_warnings` y el reporte lo dice. Un tipo desconocido pide aceptación explícita antes de comparar.
- **Estadísticas ausentes o viejas** (motor sin estadísticas, tabla nunca analizada, estadísticas de hace semanas): el estimador lo marca con confianza «baja» y ensancha el rango; el conteo exacto es opcional (NC-018.8). Nunca ejecuta `ANALYZE` ni equivalentes en el origen.
- **Destino vacío o inexistente**: toda la tabla es `only_in_source`; no es un error.
- **Un lado `production` y fuera de ventana**: la comparación de datos no arranca (o se pausa con checkpoint) hasta que abra la ventana (NC-018.5).
- **Comparación cancelada o con falla de lectura a mitad**: queda `cancelled` o `failed` con el avance parcial marcado como **parcial**; nunca se muestra como «sin diferencias».
- **Compara motores distintos**: se compara el valor canónico (008), no los bytes nativos; una pérdida aceptada de antemano (`LOSSY`) se informa como diferencia `compatible`, no como error.

## Requisitos *(obligatorio)*

### Requisitos funcionales
**Comparador**
- **FR-001** (solo lectura en los dos lados): El comparador DEBE abrir **origen y destino de solo lectura**. No ejecuta DDL ni DML, no crea tablas de control, ledger ni objetos auxiliares, no toma el bloqueo de escritura del destino (007 FR-014) y no modifica estadísticas. Las sesiones se abren en modo solo lectura del motor, y la prueba usa usuarios sin permiso de escritura en ambos lados.
- **FR-002** (qué se compara): El comparador DEBE permitir elegir pares de objetos **desde un plan**, **desde una plantilla** (feature 016, ranuras ya ligadas a perfiles; esa fuente la implementa 016: **movida a 016 T067**, NC-016.15) o **por nombre**, con renombrados explícitos de objeto y de columna. Los identificadores van siempre por `quoteIdent` sobre la lista blanca introspectada. Desde un plan o una plantilla, el comparador aplica el **filtro de filas del plan** al leer el **origen**, en todos los niveles y en el conteo L0. El destino se lee entero (un filtro SQL libre no se puede traducir): lo que sobra se informa como siempre. El reporte muestra el filtro usado. Por nombre no hay filtro. Las filas rechazadas de una migración (007 NC-007.29) salen como faltantes, con esa explicación si se compara desde el plan y su Run está en la traza (ajustado 2026-12-29, tercer Analyze, TA-10). *(ampliado: feature 019, 2026-12-19 — `ObjectPair` es también el tipo de los pares del mapeo a un destino existente; vive en un lugar neutral (`src/backend/domain/pairing/`, lo crea 018 T004) y 019 le suma un campo `pairOrigin` que el comparador ignora; «desde un plan» usa los pares del plan; ver `documentation/specs/019-mapeo-a-destino-existente/spec.md`)*
- **FR-003** (esquema): La diferencia de esquema DEBE salir de la **introspección normalizada** (la misma de la huella de 007 FR-015): columnas, tipos, nulabilidad, clave primaria, índices, restricciones y *collation*. Los objetos programables (procedimientos, funciones, vistas, *triggers*) se comparan solo por **presencia**.
- **FR-004** (clasificación): Cada diferencia DEBE tener una clase: `only_in_source`, `only_in_target`, `different`, `compatible` (diferencia esperada según la matriz de compatibilidad de 004, p. ej. un `LOSSY` aceptado) o `not_comparable` (con el motivo). Los tipos entre motores distintos se comparan con la matriz de 004.
- **FR-005** (datos por niveles): La comparación de datos DEBE reutilizar 008: L0 conteos; L1/L2 digests por chunk con la codificación canónica (`documentation/CANONICAL_ENCODING.md`) y árbol de Merkle por tabla. Los niveles se eligen por tabla; el comparador corre L0 primero y baja de nivel solo donde hace falta. Sin plan (por nombre o desde plantilla), el tipo canónico de cada par de columnas es el común sin pérdida de 008 NC-008.10; si no hay, se informa diferencia de tipo, esa columna queda fuera del digest y la comparación no puede terminar `completed` (queda `completed_with_warnings`) (ajustado 2026-12-28, Analyze, AN-12).
- **FR-006** (diff por fila): En los chunks cuyo digest difiere, el comparador DEBE localizar por sub-rangos (`LocateDivergentRows`, 008 FR-005) y listar claves **faltantes**, **sobrantes** y **distintas**, con los nombres de las columnas que difieren. La memoria queda acotada al tamaño de un chunk: nunca se cargan las claves de toda la tabla.
- **FR-007** (casos de 008): Para tablas sin clave aplica NC-008.4 y para tipos no verificables NC-008.5. El resultado por tabla usa `verified`, `verified_with_warnings` o `mismatch` de 008 FR-008, más `partial` cuando la comparación se cortó.
- **FR-008** (valores ocultos por defecto): El resultado y el reporte DEBEN mostrar **claves y nombres de columna**, no valores. Los valores solo se incluyen si la persona lo activa, nunca para columnas marcadas sensibles, y solo en un reporte cifrado (002 FR-015, NC-018.3); nunca en la terminal, tampoco interactiva. Con `sensitiveData = true`, o con alguna columna marcada sensible, las claves se muestran siempre como HMAC (no cifradas) en todas las salidas, traza incluida (002 FR-003, NC-018.13) (ajustado 2026-12-28, Analyze, AN-20).
- **FR-009** (no atómico): Cuando origen o destino pueden estar recibiendo escrituras, el reporte DEBE decir que la comparación no es atómica. DEBE ofrecer **volver a comparar una vez** los chunks distintos; es una relectura, no un reintento de escritura (NC-018.4).
- **FR-010** (producción): Cuando un lado es `production`, el comparador DEBE respetar el Load Governor y las ventanas de mantenimiento (009 FR-004, FR-008), con las mismas reglas de lectura segura que el origen (sesión de solo lectura, `lock_timeout` corto, prioridad baja donde exista).
- **FR-011** (traza y reporte): Cada comparación DEBE registrarse en el TraceStore como operación `compare` (002) con la intención antes del primer efecto, el HMAC de sus digests y del resumen final, y producir un reporte HTML, PDF o JSON con el generador de 002. El reporte no incluye datos de filas salvo FR-008 (NC-018.1).
- **FR-012** (borrador de plan): A partir de las diferencias, el comparador PUEDE generar un **borrador de plan** de sincronización. El borrador pasa siempre por Revisión y por la confirmación de 006; nunca se ejecuta directamente (NC-018.10).
- **FR-013** (dónde está disponible): El comparador DEBE estar en la UI, en la CLI de 016 (`compare`) y como servicio reutilizable por 017 para detectar borrados (puerto `ChunkDiffService`, FR-023).

**Estimador**
- **FR-014** (cuándo corre): El estimador DEBE correr en el preflight (007 FR-013) y **a pedido**, sin escribir en ningún lado. Lee del origen con las mismas reglas de lectura segura de 009. Sin velocidad medida DEBE dar un rango amplio marcado «sin medir», nunca un número único (NC-018.12) (ajustado 2026-12-29, segundo Analyze, ER-30).
- **FR-015** (volumen por tabla): Por tabla DEBE calcular: **filas** (desde las estadísticas del motor, rápido; conteo exacto opcional), **bytes** (tamaño promedio de fila × filas; los LOB aparte) y el **espacio necesario en el destino**, que incluye el *staging* (`_dbm_stage_*`), las copias `_dbm_bak_*` (NC-007.6) y el ledger (NC-007.12) según la estrategia elegida.
- **FR-016** (duración por fase): La duración DEBE calcularse **por fase** con la parte de **lectura** de `plan:measureSpeed` (007 FR-013; NC-018.12) (ajustado 2026-12-28, Analyze, AN-19), el modelo de fases y pesos de NC-007.3, la validación L2 (relectura del destino) y el tope del Load Governor. La velocidad de escritura sale solo de la calibración histórica; sin historia, «sin medir» (NC-018.12) (ajustado 2026-12-29, segundo Analyze, ER-30).
- **FR-017** (fin con ventanas): Con ventanas de mantenimiento, el estimador DEBE calcular la **fecha y la hora estimadas de fin** en la zona horaria de la persona, contando las pausas entre ventanas (009 FR-008).
- **FR-018** (siempre un rango): Toda estimación DEBE mostrarse como **rango p50 y p90**, con la etiqueta «estimación» y su confianza (alta, media o baja). Nunca un número único.
- **FR-019** (calibración): Al terminar cada Run DEBE guardarse en la App DB la duración real contra la estimada, las filas y los bytes escritos y el tiempo de escritura (de ahí sale la velocidad de escritura, NC-018.12), por par de motores y por equipo (ajustado 2026-12-29, revisión independiente, RI-13). Se corrige con un factor simple (sin aprendizaje automático) con las reglas de NC-018.7.
- **FR-020** (avisos): El preflight DEBE avisar cuando la estimación excede la capacidad de las ventanas y la estrategia no puede pausar. El espacio insuficiente lo sigue bloqueando el preflight de 007; el estimador solo aporta el número.
- **FR-021** (estadísticas): El estimador DEBE tolerar estadísticas ausentes o viejas según NC-018.8: marca la confianza, ensancha el rango y nunca ejecuta `ANALYZE` ni equivalentes.

**Transversales**
- **FR-022** (números): Filas y bytes DEBEN ser `bigint` o *string* decimal; nunca `Number()` sobre ellos. Las fechas de datos nunca son `Date`; las de sesión van en UTC y se convierten a la zona de la persona solo para mostrar.
- **FR-023** (arquitectura): Sin `if/switch` por motor (Art. XVIII). Los puertos son `SchemaComparator`, `ChunkDiffService` y `StatisticsProvider`; el motor declara qué ofrece con *capabilities* (por ejemplo, estadísticas de tabla). Las variantes (comparar esquema, datos, estimar) son Strategy por composición.
- **FR-024** (memoria y cancelación): Toda operación DEBE ser O(1) en memoria y aceptar `AbortSignal`. No hay reintento automático: una lectura que falla se informa, y la recomparación (FR-009) es una acción de la persona.
- **FR-025** (UI): Las pantallas de comparación y estimación DEBEN usar tokens e i18n, tener estados vacío, carga y error, cumplir WCAG 2.2 AA y mostrar el aviso de «no atómico» y la etiqueta «estimación» de forma visible.

### Entidades clave
- **ComparisonSpec**: pares de objetos, niveles, opciones (valores, recomparar), perfiles de origen y destino.
- **ObjectPair**: objeto de origen, objeto de destino, renombrados.
- **SchemaDifference**: objeto, elemento, clase (FR-004), detalle.
- **TableComparison**: resultado por tabla (`verified`, `verified_with_warnings`, `mismatch`, `partial`), conteos, raíz de Merkle.
- **RowDifference**: clave (HMAC si corresponde, NC-018.13), clase (`missing`, `extra`, `changed`), columnas distintas, valores (solo con opt-in).
- **CompareReport**: reporte de la operación `compare`.
- **Estimate / TableEstimate / PhaseEstimate**: filas, bytes, espacio, rango p50/p90, confianza, fecha de fin.
- **CalibrationSample / CalibrationFactor**: estimado, real, filas y bytes escritos, tiempo de escritura, par de motores, equipo, factor.

## Criterios de éxito *(obligatorio)*
- **SC-001**: **Propiedad**: para toda migración recién validada en `verified` (008), comparar origen y destino desde su plan, con el filtro de su plan, da **cero diferencias** (ajustado 2026-12-29, tercer Analyze, TA-10), en todos los pares de motores de la matriz de pruebas. Se excluyen `append` y `upsert` sobre tablas que ya tenían filas: ahí el destino puede tener filas que el origen no (ajustado 2026-12-29, segundo Analyze).
- **SC-002**: Una alteración de 1 byte en una fila del destino es detectada y localizada por su clave en el 100 % de los casos de prueba.
- **SC-003**: Con usuarios **solo lectura** en ambos lados, el comparador y el estimador terminan bien y el registro de sentencias de la prueba tiene **cero** sentencias que no sean de lectura.
- **SC-004**: Con valores de dato **canarios** en las tablas, ninguno aparece en la traza, los logs, la consola ni un reporte sin cifrar (HTML, PDF, JSON). Los valores de fila solo aparecen en el reporte cifrado, con la opción explícita y para columnas no sensibles (ajustado 2026-12-29, segundo Analyze).
- **SC-005**: La memoria del proceso no crece al comparar una tabla 10 veces más grande (O(1)).
- **SC-006**: Con calibración (al menos 5 corridas del par de motores), en la matriz de pruebas el tiempo real es menor o igual al p90 en al menos el 90 % de las corridas; se informa aparte qué parte cayó bajo el p50 (NC-018.12) *(meta provisoria; se revisa con la primera medición y se registra en `documentation/DECISIONS.md`)* (ajustado 2026-12-28, Analyze, AN-19).
- **SC-007**: La estimación de un plan de 500 tablas con estadísticas disponibles tarda menos de 5 s en el hardware de referencia (NC-007.9), sin contar `plan:measureSpeed` (se usa uno ya medido o se pide aparte) y sin leer tablas completas *(meta provisoria)* (ajustado 2026-12-28, Analyze, AN-19).

## Supuestos
- Las features 006, 007, 008 y 009 están entregadas (Etapas 4 a 6 de `documentation/ROADMAP.md`).
- Un Run (007) migra de un origen a un destino por vez; la comparación también compara un par de bases por vez.
- La persona puede tener usuarios con permiso de lectura de metadatos; sin ese permiso, el objeto queda `not_comparable` con el motivo.

## Aclaraciones (todas resueltas)
- [RESUELTO 2026-12-19: NC-018.1 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Una comparación **no es un Run** (no mueve datos y no tiene la máquina de estados de 007). Se registra como **operación `compare`** en el TraceStore, con su propio identificador, su intención antes del primer efecto, su HMAC y su estado (`running`, `paused`, `completed`, `completed_with_warnings`, `failed`, `cancelled`; NC-018.14) (ajustado 2026-12-28, Analyze, AN-50). El generador de reportes de 002 la acepta como fuente. 002 está pensado alrededor del Run: hace falta una enmienda de 002 que agregue el tipo de operación (tarea T003). Hasta entonces, sin esa enmienda, no se implementa el registro.]
- [RESUELTO 2026-12-19: NC-018.2 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo; ajustada por NC-008.6 en la reauditoría)* Cada comparación genera su **propia clave HMAC** de 32 bytes en `core`, con el mismo tratamiento que la clave HMAC por Run de NC-008.6 (cifrada en el vault, envuelta por la clave maestra y asociada al id de la operación; se borra con la retención) y el mecanismo de NC-008.1: no se escribe en disco en claro, no va a la traza y viaja al `engine` y a los drivers como las credenciales. Los digests se calculan **siempre con la codificación canónica** de la app; el `ServerSideHasher` (008 FR-007) y el digest nativo (NC-008.2) **no se usan** por defecto porque no llevan la clave y solo protegen contra errores accidentales. Pueden activarse por opción, y el reporte lo marca «solo errores accidentales».]
- [RESUELTO 2026-12-19: NC-018.3 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* **Valores ocultos por defecto.** Con la opción activada, los valores se incluyen **solo** en un reporte cifrado (002 FR-015), nunca para columnas marcadas sensibles y nunca en la traza, los logs ni la terminal. Sin cifrado disponible, la opción no se ofrece. Las claves siguen NC-018.13 (ajustado 2026-12-28, Analyze, AN-20).]
- [RESUELTO 2026-12-19: NC-018.4 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Si un lado está vivo, el reporte dice «comparación no atómica». La persona puede pedir **una** relectura de los chunks que difirieron. Un chunk que difería y en la relectura coincide queda `changed_during_compare` (no cuenta como diferencia, sí se informa). Si sigue distinto, es diferencia. No hay un segundo reintento ni reintento automático. Un snapshot consistente solo se usa si el motor lo ofrece como *capability* de lectura (008, 009 FR-006) y siempre de solo lectura.]
- [RESUELTO 2026-12-19: NC-018.5 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* El comparador **no toma** `TargetLock` (007 FR-014): ese bloqueo es de escritura y el comparador no escribe. Con un lado `production`, la comparación de datos respeta ventanas y Load Governor; fuera de ventana no arranca y, si la ventana se cierra a mitad, se pausa con checkpoint: `compare` guarda el checkpoint, imprime el id de la comparación y sale con **15** (`paused`, reanudable; 016 NC-016.10). Se sigue con `compare --resume <comparisonId>`, que respeta la ventana (cerrada → 60) (ajustado 2026-12-29, tercer Analyze, TA-28). La comparación de **esquema** (solo catálogo) no necesita ventana.]
- [RESUELTO 2026-12-19: NC-018.6 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Definición del rango: **sin historial**, la lectura sale de `plan:measureSpeed`, la escritura queda «sin medir» y el resultado es un rango amplio marcado «sin medir» (NC-018.12); **con 1 a 4 muestras**, se usa p50 (el cálculo base, con la escritura de esas muestras) y p90 = p50 × 1,5 *(provisorio)*, marcado «pocas muestras»; **con 5 o más**, p50 y p90 son los percentiles 50 y 90 de la razón real/estimado de las últimas 20 corridas del par de motores en este equipo, aplicados al cálculo base. Las constantes viven en un solo lugar del código, sin números mágicos. (ajustado 2026-12-29, segundo Analyze, ER-30)]
- [RESUELTO 2026-12-19: NC-018.7 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Calibración: factor = mediana de real/estimado de las últimas 20 corridas completadas del par de motores en este equipo, **mínimo 5 muestras**, acotado a [0,25; 4]. No se mezclan equipos distintos. Se guarda en la App DB, como *string* decimal. Una corrida con falla o cancelada no cuenta. No sale del equipo.]
- [RESUELTO 2026-12-19: NC-018.8 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Las filas salen de las estadísticas del motor (puerto `StatisticsProvider`). Si faltan, o tienen más de 7 días *(provisorio)*, la confianza baja a «baja», el rango se ensancha y la UI ofrece el **conteo exacto** opcional, que cuesta una lectura completa y por eso respeta el Load Governor y las ventanas. **Nunca** se ejecuta `ANALYZE`, `UPDATE STATISTICS` ni equivalentes: escriben en el origen.]
- [RESUELTO 2026-12-19: NC-018.9 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Códigos de salida de `compare` y `estimate`, dentro de la tabla fija de 016: `compare` devuelve 0 sin diferencias, 10 con diferencias o advertencias, 15 si quedó `paused` por la ventana (NC-018.5) (ajustado 2026-12-29, tercer Analyze, TA-28), 20 si falló, 40 entrada inválida, 50 vault o credenciales, 60 preflight rechazado (ventana cerrada, lado `production` bloqueado), 130 cancelado por señal. `estimate` devuelve 0 si pudo estimar, 10 si la confianza es «baja» o hay avisos, 20 si falló. Confirmado contra la tabla ampliada de 016 (NC-016.10): no choca; `compare` y `estimate` no tienen Run, así que 130 es su único código de señal.]
- [RESUELTO 2026-12-19: NC-018.10 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* El borrador de plan incluye solo tablas **con clave** y usa la estrategia `upsert` (007 FR-004) para claves faltantes y distintas. Las filas **sobrantes** del destino se listan pero **no** generan borrado: borrar es una acción aparte, con confirmación tipada (NC-003.1). Las tablas sin clave quedan fuera del borrador con el motivo. El borrador lleva `previewHash` como cualquier plan y pasa por Revisión. Si la comparación usó un filtro de filas (FR-002), el borrador copia ese filtro (ajustado 2026-12-29, tercer Analyze, TA-10).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría): NC-018.11 — Claves en el resultado (hallazgo 26): las claves se muestran como HMAC siempre que alguna columna esté marcada sensible o `sensitiveData = true`; `--json` sigue la misma regla. Los valores de datos nunca se muestran en la terminal, tampoco interactiva ni con confirmación: solo en el reporte cifrado (NC-018.13) (ajustado 2026-12-28, Analyze, AN-20).]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-19; ratificada por Gerardo el 2026-12-29): NC-018.12 — **Cómo se miden SC-006 y SC-007.** SC-006: el tiempo real es menor o igual al p90 en al menos el 90 % de las corridas, y se informa aparte qué parte cayó bajo el p50. SC-007: menos de 5 s **sin contar** `plan:measureSpeed`, que se usa ya medido o se pide aparte. De esa medición, el estimador toma solo la velocidad de lectura. La velocidad de escritura sale solo de la calibración histórica; sin historia, es «sin medir». Sin velocidad medida, da un rango amplio marcado «sin medir», nunca un número único. (ajustado 2026-12-29, segundo Analyze, ER-30)]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-20; pendiente de ratificar por Gerardo): NC-018.13 — **Valores y claves.** Los valores de datos se muestran solo en el reporte cifrado; nunca en la terminal, tampoco interactiva. Las claves van en claro si ninguna columna es sensible. Si alguna lo es, o `sensitiveData = true`, van **siempre como HMAC** (no cifradas) en todas las salidas, traza incluida. Excepción: los límites de rango del checkpoint van **cifrados**, con esa misma condición, porque hacen falta para reanudar (NC-018.14). (ajustado 2026-12-29, tercer Analyze, TA-28)]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-50; pendiente de ratificar por Gerardo): NC-018.14 — **Comparación en pausa.** La operación `compare` suma el estado `paused` (`running ⇄ paused`), que usa la pausa por cierre de ventana (NC-018.5). Se ajusta NC-018.1. Una comparación `paused` frena la rotación de la traza, con la lista (002 NC-002.13): la persona la termina o la cancela (ajustado 2026-12-29, tercer Analyze, TA-07). Restablecer el vault la cancela (003 NC-003.7). **Huérfana**: al tomar el bloqueo de instancia, una `running` sin proceso vivo pasa a `paused` si tiene checkpoint válido, o a `failed` si no. Una `paused` conserva sus claves y su checkpoint fuera de la retención hasta que se termina o se cancela. Si alguna columna es sensible o `sensitiveData=true` (NC-018.13), los límites de rango del checkpoint se guardan cifrados con la **clave de datos de la comparación**, que tiene el mismo ciclo de vida que su clave HMAC (NC-018.2; 008 NC-008.6) (ajustado 2026-12-29, tercer Analyze, TA-28).]

## Contradicciones encontradas
- ~~**Clave HMAC**: 008 decía «clave por instalación» y NC-008.1 «por Run».~~ **Resuelta (2026-12-19, reauditoría, hallazgo 7)** por NC-008.6: hay dos claves. La clave por instalación firma reportes y traza, y «Verificar reporte» la usa; los digests usan una clave HMAC por Run (aquí, por comparación, con el mismo tratamiento: NC-018.2).
- **Traza sin Run**: 002 modela todo alrededor del Run (FR-005, FR-010, FR-011) y no prevé operaciones sin Run como `compare`. Hace falta la enmienda de T003 (NC-018.1).
- **Datos de filas en reportes**: 002 FR-003 dice que las trazas nunca contienen datos de filas, y 002 FR-015 permite muestreo de diferencias solo en un reporte cifrado. Esta feature sigue FR-015 (valores solo en el reporte cifrado, nunca en la traza); se anota por si Gerardo prefiere prohibirlos del todo.
