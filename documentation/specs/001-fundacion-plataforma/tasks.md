---
description: "Lista de tareas de la feature 001 — Fundación de la plataforma"
---

# Tareas: Fundación de la plataforma

**Entrada**: documentos de `documentation/specs/001-fundacion-plataforma/`
**Prerrequisitos**: plan.md, spec.md; research.md, data-model.md, contracts/ e implementation-details/ como referencia
**Pruebas**: obligatorias (constitución VIII): se escriben primero y deben fallar antes de implementar
**Origen**: Fases 0, 1, 13 y 15 de §18. Los IDs `AC-F<fase>-<n>` (usados también por 002: `AC-F0-*`, `AC-F2-*`, `AC-F10-*`, `AC-F15-*`) se definen en las líneas «Aceptación» de `documentation/02-plan-por-fases-original.md` (Fase 0, Fase 2, Fase 10 y Fase 15) y se numeran según el orden de aparición de cada criterio dentro de su fase (asignación hecha en la conversión; texto fuente congelado).
**Etapas** (`documentation/ROADMAP.md`): Etapa 1 para las Fases 1–9 (salvo T015 (b) y T033 (b), en la Etapa 3; ajustado 2026-12-31, orden de T015), T053, T054, T059 y T060; Etapa 11 para la Fase 10 (T047–T052 y T055–T058). T029 y T031 (`ipc.ts`), T024 y la parte (a) de T025 (`protocol.ts`) se adelantan: van antes de la Fase 1 de 012 (Analyze, AN-30) (ajustado 2026-12-29, segundo Analyze, ER-37, ER-43).

