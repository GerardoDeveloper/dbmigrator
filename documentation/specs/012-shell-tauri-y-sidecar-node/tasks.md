# Tareas: Shell Tauri 2 con sidecar Node

Formato: `[ID] [P?] [Historia] descripción`. Cada tarea trae sus tests y su documentación (Art. VIII, IX). Orden dentro de la Etapa 1 del ROADMAP: 012 Fase 1 → 001 Fases 1–2 (T001–T015) → 015 completa → 012 Fases 2–3.

## Fase 0: Spikes (bloquean la reescritura de 001; resultados a `documentation/PROGRESS.md`) — Etapa 0
- [ ] S1 [US1] *(parcial: Linux x64 medido, ADR-0005; faltan Windows, ARM64, Debian y Fedora — ver PROGRESS 2026-12-13)* «Hola mundo»: Tauri 2 + Angular 22 + Material con un sidecar Node que emite latidos. Probar en Windows 10 22H2, Windows 11 x64/ARM64, Windows Server 2019, Ubuntu 22.04/24.04, Debian 12/13 y Fedora vigente. Medir arranque en frío; registrar versión de WebKitGTK y problemas de render; fijar el mínimo de WebKitGTK/WebView2 que cumple el conjunto de navegadores de Angular 22 (NC-012.8). Confirmar que el bundler produce los formatos de §3.4.
- [ ] S2 [P] [US3] *(parcial: Linux x64 medido, ADR-0006; faltan Windows x64/ARM64, Linux ARM64 y la reinstalación NSIS — ver PROGRESS 2026-12-13)* Empaquetar Node 24.21.0 oficial + `better-sqlite3` en las 4 plataformas con `externalBin`; medir tamaño; confirmar `better-sqlite3` en Windows ARM64; reinstalación NSIS sobre una versión previa.
- [ ] S3 [P] [US1] *(parcial: 100 ciclos en Linux x64, ADR-0008; falta Windows x64/ARM64 — ver PROGRESS 2026-12-13)* Procesos huérfanos: matar el shell y comprobar que `core`, `engine` y un driver Go mueren (regla de cierre de `stdin`, *job object*, `PR_SET_PDEATHSIG`). Incluir nietos (driver lanzado por `engine`). 100 ciclos. La misma prueba se repite con el sidecar Java en la Etapa 8 (se agrega a 014 T016).
- [ ] S4 [P] [US2] *(parcial: los 9 controles pasan en Linux x64, ADR-0007; falta WebView2 en Windows — ver PROGRESS 2026-12-13)* Seguridad del WebView: capacidades vacías, CSP efectiva (sin `unsafe-inline`: verificar que Angular Material/CDK aplique el *nonce* de `CSP_NONCE`, NC-001.7), navegación y ventanas nuevas bloqueadas, instancia única, DevTools ausentes en *release*, comando no registrado rechazado, el WebView no puede emitir eventos hacia `core`; probar con WebDriver. Evaluar además el modelo de permisos de Node 24 (`--permission`) para `engine`.
- [ ] S5 [P] *(parcial: crate `krilla` medida en Linux x64, ADR-0009; falta repetir en Windows y mover `CLAUDE.md` a `src/backend/shell/` en la Etapa 1 — ver PROGRESS 2026-12-13)* PDF en Rust (NC-012.3): elegir la crate, probar A4/paginación/tipografías con un reporte grande, como proceso hijo `--render-pdf` (FR-015); crear `src/backend/shell/CLAUDE.md` (guía para agentes, NC-011.6).
- [ ] S6 [P] *(parcial: ADR-0010 «Propuesto» y parcial; el resto es de una persona, incluida T016 con proxy de inspección TLS — ver PROGRESS 2026-12-13)* Almacén de claves del SO (NC-012.2, incluido Linux sin Secret Service) y updater (NC-012.7): formatos Linux soportados, reemplazo de sidecars, bloqueo con Run activo.
- [x] S7 Registrar ADR-0002 en `documentation/DECISIONS.md`.

**Salida**: un ADR por spike en `documentation/DECISIONS.md` con la salida real en `documentation/PROGRESS.md`; SC-001 medido en S1, SC-002 en S3 y SC-005 y NC-012.8 fijados con el mínimo de WebKitGTK/WebView2; ADR-0002 registrado (S7).

## Fase 1: Esqueleto (tras S1–S7) — Etapa 1
- [ ] T001 [US1] Crear `src/backend/shell/` (shell mínimo documentado) y `angular.json` para el renderer; retirar `electron-vite`.
- [ ] T002 [US1] Entrypoints `src/backend/main/` (core) y `src/backend/engine-host/main.ts` (engine) como sidecars; latido cada 2 s.
- [ ] T003 [US1] Protocolo enmarcado con Zod + `protocolVersion` entre shell⇄core y core⇄engine (FR-005): desvío de `console`, regla ESLint, marca y tamaño máximo de trama, lectura continua de `stderr`; test que inyecta una escritura extra en `stdout`.
- [ ] T004 [US2] Comandos Tauri tipados por canal, generados con sus permisos desde `src/backend/shared/contracts/ipc.ts` (NC-012.5) más los eventos core→UI (FR-013), con test de que no sobra ni falta ninguno.
- [ ] T005 [US1] Supervisión: reinicio de `core`, limpieza de huérfanos y registro de PID (FR-008).
- [ ] T006 [US2] Entorno mínimo por proceso hijo (lista blanca) y test de canarios en `argv`, entorno, `stderr`, logs.
- [ ] T007 `depcruise`: regla de matriz ajustada (`preload` fuera; `tauri-bridge.ts` única entrada a `@tauri-apps/api`).

