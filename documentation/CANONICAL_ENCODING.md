# Codificación canónica para checksums

**Estado**: documento vivo. **Creado**: 2026-12-19 (primer borrador de reglas; la tarea T002 de la feature 008 sigue abierta hasta fijar los tags). **Feature**: `documentation/specs/008-integridad-de-datos/`.
**Fuentes**: §9.6 del spec original (`008/implementation-details/validacion-de-integridad.md`, texto congelado), FR-003 y NC-008.1 a NC-008.5 de `008/spec.md`. Si algo de acá contradice al texto congelado, manda este documento y el cambio está en `.specify/memory/supersede.md`.

## Para qué sirve

El digest de un chunk del origen y el del destino solo se pueden comparar si ambos lados codifican el mismo valor lógico con los mismos bytes. Esta codificación es ese contrato. La implementan tres veces: TypeScript (referencia, `src/backend/infrastructure/canonical-encoding/`), Go (sidecar de bombeo directo, feature 011 FR-013) y Java (sidecar JVM, feature 014 FR-008). Las dos se atan por vectores dorados comunes en `tests/golden/`.

Cuando origen y destino son del mismo motor y de la misma versión mayor, con mapeo identidad (*passthrough*), no se usa esta codificación sino el digest nativo (NC-008.2).

## Formato general

- Cada valor se codifica como `tag (1 byte) + longitud (varint) + bytes`.
- `NULL` tiene su propio tag: distingue `NULL` de la cadena vacía.
- Las filas se codifican en el orden de columnas del plan.
- El hash de fila es HMAC-SHA256 con la clave secreta del Run (32 bytes, generada en `core`; viaja a `engine` y a los sidecars Go y Java como las credenciales, NC-008.1). Los vectores dorados usan una clave de prueba fija.
- Los valores de los tags **no están definidos en el texto fuente**. Los fija la tarea T002 de 008 y los congelan los vectores dorados (ver «Vectores»).

## Reglas por tipo

