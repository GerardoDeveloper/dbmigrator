# Investigación: Tauri 2 como shell de escritorio (2026-12-12)

**Método**: búsqueda web (documentación oficial de Tauri y Wails, issues, artículos). No se construyó ninguna aplicación de prueba. Lo no verificado está marcado y se cierra con los spikes de `tasks.md` (S1–S6).

## Hechos con evidencia

| Tema | Hallazgo | Fuente |
|---|---|---|
| Windows | WebView2 es el motor. Soportado desde Windows 7; preinstalado en Windows 11; en versiones anteriores, el instalador generado por Tauri se asegura de instalarlo | v2.tauri.app/reference/webview-versions |
| Linux | Motor: WebKitGTK (API **4.1**, desde Tauri 2.0 alpha 3, por `libsoup3`) | v2.tauri.app/blog/tauri-2-0-0-alpha-3 |
| Versiones de WebKit | **Corregido en revisión**: Ubuntu 22.04 salió con WebKitGTK 2.36, pero recibe versiones nuevas por actualizaciones de seguridad (2.48.x en 2025; launchpad.net/ubuntu/+source/webkit2gtk). La versión de lanzamiento no es la que corre. La propia documentación dice que es difícil recopilar información fiable por distro | v2.tauri.app/reference/webview-versions |
| Empaquetado Linux | `libwebkit2gtk-4.0` ya no está en Ubuntu 24.04 ni Debian 13; un binario enlazado a 4.0 no instala. Un usuario reportó no ver 4.1 en Ubuntu 20.04 | github.com/tauri-apps/tauri/issues/9662 |
| Gráficos Linux | Con NVIDIA hay ventanas en blanco, parpadeo o cierres; workaround documentado: `WEBKIT_DISABLE_DMABUF_RENDERER=1` (render más lento). WebKitGTK oculta el renderer de WebGL | v2.tauri.app/develop/debug/linux-graphics |
| Sidecars | `bundle.externalBin`; cada binario con sufijo de *target triple* (`…-x86_64-pc-windows-msvc.exe`, `…-aarch64-unknown-linux-gnu`); sin sufijo correcto, falla el build | v2.tauri.app/develop/sidecar |
| Node como sidecar | Tauri tiene guía oficial «Node.js as a sidecar» | v2.tauri.app/learn/sidecar-nodejs |
| Instalador NSIS | Issue abierto: el sidecar puede no reemplazarse en una reinstalación; hay `installerHooks` como workaround | github.com/tauri-apps/tauri/issues/15134 |
| Windows ARM64 | Según un proyecto de terceros, Tauri v2 no compila de forma cruzada a Windows ARM desde x86; usar host ARM nativo | packetthrower.github.io/Baudrun/REQUIREMENTS |
| Motor alternativo | Solo una integración experimental con Verso (Servo). No hay runtime Chromium estable en Tauri | v2.tauri.app/blog/tauri-verso-integration |

## Sin verificar (no usar como hecho)

1. Mínimo de WebKitGTK/WebView2 que cubre el conjunto de navegadores de Angular 22 (Angular define su soporte con la Baseline «widely available» de una fecha cercana a cada versión; angular.dev/reference/versions): **S1**.
2. Distribuciones Linux mínimas soportadas (NC-012.1).
3. Equivalentes de: `printToPDF`, `safeStorage`, instancia única, CSP por cabecera, bloqueo de navegación y de ventanas nuevas, DevTools en producción (comportamiento por defecto de release): **S4–S6**.
4. Tamaño y dificultad de empaquetar Node 24 + `better-sqlite3` en las 4 plataformas, : **S2**. (Verificado: Node 24 oficial pide glibc ≥ 2.28, kernel ≥ 4.18; Windows 10/Server 2016+ x64 *Tier 1* y Windows ARM64 *Tier 2*; `BUILDING.md` de la rama v24.x.)
5. Que un proceso hijo muera junto con el shell en Windows y Linux (evitar motores huérfanos): **S3**.
6. Auto-actualización: el spec original prevé `electron-updater` (§10.9); el equivalente de Tauri no se investigó (NC-012.7).

## Por qué el spec original eligió Electron y qué cambia

`research.md` de 001 (texto fuente) evaluó Tauri 2 y lo descartó con el argumento de que los drivers Rust para Oracle y SQL Server eran menos maduros. Ese argumento **deja de aplicar** con esta arquitectura: los drivers siguen en TypeScript (Node) o en sidecars Go (feature 011), y Rust solo hace de carcasa. El mismo documento nombraba el «híbrido con sidecar Go/Rust» como evolución futura; esta feature lo adelanta.

## Efecto lateral positivo (hipótesis a confirmar en S1)

El Node del sidecar ya no es el de Electron: lo lanzamos nosotros con las banderas que queramos (p. ej. el proveedor *legacy* de OpenSSL que `tedious` necesita para NTLM en OpenSSL 3). Eso resuelve el riesgo R-1 de la feature 011 (la pila TLS de `utilityProcess` era una incógnita) y simplifica las pruebas con `better-sqlite3`, que corren con un Node normal (desaparece `ELECTRON_RUN_AS_NODE`).
