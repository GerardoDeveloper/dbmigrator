# ADR-0012: Spike de mínimos reales de drivers Go (MySQL 5.x, MongoDB 4.0, go-mssqldb)

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29), con lo medido el 2026-12-13. **Pendiente de persona**: la corrida contra SQL Server 2008–2016 real. · **Tarea**: T003 de la feature 011.

## Contexto
`research.md` §4–§5 declaraba mínimos de MySQL/MongoDB «sin verificar». Se corrió cada driver Go fijado contra imágenes Docker reales (Linux x64, Go 1.25.0). Salidas: `spikes/011-go/results/t003-*.jsonl` y `t001-docker*.jsonl`.

## Resultados medidos

**MySQL** (`go-sql-driver/mysql` v1.9.3; imágenes oficiales 5.5.62, 5.6.51, 5.7.44; TLS habilitado con un certificado RSA 2048 autofirmado):

| Servidor | Sin TLS | TLS (Go por defecto) | TLS con `MinVersion` 1.0 | + `GODEBUG=tlsrsakex=1` |
|---|---|---|---|---|
| 5.5.62 (yaSSL) | OK, tipos íntegros (BIGINT UNSIGNED, DECIMAL(38,10)); sin `DATETIME(6)` (no existe antes de 5.6.4) | falla: servidor elige TLS 1.0 (`unsupported protocol version 301`) / EOF | falla (EOF) | **OK** (`AES256-SHA`, TLS 1.0) |
| 5.6.51 | OK, incluido `DATETIME(6)` | OK (ECDHE-RSA-AES128-GCM) | OK | OK |
| 5.7.44 (certificados de la imagen) | OK | falla: `handshake failure` | falla | **OK** (`AES128-GCM-SHA256`, RSA-kex) |

Conclusión: el driver habla con 5.5, 5.6 y 5.7 sin TLS y con los tipos conservados como texto. Con TLS, 5.5 exige `MinVersion` TLS 1.0 **y** `tlsrsakex=1`; 5.7 exige `tlsrsakex=1` (misma causa que SQL Server legacy: Go ≥ 1.22 apaga RSA-kex). El README de v1.9.3 declara soporte de 5.7+; 5.5/5.6 funcionan pero **sin garantía del mantenedor** (v1.11.0 ya declara 8.0+).

**MongoDB 4.0.28** (wire version 7): `mongo-driver/v2` **v2.3.1** y `mongo-driver` v1.17.9: ambos OK (conexión, `buildInfo`, ida y vuelta de int64, Decimal128 y binario). Por código: el mínimo de wire version del v2 es 6 en 2.0.0, 7 en 2.3.1 y 8 desde 2.4.0 (verificado en `internal/driverutil/description.go`; mi primer intento sin fijar resolvió v2.11.0 y falló con `requires at least 9`). Regla: **fijar `mongo-driver/v2` en v2.3.1** (o v1.17.x) para servidores ≤ 4.0; un `go get -u` rompe la compatibilidad.

**go-mssqldb v1.12.0 contra SQL Server** (matriz completa en ADR-0011): conecta con 2017, 2019, 2022 y 2025 con la configuración por defecto (TLS 1.2), salvo el certificado con serie negativa de la imagen 2017 (`x509negativeserial=1`). Acepta TLS 1.0 y 1.1 solo con `tlsmin` más `tlsrsakex=1`. Requiere Go ≥ 1.25 para compilar (README y `go.mod`). **No hay imagen de SQL Server anterior a 2017**: el mínimo real hacia 2008/2012/2014/2016 es **no medido**; solo hay evidencia de lectura de código y del README (2005+ declarado; 2008/2008 R2 con SP2/SP3 y CU para login cifrado).

## Decisión propuesta
- MySQL 5.x: no migrar a Go (Art. X); si algún gate falla, Go es viable pero con `GODEBUG` de proceso y sin soporte oficial del mantenedor para 5.5/5.6.
- MongoDB legacy: Go posible con `mongo-driver/v2` v2.3.1 fijado y `dependabot` bloqueado para ese módulo.
- Mínimos de SQL Server: completar con 2008–2016 reales (nightly con VM, NC-005.3).

## Pendiente
SQL Server 2008–2016; MariaDB antiguos; MySQL 5.x con certificados de producción reales; MongoDB 3.6 y con TLS/autenticación SCRAM.
