# ADR-0005: Spike S1 — Tauri 2 + Angular 22 + Material sobre WebKitGTK, con sidecar Node

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29). Medido el 2026-12-13 en Docker (Ubuntu 22.04 y 24.04). **Pendiente de persona**: Windows, ARM64, Debian y Fedora, con scripts listos. La aceptación no decide el formato de Linux del updater: acá se propone `deb`/`rpm` y en ADR-0010, AppImage; sigue abierto. · **Feature**: 012, tarea S1 · **Evidencia**: `spikes/012-shell/results/`.

## Contexto
La feature 012 reemplaza Electron por Tauri 2 con la lógica TypeScript en un sidecar Node (ADR-0002). S1 debía comprobar que el «hola mundo» completo (Tauri 2 + Angular 22 + Material + sidecar con latido) compila, abre y entrega el latido a la UI; medir el arranque (SC-001 ≤ 3 s), registrar WebKitGTK, confirmar los formatos de bundle y fijar el mínimo de WebKitGTK/WebView2 según el conjunto de navegadores de Angular (NC-012.8).

## Qué se construyó y con qué versiones
Angular 22 **ya existe en npm**: `@angular/core` 22.3.3, `@angular/build` 22.3.1, Material/CDK 22.3.3, TypeScript 6.0.3 (no hizo falta una mayor anterior). Shell: Tauri 2.13.1 (wry 0.58.2, tao 0.38.0, `tauri-build` 2.8.1), Rust 1.97.0, Node 24.21.0 oficial. El sidecar `core.js` emite un latido JSON por línea cada 2 s; el shell lo relaya a la UI con un `Channel` de Tauri; la UI lo pinta y avisa al shell (`report_ready`) para cerrar la medición.

## Resultados medidos (Linux x64, Docker, 4 núcleos, Xvfb sin GPU)
| Pregunta | Resultado | Salida real |
|---|---|---|
| ¿Compila y abre bajo `xvfb`? | Sí. Release en 2 min 26 s con caché vacía (4 núcleos); el latido llega a la UI | `results/s4-ubuntu2404.txt` (control `S1-latido-llega-a-la-UI`) |
| WebKitGTK | **2.52.6** (Ubuntu 24.04) y **2.50.4** (Ubuntu 22.04 con sus actualizaciones; el 2.36 de lanzamiento no se probó) | `results/s1-startup.txt`, `s1-startup-ubuntu2204.txt` |
| Arranque en frío, 24.04, mediana de 15 (caché de páginas vaciada antes de cada corrida) | latido visible en la UI a los **1000 ms** (mín. 971, máx. 1259); en caliente 854 ms | `results/s1-startup.txt` |
| Arranque en frío, 22.04, mediana de 15 | **447 ms** (mín. 316, máx. 589); en caliente 331 ms. En «máquina limpia» (imagen pelada con solo las dependencias del `.deb`): 378 / 315 ms | `results/s1-startup-ubuntu2204.txt`, `s1-clean-machine-ubuntu-22.04.txt` |
| Hitos (24.04, frío) | proceso→`main` 53 ms, ventana creada 175 ms, primer latido en Rust 235 ms, carga de la página 801 ms | `results/s1-startup.txt` |
| SC-001 (≤ 3 s) | Cumple con holgura en este entorno; no es el «hardware de referencia de CI» de Windows | — |
| Formatos de bundle en Linux x64 | **`deb`, `rpm` y `AppImage`**, los tres generados | `results/s2-sizes.txt` |
| `.deb` en máquina limpia | Instala solo con `Depends: libwebkit2gtk-4.1-0, libgtk-3-0` y arranca en 22.04 y 24.04 | `results/s1-clean-machine-ubuntu-*.txt` |
| AppImage | Arranca y entrega el latido (1,09 s; la primera vez 2,09 s por la extracción) | `results/s1-appimage.txt` |
| Compila para Windows | `cargo check` de x64 y ARM64 (msvc) sin errores (no se ejecuta) | `results/s1-windows-check.txt` |

El 24.04 tarda ~0,6 s más que el 22.04 en cargar la página bajo Xvfb sin GPU (801 vs 253 ms; WebKitGTK 2.52 vs 2.50). No se investigó la causa; en equipos con GPU puede no existir. Sin avisos de render fuera de los típicos del entorno sin GPU (`DRI3`, `AT-SPI`).

