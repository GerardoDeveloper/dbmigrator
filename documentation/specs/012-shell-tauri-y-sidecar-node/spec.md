# Especificación de Feature: Shell Tauri 2 con sidecar Node (reemplazo de Electron)

**Rama de feature**: `012-shell-tauri-y-sidecar-node`
**Creada**: 2026-12-12
**Estado**: Borrador — **añadida tras la conversión; reemplaza partes de §2, §4, §10, §12 y §15 del spec original** (ver `.specify/memory/supersede.md`; decisión del usuario: «opción 1»)
**Entrada**: el usuario descartó Electron; se eligió **Tauri 2** (shell en Rust) conservando la lógica TypeScript en un **sidecar Node**; los drivers de motores legacy van en sidecars Go (feature 011) y Java (feature 014).

> Evidencia y límites: `research.md`. Arquitectura: `plan.md`. Decisión: `adr-0002-shell-tauri.md`.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — La aplicación abre y todo está vivo (P1)
Como desarrollador quiero `npm run dev` y una ventana Tauri con el Angular cargado, el sidecar `core` vivo y el `engine` emitiendo latidos cada 2 s.

**Prueba independiente**: en Windows 10 1809+/11 y Server 2016+ (x64), Windows 10+/11 ARM64 y Ubuntu 22.04/24.04, Debian 12/13 y Fedora vigente, la ventana abre y el latido llega a la UI.

**Escenarios**:
1. **Dado** el repositorio recién creado, **cuando** corro `npm run dev`, **entonces** se abre la ventana y `engine` emite latidos cada 2 s.
2. **Dado** que `core` muere, **cuando** el shell lo detecta, **entonces** lo reinicia y la UI muestra el estado; un Run en curso se clasifica según §15.4 (sin reintento ambiguo).
3. **Dado** que el shell se cierra (o se mata), **cuando** pasan ≤ 5 s, **entonces** no queda ningún proceso `core`, `engine` ni driver vivo (test en Windows y Linux).

### Historia 2 — El WebView no puede tocar secretos ni el sistema (P1)
Como responsable de seguridad quiero que la UI solo hable por un canal mínimo y validado.

**Prueba independiente**: tests E2E sobre la app construida: sin acceso a Node, sin comandos fuera de la lista permitida, CSP efectiva, navegación bloqueada.

**Escenarios**:
1. **Dado** un comando IPC no registrado o un payload inválido, **cuando** la UI lo invoca, **entonces** se rechaza con `{ ok:false, error }` sin *stack trace*.
2. **Dado** el WebView, **cuando** intenta navegar a otro origen o abrir una ventana, **entonces** se bloquea.
3. **Dado** una credencial, **cuando** se recorre `argv`, entorno, `stderr`, logs y trazas de todos los procesos, **entonces** no aparece (test de canarios).

### Historia 3 — Empaquetado reproducible en 4 plataformas (P1)
Como responsable de release quiero instaladores para Windows x64/ARM64 y Linux x64/ARM64 con Node y drivers incluidos.

**Escenarios**:
1. **Dado** una versión nueva, **cuando** se reinstala sobre otra, **entonces** el sidecar se reemplaza (issue conocido del instalador NSIS).
2. **Dado** el artefacto, **cuando** corre en una máquina limpia sin Node, Go ni Java, **entonces** funciona.

## Requisitos *(obligatorio)*

- **FR-001**: La aplicación DEBE tener tres capas de proceso: **shell** (Rust/Tauri: ventana, WebView, relay IPC, supervisión del `core`), **core** (Node/TS: lo que era `main`; lanza y supervisa a `engine`) y **engine** (Node/TS: lo que era el motor, con `worker_threads`), más los sidecars de drivers que lanza y supervisa `engine` (contrato de la 011): `dbm-driver-go` (feature 011) y `dbm-driver-jvm` (Java, feature 014); ambos son opcionales según los motores que use el Run. El shell además registra el atajo global de la parada de emergencia (plugin global-shortcut solo del lado Rust, sin permiso para el WebView) y emite un evento que trae la ventana al frente y abre la confirmación (009 T011; H-28), custodia la clave del vault (FR-007), lanza el maquetador de PDF (FR-015) y aplica las actualizaciones (FR-016).
- **FR-002**: El shell NO DEBE contener lógica de negocio (única excepción: maquetación del PDF, NC-012.3), ni abrir conexiones a bases, ni ver credenciales en claro (salvo FR-007 y el tránsito opaco de NC-012.9), ni escribir en `trace.db`. Es un relay + supervisor, con una lista fija de comandos.
- **FR-003**: Toda la lógica TypeScript del spec (dominio, aplicación, plugins, `engine-host`, App DB, TraceStore, vault, informes) se conserva con su matriz de imports de §4.2, sujeta a `plan.md` (ajustes: sin `preload`; `renderer` accede al shell solo mediante un único adaptador).
- **FR-004**: El hardening de §10.1 se reemplaza por esta tabla; cada fila tiene un test E2E:

