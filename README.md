# DBMigrator — Especificación en formato Spec-kit (SDD)

Conversión de *DBMigrator — Especificación de Ejecución v5.1.0* (2.882 líneas) al formato de [github/spec-kit](https://github.com/github/spec-kit). **Todo el texto técnico original se conservó sin modificar** (archivos con encabezado «Fuente: … Texto sin modificar»); lo redactado a mano son `constitution.md`, `CLAUDE.md`, `documentation/handoff.md`, `documentation/ROADMAP.md`, `documentation/ESTADO-VIGENTE.md`, `.claude/` (agentes, comandos y permisos), `.github/` (workflows, plantilla de PR, Dependabot), `infra/` (Terraform de AWS), `scripts/` (scripts de CI) y por feature `spec.md`, `plan.md`, `quickstart.md`, `tasks.md` (y algunos `data-model.md`). Las inconsistencias del original **no se corrigieron** en el texto fuente: se marcaron como `[NEEDS CLARIFICATION: NC-x.y]` y hoy están todas resueltas (`[RESUELTO …]`); las cerradas por «opción recomendada» esperan ratificación (ver [documentation/DECISIONS.md](documentation/DECISIONS.md)). Los archivos redactados a mano pasaron por una revisión contra el original (ver [documentation/REVISION.md](documentation/REVISION.md)).

## Spec-kit (comandos /speckit-*)

Los comandos `/speckit-*` ya vienen instalados en el repo (`.claude/skills/` y `.specify/`), así que no hace falta instalar nada para usarlos. El ciclo SDD es `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement` → `/speckit-converge`.

Para reinstalar o actualizar los comandos, corré `make speckit-init`. Versiones, cómo subirlas y problemas frecuentes: [`documentation/speckit.md`](documentation/speckit.md).

## Features y orden de dependencia

| # | Feature | Origen en el spec |
|---|---|---|
| [001](documentation/specs/001-fundacion-plataforma/spec.md) | Fundación de la plataforma | Fases 0, 1, 13, 15 |
| [002](documentation/specs/002-trazabilidad-y-reportes/spec.md) | Trazabilidad y reportes | Fases 2, 10, 11 |
| [003](documentation/specs/003-conexiones-y-credenciales/spec.md) | Conexiones y credenciales | Fase 3 |
| [004](documentation/specs/004-plugins-y-mapeo-de-tipos/spec.md) | Plugins y mapeo de tipos | Fases 3–5, 14 |
| [005](documentation/specs/005-compatibilidad-sqlserver-2008/spec.md) | Compatibilidad SQL Server 2008+ | §29 |
| [006](documentation/specs/006-plan-mapeo-opciones-y-revision/spec.md) | Plan, mapeo, opciones y revisión | Fases 6–9, 12 |
| [007](documentation/specs/007-motor-de-migracion/spec.md) | Motor de migración | Fases 6–8, 11, 12 |
| [008](documentation/specs/008-integridad-de-datos/spec.md) | Integridad de datos | §9.6 |
| [009](documentation/specs/009-produccion-segura/spec.md) | Producción segura | §22 |
| [010](documentation/specs/010-experiencia-de-usuario/spec.md) | Experiencia de usuario | §27, §11.0–11.1 |
| [011](documentation/specs/011-drivers-nativos-go-rust/spec.md) | Drivers nativos Go y documentación por función | **Añadida** (no está en el original; extiende §2.2/§7.1) |
| [012](documentation/specs/012-shell-tauri-y-sidecar-node/spec.md) | Shell Tauri 2 con sidecar Node (reemplaza Electron) | **Añadida** (reemplaza partes de §2, §4, §10, §12; ver `.specify/memory/supersede.md`) |
| [013](documentation/specs/013-motores-ampliados/spec.md) | Motores ampliados: nube, Db2, SAP ASE, Informix, Teradata, HANA, Firebird, Access, dBase/FoxPro, Excel | **Añadida** (etapas 7 a 10 de `documentation/ROADMAP.md`; amplía §1) |
| [014](documentation/specs/014-sidecar-java/spec.md) | Sidecar Java para drivers JDBC | **Añadida** (cambia la asignación de lenguajes y drivers de 011/013; ADR-0003) |
| [015](documentation/specs/015-calidad-pruebas-docker/spec.md) | Calidad de código, pruebas adversariales, Docker, OWASP y documentación | **Añadida** (transversal: rige para todas las features desde la Fase 0) |
| [016](documentation/specs/016-cli-programacion-y-plantillas/spec.md) | CLI headless, programación de corridas y plantillas de plan | **Añadida** (Etapa 12) |
| [017](documentation/specs/017-migracion-incremental/spec.md) | Migración incremental: carga inicial, deltas y corte | **Añadida** (Etapa 12) |
| [018](documentation/specs/018-comparador-y-estimador/spec.md) | Comparador de esquemas y datos, y estimador de tiempo y volumen | **Añadida** (Etapa 12) |
| [019](documentation/specs/019-mapeo-a-destino-existente/spec.md) | Mapeo a un destino existente | **Añadida** (Etapa 12) |

**Empezá por [`documentation/ESTADO-VIGENTE.md`](documentation/ESTADO-VIGENTE.md)** (lo que rige hoy en una página). El orden de implementación, por etapas y sin recortes de alcance, está en [`documentation/ROADMAP.md`](documentation/ROADMAP.md): todo el sistema se desarrolla completo, con todos sus motores y los cuatro lenguajes (TS, Go, Java y Rust). La 012 (Tauri) y la 015 (calidad, Docker, OWASP) arrancan en la Etapa 0; la 011 (drivers Go: SQL Server en todas sus versiones, HANA y Firebird) y la 014 (sidecar Java) entran en sus etapas; la 013 suma los motores ampliados. **Texto fuente reemplazado: ver [`.specify/memory/supersede.md`](.specify/memory/supersede.md).** CI/CD: [`documentation/ci-cd.md`](documentation/ci-cd.md).

## Nota sobre los criterios de aceptación

El original no enumera los `AC-F<fase>-<n>`; en `tasks.md` se numeraron por orden de aparición en cada fase. Es una asignación de la conversión.

## Aclaraciones

No quedan marcas `[NEEDS CLARIFICATION]` abiertas. Las pendientes de ratificación están en [documentation/DECISIONS.md](documentation/DECISIONS.md).

## Mapa «sección original → archivo»

| Sección original | Archivo |
|---|---|
| encabezado | `documentation/00-encabezado-y-versiones-del-spec-original.md` |
| §1 | `documentation/01-vision-y-alcance.md` |
| §18 | `documentation/02-plan-por-fases-original.md` |
| §21 | `documentation/03-riesgos-y-mitigaciones.md` |
| §30 | `documentation/04-glosario.md` |
| §0 | `.specify/memory/anexos/A-uso-del-documento.md` |
| §19 | `.specify/memory/anexos/B-convenciones-para-claude-code.md` |
| §20 | `.specify/memory/anexos/C-definition-of-done.md` |
| §25 | `.specify/memory/anexos/D-clean-code.md` |
| §28 | `.specify/memory/anexos/E-errores-frecuentes-y-guardas.md` |
| §2, §3 | `documentation/specs/001-fundacion-plataforma/research.md` |
| §6 (encabezado), §6.1, §6.3, §6.4, §6.5, §14 | `documentation/specs/001-fundacion-plataforma/data-model.md` |
| §6.2 | `documentation/specs/001-fundacion-plataforma/contracts/contratos-zod-principales.md` |
| §12 | `documentation/specs/001-fundacion-plataforma/contracts/ipc-y-protocolo-engine.md` |
| §4 | `documentation/specs/001-fundacion-plataforma/implementation-details/arquitectura-y-procesos.md` |
| §5 | `documentation/specs/001-fundacion-plataforma/implementation-details/estructura-del-repositorio.md` |
| §10.1, §10.9 | `documentation/specs/001-fundacion-plataforma/implementation-details/hardening-electron-y-cadena-de-suministro.md` |
| §13 | `documentation/specs/001-fundacion-plataforma/implementation-details/logging.md` |
| §17 | `documentation/specs/001-fundacion-plataforma/implementation-details/build-empaquetado-ci.md` |
| §26 | `documentation/specs/001-fundacion-plataforma/implementation-details/ciclo-de-vida-de-la-app.md` |
| §16 | `documentation/specs/001-fundacion-plataforma/implementation-details/estrategia-de-testing.md` |
| §23 | `documentation/specs/002-trazabilidad-y-reportes/data-model.md` |
| §24 | `documentation/specs/002-trazabilidad-y-reportes/implementation-details/reporte-final.md` |
| §11.9, §11.10, §15.7 | `documentation/specs/002-trazabilidad-y-reportes/implementation-details/pantallas-resultados-historial-y-diagnostico.md` |
| §10.2, §10.3, §10.4, §10.5, §10.7, §10.8 | `documentation/specs/003-conexiones-y-credenciales/implementation-details/seguridad-de-credenciales-y-transito.md` |
| §9.9, §11.2, §27.5 «Paso 1 — Conexiones» | `documentation/specs/003-conexiones-y-credenciales/implementation-details/ux-conexion-y-confirmacion-segura.md` |
| §1.2 | `documentation/specs/004-plugins-y-mapeo-de-tipos/research.md` |
| §7.0, §7.1 | `documentation/specs/004-plugins-y-mapeo-de-tipos/contracts/puertos-del-plugin-de-dialecto.md` |
| §8 | `documentation/specs/004-plugins-y-mapeo-de-tipos/data-model.md` |
| §7.2, §7.3, §7.4 | `documentation/specs/004-plugins-y-mapeo-de-tipos/implementation-details/reglas-obligatorias-de-conectores.md` |
| §7.5 | `documentation/specs/004-plugins-y-mapeo-de-tipos/implementation-details/buenas-practicas-por-motor.md` |
| §7.6 | `documentation/specs/004-plugins-y-mapeo-de-tipos/implementation-details/guia-para-agregar-un-motor.md` |
| §29.2, §29.6 | `documentation/specs/005-compatibilidad-sqlserver-2008/data-model.md` |
| §29 (encabezado), §29.1, §29.3, §29.4, §29.5, §29.7, §29.8, §29.9, §29.10 | `documentation/specs/005-compatibilidad-sqlserver-2008/implementation-details/sqlserver-2008-en-adelante.md` |
| §11.6 | `documentation/specs/006-plan-mapeo-opciones-y-revision/contracts/migration-options.md` |
| §11.3, §11.4, §11.5, §11.7 | `documentation/specs/006-plan-mapeo-opciones-y-revision/implementation-details/pantallas-seleccion-mapeo-opciones-revision.md` |
| §11.11, §11.12 | `documentation/specs/006-plan-mapeo-opciones-y-revision/implementation-details/centro-de-configuracion.md` |
| §9.12, §9.13, §10.6 | `documentation/specs/006-plan-mapeo-opciones-y-revision/implementation-details/filtros-y-objetos-programaticos.md` |
| §27.5 «Paso 2 — Objetos», §27.5 «Paso 3 — Mapeo», §27.5 «Paso 4 — Opciones», §27.5 «Paso 5 — Revisión y confirmación» | `documentation/specs/006-plan-mapeo-opciones-y-revision/implementation-details/ux-pasos-2-a-5.md` |
| §9.4 | `documentation/specs/007-motor-de-migracion/research.md` |
| §9.1 | `documentation/specs/007-motor-de-migracion/contracts/interfaz-migration-engine.md` |
| §9 (encabezado), §9.2, §9.3, §9.5, §9.7, §9.8 | `documentation/specs/007-motor-de-migracion/implementation-details/fases-pipeline-y-rendimiento.md` |
| §9.10, §9.11, §15.6 | `documentation/specs/007-motor-de-migracion/implementation-details/recuperacion-idempotencia-y-rollback.md` |
| §15 (encabezado), §15.1, §15.2, §15.3, §15.4, §15.5 | `documentation/specs/007-motor-de-migracion/implementation-details/robustez-y-contingencias.md` |
| §11.8 | `documentation/specs/007-motor-de-migracion/implementation-details/ejecucion-y-barra-de-progreso.md` |
| §27.5 «Ejecución» | `documentation/specs/007-motor-de-migracion/implementation-details/ux-ejecucion.md` |
| §9.6 | `documentation/specs/008-integridad-de-datos/implementation-details/validacion-de-integridad.md` |
| §22 | `documentation/specs/009-produccion-segura/implementation-details/migraciones-sobre-bases-productivas.md` |
| §27 (encabezado), §27.1, §27.2, §27.3, §27.4, §27.6, §27.7, §27.8, §27.9, §27.10 | `documentation/specs/010-experiencia-de-usuario/implementation-details/ux-sistema-de-diseno.md` |
| §11.0, §11.1, §27.5 «Inicio» | `documentation/specs/010-experiencia-de-usuario/implementation-details/layout-general-e-inicio.md` |
| §27.5 (encabezado), §27.5 «Resultados», §27.5 «Historial», §27.5 «Configuración» | `documentation/specs/010-experiencia-de-usuario/implementation-details/ux-resultados-historial-configuracion.md` |
