# ADR-0011: Spike TLS legacy con SQL Server (go-mssqldb vs. tedious)

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29), con lo medido el 2026-12-13 en Docker (SQL Server 2017 a 2025). **Pendiente de persona**: la corrida contra SQL Server 2008–2016 real; si falla, este ADR se revisa. · **Decisor**: Gerardo · **Tarea**: T001 de la feature 011 (responde R-1).

## Contexto
SQL Server 2008 a 2014 sin la actualización de TLS 1.2 solo habla TLS 1.0/1.1 con suites de intercambio de clave RSA. Hay que saber si el driver Go (`go-mssqldb`, binario del sidecar) y el driver TS (`tedious`, dentro del Node oficial 24.21.0) pueden conectar, y con qué ajustes. **No hay un SQL Server 2008 R2 en este entorno**: lo medido es contra las imágenes Docker 2017/2019/2022/2025, con las de 2017 forzadas a TLS 1.0 o 1.1 (`mssql.conf`: `tlsprotocols`, `tlsciphers = AES128-SHA`). Eso prueba la **pila TLS de cada cliente**, no el motor 2008 R2 ni schannel.

## Qué se midió (Linux x64; Go 1.25.0, `go-mssqldb` v1.12.0; Node 24.21.0 con OpenSSL 3.5.8, `tedious` 20.4.4)
Salidas en `spikes/011-go/results/t001-docker*.jsonl`.

| Servidor (Docker) | `go-mssqldb` por defecto (`tlsmin` 1.2) | `go-mssqldb` `tlsmin=1.0` + `tlsrsakex=1` | `tedious` por defecto | `tedious` modo legacy (`minVersion: 'TLSv1'`, `DEFAULT@SECLEVEL=0`) |
|---|---|---|---|---|
| 2017 normal | falla: `x509: negative serial number` (certificado de la imagen) | falla igual; conecta con `x509negativeserial=1` (TLS 1.2, ECDHE) | conecta (TLS 1.2) | conecta (TLS 1.2) |
| 2017 solo TLS 1.0 + AES128-SHA | falla (EOF en el handshake) | **conecta con `tlsrsakex=1` + `x509negativeserial=1`**: TLS 1.0, `TLS_RSA_WITH_AES_128_CBC_SHA` | falla (`unsupported protocol`) | **conecta**: TLSv1, `AES128-SHA` |
| 2017 solo TLS 1.1 | falla | **conecta** igual que arriba: TLS 1.1 | falla | **conecta**: TLSv1.1 |
| 2019 normal / 2022 / 2025 | conecta (TLS 1.2 ECDHE) | conecta | conecta | conecta |
| 2019 solo TLS 1.0 | falla | falla | falla | falla: **el servidor** (Ubuntu 20.04) no puede servir TLS 1.0, ni siquiera a `tedious` legacy |

Hallazgos:
1. Con `go-mssqldb` hacen falta **tres** ajustes para un servidor TLS 1.0/1.1 con RSA-kex: `tlsmin=1.0` (DSN), `GODEBUG=tlsrsakex=1` y, solo si el certificado tiene serie negativa (el de la imagen 2017 Linux), `GODEBUG=x509negativeserial=1`. Sin `tlsrsakex=1` el síntoma es `TLS Handshake failed: cannot read handshake packet: EOF`.
2. `3des=1` no hizo falta con AES128-SHA.
3. Fijar la lista de suites por conexión (`tls.Config.CipherSuites`, caso `go-tlsmin10-explicit-*`) **no** reemplaza al `GODEBUG`: el servidor TLS 1.0 siguió cerrando con EOF. La hipótesis queda descartada en Docker.
4. `tedious` en Node 24.21.0 conecta con TLS 1.0/1.1 usando exactamente el modo de la feature 005 (§29.3); sin él, falla. No hizo falta el proveedor *legacy* de OpenSSL para TLS.
5. Por lectura del código de `go-mssqldb` v1.12.0 (no medido): envía TDS 7.4 y trata las versiones de TDS 7.3/7.2 que devuelve el servidor (`loginAck.TDSVersion >= verTDS73`). Su README avisa que 2008 y 2008 R2 necesitan SP2/SP3+CU para aceptar el login con cifrado.
6. El `GODEBUG` es de proceso, no de conexión. Se puede fijar en el binario con la directiva `//go:debug tlsrsakex=1` en `main`; eso ofrece suites RSA-kex a **todas** las conexiones del sidecar (el nivel de TLS mínimo sigue siendo por conexión con `tlsmin`). Es una tensión con «el sidecar no relaja TLS por su cuenta» (T016) que hay que resolver en el ADR de SQL Server.

## Decisión propuesta
- Mantener a Go (`go-mssqldb`) como driver de SQL Server legacy **condicionado** a que la persona confirme el resultado contra 2008 R2 (ver Pendiente). Mientras tanto, `tedious` también queda viable para TLS 1.0 en Node 24.21.0, lo que debilita el argumento TLS a favor de Go: la ganancia de Go tendría que venir de SSPI/Kerberos/NTLM (NC-003.2) y del bombeo.
- Política para el ADR `documentation/adr/drivers/mssql.md`: `tlsmin` por perfil y `tlsrsakex`/`x509negativeserial` activados solo si el perfil permite TLS heredado; para eso se evalúa lanzar el sidecar con el `GODEBUG` en el entorno **de ese proceso** (lo decide `engine`, no el driver), sin secretos.

## Pendiente (persona)
Correr `spikes/011-go/t001/run-t001.sh` (Linux) y `run-t001.ps1` (Windows), y si se puede ARM64, contra la VM 2008 R2 (con y sin TLS 1.2 instalado); devolver los `.jsonl` y los datos listados en `spikes/011-go/README.md`. Sin eso, **G1 y G2 de `decision-framework.md` para 2008 R2 no están probados**. Tampoco se midió: certificados SHA-1 de Windows (se espera el fijado por huella de NC-005.2; el script acepta `SPIKE_MSSQL_PIN_SHA256`), schannel, RC4/3DES y Windows/ARM64.

## Consecuencias
Si el 2008 R2 conecta con Go bajo los ajustes de arriba, se pasa a T014. Si no, queda `tedious` + modo legacy y se vuelve a puntuar el marco.
