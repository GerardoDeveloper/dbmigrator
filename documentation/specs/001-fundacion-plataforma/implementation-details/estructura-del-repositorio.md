# Estructura del repositorio, scripts y tsconfig

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §5 (líneas 309–446).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 5. ESTRUCTURA DEL REPOSITORIO

```
dbmigrator/
├─ .github/workflows/ (ci.yml, release.yml)
├─ .dependency-cruiser.cjs        # reglas de capas (Sección 4.2)
├─ build/                         # íconos, recursos del instalador, hook de fuses
├─ docker/docker-compose.test.yml # postgres, mysql, mariadb, mssql, oracle-free, mongo
├─ docs/
│  ├─ PROGRESS.md · DECISIONS.md (ADRs) · SECURITY.md · TYPE_MAPPING.md
│  ├─ ARCHITECTURE.md             # diagramas C4 (contexto, contenedores, componentes)
│  ├─ PLUGIN_GUIDE.md             # cómo agregar un motor nuevo paso a paso
│  ├─ CONTINGENCY.md              # runbook de contingencias (Sección 15)
│  ├─ TEST_MATRIX.md (generado) · SPEC_COVERAGE.md · UX_REVIEW.md · UX_TESTING.md · PERFORMANCE.md
│  ├─ CANONICAL_ENCODING.md · IDEAS.md
│  └─ USER_GUIDE.md
├─ scripts/                       # test-inventory.ts, check-forbidden.ts (Secciones 16.7 y 28.5)
├─ src/
│  ├─ domain/                     # PURO: sin Node, sin drivers
│  │  ├─ run/                     # MigrationRun, RunStateMachine, RunStatus
│  │  ├─ plan/                    # MigrationPlan, TablePlan, ColumnMapping, PlanHash
│  │  ├─ schema/                  # TableDef, ColumnDef, ForeignKeyDef (modelo canónico)
│  │  ├─ types/                   # CanonicalType, TypeFidelity (EXACT/LOSSY/UNSUPPORTED)
│  │  ├─ chunk/                   # Chunk, ChunkRange, ChunkStatus
│  │  ├─ validation/              # ValidationLevel, ValidationOutcome, MerkleTree
│  │  ├─ value-objects/           # QualifiedName, ByteSize, RowCount, Digest, PkValue
│  │  ├─ services/                # DependencyOrdering (Kahn), TypeMappingPolicy, NamingPolicy
│  │  ├─ events/                  # eventos de dominio (RunStarted, ChunkCommitted, ...)
│  │  └─ errors/                  # errores de dominio
│  ├─ application/
│  │  ├─ ports/                   # TODAS las interfaces (Sección 7.1 y 23.1)
│  │  │  ├─ dialect/              # ConnectionFactory, SchemaIntrospector, RowReader, ...
│  │  │  ├─ TraceStore.ts · SecretVault.ts · CheckpointStore.ts · Clock.ts
│  │  │  ├─ IdGenerator.ts · Logger.ts · EventBus.ts · ResourceMonitor.ts · FileStore.ts
│  │  ├─ use-cases/               # un archivo por caso de uso
│  │  │  ├─ profiles/ (SaveProfile, TestConnection, DeleteProfile)
│  │  │  ├─ planning/ (IntrospectSchema, SuggestMapping, ValidatePlan, PreviewPlan, ConfirmPlan)
│  │  │  ├─ execution/ (StartRun, PauseRun, ResumeRun, CancelRun, RollbackRun)
│  │  │  ├─ validation/ (ValidateRun, VerifyChunk, LocateDivergentRows)
│  │  │  └─ reporting/ (BuildReport, ExportReport, VerifyReportSignature)
│  │  ├─ pipeline/                # orquestación genérica del pipeline de datos
│  │  ├─ policies/                # RetryPolicy, CircuitBreaker, LoadGovernor, ChunkSizingPolicy
│  │  ├─ preflight/               # reglas de preflight (Specification), una por archivo
│  │  └─ dto/
│  ├─ infrastructure/
│  │  ├─ trace-store/sqlite/      # adaptador por defecto del TraceStore (+ migraciones SQL)
│  │  ├─ trace-store/sql-generic/ # adaptador a BD externa vía plugin (auditoría central)
│  │  ├─ app-db/                  # perfiles, settings, drafts
│  │  ├─ secrets/                 # SafeStorageVault, MasterPasswordVault
│  │  ├─ crypto/                  # hashing streaming, AES-GCM, HMAC
│  │  ├─ canonical-encoding/      # codificación canónica para checksums (Sección 9.6)
│  │  ├─ logging/                 # pino + redacción
│  │  ├─ system/                  # ResourceMonitor, DiskSpace, PowerMonitor adapter
│  │  └─ files/                   # FileStore cifrado (rechazos, backups)
│  ├─ plugins/
│  │  ├─ postgres/
│  │  │  ├─ manifest.ts           # id, versiones soportadas, capabilities, formulario de conexión
│  │  │  ├─ connection/ · introspection/ · reader/ · writer/ · ddl/
│  │  │  ├─ types/ (codec y matriz)  · errors/ (clasificador) · probes/ · hashing/
│  │  │  └─ index.ts              # export default definePlugin({...})
│  │  ├─ mysql/ · mssql/ · oracle/ · sqlite/ · mongodb/   (misma estructura)
│  │  └─ registry.ts              # registro explícito de plugins
│  ├─ engine-host/
│  │  ├─ main.ts                  # entrypoint del utilityProcess
│  │  ├─ composition-root.ts
│  │  ├─ protocol.ts              # mensajes Zod main⇄engine (versionados)
│  │  ├─ worker-pool/             # worker_threads para pipelines de chunks
│  │  └─ heartbeat.ts
│  ├─ main/
│  │  ├─ index.ts · composition-root.ts · security.ts · windows.ts
│  │  ├─ supervisor/              # EngineSupervisor, watchdog, restart policy
│  │  └─ ipc/ (router.ts, controllers/ por feature)
│  ├─ preload/index.ts
│  ├─ renderer/
│  │  ├─ app/ (router, layout, providers, ErrorBoundary global)
│  │  ├─ features/                # una carpeta por feature, autocontenida
│  │  │  ├─ connections/ · object-selection/ · mapping/ · options/
│  │  │  ├─ review/ · execution/ · results/ · history/ · settings/ · home/
│  │  │  └─ <feature>/{components,hooks,store,api,index.ts}
│  │  ├─ shared-ui/               # componentes de presentación reutilizables
│  │  └─ i18n/ (es.json, en.json)
│  └─ shared/
│     ├─ contracts/               # esquemas Zod de IPC y del protocolo
│     ├─ result.ts                # Result<T,E>, ok(), err()
│     └─ utils/                   # funciones puras
├─ tests/
│  ├─ unit/                       # espejo de src/
│  ├─ contract/                   # suite que TODO plugin debe pasar (LSP)
│  ├─ integration/                # BD reales en docker
│  ├─ chaos/                      # fallos inyectados (Sección 16.5)
│  ├─ e2e/                        # Playwright + Electron
│  ├─ bench/                      # benchmarks de throughput y memoria
│  └─ fixtures/
├─ CLAUDE.md
├─ stryker.config.mjs · vitest.config.ts (proyectos unit/contract/integration/chaos/bench) · playwright.config.ts · knip.json
└─ package.json · electron.vite.config.ts · electron-builder.yml · tsconfig*.json · eslint.config.js · .nvmrc
```

