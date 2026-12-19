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
| L1 En vuelo | Filas leídas = filas confirmadas; digest SHA-256 del chunk en lectura y antes de escribir | Sí, **no desactivable** |
| L2 Relectura del destino | Relee cada chunk del destino, lo codifica canónicamente y compara con el digest del origen; árbol de Merkle por tabla | Sí en producción; configurable |
| L3 Perfil de columnas | `COUNT`, `COUNT(col)`, `MIN`, `MAX`, `SUM`, `SUM(LENGTH)` en ambos lados | Sí |
| L4 Muestreo profundo | N filas aleatorias por PK, comparación campo a campo con reglas de fidelidad | Sí (1.000 filas por tabla) |
| L5 Estructural | Re-introspección del destino vs. DDL planificado | Sí |
| L6 Referencial | Consultas de huérfanos por FK | Sí |
| L7 Deriva (drift) | Re-baseline del origen vs. L0 y conteo del destino vs. filas escritas | Sí |

**Escenarios de aceptación**:
1. **Dado** un Run, **cuando** se configuran los niveles, **entonces** L1 no puede desactivarse (el esquema de opciones lo rechaza).
2. **Dado** un valor alterado en el destino, **cuando** corre L2, **entonces** el chunk afectado se identifica y se localizan las filas divergentes (`LocateDivergentRows`) registrando solo las PK (cifradas si `sensitiveData`).
3. **Dado** una tabla validada, **cuando** termina, **entonces** su resultado es `verified`, `verified_with_warnings` o `mismatch`, con las definiciones de §9.6; un `mismatch` marca la tabla como fallida y ofrece re-migrar los chunks afectados.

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
1. **Dado** un orden de PK idéntico en ambos motores, **cuando** se calcula el digest, **entonces** se usa el modo *ordenado* (SHA-256 del flujo de filas en orden de PK).
2. **Dado** colaciones o tipos (`uniqueidentifier`) con orden distinto, **cuando** se calcula, **entonces** se usa el modo *multiset* (suma módulo 2^256 de los SHA-256 de cada fila) y el tipo de digest queda registrado por chunk.
3. **Dado** un destino que no puede consultarse por rango con el mismo orden, **cuando** se valida, **entonces** se usan **cubos hash** (`hash(PK canónica) mod B`) con un Merkle sobre los cubos.

---

### Historia de usuario 4 — Evidencia autenticada y verificación del lado del servidor (Prioridad: P2)

Como auditor quiero que los digests, raíces de Merkle y el resumen final lleven una etiqueta HMAC-SHA256, y poder evitar transferir datos cuando origen y destino son del mismo motor.

**Escenarios de aceptación**:
1. **Dado** el reporte, **cuando** ejecuto «Verificar reporte», **entonces** se recalcula la firma con la clave por instalación del `SecretVault`.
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
- **FR-004**: El digest de chunk DEBE ser *ordenado* o *multiset* según §9.6, registrando el tipo usado por chunk; cuando el destino no pueda consultarse con el mismo orden DEBE usarse cubos hash. [§9.6]
- **FR-005**: La localización de diferencias DEBE usar Merkle y búsqueda binaria por sub-rangos (`LocateDivergentRows`), registrando solo PK (cifradas si `sensitiveData`). [§9.6]
- **FR-006**: Los digests, raíces de Merkle y el resumen final DEBEN llevar HMAC-SHA256 (clave por instalación) e incluirse en el reporte; «Verificar reporte» DEBE recalcular la firma. [§9.6, §24.1]
- **FR-007**: El `ServerSideHasher` DEBE usarse solo entre el mismo motor y por opción. [§9.6, §11.6]
- **FR-008**: El resultado por tabla DEBE ser `verified`, `verified_with_warnings` o `mismatch` con las definiciones de §9.6. [§9.6]
- **FR-009**: Los reportes NO DEBEN incluir datos de filas ni secretos. [§24.3]

### Entidades clave

- **ValidationCheck / ValidationResult** (`validation_check`, `validation_result`)
- **ChunkDigest** (ordenado | multiset | cubo hash), **MerkleTree** (`src/backend/domain/validation/`)
- **CanonicalEncoding** (`src/backend/infrastructure/canonical-encoding/`, implementación de referencia en TS; segunda implementación en el sidecar Go para el bombeo directo, atada por vectores dorados comunes: feature 011, FR-013)

## Criterios de éxito *(obligatorio)*

- **SC-001**: Una alteración de 1 byte en una fila del destino es detectada y localizada en el 100% de los casos de prueba.
- **SC-002**: Los vectores conocidos producen bytes idénticos para todos los motores soportados.
- **SC-003**: Migración completa SQL Server 2008 → RDS PostgreSQL 16 con L0–L7 en verde o con advertencias LOSSY explicadas (criterio de §29.10; ver feature 005).
- **SC-004**: El digest de una tabla grande se calcula con memoria O(1).

## Supuestos

