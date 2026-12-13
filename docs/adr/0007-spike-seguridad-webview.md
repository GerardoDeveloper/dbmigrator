# ADR-0007: Spike S4 — Seguridad del WebView en Tauri 2 (capacidades, CSP, navegación, instancia única, DevTools) y `node --permission`

**Estado**: Propuesto, **parcial** (2026-12-13). Los 9 controles de FR-004 se probaron con WebDriver (`tauri-driver` 2.2.0 + `WebKitWebDriver` 2.52.6/2.50.4 bajo Xvfb) en Linux x64 y pasan; Windows (WebView2) queda **pendiente de persona**. · **Feature**: 012, tarea S4 · **Evidencia**: `spikes/012-shell/results/s4-*.{txt,json}`.

## Contexto
FR-004 reemplaza el hardening de Electron (§10.1) por controles de Tauri, cada uno con test E2E (SC-003). S4 debía comprobarlos en la app **release** construida, aclarar NC-001.7 (CSP sin `'unsafe-inline'` con Angular Material/CDK y `CSP_NONCE`) y evaluar `node --permission` para `engine`.

## Método
App release instalada desde el `.deb`; el arnés (`scripts/s4-webdriver.mjs`, cliente W3C sin dependencias) ejecuta sondas dentro del WebView y mira el estado del shell. Para la navegación, un servidor local cuenta las peticiones que logran salir. Cada control tiene un control negativo o una variante donde corresponde.

## Resultados (todos pasan en Linux/WebKitGTK; 10 sondas sobre 22.04 y 24.04)
| Control (FR-004) | Cómo se probó | Resultado |
|---|---|---|
| Sin Node en el WebView | `typeof require/process/Buffer/module`, `window.__TAURI__` | Todo `undefined` (`withGlobalTauri:false`); solo `__TAURI_INTERNALS__`, que usa el IPC |
| Capacidades vacías / comando no registrado | 14 comandos prohibidos (`plugin:fs\|read_text_file`, `shell\|execute`, `http\|fetch`, `opener`, `dialog`, `window\|create`, `webview\|create_webview_window`, `app\|version`, `path`, `event\|listen/emit/emit_to`, `window\|close`, `evil`) | **Los 14 rechazados** con `Command … not allowed by ACL` (texto simple, sin *stack trace*, también el no registrado). `ping` (con `allow-ping`) responde |
| El WebView no emite eventos hacia `core` | `plugin:event\|emit` y `emit_to` | Denegados con capacidad mínima **y** con la variante que agrega `core:event:allow-listen` (`results/s4-variants.txt`) |
| CSP efectiva sin `'unsafe-inline'` | Política leída del evento `securitypolicyviolation`; `eval`, `<script>` inline, `<style>` inline y `setAttribute('style')` | Política efectiva: `default-src 'self'; script-src 'self' 'sha256-…'; style-src 'self' 'nonce-…'; connect-src ipc: http://ipc.localhost; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`. `eval`, script inline, style inline y atributo `style` **bloqueados** |
| **Angular Material/CDK + `CSP_NONCE` (NC-001.7)** | Diálogo, menú, select, snackbar, tooltip, tabla, checkbox y barra de progreso abiertos por código | **0 violaciones**. Control negativo sin `CSP_NONCE`: **14** `style-src-elem` bloqueadas |
| Navegación y ventanas nuevas bloqueadas | `window.open`, `<a target=_blank>` (por código y con clic real de WebDriver), `<iframe>`, `<form>` POST, `location.href` hacia un servidor local | El origen no cambia, 1 sola ventana, **0 peticiones** llegaron al servidor; `on_navigation` y `on_new_window` registraron la denegación |
| Instancia única | Segunda instancia lanzada con la primera viva | La segunda **sale con código 0 en ~30 ms**, queda 1 proceso, la primera recibe el aviso (`tauri-plugin-single-instance` 2.5.5, bajo D-Bus de sesión) |
| DevTools ausentes en release | Sonda `inspector_enabled` (`enable-developer-extras` de WebKitGTK) y `cargo tree` | Release: **`false`**, 0 menciones de la feature `devtools`. Compilación debug (control): **`true`** |

