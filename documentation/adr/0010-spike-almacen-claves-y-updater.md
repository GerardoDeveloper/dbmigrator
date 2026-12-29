# ADR-0010: Spike S6 — almacén de claves del SO, contraseña maestra de respaldo y updater de Tauri (incluye T016)

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29). Medido el 2026-12-13 (almacén con y sin Secret Service; updater con AppImage y deb; TLS con inspección). **Pendiente de persona**: Credential Manager en Windows, el updater con NSIS/MSI, el proxy de inspección en Windows con un equipo real, y `rpm -U` de punta a punta. La aceptación no decide el formato de Linux del updater (acá AppImage, en ADR-0005 `deb`/`rpm`), ni PAC, ni el proxy autenticado: siguen abiertos. · **Feature**: 012, tarea S6 y T016 (NC-012.2, NC-012.7, FR-007, FR-016, FR-017) · **Evidencia**: `spikes/012-shell/results/s6-keystore.txt`, `s6-updater-install.txt`, `s6-updater-tls.txt`.

> **Clave de firma**: todo lo de este spike usó una clave de prueba generada en el momento con `tauri signer generate --ci` dentro de un contenedor efímero (`--rm`), y se descartó al terminar el script (`scripts/s6-build-updater.sh`). **Nunca** se tocó ni se generó la clave del updater del proyecto: esa la custodia **una persona** (012 T015) y ningún agente la genera, lee ni guarda. Ni la clave de prueba ni su contraseña quedan en el repositorio; solo la pública de prueba viajó dentro de los binarios de prueba.

## Parte 1: almacén de claves y respaldo (NC-012.2, FR-007)

### Qué se hizo
`spikes/012-shell/s6-keystore/`: crate propia con **`keyring` 4.2.0** (MIT OR Apache-2.0, 2026-08; mantenida por la cooperativa `open-source-cooperative`, 48 M de descargas) en su API «v1» (`Entry::set_secret/get_secret`). En Linux usa `zbus-secret-service-keyring-store` (Rust puro, **sin libdbus ni libsecret** al enlazar), en Windows `windows-native-keyring-store` (Credential Manager) y en macOS el llavero. Respaldo propio: **Argon2id** (`argon2` 0.5; 64 MiB, 3 pasadas, 1 hilo) que deriva la clave que envuelve la clave del vault con **XChaCha20-Poly1305** (`chacha20poly1305` 0.10), con `zeroize`. Probado en Ubuntu 24.04 con `gnome-keyring` 46.1 y D-Bus de sesión.

### Resultados (Linux)
| Caso | Qué pasa con `keyring` | Tiempo |
|---|---|---|
| 1. Secret Service desbloqueado | `set`/`get`/`delete` OK; el secreto aparece en `secret-tool` con `service=ar.dbmigrator.spike012`, `username=vault-master-key` | 6–13 ms |
| 2. D-Bus de sesión **sin** Secret Service | Falla: `NoDefaultStore` («No default store has been set…») | 4 ms |
| 3. **Sin D-Bus** (SSH sin sesión, contenedor, servidor) | Falla: el mismo `NoDefaultStore` | 2 ms |
| 4. Secret Service presente pero **bloqueado**, sin pantalla para el diálogo | Falla: `NoStorageAccess(Prompt)` («prompt dismissed») | 21 ms |
| 5. Respaldo con contraseña maestra | `store` y `load` OK por el archivo; contraseña incorrecta → «contraseña incorrecta o archivo alterado» (la autenticación de Poly1305 la detecta); sin contraseña → error claro | 103–121 ms |
| 6. Costo de Argon2id | 91–106 ms por derivación (5 corridas) | — |

