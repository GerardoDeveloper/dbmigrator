# Spikes S1, S2 y S4 de la feature 012 (shell Tauri 2 + sidecar Node)

Un único proyecto mínimo sirve a los tres spikes. Los ADR con los resultados están en `documentation/adr/0005`, `0006` y `0007`.

| Carpeta | Qué es |
|---|---|
| `app/` | Angular 22.3 + Material/CDK: muestra el latido del sidecar y componentes de Material para probar la CSP |
| `src-tauri/` | Shell Rust (Tauri 2.13): ventana, relay del sidecar, capacidades mínimas, instancia única |
| `sidecar/core.js` | «core» de juguete: latido cada 2 s por `stdout` y prueba de `better-sqlite3` |
| `scripts/` | Build, mediciones y arnés WebDriver (Linux en Docker; `scripts/windows/` para la persona) |
| `results/` | Salidas reales recortadas que respaldan los números de los ADR |
| `Dockerfile` | Imagen única (Ubuntu 24.04 o 22.04 con `--build-arg BASE=`, x64 o ARM64 según el host) |

Nada pesado vive en el repo: `target/`, `node_modules/` y los binarios van a volúmenes de Docker (`dbm-spike012-cache`, `-nm`, `-npm`).

## Linux (x64; en ARM64 es igual)

```sh
cd spikes/012-shell
# 1) Imagen (en este entorno hace falta el proxy; en CI se omiten --network, --build-arg y --secret)
docker build --network host --build-arg HTTPS_PROXY=$HTTPS_PROXY --secret id=extra_ca,src=/root/.ccr/ca-bundle.crt -t dbm-spike012 .
# Para compilar con el glibc más viejo soportado (recomendado para publicar):
docker build --build-arg BASE=ubuntu:22.04 ... -t dbm-spike012-jammy .   # y DR_IMAGE=dbm-spike012-jammy DR_CACHE=dbm-spike012-cache-jammy

# 2) Sidecar (Node oficial + better-sqlite3) y bundles deb, rpm, AppImage
scripts/dr.sh scripts/build-sidecar.sh
scripts/dr.sh scripts/build-app.sh deb,rpm
# AppImage: appimagetool baja el runtime con su propio cliente HTTP (no pasa por el proxy). Bajalo con curl y pasalo:
scripts/dr.sh sh -c 'curl -fsSLo /cache/runtime-x86_64 https://github.com/AppImage/type2-runtime/releases/download/continuous/runtime-x86_64 && cd src-tauri && LDAI_RUNTIME_FILE=/cache/runtime-x86_64 ../app/node_modules/.bin/tauri build --bundles appimage'

# 3) Mediciones (cada una deja su salida en results/)
DR_EXTRA=--privileged scripts/dr.sh scripts/s1-startup.sh 15 > results/s1-startup.txt   # arranque en frío y en caliente
scripts/dr.sh scripts/s2-sizes.sh            > results/s2-sizes.txt
scripts/dr.sh scripts/s2-installed-check.sh  > results/s2-installed-check.txt
scripts/dr.sh scripts/s1-appimage.sh         > results/s1-appimage.txt
scripts/dr.sh scripts/s4-run.sh                       # WebDriver + instancia única (usa tauri-driver y WebKitWebDriver)
scripts/dr.sh scripts/s4-variants.sh         > results/s4-variants.txt   # debug y variante con eventos
scripts/dr.sh scripts/node-permission/run.sh > results/s4-node-permission.txt
scripts/dr.sh scripts/s1-windows-check.sh    # cargo check para Windows x64/ARM64 (no ejecuta nada)
node scripts/browserslist-min.mjs app/node_modules   # mínimos de Angular (después de `npm install` en app/)
```

`--privileged` solo se usa para vaciar la caché de páginas del host entre corridas «en frío» (`drop_caches`); sin él la serie fría no se mide.

Otras distribuciones (Debian 12/13, Fedora): `scripts/export-packages.sh dbm-spike012-cache-jammy` y después `scripts/distro-matrix.sh debian:12 debian:13 fedora:latest`. Necesita acceso a los repositorios de la distro (en este entorno están bloqueados).
«Máquina limpia» en Ubuntu: `scripts/clean-machine.sh ubuntu:22.04`.

## Qué tiene que correr la persona

Cada script escribe en `results/` un archivo con el nombre del equipo. Devolvé esos archivos (y capturas si algo se ve mal).

### Windows 10 22H2, Windows 11 x64, Windows 11 ARM64, Windows Server 2019
Requisitos: Node 24.21.0, Rust 1.97.0 (`rustup`, target del equipo), Visual Studio Build Tools con C++ (en ARM64, con los componentes ARM64), Git. Compilá en el mismo tipo de equipo que el destino (Tauri no compila cruzado a Windows ARM64 desde x64).
```powershell
cd spikes\012-shell\scripts\windows
.\build-windows.ps1                      # arma el sidecar (verifica el SHA-256 del Node) y genera NSIS y MSI
.\s1-startup.ps1 -Exe "C:\ruta\a\dbm-spike-shell.exe"    # instalá el NSIS antes; mide 15 arranques
cargo install tauri-driver --locked      # y msedgedriver de la misma versión mayor que WebView2 en el PATH
.\s4-run.ps1 -Exe "C:\ruta\a\dbm-spike-shell.exe"        # controles de seguridad + instancia única
```
Devolver: `results\s1-windows-<equipo>.txt`, `results\s4-windows-<equipo>.json` y `.txt`. Qué anotar además: versión de Windows y de WebView2 (el script la imprime), si el instalador tuvo que instalar WebView2 (Server 2019/LTSC), problemas de render y si el antivirus tocó `dbm-node.exe`.