- La validación respeta el Load Governor (feature 007/009).
- Los niveles L3, L5, L6 y L7 se ejecutan del lado del servidor de cada base.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-008.1 — **Sí, el modelo de amenaza incluye a alguien que modifica el destino a propósito.** Cada Run genera una clave secreta (32 bytes, en `core`, nunca en disco en claro ni en la traza). El *hash* de fila pasa a ser HMAC-SHA256 con esa clave, tanto en el digest *multiset* (suma de HMAC) como en el *ordenado* (HMAC sobre el flujo). Sin la clave no se pueden fabricar filas con el mismo digest. La clave viaja a `engine` y al sidecar Go como las credenciales (solo en `StartRun`/`ResumeRun` y en `digest_spec` de `CopyChunk`). El `ServerSideHasher` (MD5/HASHBYTES del servidor) no puede usar la clave: sus resultados se marcan «solo errores accidentales» en el reporte. Los vectores dorados (`tests/golden/`) usan una clave de prueba fija.]
- [RESUELTO 2026-12-12: NC-008.2 — En *passthrough* (mismo motor y misma versión mayor, mapeo identidad), L1 usa un **digest nativo**: HMAC (NC-008.1) sobre los bytes nativos de cada fila tal como los entrega el driver en modo binario. Es comparable porque ambos lados hablan el mismo formato. L2 usa `ServerSideHasher` en ambos lados cuando existe y, si no, relee el destino con el mismo digest nativo. El tipo de digest (`native`) queda registrado por chunk y en el reporte. Si alguna condición no se cumple, el chunk usa la codificación canónica.]
- [RESUELTO 2026-12-12: NC-008.3 — Reglas nuevas de codificación canónica (`documentation/CANONICAL_ENCODING.md`): boolean = 1 byte `0x00`/`0x01`; uuid = 16 bytes en orden RFC 4122 (el `uniqueidentifier` de SQL Server se reordena antes); xml = bytes UTF-8 exactos y, si el destino re-serializa (SQL Server, Oracle), Canonical XML 1.1 en ambos lados; enum = etiqueta UTF-8 (nunca el número interno); array = número de dimensiones + tamaño y límite inferior de cada una + elementos codificados en orden; interval = meses, días y nanosegundos como enteros ASCII; geometry = SRID (int32) + WKB ISO con coordenadas float64 exactas; unknown = no se hashea (la columna queda fuera del digest, con aviso; solo valida L0 y L3) *[reemplazado por NC-008.5: ahora bloquea Revisión salvo aceptación explícita]*; JSON = JCS para claves y espacios, pero los números como decimal normalizado (sin exponente ni ceros sobrantes, `-0` → `0`) para no perder la precisión de `numeric` en `jsonb`.]
- [RESUELTO 2026-12-12: NC-008.4 — Tablas sin clave primaria: (1) si hay un índice único sin nulos, Revisión ofrece usarlo como clave de chunk; (2) si no, la tabla se copia como un solo flujo (o por ubicación física en el origen: `ctid`, `%%physloc%%`, `ROWID`) y al reanudar se trunca y recarga (§9.7); (3) digest por cubos: `HMAC(fila canónica completa) mod B`, *multiset* por cubo en ambos lados y Merkle sobre los cubos; (4) en cada cubo distinto se comparan los hashes de fila de ambos lados como multiconjuntos con conteo (filas duplicadas incluidas) y se informan filas sobrantes y faltantes; (5) las estrategias que necesitan clave (`upsert`, `append` idempotente) quedan bloqueadas para esa tabla; (6) Revisión avisa «sin clave: reanudar recarga toda la tabla».]
- [RESUELTO 2026-12-19: NC-008.5 — *(Gerardo, opción recomendada; **reemplaza** la regla de `unknown` de NC-008.3 y las de «decimales con escala del tipo destino» y «fecha/hora en UTC» de §9.6.)* Todo vive en `documentation/CANONICAL_ENCODING.md`. (1) **Decimal**: forma canónica = *string* decimal exacto normalizado (sin exponente ni ceros finales, `-0` → `0`), **nunca redondeado en el digest**. Con mapeo `LOSSY` aceptado (reducción de escala o precisión), el lado origen codifica el valor **después** de aplicar la misma función de conversión que usó el motor al escribir (mismo modo de redondeo que el mapeo) y el reporte cuenta las filas en que la conversión cambió el valor; un cambio no aceptado es `mismatch`. (2) **Fecha/hora**: con zona → UTC con `Z`; **sin zona** (`timestamp`/`datetime` ingenuo) → reloj de pared ISO-8601 sin desfase, nunca convertido; segundos fraccionarios sin ceros finales; la reducción de precisión sigue la regla LOSSY (se compara el origen transformado). (3) **Flotante**: `-0.0` → `+0.0`; NaN canónico (ya estaba); tag de ancho: `float32` en ambos lados = 4 bytes; si los anchos difieren, ambos se ensanchan de forma exacta a `float64` (8 bytes). (4) **Tipo desconocido**: ya no se excluye en silencio; la columna **bloquea el Run en Revisión** salvo que el operador acepte «columna no verificable» (como LOSSY); aceptada, la tabla es como máximo `verified_with_warnings`, nunca `verified`; en *passthrough* (NC-008.2) usa el digest nativo. (5) **XML**: Canonical XML 1.1 en ambos lados cuando el destino re-serializa; si un lado no se puede canonicalizar igual, la columna se compara «semánticamente» y la tabla queda como máximo `verified_with_warnings`; tests endurecidos con SQL Server y Oracle (T022). (6) **Vectores**: el texto fuente no define los valores de los tags; no se inventan bytes: los genera y congela la tarea T023 (`tests/golden/`).]
