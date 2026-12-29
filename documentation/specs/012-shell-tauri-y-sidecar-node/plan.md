# Plan de implementación: Shell Tauri 2 con sidecar Node

**Rama**: `012-shell-tauri-y-sidecar-node` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: nada para los spikes. La Fase 1 depende de 001 Fases 1–2 y de 001 T031 (`ipc.ts`) (ajustado 2026-12-28, Analyze, AN-30). **Reemplaza** la Fase 0/1 de la feature 001 donde esta usa Electron (ver `.specify/memory/supersede.md`). Debe estar resuelta antes de implementar 001 Fases 3–5 (hasta el hardening del WebView), Fase 7 (empaquetado, firma y release) y Fase 10 (cierre), según la numeración de `documentation/specs/001-fundacion-plataforma/tasks.md`, y antes de las partes de 002 (PDF) y 003 (vault) que dependían de Electron.

## Resumen
Un shell Rust mínimo (Tauri 2) aloja el Angular en el WebView del SO y supervisa un sidecar Node (`core`) que contiene lo que era el proceso `main`. `core` lanza el sidecar `engine` (Node, con `worker_threads`) y, según los motores del Run, los sidecars de drivers Go (feature 011) y Java (feature 014). Se verifica primero con **spikes** y recién después se reescriben los documentos de 001. En Linux x64 los spikes ya están medidos y sus ADR aceptados (Gerardo, 2026-12-29): la Fase 1 puede arrancar ahí.

## Modelo de procesos (reemplaza §4.6)

```
┌──────────── WEBVIEW (WebView2 / WebKitGTK) ───────────────────────┐
│ Angular 22 — sin Node. Solo `tauri-bridge.ts` → comandos permitidos │
└───────────────▲──────────────────────────────────────────────────┘
                │ comandos Tauri (lista cerrada, capacidades mínimas)
┌───────────────┴──────────── SHELL (Rust, src/backend/shell) ──────┐
│ Ventana · relay validado · supervisor de `core` · instancia única   │
│ Clave del vault (almacén del SO) · updater · maquetador PDF (hijo)  │
└───────────────▲──────────────────────────────────────────────────┘
                │ mensajes enmarcados + Zod + protocolVersion
┌───────────────┴──────────── CORE (Node 24, sidecar) ──────────────┐
│ Composition root · controladores IPC · Supervisor del engine         │
│ TraceStore (único escritor) · SecretVault · Settings · ReportBuilder │
└───────────────▲──────────────────────────────────────────────────┘
                │ mensajes enmarcados (credenciales solo en StartRun/ResumeRun)
┌───────────────┴──────────── ENGINE (Node 24, sidecar) ────────────┐
│ Orquestador del Run · chunks · Load Governor · worker_threads       │
│  ├─ dbm-driver-go: SQL Server, HANA, Firebird; bombeo, Probe, SSH   │
│  └─ dbm-driver-jvm (Java 25, jlink): Db2, Informix, ASE, Teradata,  │
│     Oracle < 12.1, Access, Excel (feature 014)                      │
└────────────────────────────────────────────────────────────────────┘
```

Un **único binario Node** se lanza con dos puntos de entrada (`core.js`, `engine.js`): una sola descarga verificada por plataforma, menos peso (NC-012.6).

**Quién supervisa a quién**: el shell vigila a `core` (reinicio y clasificación); `core` lanza y vigila a `engine`; `engine` lanza y vigila a los drivers (contrato de la 011; §15.4 intacto). Si el shell muere, todos mueren con él (FR-008).

Qué hace cada lenguaje y por qué: `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md` (constitución, Art. XII).

## Ajuste de la matriz de §4.2

| Capa | Cambio |
|---|---|
| `domain`, `application`, `infrastructure`, `plugins`, `engine-host`, `shared` | **Sin cambios** respecto de la matriz de §4.2, salvo la fila `lib` agregada en 1.10.0: `application`, `infrastructure`, `plugins`, `engine-host` y `main` pueden importar `lib`; `domain`, `renderer` y `shared` no; `lib` no importa nada de la app (aclarado en 1.10.1) |
| `main` | Pasa a ser el entrypoint de `core` (`src/backend/main/`); sigue siendo el único que compone todo salvo `renderer` |
| `preload` | **Desaparece** |
| `renderer` | Importa solo `shared` **y** el adaptador `tauri-bridge.ts` (única importación permitida de `@tauri-apps/api`) |
| `src/backend/shell/` (nuevo) | Rust; no importa nada del código TypeScript de `src/backend/` ni de `src/frontend/`; comparte solo el esquema de mensajes generado desde `src/backend/shared/contracts/` (NC-012.5) |
| `src/backend/shell/crates/` (1.10.0, ADR-0023) | Crates genéricos y agnósticos del *workspace* (supervisor de procesos hijos, maquetación de tablas del PDF, tramas del protocolo): no dependen de `tauri` ni de crates de la app; lo controla 015 T033(d) |
| `src/backend/shell/app-crates/<crate>/` (1.10.1, hallazgo 31) | Crates propios de la app (almacén de claves, lanzar `core`, manifiesto, la parte del PDF que conoce el reporte): pueden depender de `tauri` y de `crates/`; la CLI de 016 los reutiliza. `crates/` nunca depende de ellos |

