# DBMigrator

Aplicación de escritorio para migrar bases de datos entre motores, con trazabilidad completa, verificación de integridad y protecciones para bases de producción. La interfaz va en español de Argentina.

## Estado

Etapa 1 en curso en Linux x64 (ver [`documentation/ROADMAP.md`](documentation/ROADMAP.md)). La preparación (Fase 1 de la 001) está hecha: hay entorno Docker, controles de `make verify`, `npm run verify` y el proyecto de pruebas unitarias. Ya existe la primera pantalla de Angular (015 T022): un encabezado con el nombre del producto, que sirve `make dev-web`. No tiene funciones todavía, así que no es una app para usar. Las brechas abiertas por plataforma están en [`documentation/ANALISIS-DE-BRECHAS.md`](documentation/ANALISIS-DE-BRECHAS.md).

## Requisitos

- Docker, con `docker compose`. Todo corre dentro del contenedor `dev` (`docker/compose.yaml`).
- `make`.
- Node 24.21.0, solo si trabajás fuera del contenedor.

No hace falta ninguna cuenta paga para validar.

## Inicio rápido

Desde la raíz del repositorio:

```bash
make help     # lista los targets (corre en tu máquina, sin Docker)
make verify   # controles de la etapa, dentro de Docker
make db-up    # levanta PostgreSQL, MySQL, MariaDB y SQL Server 2022 de prueba (Docker, solo en 127.0.0.1)
make dev-web      # Angular en http://127.0.0.1:4200 (Docker; el puerto se publica solo en 127.0.0.1)
make dev-gallery  # galería de componentes de shared-ui en http://127.0.0.1:4200 (mismo puerto que dev-web: no corren a la vez)
make test-e2e-web # prueba en Chromium contra make dev-web: levanta el servidor y lo baja al terminar
make test-tla     # modelos tla-ts de los diseños concurrentes (Docker)
```

`make verify` corre lo que existe en esta etapa y avisa, en una línea, cada parte que omite. Los targets que todavía no tienen código fallan con un mensaje que dice qué tarea los habilita.

`make test-e2e-web` construye la primera vez la imagen `e2e`, que trae Chromium fijado y pesa unos 600 MB.

## Estructura

| Carpeta | Qué contiene |
|---|---|
| `documentation/` | Specs, ADR, registros de trabajo y la documentación del proyecto. |
| `docker/` | Imagen `dev` y servicios de prueba (`compose.yaml`). |
| `scripts/` | Controles de calidad en TypeScript, `scripts/dev/` (entorno y controles) y `scripts/ci/` (scripts de CI). Ver [`scripts/README.md`](scripts/README.md). |
| `package.json`, `tsconfig*.json`, `vitest.config.ts`, `eslint.config.js` | Dependencias, scripts de npm y configuración de TypeScript, Vitest y ESLint. |
| `infra/` | Terraform de AWS (`infra/aws/`). |
| `spikes/` | Exploraciones de la Etapa 0. No son producto. |
| `.github/` | Workflows de CI. |
| `.specify/` | Spec-kit: constitución, plantillas y comandos. |
| `.claude/` | Agentes y comandos para Claude Code. |
| `src/frontend/`, `src/backend/` | Código de la app. Tiene la primera pantalla de Angular (ver [`src/frontend/README.md`](src/frontend/README.md)). En `src/backend/` ya hay: estados del Run e identificadores (`domain/`), `Result` (`shared/`), el contrato del IPC renderer ⇄ core (`shared/contracts/ipc.ts`, con su router y su borde en `main/ipc/`, hoy solo `app:getInfo`) y el protocolo core ⇄ engine (`engine-host/protocol.ts`, con los mensajes que ya tienen payload definido), los sidecars `core` (`main/`) y `engine` (`engine-host/`), con su canal enmarcado ([`lib/framing/`](src/backend/lib/framing/README.md)), la guarda de stdout, el vigía del padre de `engine` y el cierre con tope de `engine` desde `core` (012 T005; el reinicio de `engine` es de 001 T025 (b) y el empaquetado, de 001 T021), los puertos `Clock`, `IdGenerator` y `Logger` (`application/ports/`), el reloj y los identificadores (`infrastructure/system/`), el generador de UUID v7 ([`lib/uuid/`](src/backend/lib/uuid/README.md)), la espera cancelable ([`lib/abort/`](src/backend/lib/abort/README.md)) y la autorización de las operaciones que escriben en una base: los puertos que escriben extienden `DatabaseMutationPort` y reciben un `Permit`, que solo sale de `OperationAuthorizer.authorize` (ADR-0034, propuesto y pendiente de ratificación); `check:forbidden` controla la marca y los permisos. `core` arranca en orden (logs, carpeta de datos con su bloqueo, App DB migrada y tomada en exclusiva, vault, IPC) y, al cerrar o si un paso falla, deshace lo arrancado en orden inverso; la App DB propia de la app es `dbmigrator.db`, dentro de la carpeta de datos del usuario. El resto son carpetas vacías (`.gitkeep`) que llenan las tareas siguientes. `src/backend/tla-tsTest/` guarda los modelos de `tla-ts`; hoy solo tiene sus fixtures (ver [`src/backend/tla-tsTest/README.md`](src/backend/tla-tsTest/README.md)). |
| `tests/` | Pruebas: `tests/unit/` (el código de `src/backend/` y los controles de `scripts/`), `tests/e2e/` (web en Chromium) y `tests/support/` (dobles y ayudas). El resto llega con cada feature. |

## Pruebas