### Hallazgos
1. Los casos 2 y 3 son **indistinguibles** para `keyring` (mismo error) y el 4 es distinto. Para el shell basta con una regla: **cualquier error del almacén → pedir contraseña maestra** (coincide con la definición de «almacén no disponible» de FR-007). No hay reintento automático ni espera: la respuesta fue inmediata (≤ 21 ms) en los cuatro casos.
2. En el caso 4 el diálogo de desbloqueo necesita pantalla: en un escritorio real `gnome-keyring` lo muestra y la llamada espera a la persona; **no se probó con interfaz gráfica real**. La UI debe poder cancelar esa espera y ofrecer la contraseña maestra.
3. El respaldo no guarda la contraseña ni la clave en claro; el archivo trae `kdf`, costos, `salt`, `nonce` y `ciphertext` (hex). Los costos viajan en el archivo para poder subirlos sin romper los archivos viejos.
4. Un almacén «débil» (NC-012.2 dice «o es débil»): no se midió qué almacenes son débiles. Propuesta: tratar como débil el *backend* de archivo plano de otras librerías (no se usa), y en Linux exigir Secret Service real.
5. Windows: Credential Manager no se ejecutó; una clave de 32 bytes no debería chocar con los límites de tamaño del almacén, pero hay que confirmarlo con el `.ps1`.

### Decisión propuesta
Adoptar `keyring` 4 (solo las tiendas del SO) + respaldo Argon2id/XChaCha20-Poly1305 con contraseña maestra, regla «cualquier error del SO → contraseña maestra» y entrega de la clave a `core` una sola vez por sesión (FR-007). La contraseña maestra la pide la UI y llega al shell por el canal tipado (en el spike se leyó de una variable de entorno solo para poder probarlo: **no** hacerlo en la aplicación, FR-006).

### Alcance de lo que el shell toca (2026-12-19, NC-012.9)
Se **mantiene** esta decisión. El único secreto que el shell lee y escribe en el almacén del SO es la **clave maestra** del vault (la clave que cifra las claves). Se la pasa a `core` una sola vez por la tubería enmarcada, no la guarda en ningún otro lado, nunca la registra y pone en cero el búfer (`zeroize`). Las credenciales de conexión no pasan por el shell, salvo como bytes opacos cuando el usuario las tipea (UI → shell → `core`, una vez por IPC, sin persistencia ni registro). Lo mismo vale para la contraseña maestra de respaldo. **Ningún secreto vuelve hacia el WebView.** Esto precisa, sin cambiarla, la regla de `CLAUDE.md` «secretos solo en `core`». Condición de revisión: si algún día `core` pudiera hablar con el almacén del SO sin el shell, la clave maestra dejaría de pasar por Rust.

### Addendum 2026-12-28: la derivación del producto (NC-003.6, ADR-0030)
El respaldo **Argon2id + XChaCha20-Poly1305** fue del *spike* y **no va al producto**. Rige una sola derivación: **scrypt** (N=2^17, r=8, p=1, `maxmem` 256 MB) con **AES-256-GCM**, y deriva `core`. El shell solo pasa los bytes que tipeó la persona. Lo medido arriba sigue valiendo como registro. La regla «cualquier error del almacén del SO → contraseña maestra» no cambia.

## Parte 2: updater de Tauri (NC-012.7, FR-016)

### Qué se hizo
`spikes/012-shell/s6-updater/`: app mínima (sin ventanas) con **`tauri-plugin-updater` 2.14.1** (2026-10, Tauri 2.13), construida como `deb`, `rpm` y `AppImage` en v0.0.1 y v0.0.2 con `createUpdaterArtifacts: true`, un «sidecar» de juguete (`externalBin`) y un recurso con la marca de versión. Servidor HTTPS local (`scripts/s6-server.py`) con `latest.json` estático. La app descarga, **espera a que no haya Run activo** (simulado con un archivo; en la real lo informa `core`) e instala.

### Qué formatos de Linux soporta de verdad (versión 2.14.1; leído en `updater.rs` y probado)
| Formato | ¿Lo actualiza el updater? | Cómo | Probado |
|---|---|---|---|
| **AppImage** | **Sí** | Reemplaza el archivo `$APPIMAGE` completo (acepta el AppImage directo o `.tar.gz`) | Sí, de punta a punta (v0.0.1 → v0.0.2) |
| **deb** | **Sí** (en esta versión del plugin) | Escribe el `.deb` en un temporal y ejecuta `dpkg -i` con **`pkexec`**, o si falla con **contraseña por `zenity`/`kdialog`** y `sudo`, o `sudo` en terminal | Sí, como `root` con `sudo` (v0.0.1 → v0.0.2, `dpkg -l` pasó a 0.0.2); **no** probados `pkexec` ni los diálogos gráficos |
| **rpm** | **Sí** | Igual con `rpm -U` | **No** probado (sin repositorios de Fedora en este entorno); solo lectura de código |

