# Plan de ejecución por fases (original)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §18 (líneas 1893–1978).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).
> En la nueva estructura, cada fase se reparte en el `tasks.md` de la feature correspondiente (ver README).

## 18. PLAN DE EJECUCIÓN POR FASES

Cada fase termina con: `npm run verify` en verde, tests de la fase (unitarios con las técnicas de 16.2, y contract/integración/E2E cuando corresponda) escritos **en la misma fase**, commit y actualización de `docs/PROGRESS.md` con la evidencia. Cada criterio de aceptación tiene un ID (`AC-F<fase>-<n>`) y un test que lo demuestra.

### Fase 0 — Andamiaje y arquitectura
- Proyecto electron-vite (react-ts), estructura de la Sección 5, tsconfigs estrictos, ESLint con reglas de clean code (25.2), dependency-cruiser con las reglas de capas (4.2), Prettier, Husky, Vitest, Playwright, `.nvmrc`, `.gitattributes`, `CLAUDE.md`, `docs/*` (incluido `ARCHITECTURE.md` con diagramas C4).
- Hardening de Electron completo (10.1). Proceso motor como `utilityProcess` vacío con heartbeat.
- `shared/result.ts`, `Clock`, `IdGenerator`, `Logger` (puertos + adaptadores).
- Configuración de Vitest (proyectos), Stryker, Playwright, knip; scripts `check:forbidden` y `test:inventory` (28.5, 16.7) operativos desde el inicio.
- Tema Angular Material/CDK con los tokens de 27.2, i18n (`es.json`, `en.json`), layout base de 27.3 y `ErrorBoundary` global.
- **Aceptación:** `npm run dev` abre la ventana; el proceso motor envía heartbeat; un import prohibido entre capas rompe el CI (test del propio linter); se generan instaladores de Windows y Linux.

### Fase 1 — Dominio y puertos
- Entidades, value objects, `RunStateMachine`, `DependencyOrdering`, tipos canónicos, `TypeMappingPolicy`, eventos de dominio.
- Todos los puertos de `application/ports` con TSDoc. Fakes en memoria de cada puerto.
- **Aceptación:** cobertura de `domain` según 16.8; tests de todas las transiciones válidas e inválidas; property-based tests de `DependencyOrdering` y `TypeMappingPolicy`.

### Fase 2 — TraceStore, App DB, configuración, IPC
- TraceStore SQLite con el DDL completo (23.3), catálogos sembrados, triggers append-only, `TraceWriter` con lotes, journal de contingencia.
- App DB, `SettingsService`, router IPC con `safeHandler`, preload mínimo.
- Pantalla de **Configuración** (11.11) con las secciones nuevas (Trazabilidad, Producción).
- **Aceptación:** UPDATE/DELETE sobre tablas append-only falla; cadena HMAC verificable; journal reimportado tras simular TraceStore no disponible.

### Fase 3 — Secretos, perfiles y plugins PostgreSQL + SQLite (conexión e introspección)
- `SecretVault` (safeStorage + contraseña maestra), perfiles con `environment`.
- `DialectRegistry`, plantilla de plugin, plugins PG y SQLite: manifest, conexión, TLS, introspección, codec de tipos, clasificador de errores.
- Suite de **contract tests** (primera versión).
- Pantalla de **Conexiones** generada desde el manifest.
- **Aceptación:** PG y SQLite pasan contract tests; la contraseña nunca llega al renderer; la UI no contiene referencias a motores concretos (test que busca strings de motores en `renderer`).

### Fase 4 — Plugins MySQL/MariaDB y SQL Server (conexión e introspección)
- SQL Server desde 2008 según la Sección 29 (modelo de features por versión, detección de TDS, TLS, NTLM, instancias con nombre, code pages, `TEXTSIZE`).
- **Aceptación:** pasan los mismos contract tests sin cambiar nada fuera de `src/plugins`; criterios `AC-F4-SQL2008-*` de 29.10 (la parte de datos se completa en las Fases 6 y 9).

### Fase 5 — Mapeo de tipos, DDL, selección y mapeo en UI
- Tablas de tipos por plugin, `DdlDialect` sobre AST común, pantallas de **Selección de objetos** y **Mapeo**.
- **Aceptación:** matriz de tipos testeada en todos los pares; DDL ejecuta en cada destino.

