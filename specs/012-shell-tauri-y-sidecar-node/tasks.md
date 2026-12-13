# Tareas: Shell Tauri 2 con sidecar Node

Formato: `[ID] [P?] [Historia] descripción`. Cada tarea trae sus tests y su documentación (Art. VIII, IX).

## Fase 0: Spikes (bloquean la reescritura de 001; resultados a `docs/PROGRESS.md`)
- [ ] S1 [US1] «Hola mundo»: Tauri 2 + Angular 22 + Material con un sidecar Node que emite latidos. Probar en Windows 10 22H2, Windows 11 x64/ARM64, Windows Server 2019, Ubuntu 22.04/24.04, Debian 12/13 y Fedora vigente. Medir arranque en frío; registrar versión de WebKitGTK y problemas de render; fijar el mínimo de WebKitGTK/WebView2 que cumple el conjunto de navegadores de Angular 22 (NC-012.8). Confirmar que el bundler produce los formatos de §3.4.
- [ ] S2 [P] [US3] Empaquetar Node 24.21.0 oficial + `better-sqlite3` en las 4 plataformas con `externalBin`; medir tamaño; confirmar `better-sqlite3` en Windows ARM64; reinstalación NSIS sobre una versión previa.
- [ ] S3 [P] [US1] Procesos huérfanos: matar el shell y comprobar que `core`, `engine` y un driver Go mueren (regla de cierre de `stdin`, *job object*, `PR_SET_PDEATHSIG`). Incluir nietos (driver lanzado por `engine`). 100 ciclos.
- [ ] S4 [P] [US2] Seguridad del WebView: capacidades vacías, CSP efectiva (sin `unsafe-inline`: verificar que Angular Material/CDK aplique el *nonce* de `CSP_NONCE`, NC-001.7), navegación y ventanas nuevas bloqueadas, instancia única, DevTools ausentes en *release*, comando no registrado rechazado, el WebView no puede emitir eventos hacia `core`; probar con WebDriver. Evaluar además el modelo de permisos de Node 24 (`--permission`) para `engine`.
- [ ] S5 [P] PDF en Rust (NC-012.3): elegir la crate, probar A4/paginación/tipografías con un reporte grande, como proceso hijo `--render-pdf` (FR-015); crear `src-tauri/CLAUDE.md` (guía para agentes, NC-011.6).
- [ ] S6 [P] Almacén de claves del SO (NC-012.2, incluido Linux sin Secret Service) y updater (NC-012.7): formatos Linux soportados, reemplazo de sidecars, bloqueo con Run activo.
- [ ] S7 Registrar ADR-0002 en `docs/DECISIONS.md`.

## Fase 1: Esqueleto (tras S1–S7)
- [ ] T001 [US1] Crear `src-tauri/` (shell mínimo documentado) y `angular.json` para el renderer; retirar `electron-vite`.
- [ ] T002 [US1] Entrypoints `src/main/` (core) y `src/engine-host/main.ts` (engine) como sidecars; latido cada 2 s.
- [ ] T003 [US1] Protocolo enmarcado con Zod + `protocolVersion` entre shell⇄core y core⇄engine (FR-005): desvío de `console`, regla ESLint, marca y tamaño máximo de trama, lectura continua de `stderr`; test que inyecta una escritura extra en `stdout`.
- [ ] T004 [US2] Comandos Tauri tipados por canal, generados con sus permisos desde `src/shared/contracts/ipc.ts` (NC-012.5) más los eventos core→UI (FR-013), con test de que no sobra ni falta ninguno.
- [ ] T005 [US1] Supervisión: reinicio de `core`, limpieza de huérfanos y registro de PID (FR-008).
- [ ] T006 [US2] Entorno mínimo por proceso hijo (lista blanca) y test de canarios en `argv`, entorno, `stderr`, logs.
- [ ] T007 `depcruise`: regla de matriz ajustada (`preload` fuera; `tauri-bridge.ts` única entrada a `@tauri-apps/api`).

## Fase 2: Empaquetado y CI (US3)
- [ ] T008 [P] Descarga con hash fijado del Node oficial y del binario Go; nombre por *target triple*.
- [ ] T009 [P] Matriz de CI en runners nativos (Windows x64/ARM64, Linux x64/ARM64); build de los instaladores.
- [ ] T010 Manifiesto de *hashes* generado en el build y verificación en shell, `core` y `engine` (FR-014); reinstalación y actualización que reemplazan sidecars.
- [ ] T011 Firma (Authenticode; GPG de repositorio; SHA-256 de AppImage; clave del updater con respaldo), SBOM y `cargo-deny`/`cargo audit` además de `npm audit`/`osv-scanner`.

## Fase 3: Adaptar el resto
- [ ] T012 Actualizar 001 (spec, plan, tasks, quickstart), 002 (PDF), 003 (vault) y 011 según `.specify/memory/supersede.md`.
- [ ] T013 Reescribir `CLAUDE.md` «Entorno» para Node normal y Tauri.
- [ ] T014 Validar `quickstart.md` y registrar la salida de `make verify` en `docs/PROGRESS.md`.

## Brechas N1/N2 (ANALISIS-DE-BRECHAS)

- [ ] T015 Adquisición de credenciales de publicación (brecha 1.3), con **una persona** como custodio (no un agente, NC-011.6) y fecha: certificado de firma de código de Windows (o servicio de firma en la nube), clave GPG del repositorio `deb`/`rpm`, clave del updater con copia de respaldo fuera de línea, y procedimiento escrito de rotación y de pérdida.
- [ ] T016 Probar el updater detrás de un proxy con inspección TLS y CA corporativa (FR-017), dentro de S6.

## Dependencias
S1–S7 → Fase 1 → Fase 2 → Fase 3. S2–S6 son paralelos entre sí. Si S1 muestra que una distribución no alcanza el mínimo de NC-012.8 aun actualizada, se retira de la lista en vez de cambiar de shell.