| Control de Electron (§10.1) | Equivalente en Tauri | Estado |
|---|---|---|
| `nodeIntegration:false`, `contextIsolation`, `sandbox` | El WebView no tiene Node por construcción; solo existe la API que el shell expone | A verificar con test (S4) |
| Preload mínimo, nunca `ipcRenderer` crudo | Lista cerrada de comandos de Tauri con capacidades/permisos; ningún plugin de sistema de archivos, shell ni HTTP habilitado para el WebView | A verificar (S4) |
| Validar `event.senderFrame.url` y Zod por handler | Un comando tipado por canal: el shell valida el esquema (tipos generados) y `core` vuelve a validar con Zod, incluidas las reglas que no pasan a JSON Schema | Decidido (NC-012.5); test en S4 |
| CSP estricta | CSP de Tauri en `tauri.conf.json` (misma política de §10.1; NC-001.7, resuelta: *nonce* de Angular, y `'unsafe-inline'` solo para estilos y solo si S4 lo exige) | A verificar (S4) |
| Bloqueo de navegación y ventanas nuevas; permisos denegados | Manejadores de navegación del shell + lista de capacidades vacía por defecto | A verificar (S4) |
| Protocolo `app://`/`file://` | Protocolo propio de la aplicación que sirve el *build*; nunca servidor remoto | A verificar (S1) |
| *Fuses* | **No aplica**. Se reemplaza por FR-014 (manifiesto de *hashes* de todo lo que se ejecuta o carga) y entorno mínimo sin `NODE_OPTIONS` (FR-006) | Decidido (NC-012.4) |
| Instancia única | Plugin/mecanismo de instancia única del shell | A verificar (S4) |
| DevTools deshabilitadas en producción | Compilación *release* sin DevTools; test que lo comprueba | A verificar (S4) |
| Aceleradoras del navegador y recarga (`Alt+←`, `F5`, `Ctrl+R`) | El shell desactiva las aceleradoras del navegador (WebView2 `AreBrowserAcceleratorKeysEnabled=false`) y la recarga; cada atajo capturado por la UI hace `preventDefault` (010 FR-012) | A verificar (S4) (tercera auditoría, H-27) |

