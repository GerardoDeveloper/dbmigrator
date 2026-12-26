# Validación de integridad (L0–L7), codificación canónica y Merkle

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §9.6 (líneas 999–1035).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 9.6 Validación de integridad (que los datos no sufrieron alteraciones)

Validación en capas. Cada capa se traza en `validation_check` / `validation_result` (Sección 23) y se muestra en el reporte.

| Nivel | Qué verifica | Cómo | Costo | Por defecto |
|---|---|---|---|---|
| **L0 Baseline** | Conteo y perfiles del origen antes de migrar | Agregados del lado del servidor | Bajo | Sí |
| **L1 En vuelo** | Lo leído = lo escrito en cada chunk | Filas leídas vs. filas confirmadas por el driver; digest SHA-256 del chunk en lectura y antes de escribir | Muy bajo | Sí (no desactivable) |
| **L2 Relectura del destino** | El destino contiene exactamente lo que se leyó | Releer cada chunk del destino con los mismos límites, codificar canónicamente, SHA-256, comparar con el digest del origen. Árbol de Merkle por tabla (hojas = chunks) | Alto (una lectura extra del destino) | Sí en producción; configurable |
| **L3 Perfil de columnas** | Distribución de valores | `COUNT`, `COUNT(col)`, `MIN`, `MAX`, `SUM` (numéricos), `SUM(LENGTH)` (texto/binario) en ambos lados, del lado del servidor | Medio | Sí |
| **L4 Muestreo profundo** | Valor por valor | N filas aleatorias por PK, comparación campo a campo con las reglas de fidelidad | Bajo | Sí (1.000 filas por tabla) |
| **L5 Estructural** | El esquema creado es el planificado | Re-introspección del destino vs. DDL planificado (columnas, tipos, nulabilidad, PK, FK, índices, checks) | Bajo | Sí |
| **L6 Referencial** | FK válidas | Consultas de huérfanos por FK | Medio | Sí |
| **L7 Deriva (drift)** | Cambios ocurridos durante la migración | Re-baseline del origen al final vs. L0, y conteo del destino vs. filas escritas (detecta escrituras de terceros en el destino) | Bajo | Sí |

**Codificación canónica para checksums** (`infrastructure/canonical-encoding`, especificar en `docs/CANONICAL_ENCODING.md` y cubrir con tests de vectores conocidos):
- Cada valor = `tag (1 byte) + longitud (varint) + bytes`. NULL tiene su propio tag (distingue NULL de cadena vacía).
- Enteros: decimal en ASCII sin ceros a la izquierda. Decimales: escala fija según el tipo **destino**.
- Flotantes: IEEE-754 binary64 big-endian; NaN canonicalizado; `-0` y `+0` según regla documentada.
- Texto: bytes UTF-8 **exactos** (sin normalizar Unicode: un cambio NFC/NFD es una alteración real y debe detectarse). En `CHAR(n)` se recortan solo los espacios de relleno, regla declarada.
- Binarios: bytes crudos.
- Fecha/hora: ISO-8601 en UTC con la precisión **mínima común** entre origen y destino; si el destino tiene menos precisión, la columna ya está marcada LOSSY y el reporte lo explica.
- JSON: JSON canónico (RFC 8785, JCS) porque motores como `jsonb` reordenan claves.
- Las filas se codifican en orden de columna del plan.
- **Digest del chunk**:
  - *Ordenado* (por defecto cuando el orden de la PK es idéntico en ambos motores: enteros, fechas, texto con comparación binaria): SHA-256 del flujo concatenado de filas en orden de PK.
  - *Multiset* (cuando el orden puede diferir entre motores: colaciones, `uniqueidentifier`): suma módulo 2^256 de los SHA-256 de cada fila. No depende del orden. El chunk del destino se lee con el mismo conjunto de claves (por lista de límites del origen) y se compara con la misma función.
  - El tipo de digest usado queda registrado por chunk en el TraceStore y en el reporte.
  - Si el destino no puede consultarse por rango con el mismo orden que el origen (colaciones incompatibles), la tabla se valida por **cubos hash**: cada fila se asigna a un cubo `hash(PK canónica) mod B` (B = cantidad de chunks), se calcula el digest multiset por cubo en ambos lados recorriendo cada tabla una vez y el árbol de Merkle se arma sobre los cubos; la localización de diferencias se hace dentro del cubo afectado.

**Localización de diferencias**: si la raíz de Merkle no coincide → se identifican los chunks distintos → búsqueda binaria por sub-rangos dentro del chunk hasta aislar las filas (`LocateDivergentRows`), registrando solo las PK afectadas (cifradas si los datos son sensibles).

**Validación del lado del servidor (opcional, solo mismo motor)**: `ServerSideHasher` (por ejemplo `md5`/`digest` en PG, `HASHBYTES` en MSSQL, `STANDARD_HASH` en Oracle, `SHA2` en MySQL) para evitar transferir datos cuando origen y destino son del mismo motor. Entre motores distintos se usa siempre la codificación canónica en la app.

**Evidencia autenticada contra manipulación**: los digests de chunk, las raíces de Merkle y el resumen final incluyen una etiqueta de autenticidad HMAC-SHA256 (clave por instalación guardada en el `SecretVault`) y se incluyen en el reporte. Función "Verificar reporte" que recalcula la firma.

**Resultado por tabla**: `verified` (todas las capas OK), `verified_with_warnings` (solo diferencias explicadas por conversiones LOSSY aceptadas o drift del origen fuera del snapshot), `mismatch` (diferencias no explicadas → la tabla se marca como fallida y se ofrece re-migrar los chunks afectados).