**Salida**: Historias 1 y 2 demostradas: la ventana abre y `engine` emite latidos cada 2 s; FR-004 con un test E2E por fila (SC-003); FR-005 con el test de `stdout` contaminado; FR-006 con el test de canarios.

## Fase 2: Empaquetado y CI (US3) — Etapa 1
- [ ] T008 [P] Descarga con hash fijado del Node oficial, del binario Go y del runtime Java `jlink` con `dbm-driver-jvm` (feature 014; hasta que exista, el paso queda declarado y se activa con 014 T015); nombre por *target triple*.
- [ ] T009 [P] Matriz de CI en runners nativos (Windows x64/ARM64, Linux x64/ARM64); build de los instaladores.
- [ ] T010 Manifiesto de *hashes* generado en el build y verificación en shell, `core` y `engine` (FR-014); reinstalación y actualización que reemplazan sidecars.
- [ ] T011 Firma (Authenticode, que incluye el runtime Java y `dbm-driver-jvm`; GPG de repositorio; SHA-256 de AppImage; clave del updater con respaldo), SBOM y `cargo-deny`/`cargo audit` además de `npm audit`/`osv-scanner`.
  - *Nota (2026-12-13, decisión del usuario)*: la firma Authenticode se activa antes del primer release público, no en la Etapa 1. Hasta entonces el pipeline produce builds sin firmar. La salida de la Etapa 1 se verifica con una firma de prueba o con la ruta de firma omitida, documentada en `documentation/ci-cd.md` («Firma de los builds»). No se usa ninguna clave de firma real en esta tarea. Las claves GPG y del updater siguen siendo de una persona (NC-011.6).

**Salida**: Historia 3 demostrada (instalador que funciona en una máquina limpia sin Node, Go ni Java); FR-010 y FR-014 con su verificación; SC-004 y SC-005 comprobados en las plataformas de la matriz.

## Fase 3: Adaptar el resto — Etapa 1
- [ ] T012 Actualizar 001 (spec, plan, tasks, quickstart), 002 (PDF), 003 (vault) y 011 según `.specify/memory/supersede.md`. **Estado**: 001 (spec, plan, tasks), 003 (spec) y 011 ya reflejan Tauri. **Resta**: revisar el `quickstart.md` de 001 y los textos de 002 (PDF en Rust, NC-012.3). **Criterio de salida**: `grep -rilE "electron|preload|safeStorage|printToPDF" documentation/specs/00[1-3]-*/{spec,plan,tasks,quickstart}.md` solo devuelve menciones marcadas «reemplazado» o «feature 012», y cada reemplazo figura en `.specify/memory/supersede.md`.
- [ ] T013 Reescribir `CLAUDE.md` «Entorno» para Node normal y Tauri.
- [ ] T014 Validar `quickstart.md` y registrar la salida de `make verify` en `documentation/PROGRESS.md`.

**Salida**: el criterio de T012 se cumple y `make verify` está en verde con su salida real en `documentation/PROGRESS.md`; criterios de salida de la Etapa 1 del ROADMAP cumplidos para esta feature.

## Brechas N1/N2 (ANALISIS-DE-BRECHAS) — Etapa 0
- [ ] T015 Adquisición de credenciales de publicación (brecha 1.3), con **una persona** como custodio (no un agente, NC-011.6) y fecha: certificado de firma de código de Windows (o servicio de firma en la nube), clave GPG del repositorio `deb`/`rpm`, clave del updater con copia de respaldo fuera de línea, y procedimiento escrito de rotación y de pérdida.
- [ ] T016 Probar el updater detrás de un proxy con inspección TLS y CA corporativa (FR-017), dentro de S6.

- [ ] T017 **Etapa 2** (con 003 T011, el canal de la clave; H-30) Límites de secretos del shell (NC-012.9): test de canarios que escribe un secreto de prueba en el campo de la UI y comprueba que (a) llega a `core` una sola vez, (b) no aparece en `argv`, entorno, `stderr`, logs ni trazas del shell, (c) ninguna respuesta ni evento hacia el WebView lo contiene, y (d) el búfer de la clave maestra queda en cero tras entregarla (`zeroize`, test en Rust). Mismo caso con la contraseña maestra de respaldo.

**Salida**: la persona responsable confirma por escrito que tiene las claves y el procedimiento (ROADMAP, Etapa 0); FR-017 probado con proxy de inspección TLS.

## Verificación formal del ciclo de vida (FR-018, NC-012.10; pedido de Gerardo, 2026-12-20) — Etapa 1 (la parte (b), entrega única de la clave, en la Etapa 2 con T017; H-30)
- [ ] T018 Modelo `src/backend/tla-tsTest/process-lifecycle.tla.ts` (015 FR-043): muerte del shell en cualquier punto, cierre de `stdin`, watchdog de `ppid`, reinicio de `core`, limpieza de restos con PID más hora de inicio y entrega única de la clave maestra con puesta en cero; invariantes y vivacidad de FR-018, cada una con TSDoc que cita su FR/NC, y equidad solo donde NC-012.10 la justifica. Corre con `make test-tla`; los agentes evalúan el resultado según 015 FR-043 (un contraejemplo corrige el diseño o el código y después el modelo, nunca la propiedad). **Depende de 015 T034 y de T005** (supervisión y limpieza de huérfanos, que es el diseño que modela) **y de T017** (entrega de la clave maestra). **Salida**: `make test-tla` en verde con el modelo y su extracto real en `documentation/PROGRESS.md`.

## Dependencias
S1–S7 → Fase 1 → Fase 2 → Fase 3. S2–S6 son paralelos entre sí. Si S1 muestra que una distribución no alcanza el mínimo de NC-012.8 aun actualizada, se retira de la lista en vez de cambiar de shell.