- **FR-005**: El transporte `core ⇄ engine` y `shell ⇄ core` usa mensajes enmarcados con prefijo de longitud, validados por Zod y versionados (`protocolVersion`), sobre las tuberías estándar del hijo (NC-012.6). Nada de puertos TCP ni *sockets*. Reglas: (a) `stdin`/`stdout` del hijo son **solo** del protocolo: al arrancar, `core` y `engine` desvían `console.*` y `process.stdout.write` a `stderr`, y ESLint prohíbe `console` en `src/`; (b) cada trama lleva marca fija y tamaño máximo; una trama inválida es error fatal del canal (no se intenta resincronizar) y el proceso se reinicia según §15.4; (c) el padre lee `stderr` continuamente (si no, el hijo se bloquea al llenarse el búfer) y lo pasa al log con redacción.
- **FR-006**: Las credenciales siguen viajando solo en `StartRun`/`ResumeRun`; nunca por `argv`, variables de entorno, archivos ni logs. Cada proceso hijo recibe un entorno **mínimo** explícito (lista blanca), no el del shell.
- **FR-007**: El shell (código Rust con `zeroize` sobre la clave en memoria) custodia la clave maestra del vault en el almacén de claves del SO (NC-012.2, aprobado), con contraseña maestra de respaldo;  la entrega al `core` ocurre **una sola vez por proceso `core`** por la tubería shell⇄core, nunca por el WebView; tras un reinicio de `core`, el shell la vuelve a leer del almacén del SO (o vuelve a pedir la contraseña maestra) y la entrega una vez al `core` nuevo (ajustado 2026-12-21, tercera auditoría, H-07). Es el **único secreto que el shell custodia** y sus límites están en NC-012.9. «Almacén no disponible» = sin Secret Service en D-Bus, colección bloqueada que el usuario no desbloquea o acceso denegado; en esos casos se pide la contraseña maestra. El shell no deriva la clave desde la contraseña: pasa los bytes tipeados y deriva `core` (NC-003.6) (ajustado 2026-12-28, Analyze, AN-21).
- **FR-008**: Los procesos hijos DEBEN morir con el shell. Mecanismo común a todos los hijos (`core`, `engine`, drivers, maquetador PDF): **cuando se cierra su `stdin`, el proceso termina** en ≤ 2 s. Refuerzos: Windows, *job object* con `KILL_ON_JOB_CLOSE` (alcanza a los nietos si nadie pide *breakaway*); Linux, `PR_SET_PDEATHSIG` solo en `core` (Node no puede fijarlo para sus hijos, por eso la regla de `stdin`). El shell reintenta la limpieza al arrancar si encuentra restos (PID + hora de inicio registrados, para no matar un PID reutilizado). Además, `engine` tiene un watchdog de `process.ppid` en un `worker_thread` y el shell lanza `core` desde su hilo principal, porque un Node con el bucle de eventos bloqueado no lee el EOF y `PR_SET_PDEATHSIG` se ata al hilo que hizo el `fork` (L-004, ADR-0008) (ajustado 2026-12-28, Analyze, AN-39).
- **FR-009**: El renderer Angular se compila con su builder (`@angular/build`); `electron-vite` desaparece (resuelve NC-001.3). `@tauri-apps/api` solo se importa en un único módulo adaptador (`src/frontend/app/tauri-bridge.ts`), verificado por `depcruise`.
- **FR-010**: Los binarios sidecar (Node, `dbm-driver-go` y el runtime Java `jlink` con `dbm-driver-jvm`) se descargan o compilan en CI con *hash* fijado, se nombran por *target triple* y se verifican antes de empaquetar.
- **FR-011**: El Node del sidecar es el binario oficial **24.21.0**, sin Electron; los tests nativos (`better-sqlite3`) corren con el mismo Node.
- **FR-012**: La documentación obligatoria de funciones (Art. IX) aplica también al código Rust del shell.
- **FR-013**: Los eventos de `core` hacia la UI (p. ej. los *snapshots* de progreso de [`contracts/ipc-y-protocolo-engine.md` de 001](../001-fundacion-plataforma/contracts/ipc-y-protocolo-engine.md)) viajan como eventos de Tauri emitidos por el shell, tipados y generados desde `src/backend/shared/contracts/` igual que los comandos; el WebView solo puede escuchar los eventos de la lista, nunca emitir hacia `core`.
- **FR-014** (integridad, NC-012.4): el shell lleva embebido un manifiesto con el *hash* de **todo** lo que se ejecuta o carga: binario Node, `core.js`, `engine.js` y sus *chunks*, `better_sqlite3.node`, binarios Go, el runtime Java (`jlink`) con `dbm-driver-jvm` y sus drivers incluidos, y el maquetador PDF. Los *jars* que aporta el usuario no están en el manifiesto: se verifican por el *hash* que confirmó (014 FR-004). El shell verifica lo que lanza; pasa el manifiesto a `core` por la tubería y `core`/`engine` verifican lo que lanzan o cargan ellos. Modelo de amenaza: detecta archivos corruptos, actualizaciones a medias y manipulación por un usuario sin privilegios; **no** protege contra un administrador local (fuera de alcance, igual que con Electron). Firma por plataforma: Authenticode (shell, Node, Go y el runtime Java con `dbm-driver-jvm` en Windows); en Linux, paquetes `deb`/`rpm` firmados por el repositorio (GPG) y suma SHA-256 publicada para la AppImage.
- **FR-015** (PDF, NC-012.3): el maquetador PDF es un *crate* Rust propio, ejecutado como **proceso hijo** del mismo binario del shell (modo `--render-pdf`), con tiempo y memoria limitados: un fallo del maquetador no puede tumbar el shell (y con él un Run en curso). Recibe de `core` el modelo del reporte ya **redactado** (sin secretos), en el mismo esquema JSON versionado que usa el renderizador HTML de 002; tests *golden* comparan que PDF y HTML contengan las mismas secciones y cifras.
- **FR-016** (actualización, NC-012.7): updater de Tauri con firma propia (clave custodiada fuera del repositorio, con copia de respaldo; perderla impide publicar actualizaciones). Nunca se instala con un Run activo: se descarga en segundo plano y se instala tras confirmación con todo detenido. La actualización reemplaza shell y sidecars juntos; si un sidecar queda viejo, FR-014 lo detecta y se muestra un error claro (cubre el issue NSIS #15134).
- **FR-017** *(añadido: ANALISIS-DE-BRECHAS 2.4)*: El updater DEBE usar el proxy del sistema (incluido PAC si el SO lo expone) y el almacén de certificados del SO, para funcionar detrás de proxies corporativos con inspección TLS, sin desactivar la verificación de su firma propia.
- **FR-018** *(añadido: pedido de Gerardo, 2026-12-20; 015 FR-043, ADR-0026)*: El ciclo de vida de los procesos y la entrega de la clave maestra DEBEN tener un **modelo `tla-ts`** en `src/backend/tla-tsTest/` (`process-lifecycle.tla.ts`) que recorra la muerte del shell en cualquier punto, el cierre de `stdin` de cada hijo, el reinicio de `core` y la limpieza de restos al arrancar, y que verifique: (a) la **muerte del shell en cualquier punto implica que, eventualmente, no queda ningún hijo vivo** (`core`, `engine`, drivers, maquetador PDF; FR-008, SC-002; vivacidad); (b) la **clave maestra se entrega a `core` una sola vez por proceso `core` (tras un reinicio, el shell la vuelve a leer del almacén del SO o a pedir y la entrega una vez al `core` nuevo) y el búfer del shell queda en cero** tras cada entrega (FR-007, NC-012.9 puntos 1 y 3; H-07); (c) la limpieza al arrancar no mata un PID reutilizado (FR-008, registro de PID más hora de inicio). Se usa porque la muerte del shell se intercala con la de cada hijo y ningún caso de ejemplo cubre todos los órdenes. Los resultados los evalúan los agentes según 015 FR-043. El modelo verifica el **diseño**; que Node y el SO lo cumplan lo prueban T005, T017 y SC-002.

## Criterios de éxito

- **SC-001**: Arranque en frío ≤ 3 s en el hardware de referencia de CI (medir en S1; el valor es una meta, no una promesa).
- **SC-002**: 0 procesos huérfanos tras 100 ciclos de matar el shell en cada plataforma.
- **SC-003**: Los 10 controles de FR-004 con test E2E verde en Windows y Linux.
- **SC-004**: La aplicación funciona en las distribuciones mínimas acordadas (NC-012.1), con sus actualizaciones de seguridad al día, sin instalar nada a mano salvo lo declarado en el paquete.
- **SC-005**: Al arrancar, si la versión de WebKitGTK o WebView2 es menor que el mínimo de NC-012.8, la app lo dice con un mensaje claro (cómo actualizar) en vez de fallar a medias.

## Casos límite

- WebKitGTK con NVIDIA: la app detecta pantalla en blanco y reintenta con `WEBKIT_DISABLE_DMABUF_RENDERER=1`, avisando al usuario.
- WebView2 ausente (Windows Server, LTSC): el instalador lo instala o muestra instrucciones claras.
- Antivirus que bloquea el sidecar: diagnóstico que lo nombra.
- El shell se actualiza pero el sidecar queda viejo: `protocolVersion` incompatible → arranque rechazado con mensaje.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-012.1 — Linux soportado: Ubuntu 22.04 y 24.04, Debian 12 y 13 y Fedora vigente (todas con WebKitGTK 4.1). Se descartan Ubuntu 20.04 y el piso «glibc ≥ 2.28». Verificado: Node 24 oficial exige glibc ≥ 2.28 y kernel ≥ 4.18; las cinco distribuciones lo cumplen (las líneas de Node posteriores piden glibc ≥ 2.34, que Ubuntu 22.04 y Debian 12 también cumplen).]
- [RESUELTO 2026-12-12: NC-012.2 — La clave maestra se guarda en el almacén de claves del SO (Credential Manager en Windows, Secret Service en Linux) desde el shell Rust; si no hay almacén disponible o es débil, se exige contraseña maestra. Afecta a la feature 003 (FR-007 de esta feature queda aprobado).]
- [RESUELTO 2026-12-12: NC-012.3 — El PDF de los reportes se genera en Rust. Consecuencia: el shell deja de ser «sin código de negocio» en este punto. Se limita a un módulo de maquetación que recibe de `core` el modelo del reporte ya construido (sin consultar datos ni reglas) y se expone como un comando tipado. Se ejecuta como proceso hijo del binario del shell (FR-015), no como sidecar nuevo. Lo mantienen agentes de IA según NC-011.6; el spike S5 elige la crate.]
- [RESUELTO 2026-12-12: NC-012.4 — Integridad de sidecars: manifiesto de hashes embebido en el shell que cubre binarios, *bundles* JS y módulos nativos, más firma por plataforma (detalle y modelo de amenaza en FR-014).]
- [RESUELTO 2026-12-12: NC-012.5 — Un comando Tauri tipado por canal, sin comando genérico. Para que no se desincronice, los comandos y sus permisos se generan desde `src/backend/shared/contracts/ipc.ts` (tarea T004). Restricción: los esquemas de IPC solo usan construcciones de Zod exportables a JSON Schema (`z.toJSONSchema`); `refine`/`transform` se validan solo en `core`.]
- [RESUELTO 2026-12-12: NC-012.6 — Tuberías estándar con mensajes enmarcados (reglas en FR-005) y `engine` como segundo proceso Node lanzado por `core` (respeta §4.6). Sin socket local.]
- [RESUELTO 2026-12-12: NC-012.7 — La auto-actualización sigue siendo requisito: updater de Tauri con verificación de firma (FR-016); S6 confirma qué formatos Linux actualiza el updater y cuáles se actualizan por repositorio (`deb`/`rpm`).]
- [RESUELTO 2026-12-12, CORREGIDO en revisión: NC-012.8 — La decisión «Safari 16 (WebKitGTK 2.36)» partía de un dato viejo: Ubuntu 22.04 recibe WebKitGTK nuevo por actualizaciones de seguridad (2.48.x en 2025) y Angular 22 no soporta Safari 16 (define su soporte con la Baseline «widely available» de una fecha cercana a su lanzamiento). Nueva línea base: **el conjunto de navegadores de Angular 22**; mínimo de WebKitGTK y WebView2 equivalente, a fijar en S1 y comprobado al arrancar (SC-005). Las distribuciones de NC-012.1 se mantienen, con actualizaciones de seguridad al día.]
- [RESUELTO 2026-12-19: NC-012.9 — *(Gerardo; se mantiene ADR-0010. Aclara la tensión entre la regla «los secretos nunca pasan por el shell Rust» de `CLAUDE.md` y NC-012.2/FR-007.)* **El único secreto que el shell toca es la clave maestra del vault** (la clave que cifra las claves). (1) El shell la lee y la escribe en el almacén del SO y se la pasa a `core` **una sola vez por proceso `core`** por la tubería enmarcada (tras un reinicio de `core`, la vuelve a leer del almacén del SO o vuelve a pedir la contraseña maestra, y la entrega una vez al `core` nuevo; ajustado 2026-12-21, tercera auditoría, H-07); no la guarda en ningún otro lado, nunca la registra y pone en cero (`zeroize`) el búfer al terminar. (2) Las **credenciales de conexión** no pasan por el shell, salvo como **bytes opacos** cuando el usuario las escribe: el secreto tipeado va UI → shell → `core` una sola vez por IPC, sin persistirse ni registrarse en el WebView ni en el shell. Lo mismo vale para la contraseña maestra de respaldo (ADR-0010). (3) **Ningún secreto vuelve jamás hacia el WebView**: ni la clave maestra, ni credenciales, ni lo derivado de ellas; la UI solo recibe estados («guardada», «falta», «error»). (4) Tests: canarios en `argv`, entorno, `stderr`, logs, memoria volcada y respuestas hacia el WebView (T017).]
- [RESUELTO 2026-12-20 (opción más segura y simple elegida por el agente; ratificada por Gerardo el 2026-12-26): NC-012.10 — **Equidad en el modelo `tla-ts` del ciclo de vida** (FR-018). La vivacidad «sin hijos vivos» exige suponer que el SO **entrega** el cierre de `stdin` y que el watchdog de `process.ppid` (L-004) **corre** cuando el shell muere. El modelo lo marca `@fair` **solo** para esas dos acciones, porque lo garantizan el SO y el `worker_thread` del watchdog (ADR-0008); a un hijo con el bucle de eventos bloqueado se lo modela **sin** esa equidad y el refuerzo, en Windows, es el *job object*; en Linux, para `engine` el respaldo es el watchdog en `worker_thread` (L-004) y para los drivers Go/Java la lectura de `stdin` en un hilo dedicado; `PR_SET_PDEATHSIG` solo en `core` (FR-008) (ajustado 2026-12-21, tercera auditoría, H-31). Si el modelo muestra que, sin ese refuerzo, un hijo puede sobrevivir, es un defecto del diseño (se corrige el diseño), no un motivo para agregar equidad. Mandan FR-008 y ADR-0008 si divergen del modelo.]
