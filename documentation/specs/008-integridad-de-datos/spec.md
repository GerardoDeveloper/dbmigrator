# Especificación de Feature: Integridad de datos

**Rama de feature**: `008-integridad-de-datos`
**Creada**: 2026-12-12 (revisada 2026-12-12: niveles L0–L7 y codificación alineados con §9.6)
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§9.6; opciones `integrity.*` de §11.6; §6.5, §8.3)

> **Fuente normativa**: `implementation-details/validacion-de-integridad.md` (§9.6, texto sin modificar). Este `spec.md` solo organiza; ante cualquier diferencia, manda ese archivo.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Validar la migración por niveles L0–L7 (Prioridad: P1)

Como operador quiero que cada Run valide los datos y el esquema en capas, para tener evidencia de que no se perdió, duplicó ni alteró nada.

**Por qué esta prioridad**: la confianza en el resultado depende de una verificación independiente de la copia.

**Prueba independiente**: migrar una base de prueba, alterar 1 valor en el destino y comprobar que la validación lo detecta y lo localiza hasta la fila.

Los niveles, qué verifican y su valor por defecto son los de §9.6:

| Nivel | Qué verifica | Por defecto |
|---|---|---|
| L0 Baseline | Conteo y perfiles del origen antes de migrar | Sí |
| L1 En vuelo | Filas leídas = filas confirmadas (con `onRowError` distinto de `abort`: leídas = confirmadas + rechazadas, cada una en `row_reject`); digest del chunk (HMAC-SHA256 con la clave del Run, NC-008.1) en lectura y antes de escribir, sobre las filas confirmadas (007 NC-007.29) | Sí, **no desactivable** |
| L2 Relectura del destino | Relee cada chunk del destino, lo codifica canónicamente y compara con el digest del origen; árbol de Merkle por tabla. Descuenta las rechazadas | Sí en producción; configurable |
| L3 Perfil de columnas | `COUNT`, `COUNT(col)`, `MIN`, `MAX`, `SUM`, `SUM(LENGTH)` en ambos lados, descontando las rechazadas | Sí |
| L4 Muestreo profundo | N filas aleatorias por PK, comparación campo a campo con reglas de fidelidad; no elige filas rechazadas | Sí (1.000 filas por tabla) |
| L5 Estructural | Re-introspección del destino vs. DDL planificado | Sí |
| L6 Referencial | Consultas de huérfanos por FK | Sí |
| L7 Deriva (drift) | Re-baseline del origen vs. L0 y conteo del destino vs. filas escritas (sin las rechazadas) | Sí |

Con al menos una fila rechazada, el máximo de la tabla es `verified_with_warnings` (007 NC-007.29) (ajustado 2026-12-29, tercer Analyze, TA-05).

**Escenarios de aceptación**:
1. **Dado** un Run, **cuando** se configuran los niveles, **entonces** L1 no puede desactivarse (el esquema de opciones lo rechaza).
2. **Dado** un valor alterado en el destino, **cuando** corre L2, **entonces** el chunk afectado se identifica y se localizan las filas divergentes (`LocateDivergentRows`) registrando solo las PK (cifradas si `sensitiveData`).
3. **Dado** una tabla validada, **cuando** termina, **entonces** su resultado es `verified`, `verified_with_warnings` o `mismatch`, con las definiciones de §9.6; un `mismatch` marca la tabla como fallida y ofrece re-migrar los chunks afectados (007 NC-007.23).
4. **Dado** `staging_swap`, **cuando** llega el `cutover`, **entonces** la puerta exige siempre el conteo de `_dbm_stage_<tabla>_<sufijo>` y L1 (en vuelo, sobre la carga al *staging*), más L2 (relectura del *staging*) si el plan lo tiene activo, obligatorio en producción; si algo falla, no hay intercambio (007 NC-007.21) (agregado 2026-12-28, Analyze, AN-09).
5. **Dado** una tabla preexistente con `append` o `upsert`, **cuando** se confirma un lote, **entonces** ese lote se valida en el momento por su lista de claves, y `revalidate` no aplica a esa tabla: muestra el resultado de la carga (NC-008.11) (agregado 2026-12-29, segundo Analyze, ER-07).

