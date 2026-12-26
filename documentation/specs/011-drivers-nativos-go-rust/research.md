# Investigación: drivers maduros por motor y lenguaje en que están escritos

**Fecha**: 2026-12-12 | **Método**: búsquedas web (READMEs, docs oficiales, pkg.go.dev, docs.rs, issues). **No** se leyeron los repositorios completos ni se ejecutó ningún driver contra un servidor real.

> **Esto es evidencia de partida, no una decisión.** Cada fila marcada «sin verificar» debe confirmarse con un *spike* (T001–T003 de `tasks.md`) antes de fijar el lenguaje de un motor. Los números de versión cambian: confirmar en el repositorio del driver el día que se implemente.

## 1. SQL Server (2008 en adelante; ver feature 005)

| Driver | Lenguaje | Respaldo / madurez | Cobertura legacy | Dependencias nativas | Notas |
|---|---|---|---|---|---|
| `microsoft/go-mssqldb` | **Go**, puro | Se presenta como el driver Go «recomendado» y de Microsoft | El README actual **no** fija un mínimo de SQL Server (un README antiguo decía «2005 o más nuevo»): **sin verificar** | Ninguna | Parámetro `tlsmin` acepta 1.0/1.1/1.2/1.3 (default 1.2); autenticadores `ntlm`, `winsspi`, `krb5`; el README actual exige Go ≥ 1.25 |
| `tiberius` (Prisma) | **Rust**, puro | Cliente TDS asíncrono; sin pool propio | Probado en CI: 2017/2019/2022. 2016, 2014, 2012, **2008** y 2005 figuran como «Should work» (2005 con la feature `tds73` desactivada). Es decir, **sin garantía de CI para 2008** | `native-tls` por defecto (OpenSSL en Linux, schannel en Windows); `rustls` opcional | La política TLS del SO cliente decide qué protocolos se negocian |
| `tedious` (hoy en el spec vía `mssql`) | **JavaScript** (Node) | Mantenido; README declara TDS 7.3.A/7.3.B (2008/2008 R2), 7.2 y 7.1 (este último «deprecado») | Declarada | Usa la pila TLS del runtime | Issues públicos con 2008 y Node ≥ 17 por OpenSSL 3 (p. ej. «legacy sigalg disallowed»); NTLM exige el *legacy provider* de OpenSSL 3 (md4) según su FAQ |

**Lectura**: para SQL Server legacy el candidato natural es `go-mssqldb` (respaldo del propio fabricante, sin cgo, `tlsmin` explícito). `tiberius` es viable pero su soporte de 2008 no tiene CI. El driver actual del spec (`tedious`) depende de la pila TLS del Node empaquetado (feature 012): ver riesgo R-1.

## 2. Oracle

| Driver | Lenguaje | Dependencias nativas | Cobertura legacy | Notas |
|---|---|---|---|---|
| `godror` | **Go** + **cgo** (ODPI-C) | Oracle Instant Client + compilador C | Un cliente OCI 19.3 conecta a bases 11.2 o superiores (documentación de Oracle) | Cross-compilar es difícil por cgo. Instant Client: Oracle indica que se puede descargar, desplegar y distribuir; recomienda 19c o 23ai y avisa que versiones viejas se retirarán |
| `kubo/rust-oracle` (crate `oracle`) | **Rust** + ODPI-C | Oracle Client ≥ 11.2 | Igual que `godror` (depende de OCI) | Mismas ventajas y costos de empaquetado |
| `sijms/go-ora` v2 | **Go**, puro | Ninguna | README: «preferido para servidores 10.2 o superiores»; probado en 10.2, 12.2 y 19.3 | Sin cgo; proyecto con un solo mantenedor principal |
| `xo/oracle` (fork de go-ora v3) | **Go**, puro | Ninguna | Probado en 11g, 18c, 19c, 21c, 23ai, 26ai | **v0.1.x (nov-2026), API puede cambiar**; se creó porque los arreglos al upstream no se aceptaban. Madurez baja |
| `oracle-rs` | **Rust**, puro (protocolo TNS) | Ninguna | sin verificar | 0.1.x, muy joven |
| `node-oracledb` modo Thin (hoy en el spec) | JavaScript | Ninguna | **Sin verificar** el mínimo de servidor en esta ronda | Si Thin no cubre 11g o anteriores, ese es el motivo para un sidecar |

**Lectura**: no hay un driver puro (sin cliente de Oracle) que sea a la vez maduro y con cobertura de 11g o anterior. La opción madura es OCI (`godror`/`rust-oracle`), con costo de empaquetado; la opción sin dependencias (`go-ora`/`xo/oracle`) tiene menos historia. Es el motor donde la decisión es más difícil.

## 3. PostgreSQL

| Driver | Lenguaje | Notas |
|---|---|---|
| `jackc/pgx` v5 | **Go**, puro | Protocolo binario, `COPY`, `pgxpool`. Soporta las versiones de PostgreSQL de los últimos 5 años; su CI actual usa clústeres 14–18 |
| `tokio-postgres` / `sqlx` | **Rust**, puros | Protocolo binario, `COPY` |

