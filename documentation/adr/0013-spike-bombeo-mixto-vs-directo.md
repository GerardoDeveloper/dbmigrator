# ADR-0013: Spike de bombeo SQL Server → PostgreSQL, ruta mixta vs. directa

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29), con lo medido el 2026-12-13 (origen SQL Server 2019 en Docker). **Pendiente de persona**: repetir con SQL Server 2008 R2 real y red entre equipos. · **Tarea**: T024 (alimenta T029 y el ADR de PostgreSQL).

## Contexto
Criterio de T029: PostgreSQL queda en TS salvo que el bombeo directo en Go logre **≥ 1,5× filas/s o ≤ 0,5× CPU** frente a la ruta mixta.

## Qué se comparó
Un solo flujo (sin paralelismo por chunks), tres rutas, todas con la misma lectura Go (`go-mssqldb`, lotes de ≤ 1.000 filas o 4 MB, canal acotado):
- **mixed**: Go emite marcos con prefijo de longitud por stdout → Node 24.21.0/TS decodifica y escribe con `pg` 8.23.1 + `pg-copy-streams` 7.0.0 (`COPY … FROM STDIN`, formato texto). Marco propio mínimo (etiqueta + longitud por celda), **más barato que Protobuf**: el costo real de la ruta mixta puede ser algo mayor.
- **direct-binary**: Go lee y escribe con `pgx` v5.13.0 `CopyFrom` (COPY binario).
- **direct-text** (extra): Go escribe COPY texto; aísla formato vs. lenguaje.

Datos: `spike_wide` 1.000.000 filas × 44 columnas mixtas (enteros, decimales hasta (38,10), textos con acentos, fechas, bit, UUID, float) y `spike_lobs` 16.000 filas con un `varbinary(max)` de 32 KB y un `nvarchar(max)` de ~30 KB (~1 GB). Un calentamiento + 5 corridas medidas por ruta, intercaladas. Cada ruta se verificó contra el origen con agregados (conteos, sumas de enteros/decimales/fechas/UUID/bytes): **las seis verificaciones dieron «iguales»** (no es el digest L1 de T026). CPU = `getrusage` de cada proceso (Go + Node); memoria = suma de los picos de RSS. Salidas: `results/t024-runs.jsonl`, `results/t024-summary.md`.

## Resultados (medianas; entre paréntesis min–max de filas/s)

| Tabla | Ruta | filas/s | CPU cliente ms | RSS pico MB | CPU PostgreSQL ms |
|---|---|---|---|---|---|
| wide | direct-binary | 94.805 (59.453–103.896) | 21.226 | 47 | 3.217 |
| wide | direct-text | 120.977 (77.797–123.594) | 13.430 | 24 | 5.172 |
| wide | mixed | 113.148 (82.250–117.467) | 15.990 (Go 12.401 + Node 3.589) | 172 | 5.157 |
| lobs | direct-binary | 3.516 (2.977–3.920) | 5.391 | 73 | 2.706 |
| lobs | direct-text | 2.771 (2.039–2.821) | 6.495 | 79 | 5.311 |
| lobs | mixed | 2.765 (2.108–3.077) | 7.503 (Go 5.299 + Node 2.343) | 254 | 5.153 |

Directo (binario) frente a mixta: **wide 0,84× filas/s y 1,33× CPU; lobs 1,27× filas/s y 0,72× CPU.** Ninguna tabla llega a 1,5× ni a 0,5×. Directo en texto frente a mixta: wide 1,07× filas/s y 0,84× CPU. La mayor parte del CPU es la lectura con `go-mssqldb` (~12 s de 16 en la ruta mixta de wide), común a todas las rutas. El COPY binario de `pgx` es caro en CPU del cliente con muchas columnas (conversión a `pgtype.Numeric`/UUID) pero reduce un ~40 % el CPU del servidor PostgreSQL. La memoria directa es ~3–6 veces menor, sin ser un criterio de T029.

## Decisión propuesta
**PostgreSQL queda en TypeScript** (criterio de T029 no cumplido en ninguna tabla). Se descarta el bombeo directo Go→PG como optimización por defecto. Queda abierto como mejora puntual: un escritor TS con COPY binario podría ahorrar CPU de PostgreSQL (no medido).

## Limitaciones (importantes)
- **Origen: SQL Server 2019 en Docker**, no 2008; el lector `go-mssqldb` contra 2008 puede rendir distinto (TDS 7.3, sin `DATETIME2` nativo en 2005).
- Host compartido de 4 núcleos con otros contenedores en paralelo de otras sesiones: la dispersión es alta (hasta 1,7× entre corridas de wide); por eso se informan medianas y rangos, y las diferencias menores de ~15 % no son concluyentes.
- Servidores, origen y cliente comparten CPU; PostgreSQL con `fsync=off` para no medir disco; sin red real; un solo flujo, sin chunks paralelos.
- Marco propio, no Protobuf; lectura sin conversiones de plan declarativo ni digest L1 (T026), que sumarían CPU en Go y en TS.
- Tablas de 1 M filas y ~1 GB: representativas de forma, no de escala.

## Pendiente
Repetir con 2008 R2 real y red entre equipos (persona, con `t024/run-t024.sh` adaptando host); medir con Protobuf real cuando exista T005.