El instalador se elige por el **tipo de paquete con el que se construyó** el binario (lo graba el empaquetador); la clave del manifiesto es `linux-x86_64-appimage|deb|rpm`, con respaldo en `linux-x86_64`. Con `bundle_type` ausente (binario suelto) se usa `linux-x86_64`. Consecuencia: **no hace falta repositorio propio para actualizar**, pero `deb`/`rpm` piden privilegios de administrador en cada actualización (`pkexec`/`sudo`), cosa que un usuario sin permisos no tiene; para esos casos el camino alternativo de NC-012.7 sigue siendo el repositorio del paquete (`apt`/`dnf`) o la AppImage.

### Reemplazo de sidecars
Las dos vías reemplazan **todo junto**: la AppImage es un único archivo (su `sha256` pasó a ser el de v0.0.2 y el informe de la AppImage actualizada dijo `marker-0.0.2` y `dbm-fake-node sidecar 0.0.2`) y `dpkg -i` reemplaza todos los archivos del paquete (`/usr/bin/dbm-fake-node` y el recurso pasaron a 0.0.2). **Hay que reiniciar**: los procesos vivos siguen con los archivos viejos (la AppImage vieja y los sidecars ya lanzados). FR-014 (manifiesto de *hashes*) sigue siendo la red de seguridad si algo queda a medias; el issue de NSIS (tauri#15134) es de Windows y **no se pudo probar acá**.

### Bloqueo con un Run activo
El plugin **no sabe nada de Runs**, pero separa `check()`, `download()` (que ya verifica la firma) e `install(bytes)`. La lógica es del shell: descargar siempre, instalar solo con «ningún Run activo». Probado con la bandera de Run: con la bandera puesta el updater descargó, verificó la firma, registró `install_blocked_run_active` y a los 9 s el `sha256` de la AppImage seguía siendo el de v0.0.1; al borrar la bandera registró `install_allowed` e `installed` y el `sha256` pasó a v0.0.2 (`results/s6-updater-install.txt`). Pendiente de la Etapa 1: que «Run activo» sea el estado real de `core` y la confirmación de la persona.

## Parte 3: T016 — updater detrás de un proxy con inspección TLS (FR-017)

### Montaje
`mitmproxy` 12.3.1 (modo proxy en `127.0.0.1:8080`) hace de proxy corporativo con inspección: termina el TLS del cliente con su **CA propia** (la «CA corporativa») y vuelve a abrir TLS contra el servidor de actualizaciones, cuyo certificado lo firma otra CA de prueba. La app corre con `HTTPS_PROXY` y se agrega o no la CA corporativa al **almacén del SO** (`/usr/local/share/ca-certificates` + `update-ca-certificates`). Dos pilas TLS del plugin: la **por defecto** (`rustls-tls`: `reqwest` 0.13 con `rustls-platform-verifier`) y `native-tls` (OpenSSL).

### Resultados (`results/s6-updater-tls.txt`)
| Caso | Resultado |
|---|---|
| A. Directo, sin confiar en la CA del origen | **Falla** (error de TLS): la verificación está activa |
| B. Directo, CA del origen en el almacén del SO | OK: encuentra, descarga y verifica la firma |
| C. Con proxy, CA corporativa **no** instalada | **Falla** (como corresponde) |
| **D. Con proxy, CA corporativa en el almacén del SO** | **OK**: respeta la CA del sistema (pila por defecto, sin configuración extra) |
| D2. Solo `https_proxy` en minúsculas | OK (se lee en ambos formatos) |
| D4. Proxy inexistente (`127.0.0.1:9`) | Falla: prueba de que **sí usa** la variable de entorno |
| D3. `NO_PROXY=updates.dbm.test` | OK, sin pasar por el proxy |
| E/F. Pila `native-tls`, sin y con la CA corporativa en el almacén | Falla / OK: mismo comportamiento |
| **G. Descarga alterada a través del proxy** (1 byte cambiado) | **Rechazada**: «The signature verification failed», con el TLS perfecto: la firma propia sigue mandando y no hace falta desactivar nada |

### Hallazgos
1. **La CA del sistema se respeta en Linux** con la configuración por defecto: `rustls-platform-verifier` usa el paquete de CA del sistema (vía `rustls-native-certs`/`openssl-probe`), así que una CA corporativa instalada con `update-ca-certificates` basta. No se necesita `dangerous_accept_invalid_certs` (que existe en la configuración del plugin y **no debe usarse nunca**: FR-017).
2. **Proxy del sistema = variables de entorno en Linux.** Por lectura de `hyper-util` 0.1 (`client/proxy/matcher.rs`): macOS usa SystemConfiguration y Windows el registro de Internet Settings (no ejecutado acá); en Linux **solo `HTTPS_PROXY`/`NO_PROXY`**. **No hay soporte de PAC en ninguna plataforma**, ni autodetección (WPAD) ni gsettings/GNOME. Por lo tanto **la parte «incluido PAC» de FR-017 no se cumple con el plugin tal cual**: hace falta (a) documentar `HTTPS_PROXY`/`NO_PROXY` para Linux, y (b) si se exige PAC, resolverlo en el shell (hook `configure_client` del plugin o un cliente propio) o pedir a la persona de TI el proxy fijo. Registrar como brecha abierta.
3. Proxies que exigen autenticación (NTLM/Kerberos) **no se probaron**.
4. Un TLS de inspección que **no** presenta la CA al almacén del SO (por ejemplo un equipo sin la CA instalada) fallará con «error sending request»: el mensaje es poco claro, así que el shell debería traducirlo («revisá que la CA de tu organización esté instalada»).
5. El *pinning* de la clave pública (`pubkey` embebida) protege la integridad aunque el proxy sea hostil; la inspección TLS no puede cambiar el binario sin que falle la firma (caso G).

### Decisión propuesta
Mantener las características por defecto del plugin (`rustls-tls`, `system-proxy`, `zip`); sin `dangerous*`; documentar el proxy por entorno en Linux; abrir una brecha para PAC y para proxies con autenticación integrada; AppImage como formato por defecto del auto-actualizador en Linux (no pide privilegios), `deb`/`rpm` actualizados por el repositorio, y el updater para `deb`/`rpm` solo con confirmación explícita porque pide administrador. La clave del updater: una persona la genera y la custodia con respaldo (T015); la CI recibe solo un secreto de firma por *runner* protegido y nunca un agente.

## Limitaciones
Probado solo en Ubuntu 24.04 x64 y como `root` (sin `pkexec`/`zenity`). No se probó: Windows (NSIS/MSI y *passive mode* del instalador, Credential Manager), macOS, `rpm -U`, escritorio real con diálogo de desbloqueo, ARM64, un proxy con autenticación, un PAC, ni una actualización con el shell real (Node + `core`).

## Pendiente de persona
- **Windows x64/ARM64**: `scripts\windows\s6-keystore.ps1` (Credential Manager y respaldo); devolver `results\s6-keystore-windows-<equipo>.txt`.
- **Windows con proxy de inspección real o `mitmproxy`**: compilar `s6-updater` (`cargo tauri build` en `s6-updater\src-tauri` con una clave de prueba propia y su `pubkey` en `TAURI_CONFIG`), instalar la CA del proxy en el almacén de Windows y repetir los casos A–D y G; confirmar que el *updater* usa el proxy del registro de Windows. Devolver los eventos del informe (`DBM_S6_REPORT`).
- **Fedora/RPM**: `rpm -U` del `.rpm` generado en un Fedora real (`DBM_S6_MODE=update`).
- **Escritorio Linux real** (GNOME/KDE, sesión bloqueada): ¿qué ve la persona cuando el llavero está bloqueado y cuánto espera la llamada?