| Tipo lógico | Bytes del valor | Notas |
|---|---|---|
| NULL | vacío, tag propio | Nunca igual a texto vacío. |
| Entero | decimal ASCII, sin ceros a la izquierda | Siempre `bigint`/*string*, nunca `Number()`. |
| Decimal | decimal exacto normalizado (ver «Decimales») | Nunca se redondea en el digest. |
| Flotante | IEEE-754 big-endian, con tag de ancho (ver «Flotantes») | NaN canónico; `-0.0` → `+0.0`. |
| Boolean | 1 byte: `0x00` o `0x01` | NC-008.3. |
| Texto | UTF-8 exacto | Sin normalizar Unicode: un cambio NFC/NFD es una alteración real. En `CHAR(n)` se recortan solo los espacios de relleno. |
| Binario | bytes crudos | LOB grande: hashing incremental en *streaming*. |
| Fecha/hora | ISO-8601 (ver «Fecha y hora») | Con zona → UTC con `Z`; sin zona → reloj de pared sin desfase. |
| UUID | 16 bytes en orden RFC 4122 | El `uniqueidentifier` de SQL Server se reordena antes. |
| JSON | JCS (RFC 8785) para claves y espacios; números como decimal normalizado | Sin exponente ni ceros sobrantes, `-0` → `0`, para no perder la precisión de `numeric` en `jsonb`. |
| XML | ver «XML» | |
| Enum | etiqueta UTF-8 | Nunca el número interno. |
| Array | número de dimensiones + tamaño y límite inferior de cada una + elementos codificados en orden | |
| Interval | meses, días y nanosegundos como enteros ASCII | |
| Geometry | SRID (int32) + WKB ISO con coordenadas float64 exactas | |
| Desconocido | no se hashea (ver «Tipo desconocido») | |

### Decimales (NC-008.5)

- Forma canónica: decimal exacto normalizado como *string*: sin exponente, sin ceros finales en la parte fraccionaria, `-0` → `0`. Ejemplo: `1.2300` → `1.23`; `-0.00` → `0`.
- **Nunca se redondea dentro del digest.** La escala del tipo destino ya no se usa para canonicalizar (reemplaza la regla «escala fija según el tipo destino» de §9.6).
- Si el mapeo es `LOSSY` aceptado (reducción de escala o precisión): el lado origen codifica el valor **después** de aplicar la misma función de conversión que usó el motor al escribir (mismo modo de redondeo que el mapeo). El reporte cuenta las filas donde la conversión cambió el valor.
- Un cambio que el operador no aceptó es `mismatch`.

### Fecha y hora (NC-008.5)

- Con zona horaria (`timestamptz`, `datetimeoffset`, `TIMESTAMP WITH TIME ZONE`): se convierte a UTC y se escribe con `Z`.
- **Sin zona** (`timestamp`, `datetime`, `datetime2`): se escribe como reloj de pared ISO-8601 **sin desfase**, nunca se convierte. Nunca se usa `Date` de JavaScript.
- Los segundos fraccionarios se normalizan: sin ceros finales.
- Reducción de precisión (el destino guarda menos fracción): sigue la regla LOSSY de «Decimales»: se compara el origen transformado con la misma función de conversión.
- Con la precisión mínima común de §9.6 como piso: si el destino tiene menos precisión, la columna ya está `LOSSY` y el reporte lo explica.

### Flotantes (NC-008.5)

- `-0.0` se canonicaliza a `+0.0`. NaN tiene una única forma canónica: `0x7FF8000000000000` en `float64` y `0x7FC00000` en `float32`.
- El tag lleva el ancho. `float32` en ambos lados: 4 bytes IEEE-754 big-endian. Si los anchos difieren, el valor se ensancha de forma exacta a `float64` (8 bytes) **en ambos lados**. Una baja de ancho (por ejemplo `float64` → `float32`) es `LOSSY` (NC-008.7): el origen se convierte al ancho del destino antes de codificar.

### XML (NC-008.5)

- Si el destino re-serializa el XML (SQL Server, Oracle): Canonical XML 1.1 en ambos lados.
- Si algún lado no se puede canonicalizar igual, la columna se compara «semánticamente» y la tabla queda como máximo `verified_with_warnings`.
- Si el destino no re-serializa: bytes UTF-8 exactos (NC-008.3).
- Prueba: tarea T022 de 008 (`test-hardened`, SQL Server y Oracle).

### Tipo desconocido (NC-008.5, reemplaza la exclusión silenciosa de NC-008.3)

- Una columna de tipo desconocido **bloquea el Run en Revisión**, salvo que el operador acepte explícitamente «columna no verificable» (igual que LOSSY).
- Aceptada: la tabla queda como máximo `verified_with_warnings`, nunca `verified`. Esa columna solo valida L0 y L3.
- En *passthrough* (NC-008.2) usa el digest nativo.

## Reglas de la reauditoría (NC-008.7, 2026-12-19)

Todas suman su vector dorado en la tarea T025 de 008 (hoy pendientes, igual que el resto: ver «Vectores»).

- **Redondeo.** El mapeo de tipos lleva `roundingMode`; por defecto `HALF_AWAY_FROM_ZERO` (el de la mayoría de los motores). **Toda baja de escala o de precisión es `LOSSY`** y se aprueba en la Revisión. El lado origen aplica la misma función de conversión con el mismo modo antes de codificar («Decimales» y «Fecha y hora»).
- **`timestamptz` → `datetime` (sin zona).** Antes del hash, el origen se convierte al reloj de pared en UTC (la zona de la sesión es UTC).
- **Oracle `''` = NULL.** Si cualquiera de los dos lados es Oracle, la cadena vacía y NULL se hashean como NULL, y el mapeo lo declara `LOSSY`.
- **Fechas cero de MySQL** (`0000-00-00`). Se hashean como el token `zero-date` y el mapeo las declara `LOSSY` según la política de fechas cero. Si la política las convierte a NULL, se compara NULL.
- **`numeric` infinito o NaN.** Tokens `+inf`, `-inf` y `nan`. Si el destino no los representa, `LOSSY` bloquea la Revisión salvo que la política lo acepte.
- **`CHAR` frente a `VARCHAR`.** Si cualquiera de los dos lados es `CHAR`, se recortan los espacios finales en **ambos** lados antes del hash. Esto amplía la regla de «Texto» (que recortaba solo en `CHAR(n)`).

## Claves (NC-008.6)

El hash de fila usa la **clave HMAC del Run** (32 bytes, generada en `core`, guardada cifrada en el vault asociada al `runId`, borrada con la retención del Run). **No** es la clave por instalación, que firma reportes y traza. Ver `008/spec.md`, NC-008.6.

## Digest de chunk (resumen)

- *Ordenado*: HMAC sobre el flujo de filas en orden de PK.
- *Multiset*: suma módulo 2^256 de los HMAC de cada fila.
- *Cubos hash*: `HMAC(PK canónica) mod B`, multiset por cubo y Merkle sobre los cubos.
- El tipo usado (`ordered`, `multiset`, `bucket`, `native`) queda registrado por chunk.

## Tablas sin clave primaria (NC-008.4)

1. Si hay un índice único sin nulos, Revisión ofrece usarlo como clave.
2. Si no, la tabla se copia como un solo flujo (o por ubicación física: `ctid`, `%%physloc%%`, `ROWID`) y al reanudar se trunca y recarga.
3. Digest por cubos: `HMAC(fila canónica completa) mod B`, multiset por cubo en ambos lados y Merkle sobre los cubos.
4. En cada cubo distinto se comparan los hashes de fila de ambos lados como multiconjuntos con conteo (duplicados incluidos); se informan filas sobrantes y faltantes.
5. `upsert` y `append` idempotente quedan bloqueados.
6. Revisión avisa «sin clave: reanudar recarga toda la tabla».

## Vectores

**Pendiente.** El texto fuente de §9.6 define el esquema (`tag + varint + bytes`) pero **no** los valores de los tags. Inventar bytes acá rompería la regla de no dar por conocido lo que no está escrito. Por eso:

- La tarea T002 de 008 fija la tabla de tags.
- La tarea T023 de 008 genera los vectores (entrada lógica → bytes canónicos en hexadecimal), los congela en `tests/golden/` y los copia a esta sección.
- Todo tipo nuevo exige su vector en el mismo commit (008, escenario 4 de la historia 2).
- Casos mínimos a cubrir: `NULL` vs `''`, entero `-0` y `007`, decimal `1.2300` y `-0.00`, `float32` `-0.0`, NaN, `timestamp` sin zona vs `timestamptz`, texto NFC vs NFD, JSON con números grandes, UUID de SQL Server, XML re-serializado.

## Historial

- 2026-12-19: primer borrador. Consolida FR-003 y NC-008.1 a NC-008.4; agrega NC-008.5 (decimal, fecha/hora, flotante, tipo desconocido, XML).
- 2026-12-19: reauditoría. Agrega NC-008.6 (dos claves) y NC-008.7 (redondeo, `timestamptz`, Oracle `''`, fechas cero de MySQL, `inf`/`nan` y `CHAR`).