---

### Historia de usuario 2 — Codificación canónica determinista (Prioridad: P1)

Como desarrollador quiero una codificación canónica documentada y probada con vectores conocidos, para que los digests de origen y destino sean comparables entre motores.

**Escenarios de aceptación**:
1. **Dado** el mismo valor lógico en dos motores, **cuando** se codifica, **entonces** los bytes son idénticos (cada valor = `tag (1 byte) + longitud (varint) + bytes`; NULL tiene tag propio).
2. **Dado** texto con distinta normalización Unicode (NFC/NFD), **cuando** se compara, **entonces** se considera una alteración real (no se normaliza).
3. **Dado** un JSON, **cuando** se codifica, **entonces** se usa JSON canónico RFC 8785 (JCS).
4. **Dado** un tipo nuevo, **cuando** se agrega, **entonces** existe un vector de prueba conocido en `documentation/CANONICAL_ENCODING.md` y en los tests.
5. **Dado** una columna de tipo desconocido, **cuando** se revisa el plan, **entonces** Revisión bloquea el Run salvo que el operador acepte «columna no verificable»; aceptada, la tabla es como máximo `verified_with_warnings` (NC-008.5).
6. **Dado** un decimal con reducción de escala aceptada como LOSSY, **cuando** se codifica el origen, **entonces** se aplica antes la misma conversión que usó el motor y el reporte cuenta las filas cambiadas; si el cambio no estaba aceptado, es `mismatch` (NC-008.5).
7. **Dado** una columna XML que el destino re-serializa y que un lado no puede canonicalizar igual, **cuando** se valida, **entonces** se compara «semánticamente» y la tabla es como máximo `verified_with_warnings` (NC-008.5).

---

### Historia de usuario 3 — Digest por chunk, Merkle y cubos hash (Prioridad: P1)

Como operador quiero que el digest de cada chunk sea independiente del orden cuando los motores ordenan distinto, para validar migraciones heterogéneas sin falsos positivos.

**Escenarios de aceptación**:
1. **Dado** un orden de PK idéntico en ambos motores, **cuando** se calcula el digest, **entonces** se usa el modo *ordenado* (HMAC-SHA256 con la clave del Run, NC-008.1 y NC-008.6, sobre el flujo de filas en orden de PK; reauditoría 2026-12-19, hallazgo 42).
2. **Dado** colaciones o tipos (`uniqueidentifier`) con orden distinto, **cuando** se calcula, **entonces** se usa el modo *multiset* (suma módulo 2^256 de los HMAC-SHA256 de cada fila, NC-008.1) y el tipo de digest queda registrado por chunk.
3. **Dado** un destino que no puede consultarse por rango con el mismo orden, **cuando** se valida, **entonces** se usan **cubos hash** (`hash(PK canónica) mod B`, con B de NC-008.9) con un Merkle sobre los cubos (ajustado 2026-12-28, Analyze, AN-04).

---

### Historia de usuario 4 — Evidencia autenticada y verificación del lado del servidor (Prioridad: P2)

Como auditor quiero que los digests, raíces de Merkle y el resumen final lleven una etiqueta HMAC-SHA256, y poder evitar transferir datos cuando origen y destino son del mismo motor.

**Escenarios de aceptación**:
1. **Dado** el reporte, **cuando** ejecuto «Verificar reporte», **entonces** se recalcula la firma con la **clave por instalación** del `SecretVault` (la que firma reportes y traza; NC-008.6). Los digests por chunk se firman con la **clave HMAC del Run**, que es otra (NC-008.6).
2. **Dado** origen y destino del mismo motor y `useServerSideHashWhenSameEngine = true`, **cuando** corre la validación, **entonces** se usa el `ServerSideHasher` del motor; entre motores distintos se usa siempre la codificación canónica de la app.