## Hallazgos que cambian el plan
1. **El `glibc` del compilador manda.** El binario compilado en Ubuntu 24.04 exige `GLIBC_2.39` y **no arranca en 22.04**; el compilado en 22.04 exige `GLIBC_2.34` y corre en 22.04 y 24.04 (el Node oficial pide 2.28). Regla: el CI de Linux compila en la distribución soportada más vieja (`ubuntu-22.04` y su equivalente ARM64), nunca en la más nueva. `results/s1-glibc-*.txt`.
2. **La AppImage lleva WebKitGTK adentro** (copia del equipo de compilación; 373 MiB expandida, 117 MiB empaquetada): corre sin WebKitGTK instalado, pero queda con la versión del build y sin las actualizaciones de seguridad de la distro. Propuesta: `deb`/`rpm` como formato principal; AppImage secundaria, con el aviso. `results/s2-installed-check.txt`.
3. **El empaquetado de AppImage baja herramientas sin hash fijo** (`AppRun`, `linuxdeploy`, su plugin y el `runtime` de type2-runtime, de GitHub «continuous»). En CI hay que fijarlas por hash (T008/T011). En este entorno, `appimagetool` no pasa por el proxy: se resolvió bajando el runtime con `curl` (SHA-256 `617aa773…98a46`) y pasándolo en `LDAI_RUNTIME_FILE`.
4. **Hay que declarar el mínimo en el arranque** (SC-005): el `.deb` solo exige WebKitGTK 4.1, no una versión mínima.

## Mínimo de WebKitGTK/WebView2 (propuesta para NC-012.8)
Angular 22.3.1 define su soporte con `baseline widely available on 2026-05-07` (`@angular/build/src/utils/supported-browsers.js`). Calculado con `browserslist` (`results/s1-browserslist.txt`): **Chrome/Edge ≥ 119, Firefox ≥ 119, Safari ≥ 17.0 (iOS 17)**. Propuesta:
- **WebView2**: runtime Evergreen con Chromium **≥ 119** (se actualiza solo; el chequeo es la versión que informa el runtime).
- **WebKitGTK**: **≥ 2.42**, la serie que salió con Safari 17.0 (septiembre de 2023). *La equivalencia Safari↔WebKitGTK sale de las fechas de publicación y no se verificó contra las notas de WebKit: confirmarla en webkitgtk.org (pendiente).* Medido: pasan 2.50.4 y 2.52.6; nada por debajo se probó.
- Fundamento: es la línea de Angular, no una cifra elegida a mano; Ubuntu 22.04 sin actualizaciones (2.36 ≈ Safari 16) queda **fuera**, y con actualizaciones al día (2.50.x) queda dentro, como dice NC-012.1.
- Cómo se comprueba: en el arranque, `webkit_get_major/minor_version()` (Linux) y la versión del runtime (Windows) contra esos mínimos, con mensaje claro si no se cumplen (SC-005). Se implementa en la fase 1.

## Decisión propuesta
Mantener Tauri 2 + Angular 22 + Material (la condición de revisión de ADR-0002 no se dispara con lo medido). Aceptar: CI de Linux sobre la distro soportada más vieja; `deb`/`rpm` principales y AppImage secundaria; mínimo WebKitGTK ≥ 2.42 y Chromium/WebView2 ≥ 119 con chequeo al arrancar. Cerrar S1 cuando vuelvan los resultados de Windows.

## Pendiente de persona
Windows 10 22H2, Windows 11 x64 y ARM64, Windows Server 2019 (`scripts/windows/build-windows.ps1`, `s1-startup.ps1`: arranque, versión de WebView2, render, instalación de WebView2 en Server/LTSC); Debian 12/13 y Fedora (`scripts/distro-matrix.sh`: el proxy de este entorno bloquea `deb.debian.org` y los espejos de Fedora, no se reintentó); Linux ARM64; equipos con NVIDIA/Wayland para el caso `WEBKIT_DISABLE_DMABUF_RENDERER=1`. Detalle en `spikes/012-shell/README.md`.
