# ADR-0002: Tauri 2 como shell, lógica TypeScript en sidecar Node

- **Fecha**: 2026-12-12 · **Estado**: aceptado por el usuario como «opción 1»; validado en Linux x64 por los spikes S1–S6 (Etapa 0, 2026-12-13); Windows, ARM64 y distros distintas de Ubuntu pendientes de una persona (ver «Validación por spikes»)
- **Reemplaza** parcialmente: §2.1, §4.2, §4.6, §10.1, §10.9, §12 (ver `.specify/memory/supersede.md`)

## Contexto
El usuario descartó Electron. Requisitos: Windows 10 en adelante, distribuciones Linux conocidas, compatibilidad con Go y Rust. La lógica del producto (dominio, plugins, integridad, trazabilidad) está especificada y probada en TypeScript.

## Opciones consideradas
1. **Tauri 2 + sidecar Node (elegida).** Shell Rust mínimo; TS intacto; sidecars Go/Rust nativos con `externalBin`.
2. Tauri 2 con núcleo reescrito en Rust. Beneficios: un runtime menos, memoria predecible, borrado real de secretos. Costo: reescribir lo especificado sin beneficio medido. **Diferida**: se puede migrar por piezas (bóveda, hashing, traza) cuando la v1 funcione.
3. Wails v3 (Go). Estado de la versión no claro en las fuentes; WebKitGTK 6.0 por defecto en Linux; Rust quedaría solo como sidecar.

## Decisión
Opción 1. El shell no contiene lógica de negocio. Rust se limita a lo que Tauri exige y a la supervisión de procesos.

## Consecuencias
- (+) Se conserva el spec salvo lo que depende de Electron; el Node queda bajo nuestro control (banderas de OpenSSL, mismo Node para tests).
- (+) Los sidecars Go/Rust de la feature 011 encajan sin cambios de arquitectura.
- (−) Tres lenguajes y tres tipos de proceso; empaquetado de Node por plataforma.
- (−) Linux depende de WebKitGTK del sistema (versión y render variables).
- (−) Hay controles de Electron sin equivalente confirmado (PDF, almacén de claves, auto-update, *fuses*).

## Condición de revisión
Reabrir si S1 muestra que Angular no es viable en las distros mínimas aceptables, o si S2 muestra que empaquetar Node es inviable en alguna plataforma objetivo.

## Validación por spikes (Etapa 0, 2026-12-13)
Los seis spikes se midieron en Linux x64 dentro de Docker (Ubuntu 22.04 y 24.04). Gerardo aceptó sus ADR (0005 a 0010) para Linux x64 el 2026-12-29. En las demás plataformas siguen pendientes de una persona.