### Casos límite

- Tablas sin PK: ver NC-008.4.
- `CHAR(n)`: solo se recortan los espacios de relleno (regla declarada).
- Fecha/hora: precisión mínima común entre origen y destino; si el destino tiene menos precisión, la columna ya está `LOSSY` y el reporte lo explica (regla de comparación en NC-008.5).
- Escrituras de terceros en el destino durante la migración: las detecta L7.
- LOBs grandes: hashing incremental en *streaming*.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE implementar los niveles L0–L7 de §9.6, cada uno trazado en `validation_check` / `validation_result` y mostrado en el reporte. [§9.6, §23]
- **FR-002**: `MigrationOptions.integrity.levels` DEBE rechazar la ausencia de `L1`; `sampleRowsPerTable` (por defecto 1.000), `autoRemigrateMismatchedChunks` (por defecto `true`) y `useServerSideHashWhenSameEngine` (por defecto `true`) DEBEN existir con esos defaults. [§11.6]
- **FR-003**: La codificación canónica DEBE cumplir las reglas de §9.6 (tag + longitud varint; enteros ASCII; IEEE-754 big-endian con NaN canonicalizado; UTF-8 exacto sin normalizar; binarios crudos; JSON con JCS), con estas **precisiones de NC-008.5 que reemplazan** a las de §9.6: decimales como *string* exacto normalizado, nunca redondeado (ya no «escala del tipo destino»); fecha/hora con zona en UTC con `Z` y sin zona como reloj de pared sin desfase; flotantes con `-0.0` → `+0.0` y tag de ancho; tipo desconocido que bloquea Revisión salvo aceptación explícita; XML según NC-008.5. Todo debe estar documentado en `documentation/CANONICAL_ENCODING.md` (que consolida NC-008.1 a NC-008.5) con vectores conocidos. [§9.6]
- **FR-004**: El digest de chunk DEBE ser *ordenado* o *multiset* según §9.6, registrando el tipo usado por chunk; cuando el destino no pueda consultarse con el mismo orden DEBE usarse cubos hash, con el número de cubos y el tope de NC-008.9. Los dos lados se codifican con el tipo canónico del plan (NC-008.10). [§9.6] (ajustado 2026-12-28, Analyze, AN-04 y AN-12)
- **FR-005**: La localización de diferencias DEBE usar Merkle y búsqueda binaria por sub-rangos (`LocateDivergentRows`), registrando solo PK (cifradas si `sensitiveData`). [§9.6]
- **FR-006**: Los digests y raíces de Merkle DEBEN llevar HMAC-SHA256 con la **clave del Run** (NC-008.1, NC-008.6); el resumen final y el reporte DEBEN firmarse con la **clave por instalación** del `SecretVault` (NC-008.6). Todo se incluye en el reporte; «Verificar reporte» DEBE recalcular la firma con la clave por instalación. [§9.6, §24.1]
- **FR-007**: El `ServerSideHasher` DEBE usarse solo entre el mismo motor y por opción. [§9.6, §11.6]
- **FR-008**: El resultado por tabla DEBE ser `verified`, `verified_with_warnings` o `mismatch` con las definiciones de §9.6. Con filas rechazadas rige 007 NC-007.29: el máximo es `verified_with_warnings`. [§9.6] (ajustado 2026-12-29, tercer Analyze, TA-05)
- **FR-009**: Los reportes NO DEBEN incluir datos de filas ni secretos. [§24.3]

### Entidades clave

- **ValidationCheck / ValidationResult** (`validation_check`, `validation_result`)
- **ChunkDigest** (ordenado | multiset | cubo hash), **MerkleTree** (`src/backend/domain/validation/`)
- **CanonicalEncoding** (`src/backend/infrastructure/canonical-encoding/`, implementación de referencia en TS; segunda implementación en el sidecar Go para el bombeo directo, atada por vectores dorados comunes: feature 011, FR-013)