### Fase 6 — Pipeline de datos y motor (memoria acotada)
- Planificador de chunks perezoso, `ChunkBoundaryProvider` por plugin, pipeline con backpressure, Memory Governor, lotes adaptativos, readers/writers masivos por plugin, worker pool, checkpoints, reanudación, pausa, cancelación, codificación canónica y digest en vuelo (L1).
- **Aceptación:** migración de 100M filas con memoria pico dentro del presupuesto; test de reanudación sin duplicados; throughput según 9.8 en benchmark.

### Fase 7 — Robustez y contingencias
- Supervisor, watchdogs (heartbeat, memoria, disco), circuit breaker, retry policy, write-ahead intent, matriz de contingencias (15.5), rollback (15.6), paquete de diagnóstico.
- Tests de caos (16.5).
- **Aceptación:** todos los escenarios de 15.5 tienen un test de caos que pasa; matar el proceso motor a mitad de un chunk termina en reanudación correcta y validación OK.

### Fase 8 — Producción: Load Governor, consistencia, staging-swap, ventanas
- `LoadProbe` por plugin, Load Governor con histéresis, modos de consistencia, estrategia staging-swap, ventanas de mantenimiento, parada de emergencia, checklist de producción.
- **Aceptación:** con carga sintética sobre el origen (pgbench / sysbench), el governor reduce y pausa según umbrales y lo traza; staging-swap revierte correctamente.

### Fase 9 — Validación de integridad completa
- Niveles L0–L7, Merkle, localización de filas divergentes, etiqueta HMAC de autenticidad.
- **Aceptación:** alterar 1 byte de 1 fila en el destino es detectado y localizado; cambiar NFC/NFD es detectado; drift del origen se reporta como drift y no como corrupción.

### Fase 10 — Opciones, Revisión, Ejecución, Resultados y Reporte
- Pantallas 11.5–11.9, centro de configuración (11.12) y reporte completo (Sección 24) en todos los formatos.
- **Aceptación:** E2E completo; el reporte contiene las 15 secciones; ningún secreto ni dato de fila en el reporte (test).

### Fase 11 — Historial, transformaciones, upsert
- **Aceptación:** upsert idempotente; historial con filtros y clonación de plan.

### Fase 12 — Plugin Oracle
- Incluye flashback SCN y chunking por ROWID.
- **Aceptación:** pasa contract tests e integración sin cambios fuera del plugin.

### Fase 13 — Empaquetado, firma y release
- Fuses, firma, checksums, SBOM, smoke tests por distro, `USER_GUIDE.md`.

### Fase 14 (opcional) — MongoDB, CLI headless y ejecución multinodo
- Plugin Mongo, CLI reutilizando `application`, leases de chunks sobre TraceStore central.

### Fase 15 — Campaña final de testing exhaustivo (al terminar toda la herramienta)
- Ejecutar `test:inventory` y completar los tests de **cada** función exportada y **cada** método público según las 10 técnicas de 16.2, hasta que no quede ningún símbolo sin cubrir.
- Completar property-based tests en codificación canónica, ordenamiento, chunking, batching, Merkle y mapeo de tipos.
- Ejecutar Stryker sobre todo `src/` y matar los mutantes sobrevivientes con tests significativos hasta cumplir 16.8.
- Ejecutar la suite completa de integración (matriz de pares), contract, caos y E2E (16.6) en Linux y Windows.
- Ejecutar el bench de volumen y comparar con la línea base.
- Corregir todo defecto encontrado **en el código** (nunca ajustando el test para que pase) y agregar un test de regresión por cada defecto.
- **Aceptación:** `docs/TEST_MATRIX.md` sin huecos; umbrales de 16.8 cumplidos; 0 tests saltados; todos los escenarios de 16.6 en verde en ambos SO.

### Fase 16 — Revisión UX/UI y QA final
- Revisión heurística de cada pantalla contra la Sección 27 (documentada en `docs/UX_REVIEW.md`), auditoría axe, navegación por teclado, tamaño mínimo de ventana, temas claro/oscuro, textos (microcopy) y estados vacíos/carga/error.
- Pruebas de usabilidad según 27.10 y corrección de hallazgos.
- Revisión final del spec completo contra el código: cada requisito con su implementación y test (`docs/SPEC_COVERAGE.md`).
- **Aceptación:** criterios 27.10 cumplidos; `SPEC_COVERAGE.md` sin requisitos pendientes.