| Spike | Resultado en Linux x64 | Pendiente (Windows/ARM64/distros) | ADR |
|---|---|---|---|
| S1: Tauri 2 + Angular 22 + Material sobre WebKitGTK | Compila y abre; el latido llega a la UI por `Channel`. Arranque en frío (mediana de 15): 1000 ms en 24.04 y 447 ms en 22.04 (SC-001 ≤ 3 s, con holgura). Se generan `deb`, `rpm` y `AppImage`; el `.deb` instala y arranca en máquina limpia | Windows 10/11 x64 y ARM64, Server 2019 (WebView2); Debian 12/13 y Fedora (`scripts/distro-matrix.sh`, no corrido: el proxy bloqueó los repositorios); Linux ARM64; NVIDIA/Wayland. Equivalencia WebKitGTK ≥ 2.42 ↔ Safari 17 sin confirmar | ADR-0005 |
| S2: Node 24.21.0 oficial + `better-sqlite3` como `externalBin` | Node oficial verificado contra `SHASUMS256.txt` y sin `strip`; `better-sqlite3` 13.2.0 carga y ejecuta con ese Node ya instalado el `.deb`. `.deb` de 46,8 MiB, `.rpm` y AppImage de 117 MiB | Windows x64/ARM64 (`build-windows.ps1`, `win32-arm64.node` solo verificado como archivo), Linux ARM64, reinstalación NSIS (tauri#15134) | ADR-0006 |
| S3: procesos huérfanos | 0 huérfanos en 100 ciclos por variante; árbol muerto en ~25 ms con la regla de `stdin` y `PR_SET_PDEATHSIG` en `core`. Hueco hallado: `engine` congelado deja huérfanos, y lo cierra un *watchdog* de `process.ppid` en un `worker_thread` (0 en 100 ciclos, p95 101 ms) | Ejecución en Windows del *job object* (compila para x64 y ARM64 MSVC, no se ejecutó); macOS; ARM64; driver Java | ADR-0008 |
| S4: seguridad del WebView y `node --permission` | Los 9 controles de FR-004 pasan con WebDriver (`tauri-driver`): 14 comandos prohibidos rechazados, CSP sin `unsafe-inline` y Angular Material con 0 violaciones usando `CSP_NONCE`, navegación y ventanas nuevas bloqueadas, instancia única, sin DevTools en release. `node --permission` no frena red, procesos que no son Node ni código nativo | WebView2 en Windows (`scripts/windows/s4-run.ps1`; `on_new_window` puede diferir); instancia única sin D-Bus; variante con `inlineCritical:true` | ADR-0007 |
| S5: PDF en Rust | `krilla` 0.8: 5 000 filas en 753 ms con 17,8 MiB de pico, 100 000 filas con 186 MiB; subconjunto de fuentes y A4 correcto; `--render-pdf` con `RLIMIT_AS` aísla el fallo (`genpdf` murió y el padre siguió). `printpdf` y `genpdf` descartadas | Repetir en Windows (el límite pasa a *job object*, no probado); una persona debe mirar el PDF en un visor; fuente de respaldo para otros alfabetos queda para la Etapa 1 | ADR-0009 |
| S6: almacén de claves y updater | `keyring` 4.2.0 responde en ≤ 21 ms, también cuando falla (sin D-Bus, sin Secret Service, llavero bloqueado); el respaldo Argon2id + XChaCha20-Poly1305 funciona. El updater actualiza AppImage y `deb` (`rpm` solo por lectura de código), bloquea la instalación con un Run activo, respeta la CA corporativa del SO y rechaza una descarga alterada | Credential Manager y updater con NSIS/MSI en Windows; proxy de inspección en Windows; `rpm -U` en Fedora; escritorio Linux real con llavero bloqueado; `pkexec` y diálogos gráficos | ADR-0010 |

**¿Se dispara la condición de revisión?** No, con lo medido. La condición tiene dos partes y ninguna se cumple. S1 no mostró que Angular sea inviable: pasa en Ubuntu 22.04 (WebKitGTK 2.50.4 con actualizaciones) y 24.04 (2.52.6). Ojo con el matiz: Ubuntu 22.04 sin actualizaciones (WebKitGTK 2.36) queda fuera del mínimo propuesto (≥ 2.42), algo que NC-012.1 ya preveía y que no equivale a «inviable». S2 no mostró que empaquetar Node sea inviable: en Linux x64 funciona. La salvedad es que la condición habla de «alguna plataforma objetivo» y Windows x64/ARM64 y Linux ARM64 **no se midieron**. La condición queda sin disparar pero sin cerrar: hay que volver a evaluarla cuando lleguen los resultados de S1 y S2 en esas plataformas, y también las distros mínimas (Debian y Fedora) que S1 no pudo probar.

### Consecuencias nuevas que los spikes agregan al diseño
Salen de los ADR de spikes. Valen para Linux x64 (Gerardo, 2026-12-29); en las demás plataformas se confirman cuando se cierren los pendientes. La aceptación no decide el formato de Linux del updater (`deb`/`rpm` o AppImage), `Channel` en lugar de eventos globales, PAC ni el proxy autenticado.
- **Compilación de Linux en Ubuntu 22.04**, la distribución soportada más vieja, por el `glibc` del compilador (el binario hecho en 24.04 exige `GLIBC_2.39` y no arranca en 22.04). Vale también para su equivalente ARM64 (ADR-0005).
- **`deb`/`rpm` como formato principal y AppImage secundaria**, porque la AppImage lleva WebKitGTK adentro y queda sin las actualizaciones de seguridad de la distro. Sus herramientas de empaquetado se bajan sin hash fijo y hay que fijarlas por hash en CI (ADR-0005). Para el updater, ADR-0010 propone AppImage por defecto (no pide privilegios) y `deb`/`rpm` con confirmación explícita, porque piden administrador.
- **`externalBin` llamado `dbm-node`**, nunca `node`, para no pisar el Node del sistema en `/usr/bin`; un archivo por *target triple*; Node oficial sin `strip` (ADR-0006). `better-sqlite3` 13 trae sus binarios y deja de compilar en el `npm install`.
- **Mínimos declarados al arrancar**: WebKitGTK ≥ 2.42 y Chromium/WebView2 ≥ 119, con chequeo y mensaje claro (SC-005). La equivalencia con Safari 17 está **pendiente de confirmar** (ADR-0005).
- **CSP sin `unsafe-inline`**, con el nonce leído de un `<style>` portador del `index.html` y entregado a Angular con `CSP_NONCE`; lint contra `style=""` estático en plantillas (ADR-0007).
- **`Channel` por suscripción en lugar de eventos globales core→UI**: los permisos de eventos de Tauri no se pueden acotar por nombre, así que FR-013 se reformula y la capacidad lleva solo los `allow-<comando>` propios (ADR-0007).
- **`node --permission` no se adopta** como control de seguridad de `engine`: no frena la red, los procesos que no son Node ni el código nativo (ADR-0007).
- ***Watchdog* de `process.ppid` en `engine`** (en un `worker_thread`) y **lanzar `core` desde el hilo principal** del shell, porque `PR_SET_PDEATHSIG` se dispara con la muerte del hilo que hizo el `fork` (ADR-0008).
- **`krilla` para el PDF**, con `--render-pdf` en el binario del shell, tipografías incrustadas y límites de memoria y tiempo (ADR-0009).
- **`keyring` con respaldo de contraseña maestra Argon2id**: cualquier error del almacén del SO lleva a pedir la contraseña maestra (ADR-0010). *(Ver el addendum de 2026-12-28: Argon2id no va al producto.)*

## Addendum 2026-12-28: derivación de la contraseña maestra (NC-003.6, ADR-0030)
En el producto rige **scrypt** (N=2^17, r=8, p=1, `maxmem` 256 MB) con **AES-256-GCM**, y deriva `core`. El shell no deriva ni cifra: solo pasa los bytes tipeados. El Argon2id/XChaCha20-Poly1305 del ADR-0010 fue del *spike*.
- **Brecha abierta en el updater**: no hay soporte de PAC en ninguna plataforma (en Linux solo `HTTPS_PROXY`/`NO_PROXY`) ni se probaron proxies con autenticación NTLM/Kerberos, así que esa parte de FR-017 no se cumple con el plugin tal cual (ADR-0010).