### Reinstalación NSIS sobre una versión previa (S2, issue tauri#15134), en un equipo de pruebas
```powershell
.\build-windows.ps1                 # copiá el *-setup.exe a un lado como A
.\build-windows.ps1 -Marker B       # copiá el *-setup.exe como B (versión 0.0.2, sidecar distinto)
.\s2-nsis-reinstall.ps1 -A <A-setup.exe> -B <B-setup.exe>   # devuelve results\s2-nsis-reinstall-<equipo>.txt
```
Si FALLA (el sidecar no se reemplaza), probá el workaround de `installerHooks` de Tauri y registralo.

### better-sqlite3 en Windows ARM64
`build-windows.ps1` ya hace la prueba de humo: si `better-sqlite3` no carga con el Node empaquetado, aborta con ese mensaje y la salida. Devolvé esa línea `hello` (JSON con `"sqlite":{"ok":true,...}`).

### Linux ARM64 (Ubuntu 22.04/24.04 en ARM, con Docker)
Los mismos comandos de «Linux» de arriba: el `Dockerfile` y `build-sidecar.sh` eligen `arm64` solos con `uname -m` (no probado acá: no hay hardware ARM64). Devolvé `results/s1-startup.txt`, `s2-sizes.txt` y la salida de `s4-run.sh`.

### Debian 12/13 y Fedora
`scripts/distro-matrix.sh` (arriba), en un equipo con acceso a los repositorios. Devolvé `results/s1-distro-*.txt`.

### Qué medir, en resumen
| Qué | Dónde | Cómo |
|---|---|---|
| Arranque en frío (mediana de 15) | todas las plataformas | `s1-startup` (hito `ui_first_heartbeat`) |
| Versión de WebKitGTK / WebView2 | todas | la imprime el script |
| Problemas de render (blanco, parpadeo, fuentes) | NVIDIA, Wayland, Windows | captura + nota; probar `WEBKIT_DISABLE_DMABUF_RENDERER=1` |
| Controles de seguridad | Windows | `s4-run.ps1` |
| Reinstalación NSIS | Windows | `s2-nsis-reinstall.ps1` |
| `better-sqlite3` | Windows ARM64, Linux ARM64 | `hello` del sidecar |
| Formatos de bundle | Linux ARM64 | `ls src-tauri/target/release/bundle` |

## Spikes S3, S5 y S6 (ADR `0008`, `0009`, `0010`)

| Carpeta o script | Qué es |
|---|---|
| `s3-orphans/` | Shell Rust mínimo + `core.js`/`engine.js` + driver Go (`driver/`): matar el shell y contar huérfanos. `src/guard.rs` tiene `PR_SET_PDEATHSIG` (Linux) y el *job object* (Windows) |
| `pdf-spike/` | Banco de pruebas de PDF (krilla, printpdf, genpdf) con el modo hijo `--render-pdf` |
| `s6-keystore/` | `keyring` 4 + respaldo con contraseña maestra (Argon2id) |
| `s6-updater/` | App mínima con `tauri-plugin-updater`, bloqueo con Run activo y modo informe |
| `src-tauri/CLAUDE.md` | Guía para agentes del shell Rust (se mueve a `src-tauri/CLAUDE.md` en la Etapa 1) |
| `Dockerfile.s6` | Imagen derivada: `gnome-keyring`, libsecret, `mitmproxy`, `sudo` |

```sh
cd spikes/012-shell
# S3 (el driver Go se compila en el host; el resto en la imagen)
(cd s3-orphans/driver && CGO_ENABLED=0 go build -ldflags='-s -w' -o ../bin/s3-driver .)
DR_EXTRA=--init scripts/dr.sh scripts/s3-run.sh 100 > results/s3-orphans-linux.txt   # unos 17 min
# S5
scripts/dr.sh scripts/s5-run.sh | tee results/s5-bench.txt
# S6 (imagen derivada y compilación con red; las pruebas, SIN el proxy del agente)
docker build --network host --build-arg HTTPS_PROXY=$HTTPS_PROXY --secret id=extra_ca,src=/root/.ccr/ca-bundle.crt -f Dockerfile.s6 -t dbm-spike012-s6 .
scripts/dr.sh scripts/s6-build-updater.sh        # clave de firma DE PRUEBA efímera; artefactos a /cache/s6-artifacts
for t in s6-keystore-test s6-updater-test s6-updater-install; do
  env -u HTTPS_PROXY -u https_proxy DR_IMAGE=dbm-spike012-s6 scripts/dr.sh scripts/$t.sh; done
```
Windows (a cargo de la persona): `scripts/windows/s3-orphans.ps1` y `scripts/windows/s6-keystore.ps1`; el detalle de qué devolver está en cada ADR («Pendiente de persona»).
