# Plan de implementación: Fundación de la plataforma

**Rama**: `001-fundacion-plataforma` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Entrada**: especificación de la feature, constitución del proyecto.

> **Reemplazo parcial (feature 012)**: Electron se sustituye por Tauri 2 + sidecars Node. Donde este plan nombre `electron-vite`, `electron-builder`, `utilityProcess`, `preload` o *fuses*, manda `.specify/memory/supersede.md` (índice único de precedencia).

## Resumen

Montar el esqueleto de la aplicación de escritorio DBMigrator: monolito modular en capas (Clean + Hexagonal + plugins), shell Tauri + sidecars `core` y `engine` (Node) + WebView, contratos IPC/protocolo, App DB, logging, ciclo de vida, empaquetado y puertas de calidad automáticas. Cubre las fases 0, 1, 13 y 15 del plan original.

## Contexto técnico

**Lenguaje/versión**: TypeScript estricto (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`, `useUnknownInCatchVariables`) — TypeScript 6.0.x fijado (NC-001.4, resuelta)
**Dependencias principales**: Tauri 2.x, Angular 22.x + Material/CDK + NgRx Signals, `@angular/build`, Zod 4, `pino`, `better-sqlite3`, bundler de Tauri
**Almacenamiento**: SQLite local (`dbmigrator.db` = App DB; `trace/trace.db` = TraceStore — feature 002)
**Pruebas**: Vitest (proyectos `unit`, `native`, `contract`, `integration`, `chaos`, `bench`), fast-check, Stryker, Playwright, axe, Toxiproxy, Docker
**Plataforma destino**: Windows 10 1809+/11, Server 2016+ y Linux (distribuciones según NC-012.1), x64 y ARM64
**Tipo de proyecto**: aplicación de escritorio (monolito modular, un repositorio, un binario)
**Objetivos de rendimiento**: UI < 100 ms de respuesta durante una migración; progreso ≤ 4 actualizaciones/s
**Restricciones**: sin CDN (CSP), sin Node en el renderer, sin `any`, memoria del motor acotada
**Escala/alcance**: ver feature 007 (MB → PB)

## Verificación de la constitución

*PUERTA: verificada contra la constitución 1.12.2 (Arts. I a XX). Re-verificar tras el diseño.*

| Principio | Estado | Nota |
|---|---|---|
| II. Arquitectura limpia/plugins | ✅ | Matriz de imports de §4.2 + dependency-cruiser |
| II. Módulos genéricos y agnósticos (1.10.0, aclarado en 1.10.1, ADR-0023) | ✅ | `src/backend/lib/` (TS) no importa ninguna capa ni `shared`; lo importan `application`, `infrastructure`, `plugins`, `engine-host` y `main`, no `domain`, `renderer` ni `shared`; `Result<T,E>` queda en `shared` (T010) y el UUID v7 se genera en `lib/uuid` detrás del puerto `IdGenerator` (T011); alias `@lib/*` (T003); regla de `depcruise` en T005 y control de 015 T033 |
| V. Seguridad por defecto | ✅ | Hardening §10.1, IPC validado; puerto `OperationAuthorizer` con test de arquitectura (T059) |
| VI. Trazabilidad | ✅ | Escritor único en main; `Ack` de persistencia |
| VIII. Pruebas primero | ✅ | Proyectos de test y umbrales desde la Fase 0 |
| IX. Clean Code | ✅ | Reglas de lint con `--max-warnings=0` |
| X. Alcance exacto | ✅ | Las aclaraciones NC-001.x están resueltas en spec.md; el stack está fijado |
| XIII. Eficiencia algorítmica | ✅ | Dependen de N: la redacción de logs (`lib/redaction`, O(n), n = tamaño del registro) y los scripts `test:inventory` y `check:forbidden` (O(n), n = archivos y símbolos). Ninguna función de esta feature toca filas migradas |
| XX. Equipo (015 FR-044) | ✅ | `expert-core-ts` (capas TS, IPC, App DB, logging), `expert-shell-rust` (shell y hardening), `expert-frontend-angular` (UI base y `tauri-bridge`), `expert-platform-ops` (scripts, CI, empaquetado) |
| XVIII. Patrones de diseño | ✅ | Se elige por problema, no por lista. Candidatos reales: puertos y plugins por motor (Strategy por registro, nunca `switch`), Repository para la App DB y el TraceStore, Pipeline para el motor. Sin Singleton global: la instancia única se crea en el *composition root* y se inyecta. La regla se hace cumplir con 015 T029 |
| XIX. SDD para construir, ODD para corregir | ✅ | La feature se construye por SDD (spec → plan → tareas). Un defecto contra esta spec va por ODD; si toca más de un módulo o un contrato (puerto, IPC/Zod, esquema), corta a SDD |

## Estructura de la documentación (esta feature)

```text
documentation/specs/001-fundacion-plataforma/
├── spec.md
├── plan.md                      # este archivo
├── research.md                  # §2 stack, §3 compatibilidad de SO (sin modificar)
├── data-model.md                # §6 modelo de dominio compartido + §14 App DB (sin modificar)
├── quickstart.md
├── tasks.md
├── contracts/
│   ├── contratos-zod-principales.md      # §6.2
│   └── ipc-y-protocolo-engine.md         # §12
└── implementation-details/
    ├── arquitectura-y-procesos.md        # §4 (+ §3.4)
    ├── estructura-del-repositorio.md     # §5
    ├── hardening-electron-y-cadena-de-suministro.md  # §10.1, §10.9 (Electron reemplazado en parte, feature 012)
    ├── logging.md                        # §13
    ├── build-empaquetado-ci.md           # §17
    ├── ciclo-de-vida-de-la-app.md        # §26
    └── estrategia-de-testing.md          # §16
```

## Estructura del código fuente (raíz del repositorio)

La estructura es la de §5 (ver `implementation-details/estructura-del-repositorio.md`); resumen:

```text
dbmigrator/
├─ src/
│  ├─ frontend/   Angular (capa renderer): app/, features/, shared-ui/, assets/ (los textos están en backend/shared/i18n/es-AR.json, NC-010.4)
│  └─ backend/    shared/ · domain/ · application/ · infrastructure/ · plugins/ · engine-host/ · main/ (TS)
│                 lib/ (TS: módulos genéricos y agnósticos; no importa ninguna capa; ADR-0023)
│                 drivers/{proto,go,jvm}/ (Go y Java; con internal/lib/ en Go y lib/ en Java) · shell/ (Tauri 2 en Rust, con el PDF; con crates/)
├─ tests/{unit,contract,integration,chaos,e2e,bench,fixtures}/
├─ documentation/  scripts/  docker/  build/  .github/workflows/
└─ CLAUDE.md · angular.json · src/backend/shell/tauri.conf.json · tsconfig*.json · eslint.config.js · .nvmrc
```

**Decisión de estructura**: monolito modular con límites verificados en CI; `tsconfig.node.json` (main, engine-host, domain, application, infrastructure, plugins, lib, shared) y `tsconfig.web.json` (renderer y shared, sin `@types/node`).

## Fases de diseño

- **Fase 0 (investigación)**: `research.md` ya contiene las decisiones de stack y alternativas (el original eligió Electron+Node; la feature 012 lo reemplaza por Tauri + sidecar Node). NC-001.1 a NC-001.16 están resueltas (ver `spec.md`); no queda nada pendiente.
- **Fase 1 (diseño)**: `data-model.md` (identificadores, estados, esquema canónico, valores canónicos, App DB), `contracts/` (Zod e IPC), `quickstart.md`.

## Seguimiento de complejidad

| Desviación | Por qué se necesita | Alternativa más simple rechazada porque |
|---|---|---|
| 3 procesos + `worker_threads` | Aislar fallas de drivers nativos y habilitar paralelismo de CPU | Un solo proceso no sobrevive a OOM/segfault de un driver |
| Contratos Zod en `shared/contracts` + tipos de dominio separados | El dominio no puede depender de Zod | Un único tipo compartido acopla `domain` a la validación |
| Plugin por motor | Open/Closed: agregar motores sin tocar el núcleo | `switch` por motor viola la constitución (II) |