## Contexto técnico
**Lenguajes**: TypeScript estricto (core, engine, renderer), Rust (shell y PDF, mínimo), Go (drivers, feature 011), Java 25 (drivers JDBC, feature 014).
**Dependencias**: Tauri 2.x, Angular 22.x + Material/CDK + NgRx Signals, Zod 4, `pino`, `better-sqlite3` (sobre Node normal), Node 24.21.0 oficial.
**Pruebas**: Vitest con Node normal (sin `ELECTRON_RUN_AS_NODE`); tests Rust del shell (`cargo test`); E2E de la app construida (WebDriver para Tauri: verificar en S4); canarios de fugas; prueba de procesos huérfanos.
**Plataforma**: Windows 10 1809+/11 y Server 2016+ (x64), Windows 10+/11 ARM64 (Node: ARM64 es *Tier 2*) y Linux según NC-012.1 (x64, ARM64). Pruebas en Windows 10 22H2 y 11.
**Restricciones**: Art. II (matriz), III–VI, IX (documentación en Rust también).

## Verificación de la constitución (v1.12.2)
Arts. I a XX (ajustado 2026-12-29, segundo Analyze).

| Principio | Estado | Nota |
|---|---|---|
| II. Arquitectura limpia | ✅ con ajuste | Matriz ajustada arriba; NC-012.5 resuelta (comandos tipados generados) |
| II. Módulos genéricos y agnósticos (1.10.0, ADR-0023) | ✅ | Lo que el shell puede hacer sin conocer el dominio (supervisor de procesos hijos, maquetación de tablas del PDF) va en un crate de `src/backend/shell/crates/<módulo>/` (y lo propio de la app en `shell/app-crates/`); la API de Tauri solo la toca el shell y `tauri-bridge`, y `core` habla con el shell por el puerto `ShellChannel` (1.10.1); en TypeScript, el protocolo enmarcado y las utilidades genéricas de `core` y `engine` van en `src/backend/lib/` |
| V. Seguridad por defecto | ✅ con verificación en Etapa 0 | Los spikes S3–S4 midieron FR-004 y FR-006 en Linux x64 (ADR-0007 y 0008, aceptados para esa plataforma); en Windows siguen pendientes de persona. Cada fila de FR-004 figura «a verificar» hasta su test E2E |
| IX. Clean Code + documentación | ✅ | Aplica a Rust |
| X. Alcance exacto | ✅ | Solo se reemplaza lo listado en `.specify/memory/supersede.md` |
| XII. Drivers políglotas | ✅ | El shell Rust y su maquetador PDF (proceso hijo del mismo binario) no son sidecars de drivers; mantenidos por agentes con guía y gates (NC-011.6) |
| XVIII. Patrones de diseño | ✅ | Adapter por plataforma para el almacén de claves del SO (Strategy por registro si hay tres o más); Facade en `tauri-bridge.ts`; Supervisor de procesos hijos. Sin `static mut` ni `lazy_static` con estado mutable en Rust |
| XIX. SDD/ODD | ✅ | Se construye por SDD; el protocolo enmarcado y los comandos Tauri tipados son contratos (cambiarlos corta a SDD); un defecto del shell contra FR-004 va por ODD con una prueba E2E que lo reproduce |
| XIII. Eficiencia algorítmica (015 FR-045) | ✅ | Sin funciones que dependan de las filas. Los comandos se generan en O(n) con n = canales; el manifiesto se verifica en O(n) con n = archivos y lectura por bloques; el relay y el maquetador PDF son O(n) en el tamaño del mensaje o del reporte, con tope de trama y de memoria |
| XX. Equipo de agentes (015 FR-044) | ✅ | Implementa `expert-shell-rust` el shell, las claves, el PDF y el updater; `expert-core-ts`, `core`, `engine` y el protocolo; `expert-frontend-angular`, `tauri-bridge`; `expert-platform-ops`, empaquetado y CI |

## Seguimiento de complejidad
| Desviación | Por qué | Alternativa rechazada |
|---|---|---|
| Cuatro lenguajes (TS, Rust, Go, Java) | Tauri exige Rust (shell y PDF, nunca drivers); Go y Java para los drivers de la matriz de `asignacion-de-lenguajes.md`; TS conserva lo especificado | Reescribir el núcleo en Rust: costo alto sin beneficio medido (decisión del usuario, opción 1) |
| Dos procesos Node + shell | Aislamiento de §4.6 | Un solo proceso: un fallo del motor tumba el plano de control |

## Riesgos
- **R-1**: Un equipo sin actualizaciones de WebKitGTK queda por debajo del mínimo de Angular 22 (NC-012.8): se detecta al arrancar (SC-005).
- **R-2**: Procesos huérfanos tras un cierre forzado (SC-002).
- **R-3**: Empaquetado de `better-sqlite3` como módulo nativo junto al Node del sidecar y reinstalación NSIS (issue conocido).
- **R-4**: Dos renderizadores del reporte (HTML en TS, PDF en Rust) pueden divergir: mismo esquema JSON y tests *golden* (FR-015).
- **R-5**: Un `console.log` o librería que escriba en `stdout` corrompe el protocolo: FR-005 (a) y (b).
- **R-5b**: Contradicción aparente con «los secretos no pasan por el shell»: el shell toca solo la clave maestra y, como bytes opacos de paso, lo que el usuario tipea (NC-012.9, ADR-0010); nada vuelve al WebView.
- **R-6**: El código Rust crece (shell, vault, PDF, updater, comandos generados) y lo mantienen agentes de IA: el conocimiento vive en `src/backend/shell/CLAUDE.md`, el toolchain fijado y los gates de CI (NC-011.6). Una persona custodia claves y aprueba releases.
