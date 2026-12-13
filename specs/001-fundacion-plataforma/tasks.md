---
description: "Lista de tareas de la feature 001 — Fundación de la plataforma"
---

# Tareas: Fundación de la plataforma

**Entrada**: documentos de `specs/001-fundacion-plataforma/`
**Prerrequisitos**: plan.md, spec.md; research.md, data-model.md, contracts/ e implementation-details/ como referencia
**Pruebas**: obligatorias (constitución VIII): se escriben primero y deben fallar antes de implementar
**Origen**: Fases 0, 1, 13 y 15 de §18. Los IDs `AC-F<fase>-<n>` se numeran según el orden de aparición en «Aceptación» (asignación hecha en la conversión).

## Formato: `- [ ] T### [P?] [US#] Descripción con ruta`
- **[P]**: paralelizable (archivos distintos, sin dependencias)
- **[US#]**: historia de usuario de spec.md

## Fase 1: Preparación (infraestructura compartida)

- [ ] T001 Inicializar el proyecto con la estructura de §5 (`src/…`, `src-tauri/`, `tests/…`, `docs/…`, `scripts/…`, `docker/…`) en la raíz del repositorio *(shell y renderer: tareas de la feature 012)*
- [ ] T002 [P] Crear `.nvmrc`, `.node-version`, `engines`, `.gitattributes` (`* text=auto eol=lf`) y fijar versiones exactas en `package.json` (NC-001.1 y NC-001.4 resueltas: Node 24.21.0, TypeScript 6.0.x)
- [ ] T003 [P] Configurar `tsconfig.node.json` y `tsconfig.web.json` con las opciones estrictas y alias de §5.2
- [ ] T004 [P] Configurar ESLint flat config (`typescript-eslint` strict-type-checked, `sonarjs` (complejidad cognitiva ≤ 15), `complexity 10`, `max-depth 3`, `max-params 3`, `max-lines-per-function 40`, `max-lines 300`), Prettier, Husky y lint-staged (`eslint.config.js`)
- [ ] T005 [P] Configurar `.dependency-cruiser.cjs` con la matriz de §4.2 y prohibición de ciclos
- [ ] T006 [P] Configurar `vitest.config.ts` (proyectos `unit`, `native`, `contract`, `integration`, `chaos`, `bench`), `stryker.config.mjs`, `playwright.config.ts`, `knip.json`
- [ ] T007 [P] Crear `scripts/check-forbidden.ts` (TODO, FIXME, `.only`, `.skip`, `console.log`, `@ts-ignore`, `eslint-disable` sin justificación, nombres de motores fuera de `src/plugins`) y `scripts/test-inventory.ts` (con `ts-morph`; genera `docs/TEST_MATRIX.md`)
- [ ] T008 [P] Crear los scripts de `package.json` de §5.1 y `docker/docker-compose.test.yml` con *healthchecks*
- [ ] T009 [P] Crear `docs/` (ARCHITECTURE.md con diagramas C4, DECISIONS.md, PROGRESS.md, SECURITY.md, IDEAS.md) y copiar `CLAUDE.md`

---

## Fase 2: Fundacional (bloquea todas las historias)

- [ ] T010 [P] Implementar `src/shared/result.ts` (`Result<T,E>`, `ok()`, `err()`) con tests (AC-F0-*)
- [ ] T011 [P] Definir puertos `Clock`, `IdGenerator`, `Logger` en `src/application/ports/` y adaptadores en `src/infrastructure/` (+ `FakeClock`, `SequentialIdGenerator`)
- [ ] T012 [P] Implementar identificadores tipados y UUID v7 (`src/domain/value-objects/`, §6.1)
- [ ] T013 Definir `RUN_STATUSES`, `TERMINAL_STATUSES` en `src/domain/run/RunStatus.ts` (fuente única, §6.3) *(depende de NC-007.1)*
- [ ] T014 Crear tema Angular Material/CDK con tokens de §27.2 en `src/renderer/app/theme.ts`, recursos i18n en `src/renderer/i18n/` (mecanismo: NC-010.4), layout base de §27.3 y manejador de errores global del renderer en `src/renderer/app/`
- [ ] T015 Crear `src/main/composition-root.ts` y `src/engine-host/composition-root.ts` (DI manual)

**Checkpoint**: base lista; las historias pueden comenzar.

---

## Fase 3: Historia 1 — Esqueleto con arquitectura verificada (P1) 🎯 MVP

**Objetivo**: ventana + motor con *heartbeat* + arquitectura que se hace cumplir sola.
**Prueba independiente**: SC-001.

### Pruebas (escribir primero; deben fallar)
- [ ] T016 [P] [US1] Test de la regla de dependencias: fixture con import prohibido debe hacer fallar `depcruise` en `tests/unit/architecture/layers.test.ts` (AC-F0-1)
- [ ] T017 [P] [US1] Test de lint: `if (engine === …)` e imports de drivers fuera de `src/plugins` fallan en `tests/unit/architecture/no-engine-conditionals.test.ts`

### Implementación
- [ ] T018 [US1] Crear `src/main/index.ts`, `windows.ts`, `security.ts` (ventana, `app://`)
- [ ] T019 [US1] Crear `src/engine-host/main.ts` (entrypoint del sidecar `engine`) y `heartbeat.ts` (latido cada 2 s)
- [ ] T020 [US1] Crear `src/renderer/app/tauri-bridge.ts` (único módulo que importa `@tauri-apps/api`) exponiendo la API mínima *(reemplaza el preload; ver feature 012 T004)*
- [ ] T021 [US1] Configurar `angular.json` (renderer) y los entrypoints de `core`, `engine-host` y workers *(resuelve NC-001.3; ver feature 012)*
- [ ] T022 [US1] Ejecutar los tests de T016–T017 y confirmar que pasan; registrar la salida de `make verify` en `docs/PROGRESS.md`

**Checkpoint**: historia 1 funcional y verificable por sí sola.

---

## Fase 4: Historia 2 — Aislamiento del motor (P1)

### Pruebas
- [ ] T023 [P] [US2] Test de caos: SIGKILL al proceso motor; main y UI siguen vivos, `tests/chaos/engine-crash.test.ts`
- [ ] T024 [P] [US2] Test de contrato de protocolo: mensajes inválidos/versión desconocida rechazados, `tests/unit/engine-host/protocol.test.ts`

### Implementación
- [ ] T025 [US2] Implementar `src/engine-host/protocol.ts` (mensajes Zod versionados, §12.2) y `src/main/supervisor/EngineSupervisor.ts` (lanzar, heartbeat a 2 s, 30 s sin latido = colgado, máx. 3 reinicios en 30 min; §15.4)
- [ ] T026 [US2] Manejar `render-process-gone` recargando la ventana en `src/main/windows.ts`
- [ ] T027 [US2] Implementar escritor único y `Ack` crítico (stub de `TraceWriter` hasta la feature 002) en `src/main/` *(depende de 002)*

---

## Fase 5: Historia 3 — Hardening del WebView (Tauri; feature 012) (P1)

### Pruebas
- [ ] T028 [P] [US3] E2E de la tabla FR-004 de la feature 012 (comandos no registrados, CSP, navegación, ausencia de `require`/`process`) en `tests/e2e/security.spec.ts`
- [ ] T029 [P] [US3] Unit: `safeHandler` rechaza canal desconocido/payload inválido sin *stack trace* en `tests/unit/main/ipc/safeHandler.test.ts`

### Implementación
- [ ] T030 [US3] Aplicar el hardening de la feature 012 (capacidades mínimas, CSP, navegación, instancia única) en `src-tauri/` y verificación de integridad de sidecars (NC-012.4)
- [ ] T031 [US3] Implementar `src/shared/contracts/ipc.ts` (mapa único), `src/main/ipc/router.ts` y `safeHandler` (valida request/response; el origen lo valida el relay del shell)
- [ ] T032 [US3] Documentar en `docs/SECURITY.md` el estado de cada control de la tabla FR-004 (feature 012)

---

## Fase 6: Historia 4 — Puertas de calidad (P2)

- [ ] T033 [P] [US4] Workflow `.github/workflows/ci.yml` (matriz de SO × Node según NC-001.1; PR: lint, typecheck, depcruise, knip, unit, contract PG+SQLite, inventario, build, E2E de humo)
- [ ] T034 [P] [US4] Configurar umbrales de cobertura por capa (§16.8) en `vitest.config.ts` y *mutation score* en `stryker.config.mjs`
- [ ] T035 [US4] Configurar job de integración con Docker y E2E en ambos SO (Linux con `xvfb-run`)
- [ ] T036 [US4] Definir `npm run verify` única (NC-001.5 resuelta; es la parte TS/Angular de `make verify`) y Husky pre-push

---

## Fase 7: Historia 5 — Empaquetado, firma y release (P2) — *Fase 13 original*

- [ ] T037 [P] [US5] Configuración del bundler de Tauri (NSIS/MSI; AppImage/deb/rpm según S1) con `externalBin` para Node y drivers; x64 y arm64
- [ ] T038 [P] [US5] `.github/workflows/release.yml` (build por SO/arquitectura en runners nativos, firma, SHA-256, SBOM CycloneDX, borrador de release)
- [ ] T039 [US5] Smoke tests de instalación en las distribuciones de NC-012.1 con `xvfb`; instalación/arranque/desinstalación en Windows 10/11
- [ ] T040 [US5] Escribir `docs/USER_GUIDE.md`

---

## Fase 8: Historia 6 — Ciclo de vida (P3)

- [ ] T041 [P] [US6] Tests de arranque: instancia única, migración fallida con `.bak`, *downgrade* de base en `tests/unit/main/lifecycle/*.test.ts`
- [ ] T042 [US6] Implementar App DB (`src/infrastructure/app-db/`, §14) con migraciones forward-only y validación Zod al leer
- [ ] T043 [US6] Implementar el arranque ordenado de §26.1 y el cierre de §26.6 en `src/main/index.ts`
- [ ] T044 [US6] Bloqueo de actualizaciones con Runs no terminales y verificación de versión mayor al reanudar (§26.3)

---

## Fase 9: Historia 7 — Logging (P3)

- [ ] T045 [P] [US7] Test: redacción de `password|secret|token|connectionString|*.password` en `tests/unit/infrastructure/logging/redact.test.ts`
- [ ] T046 [US7] Implementar `src/infrastructure/logging/` (pino, rotación 10 MB/diaria, un archivo por proceso y por Run, canal de logs del renderer con límite de tasa)

---

## Fase 10: Cierre — campaña final de testing (Fase 15 original) y pulido

- [ ] T047 Ejecutar `test:inventory` y completar tests de **cada** función/método con las 10 técnicas de §16.2 hasta no dejar símbolos sin cubrir (AC-F15-1)
- [ ] T048 Completar property-based tests (codificación canónica, orden, chunking, batching, Merkle, mapeo de tipos) *(coordinar con 004, 007, 008)*
- [ ] T049 Ejecutar Stryker sobre todo `src/` y matar mutantes sobrevivientes hasta cumplir §16.8 (AC-F15-2)
- [ ] T050 Ejecutar integración (matriz de pares), contract, caos y E2E (§16.6) en Linux y Windows; ejecutar bench de volumen y comparar con línea base
- [ ] T051 Corregir defectos **en el código** (nunca ajustando tests) con un test de regresión por defecto
- [ ] T052 Validar `quickstart.md` de las 10 features y completar `docs/TEST_MATRIX.md` sin huecos (AC-F15-3: 0 tests saltados)

---

## Brechas N1/N2 (ANALISIS-DE-BRECHAS)

- [ ] T053 [P] Generar `THIRD-PARTY-NOTICES` desde el SBOM en `release.yml` y verificación de licencias contra la lista de NC-001.13 (FR-027).
- [ ] T054 [P] Crear `tests/golden/` con su *schema* y versión, y un chequeo de CI que falla si una suite usa vectores fuera de esa carpeta (FR-028).

## Dependencias y orden de ejecución

- Preparación (Fase 1) → Fundacional (Fase 2) → historias en orden de prioridad (US1, US2, US3 → US4, US5 → US6, US7) → Cierre.
- US2 depende parcialmente de la feature 002 (TraceStore) para el `Ack` real; usar un doble hasta entonces.
- La campaña final (T047–T052) solo se ejecuta cuando todas las features 002–010 estén completas.

## Estrategia de implementación

1. MVP: Fases 1–2 + US1; validar SC-001.
2. Incrementar con US2/US3 (seguridad y aislamiento) antes de abrir las demás features.
3. No marcar una fase como completa sin `make verify` en verde y la salida registrada en `docs/PROGRESS.md`.