- `make verify` corre actionlint, terraform (fmt y validate), shellcheck, gitleaks (si la imagen lo trae), el control de lecciones de `CLAUDE.md`, el de Spec-kit, el de archivos congelados, el de bloqueos de publicación en `.claude/settings.json`, los de los pines de Chromium y de `tla-ts`, y `make test-tla`. Todo está en `scripts/dev/verify.sh`. Si hay `package.json`, también corre `npm run verify` y `check:docs`.
- `npm run verify` encadena lint, tipos, capas con dependency-cruiser, knip, `check:forbidden`, cobertura de las pruebas unitarias y nativas (`test:coverage`), pruebas de componentes de Angular (`test:components`: la pantalla, el tema, la i18n y el átomo de botón) e inventario de pruebas.
- `make test-unit` corre las pruebas unitarias (`npm run test`, con `npm ci` previo). Hoy cubren el código de `src/backend/` y los controles de `scripts/`.
- `make test-e2e-web` corre las pruebas de `tests/e2e/` en Chromium: consola, red y axe-core contra `make dev-web`, en claro y en oscuro; la CSP estricta sobre el build de producción; y la galería de componentes (`gallery.spec.ts` y `gallery-tabs.spec.ts`), que sirve su propio build desde el disco y no usa `make dev-web`. No reemplaza a `make test-e2e` (tauri-driver, pendiente: 015 T011). Cómo falla y dónde queda la evidencia: [`documentation/pruebas.md`](documentation/pruebas.md#prueba-web-en-chromium).
- `make test-tla` corre los modelos de `tla-ts` de `src/backend/tla-tsTest/` (verificación de diseños concurrentes). Todavía no hay modelos reales: solo corren los fixtures, y lo avisa.
- `make test-integration` y `make bench` ya corren; avisan si todavía no hay pruebas. `make test-mutation` sigue pendiente (001 T034 y 015 T010). Los indica `make help`.
- Los controles de `scripts/` (`check:forbidden`, `test:inventory`, `typecheck`, `mutation-score`) y cómo sumar excepciones o motores: [`scripts/README.md`](scripts/README.md).
- `check:docs` exige TSDoc (resumen, parámetros, retorno, errores) en cada función de `src/`, `scripts/` y la raíz. `make verify` lo corre aparte de `npm run verify`. Con `make verify SKIP_DOCS=1` se omite con un aviso: solo sirve en el árbol de un experto, y en CI es falla.
- La guía de pruebas, con las pruebas de escala, está en [`documentation/pruebas.md`](documentation/pruebas.md).

## Documentación

- [Estado vigente](documentation/ESTADO-VIGENTE.md): lo que rige hoy, en una página.
- [Hoja de ruta](documentation/ROADMAP.md): etapas y orden de implementación.
- [Arquitectura](documentation/arquitectura.md): diagramas C4 (pendiente: 015 T020).
- [Decisiones (ADR)](documentation/DECISIONS.md): índice de decisiones y aclaraciones.
- [Seguridad](documentation/SECURITY.md) y [matriz de pruebas](documentation/TEST_MATRIX.md): esqueletos, completados por las tareas que indican.
- [Docker y excepciones](documentation/docker-excepciones.md) y [CI/CD](documentation/ci-cd.md).
- [Progreso](documentation/PROGRESS.md), [handoff](documentation/handoff.md) e [ideas](documentation/IDEAS.md).
- [Reglas para agentes](CLAUDE.md) y [constitución](.specify/memory/constitution.md).
- Onboarding, glosario vivo y guía de Docker: pendiente (015 T020).

## Cómo contribuir

- Todo cambio va a la rama `gerardo`. Gerardo decide las fusiones a `develop` y `master`; no abras PR contra esas ramas.
- Antes de empujar: `git fetch origin gerardo` y, si la rama remota avanzó, `git merge --no-edit origin/gerardo`.
- Funcionalidad nueva o cambio de contrato: SDD (spec, plan, tareas, implementación). Defecto contra la spec vigente: ODD. Ver [ADR-0018](documentation/adr/0018-metodologia-sdd-y-odd.md).
- El código de producto se implementa con `claude --agent orchestrator` (Art. XX).
- Un cambio que modifica lo que describe este README o un `README.md` de módulo lo actualiza en la misma fusión.

## Licencia

Propietaria, de uso interno (NC-001.13). Todavía no hay archivo `LICENSE`.

## Especificación (Spec-kit)

Los comandos `/speckit-*` ya vienen instalados en el repo (`.claude/skills/` y `.specify/`). El ciclo SDD es `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement` → `/speckit-converge`.

Para reinstalar o actualizar los comandos, corré `make speckit-init`. Versiones, cómo subirlas y problemas frecuentes: [`documentation/speckit.md`](documentation/speckit.md).

### Features y orden de dependencia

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

El orden de implementación, por etapas y sin recortes de alcance, está en [`documentation/ROADMAP.md`](documentation/ROADMAP.md). El texto fuente reemplazado está en [`.specify/memory/supersede.md`](.specify/memory/supersede.md).

### Nota sobre los criterios de aceptación

El original no enumera los `AC-F<fase>-<n>`; en `tasks.md` se numeraron por orden de aparición en cada fase. Es una asignación de la conversión.

### Aclaraciones

No quedan marcas `[NEEDS CLARIFICATION]` abiertas. Las pendientes de ratificación están en [documentation/DECISIONS.md](documentation/DECISIONS.md).

## Mapa «sección original → archivo»

Este mapa es la trazabilidad entre el texto original (congelado) y los archivos de la conversión.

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