### 5.1 Scripts de `package.json` requeridos

```json
{
  "engines": { "node": "24.21.0" },
  "scripts": {
    "dev": "electron-vite dev",
    "build": "electron-vite build",
    "typecheck": "tsc --noEmit -p tsconfig.node.json && tsc --noEmit -p tsconfig.web.json",
    "lint": "eslint . --max-warnings=0",
    "format": "prettier --write .",
    "test": "vitest run --project unit",
    "test:native": "cross-env ELECTRON_RUN_AS_NODE=1 electron ./node_modules/vitest/vitest.mjs run --project native",
    "test:integration": "cross-env ELECTRON_RUN_AS_NODE=1 electron ./node_modules/vitest/vitest.mjs run --project integration",
    "test:contract": "cross-env ELECTRON_RUN_AS_NODE=1 electron ./node_modules/vitest/vitest.mjs run --project contract",
    "test:chaos": "cross-env ELECTRON_RUN_AS_NODE=1 electron ./node_modules/vitest/vitest.mjs run --project chaos",
    "test:e2e": "npm run build && playwright test",
    "test:bench": "vitest bench --project bench",
    "test:mutation": "stryker run",
    "test:inventory": "tsx scripts/test-inventory.ts",
    "test:all": "npm run test && npm run test:native && npm run test:contract && npm run test:integration && npm run test:chaos && npm run test:e2e",
    "depcruise": "depcruise src --config .dependency-cruiser.cjs",
    "knip": "knip",
    "check:forbidden": "tsx scripts/check-forbidden.ts",
    "verify": "npm run lint && npm run typecheck && npm run depcruise && npm run knip && npm run check:forbidden && npm run test && npm run test:native && npm run test:inventory",
    "db:up": "docker compose -f docker/docker-compose.test.yml up -d --wait",
    "db:down": "docker compose -f docker/docker-compose.test.yml down -v",
    "postinstall": "electron-builder install-app-deps",
    "dist:win": "npm run build && electron-builder --win",
    "dist:linux": "npm run build && electron-builder --linux"
  }
}
```

### 5.2 `tsconfig` y build
- `electron.vite.config.ts` con entradas: `main/index.ts`, `engine-host/main.ts` (utilityProcess), `engine-host/worker-pool/worker.ts` (worker_threads), `preload/index.ts` (salida **CommonJS en un único archivo**, requisito de `sandbox: true`) y `renderer Angular (angular.json)`. Las rutas a los entrypoints se resuelven en tiempo de ejecución desde el directorio de salida (`out/`), nunca desde `src/`.
- `tsconfig.node.json` (main, engine-host, domain, application, infrastructure, plugins, shared) y `tsconfig.web.json` (renderer y shared, **sin** `@types/node`).
- `"strict": true`, `"noUncheckedIndexedAccess": true`, `"exactOptionalPropertyTypes": true`, `"noImplicitOverride": true`, `"useUnknownInCatchVariables": true`.
- `"module": "ESNext"`, `"moduleResolution": "Bundler"`, `"target": "ES2022"`.
- Alias: `@domain/*`, `@application/*`, `@infrastructure/*`, `@plugins/*`, `@engine-host/*`, `@shared/*`, `@main/*`, `@renderer/*`.