## Criterios de éxito *(obligatorio)*

- **SC-001**: Una alteración de 1 byte en una fila del destino es detectada y localizada en el 100% de los casos de prueba.
- **SC-002**: Los vectores conocidos producen bytes idénticos para todos los motores soportados.
- **SC-003**: Migración completa SQL Server 2008 → RDS PostgreSQL 16 con L0–L7 en verde o con advertencias LOSSY explicadas (criterio de §29.10; ver feature 005).
- **SC-004**: El digest de una tabla grande se calcula con memoria O(1), también por cubos: a lo sumo 65.536 digests más un cubo (NC-008.9) (ajustado 2026-12-28, Analyze, AN-04).

## Supuestos

- La validación respeta el Load Governor (feature 007/009).
- Los niveles L3, L5, L6 y L7 se ejecutan del lado del servidor de cada base.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-008.1 — **Sí, el modelo de amenaza incluye a alguien que modifica el destino a propósito.** Cada Run genera una clave secreta (32 bytes, en `core`, nunca en disco en claro ni en la traza). El *hash* de fila pasa a ser HMAC-SHA256 con esa clave, tanto en el digest *multiset* (suma de HMAC) como en el *ordenado* (HMAC sobre el flujo). Sin la clave no se pueden fabricar filas con el mismo digest. La clave viaja a `engine` y a los sidecars Go y Java como las credenciales (ajustado 2026-12-21, tercera auditoría, H-34) (solo en `StartRun`/`ResumeRun` y en `digest_spec` de `CopyChunk`). El `ServerSideHasher` (MD5/HASHBYTES del servidor) no puede usar la clave: sus resultados se marcan «solo errores accidentales» en el reporte. Los vectores dorados (`tests/golden/`) usan una clave de prueba fija.]
- [RESUELTO 2026-12-12: NC-008.2 — En *passthrough* (mismo motor y misma versión mayor, mapeo identidad), L1 usa un **digest nativo**: HMAC (NC-008.1) sobre los bytes nativos de cada fila tal como los entrega el driver en modo binario. Es comparable porque ambos lados hablan el mismo formato. L2 usa `ServerSideHasher` en ambos lados cuando existe y, si no, relee el destino con el mismo digest nativo. El tipo de digest (`native`) queda registrado por chunk y en el reporte. Si alguna condición no se cumple, el chunk usa la codificación canónica.]
- [RESUELTO 2026-12-12: NC-008.3 — Reglas nuevas de codificación canónica (`documentation/CANONICAL_ENCODING.md`): boolean = 1 byte `0x00`/`0x01`; uuid = 16 bytes en orden RFC 4122 (el `uniqueidentifier` de SQL Server se reordena antes); xml = bytes UTF-8 exactos y, si el destino re-serializa (SQL Server, Oracle), Canonical XML 1.1 en ambos lados; enum = etiqueta UTF-8 (nunca el número interno); array = número de dimensiones + tamaño y límite inferior de cada una + elementos codificados en orden; interval = meses, días y nanosegundos como enteros ASCII; geometry = SRID (int32) + WKB ISO con coordenadas float64 exactas; unknown = no se hashea (la columna queda fuera del digest, con aviso; solo valida L0 y L3) *[reemplazado por NC-008.5: ahora bloquea Revisión salvo aceptación explícita]*; JSON = JCS para claves y espacios, pero los números como decimal normalizado (sin exponente ni ceros sobrantes, `-0` → `0`) para no perder la precisión de `numeric` en `jsonb`.]
- [RESUELTO 2026-12-12: NC-008.4 — Tablas sin clave primaria: (1) si hay un índice único sin nulos, Revisión ofrece usarlo como clave de chunk; (2) si no, la tabla se copia como un solo flujo (o por ubicación física en el origen: `ctid`, `%%physloc%%`, `ROWID`) y al reanudar se trunca y recarga (§9.7) con `generation` + 1 (007 NC-007.23), solo si la tabla o el *staging* los creó el Run o la estrategia es `truncate_and_load` (007 NC-007.20); (3) digest por cubos: `HMAC(fila canónica completa) mod B`, con B de NC-008.9, *multiset* por cubo en ambos lados y Merkle sobre los cubos; (4) en cada cubo distinto se comparan los hashes de fila de ambos lados como multiconjuntos con conteo (filas duplicadas incluidas), después de repartir el cubo si supera el tope de NC-008.9, y se informan filas sobrantes y faltantes; (5) las estrategias que necesitan clave (`upsert`, `append` idempotente) quedan bloqueadas para esa tabla; un `append` simple sobre una tabla preexistente se permite (007 NC-007.20 (b)); (6) Revisión avisa «sin clave: reanudar recarga toda la tabla» y, con ese `append`, «no se puede reanudar». (ajustado 2026-12-28, Analyze, AN-01 y AN-04) (ajustado 2026-12-29, segundo Analyze, ER-05)]
- [RESUELTO 2026-12-19: NC-008.5 — *(Gerardo, opción recomendada; **reemplaza** la regla de `unknown` de NC-008.3 y las de «decimales con escala del tipo destino» y «fecha/hora en UTC» de §9.6.)* Todo vive en `documentation/CANONICAL_ENCODING.md`. (1) **Decimal**: forma canónica = *string* decimal exacto normalizado (sin exponente ni ceros finales, `-0` → `0`), **nunca redondeado en el digest**. Con mapeo `LOSSY` aceptado (reducción de escala o precisión), el lado origen codifica el valor **después** de aplicar la misma función de conversión que usó el motor al escribir (mismo modo de redondeo que el mapeo) y el reporte cuenta las filas en que la conversión cambió el valor; un cambio no aceptado es `mismatch`. (2) **Fecha/hora**: con zona → UTC con `Z`; **sin zona** (`timestamp`/`datetime` ingenuo) → reloj de pared ISO-8601 sin desfase, nunca convertido; segundos fraccionarios sin ceros finales; la reducción de precisión sigue la regla LOSSY (se compara el origen transformado). (3) **Flotante**: `-0.0` → `+0.0`; NaN canónico (ya estaba); tag de ancho: `float32` en ambos lados = 4 bytes; si los anchos difieren, ambos se ensanchan de forma exacta a `float64` (8 bytes). (4) **Tipo desconocido**: ya no se excluye en silencio; la columna **bloquea el Run en Revisión** salvo que el operador acepte «columna no verificable» (como LOSSY); aceptada, la tabla es como máximo `verified_with_warnings`, nunca `verified`; en *passthrough* (NC-008.2) usa el digest nativo. (5) **XML**: Canonical XML 1.1 en ambos lados cuando el destino re-serializa; si un lado no se puede canonicalizar igual, la columna se compara «semánticamente» y la tabla queda como máximo `verified_with_warnings`; tests endurecidos con SQL Server y Oracle (T022). (6) **Vectores**: el texto fuente no define los valores de los tags; no se inventan bytes: los genera y congela la tarea T023 (`tests/golden/`).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgo 7): NC-008.6 — **Dos claves distintas, cada una con su nombre.** (1) **Clave por instalación**: vive en el `SecretVault` y firma los reportes y la traza; «Verificar reporte» (FR-006) la usa. (2) **Clave HMAC por Run**: 32 bytes que genera `core` cuando el Run entra a `preflight`, no al crearlo (NC-008.1; 003 NC-003.7), se guarda **cifrada en el vault** (envuelta por la clave maestra) asociada al `runId`, para que sobreviva a una caída y la reanudación recalcule los mismos digests; se borra con la retención del Run (`results:dropOldTables` y la limpieza de 002), nunca la de un Run abierto (002 NC-002.13). Restablecer el vault la borra, igual que las de instalación, cadena y comparación, y cada firma lleva su `key_id` (003 NC-003.7); el bloqueo por inactividad no interrumpe las firmas en curso (003 NC-003.8) (ajustado 2026-12-29, tercer Analyze, TA-02, TA-08 y TA-22). Firma los digests por chunk, las raíces de Merkle y los vectores del Run. La feature 018 usa **una clave por comparación** con el mismo tratamiento (generada en `core`, cifrada en el vault, borrada con la retención de la comparación), y una clave de datos por comparación, con el mismo ciclo de vida, para los límites de rango de su checkpoint cuando alguna columna es sensible o `sensitiveData=true` (018 NC-018.13 y NC-018.14). La feature 017 usa **una clave por cadena** para los digests esperados de deriva, con el mismo tratamiento (generada en `core`, cifrada en el vault, borrada con la retención de la cadena); la clave del Run no sirve para eso (NC-017.13) (ajustado 2026-12-28, Analyze, AN-16). Los dos usos no se mezclan: la clave del Run nunca firma reportes y la de instalación nunca firma digests. Además, cada Run tiene una **clave de datos** que cifra las PK de la traza (`row_reject.pk_value_enc`, `batch.range_start` y `range_end`): se crea junto con su clave HMAC, se guarda en el vault, se conserva en memoria y se borra con las mismas reglas (002 NC-002.13; 003 NC-003.7 y NC-003.8) (ajustado 2026-12-29, tercer Analyze, TA-22). Ninguna clave sale de `core` salvo la HMAC del Run hacia `engine` y el sidecar, como las credenciales (NC-008.1). Corrige FR-006 y los escenarios 1 y 2 de la historia 3 y 1 de la historia 4.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgo 8): NC-008.7 — **Reglas de codificación y de redondeo que faltaban** (el detalle y los vectores van en `documentation/CANONICAL_ENCODING.md`, sección «Reglas de la reauditoría»). (1) **Redondeo**: el mapeo de tipos (004/006) lleva `roundingMode`, por defecto `HALF_AWAY_FROM_ZERO` (el de la mayoría de los motores). **Toda baja de escala o de precisión es LOSSY** y se aprueba en la Revisión (006). (2) **`timestamptz` → `datetime`** (tipo sin zona): antes del hash el origen se convierte al reloj de pared en UTC (la zona de la sesión es UTC, regla de la constitución). (3) **Oracle `''` = NULL**: si cualquiera de los dos lados es Oracle, la cadena vacía y NULL se hashean como NULL, y el mapeo lo declara LOSSY. (4) **Fechas cero de MySQL** (`0000-00-00`): se hashean como el token `zero-date` y el mapeo las declara LOSSY según la política de fechas cero; si la política las convierte a NULL, se compara NULL. (5) **`numeric` infinito o NaN**: tokens `+inf`, `-inf` y `nan`; si el destino no los representa, LOSSY bloquea la Revisión salvo que la política lo acepte. (6) **CHAR frente a VARCHAR**: si cualquiera de los dos lados es `CHAR`, se recortan los espacios finales en **ambos** lados antes del hash. Cada regla suma su vector dorado (T025).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 14 y 23): NC-008.8 — **Validación sobre un destino existente** (`targetMode: existing`, feature 019; NC-007.17). (1) Las fases `schema`, `constraints_indexes`, `sequences` y `programmable_objects` se saltean para las tablas emparejadas (NC-007.17), así que L5 (estructural) y L6 (referencial) **solo comparan lo que el Run creó o cargó**, y el reporte lo dice. (2) En tablas preexistentes con `append` o `upsert` rige **NC-008.11**: validación de las filas cargadas por el Run, por lote y al confirmarlo (ajustado 2026-12-29, segundo Analyze, ER-07 y ER-16). (3) Con `truncate_and_load` la persona confirmó que el otro sistema está detenido (NC-019.12 y NC-019.15), así que vale el conteo total de la tabla; la app no puede impedir escrituras ajenas (ajustado 2026-12-28, Analyze, AN-13). (4) L7 (deriva) no se aplica a las filas ajenas al conjunto del Run. Lo que NO se debe hacer es comparar el rango completo: en un destino con filas previas daría `mismatch` falso. Contrato del lado de 019: NC-019.13.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-04; pendiente de ratificar por Gerardo): NC-008.9 — **Cubos con tope.** Para tablas sin clave o validadas por cubos: B = min(65.536, techo(filas estimadas / `BUCKET_MAX_ROWS`)), con `BUCKET_MAX_ROWS` = 10.000, y al menos 1. B nunca es la cantidad de chunks (reemplaza §9.6 en ese punto). B se fija una vez por tabla y vale para los dos lados. Para localizar una diferencia, si el cubo supera el tope se vuelve a partir por otro nivel del hash, releyendo solo ese cubo, hasta que entre en el tope; recién ahí se comparan los hashes como multiconjunto. La memoria queda acotada por 65.536 digests más un cubo. Si un mismo valor de fila repetido supera el tope, se cuenta (hash y contador) y no se acumula.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-12; pendiente de ratificar por Gerardo): NC-008.10 — **El tag sale del plan.** Los dos lados se codifican con el tipo canónico que el plan fija para la columna (`column_mapping.canonical_type`), nunca con el introspeccionado en cada motor. El valor leído se convierte a ese tipo antes de codificar; si no se puede convertir sin pérdida, es una diferencia real. Las reglas de ancho de NC-008.7 siguen. Se agregan vectores dorados para entero y decimal, boolean y numérico, y uuid y texto (T030). **Sin plan** (comparador de 018 por nombre o desde plantilla), el tipo canónico de la columna es el tipo común que contiene a los dos sin pérdida, con la regla de contención de NC-019.3. Si no hay, se informa diferencia de tipo y la columna no se compara por digest: la tabla queda como máximo `verified_with_warnings` y la comparación termina a lo sumo `completed_with_warnings`, nunca `completed`.]
- [RESUELTO 2026-12-29 (opción recomendada, segundo Analyze de Spec-kit, ER-07 y ER-16; ratificada por Gerardo el 2026-12-29): NC-008.11 — **Validación de tablas preexistentes con `append` o `upsert`.** Reemplaza en ese punto a NC-008.8 (2). La regla depende de «tabla preexistente con `append` o `upsert`», sea `targetMode` `derived` o `existing`. Se valida **al confirmar cada lote**, con las claves del lote todavía en memoria: se consultan en el destino por lista de claves en trozos y se comparan conteo y digest con los del lote. Memoria: O(lote). El chunk pasa si pasan todos sus lotes. El resultado se registra por lote, en `batch.validation_status` (`pending | verified | mismatch | unverifiable`, 002 NC-002.3); los lotes fuera de esta regla lo dejan en `NULL` («no aplica»). Si hubo un corte entre el `COMMIT` y la verificación, al reanudar se vuelve a leer del origen el rango del lote (`batch.range_start` y `range_end`), sin las PK rechazadas de ese lote (007 NC-007.29): si da el mismo `source_range_digest`, se verifica; si no, el lote queda «no verificable» y el máximo de la tabla es `verified_with_warnings`. Una tabla sin clave con rechazos no se puede releer así: el lote queda «no verificable». `revalidate` no aplica a esas tablas: muestra el resultado de la carga. Sin clave en el destino vale 019 NC-019.11 (conteo delta). Lo mismo rige si ninguna clave única del destino está completa entre las columnas emparejadas (por ejemplo, una PK autogenerada sin par). `delta_apply` sigue esta regla como un `upsert` sobre una tabla preexistente; en sus lotes de borrado se comprueba que las claves ya no estén. La implementa 008 T031 para cualquier modo. Estas tablas y `delta_apply` no usan el bombeo directo (007 NC-007.24). (ajustado 2026-12-29, segundo Analyze, ER-09 y ER-45)]