## Formato: `- [ ] T### [P?] [US#] Descripción con ruta`
- **[P]**: paralelizable (archivos distintos, sin dependencias)
- **[US#]**: historia de usuario de spec.md

## Fase 1: Preparación (infraestructura compartida)

- [x] T001 Inicializar el proyecto con la estructura de §5 (`src/…`, `tests/…`, `documentation/…`, `scripts/…`, `docker/…`) en la raíz del repositorio *(shell y renderer: tareas de la feature 012)*. Crea `angular.json`: es su única dueña; 012 T001 y 001 T021 lo extienden (ajustado 2026-12-29, segundo Analyze, ER-37). **No** crea `src/backend/shell/`: la crea 012 T001 junto con su `Cargo.toml`; con la carpeta vacía, `make verify` falla. **Salida**: `src/backend/shell/` no existe al cerrar la tarea y `make verify` pasa (ajustado 2026-12-29, revisión independiente, RI-17)
- [x] T002 [P] Crear `.nvmrc`, `.node-version`, `engines`, `.gitattributes` (ya existe: la tarea solo verifica que cubre `* text=auto eol=lf` y no lo reescribe; reauditoría 2026-12-19, hallazgo 45) y fijar versiones exactas en `package.json` (NC-001.1 y NC-001.4 resueltas: Node 24.21.0, TypeScript 6.0.x)
- [x] T003 [P] Configurar `tsconfig.node.json` y `tsconfig.web.json` con las opciones estrictas y alias de §5.2, que incluyen `@lib/*` para `src/backend/lib/*` (1.10.1, hallazgo 33)
- [x] T004 [P] Configurar ESLint flat config (`typescript-eslint` strict-type-checked, `complexity 10`, `max-depth 3`, `max-params 3`, `max-lines-per-function 40`, `max-lines 300`), Prettier, Husky y lint-staged (`eslint.config.js`) (ajustado 2026-12-29, decisión de Gerardo: se quita `sonarjs` por su licencia LGPL-3.0 y con él la medición de complejidad cognitiva ≤ 15; rige `complexity 10` de ESLint, MIT; ver `.specify/memory/supersede.md`)
- [x] T005 [P] Configurar `.dependency-cruiser.cjs` con la matriz de §4.2 y prohibición de ciclos
- [x] T006 [P] Configurar `vitest.config.ts` (proyectos `unit`, `native`, `contract`, `integration`, `chaos`, `bench`), `stryker.config.mjs`, `playwright.config.ts`, `knip.json`
- [x] T007 [P] Crear `scripts/check-forbidden.ts` (TODO, FIXME, `.only`, `.skip`, `console.log`, `@ts-ignore`, `eslint-disable` sin justificación, nombres de motores fuera de `src/backend/plugins` y `src/backend/drivers`; los nombres de motores se permiten en `src/backend/plugins/**` y `src/backend/drivers/**`) y que un directorio de driver `src/backend/drivers/<lenguaje>/<motor>/` exija `documentation/adr/drivers/<motor>.md` (reauditoría 2026-12-19, hallazgo 34; 015 T033(e) se alinea) y `scripts/test-inventory.ts` (con `ts-morph`; genera `documentation/TEST_MATRIX.md`)
- [x] T008 [P] Crear los scripts de `package.json` de §5.1 y `docker/compose.yaml` (reemplaza a `docker/docker-compose.test.yml`; `supersede.md`) con *healthchecks*
- [x] T009 [P] Crear `documentation/` (DECISIONS.md, PROGRESS.md, IDEAS.md y los **esqueletos** de `arquitectura.md` —nombre de 015 FR-023—, `SECURITY.md` y `TEST_MATRIX.md`: título y secciones vacías, que otras tareas completan; reauditoría 2026-12-19, hallazgos 43 y 45) y mantener `CLAUDE.md` alineado con la constitución y con `documentation/ESTADO-VIGENTE.md` (ya existe; no se copia de nuevo). **Salida**: los archivos existen y `CLAUDE.md` enlaza la constitución (`check:docs` todavía no existe: lo crea 015 T008) (ajustado 2026-12-29, segundo Analyze, ER-18). **Dueños de los esqueletos**: 015 T017 completa `SECURITY.md`; 015 T020 completa `arquitectura.md`; 001 T052 completa `TEST_MATRIX.md`; la salida de 004 T015 va en una fila de `TEST_MATRIX.md`

---

## Fase 2: Fundacional (bloquea todas las historias)

- [x] T010 [P] Implementar `src/backend/shared/result.ts` (`Result<T,E>`, `ok()`, `err()`) con tests (AC-F0-*). `Result` vive en `shared` y no en `lib`: el renderer también lo ve (1.10.1, hallazgo 9)
- [x] T011 [P] Definir puertos `Clock`, `IdGenerator`, `Logger` en `src/backend/application/ports/` y adaptadores en `src/backend/infrastructure/` (+ `FakeClock`, `SequentialIdGenerator`). El `IdGenerator` de `infrastructure` se implementa con `src/backend/lib/uuid/` (generador de UUID v7 con reloj inyectado)
- [x] T012 [P] Implementar identificadores tipados (`src/backend/domain/value-objects/`, §6.1): el value object solo valida el formato UUID v7; la generación entra por el puerto `IdGenerator` de T011 (hallazgo 9)
- [x] T013 Definir `RUN_STATUSES`, `TERMINAL_STATUSES` en `src/backend/domain/run/RunStatus.ts` (fuente única, §6.3) *(depende de NC-007.1)*
- [x] T014 Crear el tema Angular Material/CDK con tokens de §27.2 (`src/frontend/app/theme.ts` es **propiedad de 010 T004**: acá solo se consume, no se crea dos veces), textos en `src/backend/shared/i18n/es-AR.json` con Transloco (NC-010.4; lo configura 010 T002), layout base de §27.3 y manejador de errores global del renderer en `src/frontend/app/`
- [ ] T015 *(parcial: hecha (a))* Crear `src/backend/main/composition-root.ts` y `src/backend/engine-host/composition-root.ts` (DI manual). No nombran motores: importan el registro de plugins (`src/backend/plugins/registry.ts`, 004 T002) (NC-001.15). Dos partes, solo por orden (ajustado 2026-12-31, orden de T015): **(a)** Etapa 1, junto con 012 T002, que crea los puntos de entrada que los usan: los dos *composition roots* con DI manual de lo que ya existe (reloj, identificadores y lo que ese punto de entrada use), sin registro de plugins. **(b)** Etapa 3, con 004 T002: los dos importan el registro. La casilla se marca al cerrar (b)
- [x] T059 *(Etapa 1)* Tests primero y después el puerto `OperationAuthorizer` en `src/backend/application/ports/` (NC-001.9, Art. V; Analyze, AN-06), con su implementación en `src/backend/application/policies/` (propuesto). Cada decisión se registra en `security_event`; hasta 002 T037, con un doble que esa tarea reemplaza. Depende de T010 y T011. Lo llama **todo caso de uso que escribe**, borra, trunca, renombra o altera una base (NC-001.9), de cualquier feature (ajustado 2026-12-29, segundo Analyze, ER-47 y menores). **Salida**: un test de arquitectura falla con un *fixture* de caso de uso que escribe sin llamar al puerto y pasa con el que lo llama; un test unitario verifica que permiso y rechazo dejan su registro

**Checkpoint**: base lista; las historias pueden comenzar.

---

## Fase 3: Historia 1 — Esqueleto con arquitectura verificada (P1) — Etapa 1

**Objetivo**: ventana + motor con *heartbeat* + arquitectura que se hace cumplir sola.
**Prueba independiente**: SC-001.

### Pruebas (escribir primero; deben fallar)
- [x] T016 [P] [US1] Test de la regla de dependencias: fixture con import prohibido debe hacer fallar `depcruise` en `tests/unit/architecture/layers.test.ts` (AC-F0-1). Esa prueba ya existe en Fase 1 con otro nombre: `tests/unit/tooling/depcruise.test.ts` (con `depcruise-edges.ts`), así que no se crea `layers.test.ts`. Lo que resta: comprobar en T022 que cubre AC-F0-1 (ajustado 2026-12-29, tercer Analyze, TA-27)
- [x] T017 [P] [US1] Test de lint: `if (engine === …)` e imports de drivers fuera de `src/backend/plugins` fallan en `tests/unit/architecture/no-engine-conditionals.test.ts`. Ya está cubierto con otros nombres, así que no se crea ese archivo: los nombres de motor, en `tests/unit/tooling/check-forbidden*.test.ts` (regla de `check:forbidden`, no de ESLint), y los imports de drivers, en `depcruise.test.ts` y `depcruise-edges.ts` (regla `drivers-only-in-plugins`). Lo que resta: comprobarlo en T022 (ajustado 2026-12-29, tercer Analyze, TA-27)

### Implementación
- [ ] T018 [US1] Extender `src/backend/main/index.ts` (entrypoint del sidecar `core`, que crea 012 T002: arranque ordenado y cableado del relay con el shell) y crear `security.ts` (validación de canal y payload). La ventana, el protocolo propio de la aplicación que sirve el *build* y su CSP son del shell Rust (`src/backend/shell/`, feature 012 FR-004 y T001), no de `core`
- [x] T019 [US1] Extender `src/backend/engine-host/main.ts` (entrypoint del sidecar `engine`, que crea 012 T002) y crear `heartbeat.ts` (latido cada 2 s)
- [ ] T020 [US1] Crear `src/frontend/app/tauri-bridge.ts` (único módulo que importa `@tauri-apps/api`) exponiendo la API mínima *(reemplaza el preload; ver feature 012 T004)*. Con el cliente nace el simulador mínimo del IPC para `make dev-web`, que reemplaza al puente por `fileReplacements` en la configuración `development` de `angular.json`, empieza con `app:getInfo` y suma cada canal posterior en la tarea de ese canal (RI-15) (ajustado 2026-12-31, contratos de 001)
- [ ] T021 [US1] Extender `angular.json` (renderer; lo crea T001) y los entrypoints de `core` y `engine-host` (los crea 012 T002), y sumar el de los workers: empaquetado de NC-001.3 (ver feature 012) (ajustado 2026-12-29, segundo Analyze, ER-37)
- [x] T022 [US1] Ejecutar los tests de T016–T017 y confirmar que pasan; registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Checkpoint**: historia 1 funcional y verificable por sí sola.

---

## Fase 4: Historia 2 — Aislamiento del motor (P1)

### Pruebas
- [ ] T023 [P] [US2] Test de caos: SIGKILL al proceso motor; main y UI siguen vivos, `tests/chaos/engine-crash.test.ts`
- [x] T024 [P] [US2] Test de contrato de protocolo: mensajes inválidos/versión desconocida rechazados, `tests/unit/engine-host/protocol.test.ts`

### Implementación
- [ ] T025 [US2] Dos partes (ajustado 2026-12-29, segundo Analyze, ER-37). **(a)** Crear `src/backend/engine-host/protocol.ts` (mensajes Zod versionados, §12.2), con T024: va **antes** de la Fase 1 de 012, porque 012 T003 lo extiende (como después 007 T003). **(b)** Implementar `src/backend/main/supervisor/EngineSupervisor.ts` (lanzar, heartbeat a 2 s, 30 s sin latido = colgado, máx. 3 reinicios en 30 min; §15.4). Si al reiniciar hay lotes en `sent_unacked` o sin `CommitState` final, el Run pasa a `commit_uncertain` y no se reanuda automáticamente (NC-001.14, NC-007.14, NC-011.7). Si todos están en estado final, el supervisor pide `running|throttled|validating → resuming → running`, sin pasar por `recovery_required` (NC-007.22); test primero con el `COMMIT` en vuelo y con todos los lotes finales
- [ ] T026 [US2] Resincronizar la UI cuando el WebView se cierra o se cuelga: el shell (`src/backend/shell/`, supervisión de 012 FR-001/T005) recrea la ventana y `core` reenvía el último *snapshot* del Run por el relay (`src/backend/main/ipc/`). Prueba: E2E que mata el WebView y verifica que el Run en curso no se interrumpe (SC-006)
- [ ] T027 [US2] Implementar escritor único y `Ack` crítico (stub de `TraceWriter` hasta la feature 002) en `src/backend/main/` *(depende de 002)*. Agrega el mensaje `CriticalTraceEvent` a `src/backend/engine-host/protocol.ts` (ajustado 2026-12-31, contratos de 001)

---

## Fase 5: Historia 3 — Hardening del WebView (Tauri; feature 012) (P1)

### Pruebas
- [ ] T028 [P] [US3] E2E de la tabla FR-004 de la feature 012 (comandos no registrados, CSP, navegación, ausencia de `require`/`process`) en `tests/e2e/security.spec.ts`
- [x] T029 [P] [US3] Unit: `safeHandler` rechaza canal desconocido/payload inválido sin *stack trace* en `tests/unit/main/ipc/safeHandler.test.ts`

### Implementación
- [ ] T030 [US3] Aplicar el hardening de la feature 012 (capacidades mínimas, CSP, navegación, instancia única) en `src/backend/shell/` y verificación de integridad de sidecars (NC-012.4)
- [x] T031 [US3] Implementar `src/backend/shared/contracts/ipc.ts` (mapa único), `src/backend/main/ipc/router.ts` y `safeHandler` (valida request/response; el origen lo valida el relay del shell). El simulador mínimo del IPC (`make dev-web`) nace con el cliente en T020, no acá; los canales posteriores a `app:getInfo` los suma al simulador la tarea de cada uno (RI-15) (ajustado 2026-12-31, contratos de 001). Ningún `bigint` cruza el IPC: los esquemas lo declaran como *string* decimal (FR-014), con su prueba de un valor mayor que 2^53 que llega sin perder dígitos y de un `bigint` sin convertir que el esquema rechaza (ajustado 2026-12-29, tercer Analyze)
- [ ] T032 [US3] Documentar en `documentation/SECURITY.md` el estado de cada control de la tabla FR-004 (feature 012)

---

## Fase 6: Historia 4 — Puertas de calidad (P2)

- [ ] T033 [P] [US4] Completar y activar el workflow `.github/workflows/ci.yml` (ya existe; matriz de SO × Node según NC-001.1), en dos partes (ajustado 2026-12-29, revisión independiente, RI-19). **(a)** Etapa 1: PR con lint, typecheck, depcruise, knip, unit, contract con dobles, inventario, build y E2E de humo. **(b)** Etapa 3: contract con PostgreSQL y SQLite reales (los plugins no existen antes). La casilla se marca con las dos partes. **Salida**: (a) el workflow pasa en un PR en la Etapa 1; (b) el job de contract corre contra PostgreSQL y SQLite
- [x] T034 [P] [US4] Configurar umbrales de cobertura por capa (§16.8) en `vitest.config.ts` y *mutation score* en `stryker.config.mjs`. Ya están en `scripts/quality-thresholds.ts` los de `domain`, `application`, `infrastructure`, `plugins` y `renderer`: cobertura para las cinco y *mutation score* para las cuatro primeras, que aplica `scripts/mutation-score.ts`. La cobertura ya corre en `npm run verify` (`test:coverage`). Ya hecho: los umbrales de `lib`, `main`, `engine-host` y `shared`, de cobertura y de *mutation score* (NC-001.16). Lo que resta: solo que `make test-mutation` deje de ser un aviso de `pending.sh`. La parte de cobertura va antes de 010 T004 (ajustado 2026-12-29, tercer Analyze, TA-15 y TA-27; 2026-12-31, NC-001.16)
- [ ] T035 [US4] Configurar job de integración con Docker y E2E en ambos SO (Linux con `xvfb-run`). Quien reemplaza un target pendiente activa su job con eso, sin tocar `ci.yml` (`documentation/ci-cd.md`, «Entradas que faltan crear con el código») (ajustado 2026-12-29, tercer Analyze, TA-16)
- [x] T036 [US4] Definir `npm run verify` única (NC-001.5 resuelta; es la parte TS/Angular de `make verify`) y Husky pre-push. Ya existen el script `verify` en `package.json` y `.husky/pre-push`, que lo corre. Ya hecho: `verify` corre `test:coverage` (unidad y nativas, umbrales de T034) y `test:components`. Lo que resta: comprobar que `ng test` pasa (`npm run test:components`, NC-001.12) cuando 015 T022 cree el primer componente. Va antes de 010 T004 (ajustado 2026-12-29, tercer Analyze, TA-15 y TA-27)

---

## Fase 7: Historia 5 — Empaquetado, firma y release (P2) — *Fase 13 original*

- [ ] T037 [P] [US5] Configuración del bundler de Tauri (NSIS/MSI; AppImage/deb/rpm según S1) con `externalBin` para Node y drivers; x64 y arm64
- [ ] T038 [P] [US5] Completar y activar `.github/workflows/release.yml` (ya existe; build por SO/arquitectura en runners nativos, firma, SHA-256, SBOM CycloneDX, borrador de release). Esta tarea crea `scripts/ci/build-release.sh` (ajustado 2026-12-29, tercer Analyze, TA-17)
- [ ] T039 [US5] Smoke tests de instalación en las distribuciones de NC-012.1 con `xvfb`; instalación/arranque/desinstalación en Windows 10/11
- [ ] T040 [US5] Escribir `documentation/USER_GUIDE.md`

---

## Fase 8: Historia 6 — Ciclo de vida (P3)

- [x] T041 [P] [US6] Tests de arranque: instancia única, migración fallida con `.bak`, *downgrade* de base en `tests/unit/main/lifecycle/*.test.ts`
- [x] T042 [US6] Implementar App DB (`src/backend/infrastructure/app-db/`, §14) con migraciones forward-only y validación Zod al leer. Esta tarea es dueña del mecanismo de migraciones y de las tablas `schema_version`, `settings` y `drafts`. `profiles`, `secrets` y `vault_meta` son de 003 T004; `preset`, de 006 T011 (Analyze, AN-40)
  - Campos con restricciones (`data-model.md`): `schema_version.version` entero `NOT NULL`; `settings.key` clave primaria; `settings.value` y `settings.updated_at` `NOT NULL`; `drafts.id` clave primaria; `drafts.data` `NOT NULL` (JSON validado con Zod al leer); `drafts.updated_at` `NOT NULL`
- [x] T043 [US6] Implementar el arranque ordenado de §26.1 y el cierre de §26.6 en `src/backend/main/index.ts`. El `SecretVault` es un doble hasta 003 T012, que lo reemplaza (segundo Analyze, ER-47)
- [ ] T044 [US6] Bloqueo de actualizaciones con Runs no terminales y verificación de versión mayor al reanudar (§26.3). La reanudación es un doble hasta 007 T011, que lo reemplaza (segundo Analyze, ER-47)

---

## Fase 9: Historia 7 — Logging (P3)

- [x] T045 [P] [US7] Test: redacción de `password|secret|token|connectionString|*.password` en `tests/unit/infrastructure/logging/redact.test.ts`. El adaptador de `Logger` copia uno por uno solo los campos de `LogFields` y nunca serializa el objeto recibido, porque el tipo no impide que una variable traiga claves de más; una prueba pasa `{ runId, password }` y comprueba que la clave no aparece en la salida (ajustado 2026-12-31, test-breaker de T011).
- [ ] T046 [US7] *(parcial, 2027-01-01: hechos los archivos, la rotación, la redacción y el canal `log:write` en `core`; faltan mandar por ese canal los errores de T014 y sumarlo al simulador, las dos con T020)* Implementar `src/backend/infrastructure/logging/`, que usa `src/backend/lib/redaction/` para la redacción de secretos (hallazgo 9) (pino, rotación 10 MB/diaria, un archivo por proceso y por Run, canal de logs del renderer con límite de tasa). Por ese canal, el manejador global de errores de T014 manda los errores inesperados al log del backend, y el canal se suma al simulador de T020 (ajustado 2026-12-31, contratos de 001)

---

## Fase 10: Cierre — campaña final de testing (Fase 15 original) y pulido — Etapa 11

Las tareas T047–T052 son la campaña final de la Etapa 11 de `documentation/ROADMAP.md` (las únicas que dependen de todas las features); T055–T058 la completan.

- [ ] T047 *(Etapa 11)* Ejecutar `test:inventory` y completar tests de **cada** función/método con las 10 técnicas de §16.2 hasta no dejar símbolos sin cubrir (AC-F15-1)
- [ ] T048 *(Etapa 11)* Completar property-based tests (codificación canónica, orden, chunking, batching, Merkle, mapeo de tipos) *(coordinar con 004, 007, 008)*
- [ ] T049 *(Etapa 11)* Ejecutar Stryker sobre todo `src/` y matar mutantes sobrevivientes hasta cumplir §16.8 (AC-F15-2)
- [ ] T050 *(Etapa 11)* Ejecutar integración (matriz de pares), contract, caos y E2E (§16.6) en Linux y Windows; ejecutar bench de volumen y comparar con línea base
- [ ] T051 *(Etapa 11)* Corregir defectos **en el código** (nunca ajustando tests) con un test de regresión por defecto. **Salida**: cada defecto de T047–T050 tiene su test de regresión nombrado en `documentation/PROGRESS.md`; el diff de la etapa no modifica, saltea ni borra ningún test existente (`check:forbidden` y revisión de `code-reviewer`); `make verify` en verde
- [ ] T052 *(Etapa 11)* Validar `quickstart.md` de las 19 features, completar `documentation/TEST_MATRIX.md` sin huecos (AC-F15-3: 0 tests saltados) y `documentation/SPEC_COVERAGE.md` (001 FR-026). **Salida**: `SPEC_COVERAGE.md` asocia cada FR a sus tareas y pruebas, sin FR vacío
- [ ] T055 *(Etapa 11)* Matriz completa origen × destino de **todos** los motores (núcleo, nube, Java, Go, formatos de escritorio y MongoDB) en el perfil `test-hardened`, con integridad L1/L2 en cada par. **Salida**: `documentation/TEST_MATRIX.md` lista cada par con resultado; 0 pares sin ejecutar o saltados; los pares que no corren en Docker salen del workflow `nightly` en runners propios (`documentation/docker-excepciones.md`) y su salida real queda en `documentation/PROGRESS.md`
- [ ] T056 *(Etapa 11)* Pruebas de carga contra los objetivos de NC-007.9 en el **hardware de referencia**, incluyendo preparar y documentar el *runner* de referencia (especificación, aprovisionamiento y versión fijada; lo adquiere una persona, ver ROADMAP Etapa 0). Reutiliza los *benchmarks* de 007 T027. **Salida**: informe en `documentation/PERFORMANCE.md` con filas/s, CPU y memoria pico por escenario contra cada objetivo de NC-007.9 y contra la línea base; ningún objetivo incumplido sin ADR
- [ ] T057 *(Etapa 11)* Revisión final de OWASP ASVS 5.0 nivel 2 según `documentation/SECURITY.md`, con evidencia por requisito aplicable. El pentest externo lo contrata **una persona**; el agente solo prepara el alcance y corrige hallazgos. **Salida**: tabla ASVS completa en `documentation/SECURITY.md` (requisito, control, prueba); cero hallazgos críticos o altos abiertos; los del pentest quedan registrados al recibirse
- [ ] T058 *(Etapa 11)* Revisión de toda la documentación para perfiles junior, semi senior y senior por `doc-writer-arquitectura` (Art. XVII). **Salida**: informe de revisión con los huecos por perfil, todos corregidos; `check:docs` en verde; cada documento de FR-026 tiene lector objetivo, porqué y contrato (`CONTINGENCY.md` lo crea 007 T046; acá solo se revisa)

---

## Brechas N1/N2 (ANALISIS-DE-BRECHAS)

- [ ] T053 [P] Generar `THIRD-PARTY-NOTICES` desde el SBOM en `release.yml` y verificación de licencias contra la lista de NC-001.13 (FR-027).
- [x] T054 [P] *(Etapa 1)* Crear `tests/golden/` con su *schema* y versión, y un chequeo de CI que falla si una suite usa vectores fuera de esa carpeta (FR-028) (ajustado 2026-12-29, segundo Analyze, ER-43).
- [ ] T060 [P] *(Etapa 1)* *(parcial, 2027-01-01: hecho y en verde en Linux; falta correr la prueba de tabla en Windows)* Tests primero y después el saneamiento de nombres de archivo en `src/backend/lib/file-name/` (propuesto), genérico y con su `README.md` (FR-003, §3.3; segundo Analyze, menores): caracteres `<>:"/\|?*` y de control, y nombres reservados de Windows (`CON`, `NUL` y los demás). Complejidad O(n), n = largo del nombre. Depende de T001 y de 015 T033a. Lo usa todo código que arma un nombre de archivo (logs de T046, exportaciones de 002 T025). **Salida**: test de tabla en verde en Linux y Windows.

## Dependencias y orden de ejecución

- Preparación (Fase 1) → Fundacional (Fase 2) → historias en orden de prioridad (US1, US2, US3 → US4, US5 → US6, US7) → Cierre.
- Orden dentro de la Etapa 1 (`documentation/ROADMAP.md`; Analyze, AN-30): Fase 1 → 015 T006, T008 (parte TS), 011 T010, 015 T033a y T036a (a) y (b), antes de cualquier código TS de producto → 015 T022, después T036 y la parte de cobertura de T034 (ajustado 2026-12-29, tercer Analyze, TA-15), 010 T002 y T004, y Fase 2 (con T059) → T029, T031, T024 y T025 (a) → 012 Fase 1. La Fase 1 de 012 depende de las Fases 1–2, de T031 y de T025 (a); los E2E de su FR-004 se cierran con T028 y T030 (ajustado 2026-12-29, segundo Analyze, ER-37).
- 012 Fase 1 depende del resto de 001 Fases 1 y 2, no de T015: T015 (a) se hace junto con 012 T002 y T015 (b), con 004 T002 en la Etapa 3 (ajustado 2026-12-31, orden de T015).
- T044 depende de 012 T021 (updater).
- US2 depende parcialmente de la feature 002 (TraceStore) para el `Ack` real; usar un doble hasta entonces.
- La campaña final (T047–T052 y T055–T058, Etapa 11) solo se ejecuta cuando todas las features 001–019 estén completas (ROADMAP: las Etapas 6, 7 y 10 la preceden).

## Estrategia de implementación

1. Etapa 1 (ROADMAP): Fases 1–2 + US1; validar SC-001. No hay recorte de alcance: el resto de las historias sigue en la misma etapa.
2. Incrementar con US2/US3 (seguridad y aislamiento) antes de abrir las demás features.
3. No marcar una fase como completa sin `make verify` en verde y la salida registrada en `documentation/PROGRESS.md`.