## Hallazgos que cambian el plan
1. **El nonce de Tauri llega al `<style>`, no al `<script>`.** Tauri inyecta `nonce-…` en `style-src` para las etiquetas `<style>` del HTML y *hashes* `sha256` para scripts inline; los scripts externos pasan por `'self'`. Angular lo toma con `CSP_NONCE` si se lo lee de una etiqueta `<style>` del `index.html`. Receta que funciona: un `<style id="csp-nonce-carrier"></style>` vacío en `index.html` y `{ provide: CSP_NONCE, useValue: document.querySelector('style#csp-nonce-carrier')?.nonce }` en `main.ts` (el primer intento leía `script[nonce]` y fallaba con 20 violaciones). `ng build` con `optimization.styles.inlineCritical:false` en el spike (no se midió la variante con `true`). **NC-001.7 se puede cerrar: la CSP no necesita `'unsafe-inline'` en `style-src` ni en `script-src`.**
2. **Un atributo `style="…"` estático en una plantilla Angular queda bloqueado** (`style-src-attr`), mientras que `[style.x]` y `[ngStyle]` funcionan (se aplican por CSSOM). Regla propuesta: prohibir `style=""` estático en plantillas (lint) y usar clases o bindings.
3. **Tauri 2 sin capacidades deniega todo, también `listen`.** Para que la UI reciba los eventos de `core` hay dos caminos medidos: (a) `core:event:allow-listen`/`allow-unlisten`, que deja escuchar **cualquier** nombre de evento (no encontré alcance por nombre en esos permisos, así que «solo los eventos de la lista» de FR-013 no se puede imponer con permisos); (b) un **`Channel` por suscripción** (`subscribe_heartbeat`), que no necesita ningún permiso de `core` y entrega solo lo que el shell envía. **Propuesta: usar `Channel`** (capacidad con cero permisos de `core`, solo los `allow-<comando>` propios) y reformular FR-013 en ese sentido.
4. **Los permisos de comandos propios se generan en `build.rs`** (`AppManifest::commands`) y se concede cada uno en `capabilities/*.json` (`allow-<comando>`); es la lista cerrada de NC-012.5. La documentación de Tauri dice que sin ese manifiesto los comandos de la app quedan abiertos a todas las ventanas: **no se midió esa variante**, solo se compiló siempre con manifiesto.
5. **`window.open` sin gesto lo bloquea WebKit** (devuelve `null`); con un clic real el bloqueo es el de `on_new_window` del shell. Hacen falta ambos casos en el test E2E.
6. **Una sonda del arnés se colgó** porque `fetch(location.href)` está bloqueado por `connect-src` (la CSP funcionaba) y el script asíncrono nunca llamó a `done`: las sondas de WebDriver deben tener *timeout* y no depender de `fetch` al propio origen.

## `node --permission` (Node 24.21.0) para `engine`
Sonda `scripts/node-permission/engine-probe.js` en cinco configuraciones (`results/s4-node-permission.txt`):
- **Lo que frena**: lectura/escritura de archivos con `fs` fuera de las listas (`ERR_ACCESS_DENIED`), `worker_threads` y `child_process` sin bandera, y la carga de addons nativos sin `--allow-addons` (`ERR_DLOPEN_DISABLED`). Un hijo **Node** lanzado con `--allow-child-process` hereda las restricciones.
- **Lo que no frena**: la **red** (conexión a loopback permitida), el **entorno**, y todo lo que haga un **proceso que no es Node** (los drivers Go/Java que `engine` lanza, que exigen `--allow-child-process`). Con `--allow-addons` (necesario para `better-sqlite3` en `core` y en el plugin SQLite) **el código nativo se salta el modelo**: `better-sqlite3` creó `/var/tmp/native-escape-probe.db` fuera de las listas con `ATTACH DATABASE`, en las configuraciones C, D y E.
- Cada bandera `--allow-*` emite un `SecurityWarning` por `stderr`.
**Conclusión**: no sirve como frontera de seguridad para `engine` (necesita justo lo que lo anula: addons y procesos hijos). **Decisión propuesta: no adoptarlo como control de FR-004**; opcionalmente, como defensa en profundidad barata para código TS puro, con la lista de lectura acotada al directorio de la app y al de datos, y registrando que no protege contra código nativo ni procesos hijos. La confidencialidad de los secretos sigue dependiendo de FR-006 y del diseño (nunca viajan por `argv`/entorno).

## Decisión propuesta
1. Capacidad `main` con **solo** los `allow-<comando>` propios; sin plugins de `fs`, `shell`, `http`, `opener`, `dialog`. 2. `Channel` para `core → UI` (FR-013). 3. CSP de arriba, con el portador de nonce y `CSP_NONCE`; lint contra `style=""` estático. 4. `on_navigation` solo para el origen propio y `on_new_window` en `Deny`. 5. `tauri-plugin-single-instance`. 6. Release sin la feature `devtools`, con la sonda como test. 7. `node --permission` no se adopta como control.

## Pendiente de persona
- **Windows 10 22H2, 11 x64/ARM64, Server 2019 (WebView2)**: `scripts/windows/s4-run.ps1` (necesita `tauri-driver` y `msedgedriver` de la misma versión mayor que WebView2). El código de la sonda `AreDevToolsEnabled` compila para ambos targets MSVC pero **no se ejecutó**. En WebView2 el origen es `http://tauri.localhost` (ya contemplado) y el comportamiento de `on_new_window` puede diferir: verificarlo.
- **Instancia única sin D-Bus** (servidores sin sesión): no probado.
- Variante con `inlineCritical:true` y prueba de que, sin `AppManifest`, los comandos propios quedan abiertos (para confirmar la documentación).