Para PostgreSQL ≤ 12 la cobertura **oficial** de `pgx` v5 no alcanza; el protocolo es estable pero sin garantía documentada. **Sin verificar** para los drivers Rust. Candidato a quedarse en TypeScript salvo que un *gate* falle.

## 4. MySQL / MariaDB

| Driver | Lenguaje | Notas |
|---|---|---|
| `go-sql-driver/mysql` | **Go**, puro | El README más reciente da soporte a MySQL 8.0+ y MariaDB 10.11+ (versiones anteriores del README: 5.7+/10.5+); existe `allowOldPasswords` |
| `mysql_async` / `mysql` (blackbeam) | **Rust**, puros | MariaDB los recomienda para Rust y contribuyó funciones. TLS con `native-tls` o `rustls` (feature `tls12`) |

Con MySQL 5.x, Go necesita suites de intercambio de clave RSA (según una nota del propio proyecto del driver) y 5.5/5.6 hablan TLS 1.0: mismo problema de TLS legacy que SQL Server (ver §6).

## 5. MongoDB

| Driver | Lenguaje | Servidor mínimo |
|---|---|---|
| Driver oficial Go v2 (última) | **Go** | 4.4 (v2.3 fue la última en soportar 4.0) |
| Driver oficial Go v1.x | **Go** | Tabla de compatibilidad histórica con 3.6 y anteriores |
| Driver oficial Rust 3.x | **Rust** | 3.5 sube el mínimo a 4.2; 3.1 descartó 3.6; **no** es compatible con < 3.6 |

MongoDB garantiza compatibilidad de drivers hasta 3 años después del fin de vida del servidor. Para servidores ≤ 4.0 hay que **fijar** una versión antigua del driver Go. Es una restricción de versión, no de lenguaje.

## 6. TLS legacy: el verdadero discriminante

- **Go**: el cliente exige TLS ≥ 1.2 por defecto desde Go 1.18; desde Go 1.22 las suites con intercambio de clave RSA están desactivadas por defecto (`tlsrsakex=0`), y hubo reportes de fallas de handshake. Servidores 2008–2014 sin parche y MySQL 5.x suelen depender de esas suites. *Inferencia, a confirmar con spike*: se requiere `tlsmin` y reactivar `tlsrsakex` (por `GODEBUG`) en el binario del sidecar. Go usa su **propia** implementación de TLS: el resultado no depende de OpenSSL ni de schannel del equipo.
- **Rust**: `native-tls` usa OpenSSL (Linux) o schannel (Windows). Hay reportes de SQL Server 2008 R2 que dejan de conectar con OpenSSL 3, y Microsoft documenta que TLS 1.0/1.1 están desactivados por defecto en Windows 11 y Server 2022. *Conocimiento general, no verificado en esta ronda*: `rustls` no implementa TLS 1.0/1.1. Para TLS legacy, Rust queda atado a la política del SO.
- **Node (sidecar de la feature 012)**: usa OpenSSL del binario oficial; el spec ya prevé `SECLEVEL=0` (sintaxis de OpenSSL) y podemos pasar banderas como el proveedor *legacy*. Con Electron esto era una incógnita; ahora hay que **verificar** (T001) que `tedious` conecta con 2008.

**Conclusión de la investigación**: ningún lenguaje resuelve el TLS legacy «gratis». Go tiene la ventaja de una pila TLS propia, idéntica en Windows y Linux; Rust depende del SO cliente.

## 7. No investigado en esta ronda

SQLite (en proceso; hoy `better-sqlite3`), mínimos exactos de `go-mssqldb` y `node-oracledb` Thin, rendimiento comparativo, y cualquier driver de motores fuera de §5 (p. ej. DB2, Sybase, Firebird, Informix).

## Fuentes

- https://github.com/microsoft/go-mssqldb · https://github.com/prisma/tiberius · https://docs.rs/crate/tiberius/^0.12 · https://unpkg.com/tedious@20.4.3/README.md · https://tediousjs.github.io/tedious/frequently-encountered-problems.html
- https://github.com/sijms/go-ora/blob/master/README.md · https://pkg.go.dev/github.com/xo/oracle@v0.1.0 · https://github.com/xo/oracle/releases · https://www.oracle.com/database/technologies/faq-instant-client.html · https://www.oracle.com/database/technologies/instant-client.html
- https://pkg.go.dev/github.com/ikeboy003/pgx/v5 · https://github.com/jackc/pgx · https://mariadb.com/docs/connectors/other/mariadb-rust-connector-guide.md
- https://mongodb.com/docs/drivers/rust/current/compatibility · https://www.mongodb.com/docs/drivers/rust/current/reference/upgrade/ · https://www.mongodb.com/docs/drivers/go/current/reference/release-notes/ · https://mongodb.com/ja-jp/docs/drivers/go/upcoming/compatibility
- https://golang.org/issue/63413 · https://golang.org/issue/45428 · https://go.dev/issue/62459 · https://github.com/openssl/openssl/discussions/22752 · https://learn.microsoft.com/en-us/troubleshoot/sql/database-engine/connect/tls-exist-connection-closed
