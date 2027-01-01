# DBMigrator

Aplicación de escritorio para migrar bases de datos entre motores, con trazabilidad completa, verificación de integridad y protecciones para bases de producción. La interfaz va en español de Argentina.

## Estado

Etapa 1 en curso en Linux x64 (ver la [hoja de ruta](documentation/ROADMAP.md)). **Todavía no es una app para usar: no migra datos.**

- Hay entorno Docker, controles de calidad, la base de la UI en Angular y los sidecars `core` y `engine`, que ya se hablan.
- La app de escritorio (Tauri) está escrita, pero todavía no está en el repositorio compartido.
- Las brechas abiertas por plataforma están en el [análisis de brechas](documentation/ANALISIS-DE-BRECHAS.md).

Qué existe y qué es solo diseño: [arquitectura](documentation/arquitectura.md).

## Requisitos

- Git.
- Docker, con `docker compose`. Todo corre dentro de contenedores.
- `make`.
- Node 24.21.0, solo si trabajás fuera del contenedor.

No hace falta ninguna cuenta paga para validar.

## Inicio rápido

Desde la raíz del repositorio:

```bash
make help     # lista los targets (no usa Docker)
make verify   # controles de la etapa, dentro de Docker
make dev-web  # Angular en http://127.0.0.1:4200
```

Otros targets que ya funcionan:

```bash
make db-up        # PostgreSQL, MySQL, MariaDB y SQL Server 2022 de prueba, solo en 127.0.0.1
make dev-gallery  # galería de componentes, en el mismo puerto que dev-web (no corren a la vez)
make test-e2e-web # pruebas en Chromium; la primera vez construye la imagen e2e (unos 600 MB)
make test-tla     # modelos tla-ts de los diseños concurrentes
```

Los targets que todavía no tienen código fallan con un mensaje que dice qué tarea los habilita. El paso a paso del primer día está en [onboarding](documentation/onboarding.md).

## Estructura

| Carpeta o archivo | Qué contiene |
|---|---|
| `src/frontend/` | UI en Angular ([README](src/frontend/README.md)). |
| `src/backend/` | Todo lo demás: capas TypeScript, sidecars `core` y `engine` ([arquitectura](documentation/arquitectura.md)). |
| `tests/` | Pruebas unitarias, E2E web, vectores dorados y ayudas. |
| `documentation/` | Specs, ADR, guías y registros de trabajo. |
| `docker/` | Imágenes y servicios de prueba ([guía](documentation/docker.md)). |
| `scripts/` | Controles de calidad, entorno y CI ([README](scripts/README.md)). |
| `infra/` | Terraform de AWS. |
| `spikes/` | Exploraciones de la Etapa 0. No son producto. |
| `.github/` | Workflows de CI. |
| `.devcontainer/` | Contenedor de desarrollo para el editor. |
| `.specify/` | Spec-kit: constitución, plantillas y scripts. |
| `.claude/` | Agentes, comandos y skills de Claude Code. |
| `package.json`, `tsconfig*.json`, `vitest.config.ts`, `eslint.config.js` | Dependencias y configuración de TypeScript, Vitest y ESLint. |

## Pruebas

| Comando | Qué corre |
|---|---|
| `make verify` | Todos los controles de la etapa, incluidos `npm run verify`, `check:docs` y los modelos `tla-ts`. Avisa cada parte que omite. |
| `make test-unit` | Pruebas unitarias. |
| `make test-integration` | Pruebas de integración. Avisa si todavía no hay. |
| `make test-e2e-web` | Pruebas web en Chromium. |
| `make test-tla` | Modelos de diseños concurrentes. |
| `make test-mutation` | Mutación de TypeScript, con un mínimo por capa. Es lenta; con `LAYER=<capa>` (por ejemplo `LAYER=lib`) muta una sola capa. Con `LANG_TARGET=go`, `java` o `rust` falla y nombra la tarea que lo habilita. Detalle en [`scripts/README.md`](scripts/README.md#mutación). |
| `make docs` | Control de documentación de TypeScript (`check:docs`): TSDoc de cada función de `src/`, `scripts/` y la raíz. |
| `make bench` | Benchmarks. Avisa si todavía no hay. |

Todavía pendientes: `make test-e2e` (`tauri-driver`), `make test-hardened` y la mutación de Go, Java y Rust.

Detalle en la [guía de pruebas](documentation/pruebas.md) y en [`scripts/README.md`](scripts/README.md).

## Documentación

- [Onboarding](documentation/onboarding.md): primer día, forma de trabajo y delegación.
- [Estado vigente](documentation/ESTADO-VIGENTE.md): lo que rige hoy, en una página.
- [Arquitectura](documentation/arquitectura.md) y [glosario](documentation/glosario.md).
- [Hoja de ruta](documentation/ROADMAP.md) y [decisiones (ADR)](documentation/DECISIONS.md).
- [Docker](documentation/docker.md), [sus excepciones](documentation/docker-excepciones.md) y [CI/CD](documentation/ci-cd.md).
- [Seguridad](documentation/SECURITY.md) y [matriz de pruebas](documentation/TEST_MATRIX.md): esqueletos que completan las tareas que indican.
- [Progreso](documentation/PROGRESS.md), [handoff](documentation/handoff.md) e [ideas](documentation/IDEAS.md).
- [Reglas para agentes](CLAUDE.md) y [constitución](.specify/memory/constitution.md).

## Cómo contribuir

- Todo cambio va a la rama `gerardo`. Gerardo decide las fusiones a `develop` y `master`; no abras PR contra esas ramas.
- Antes de empujar: `git fetch origin gerardo` y, si la rama remota avanzó, `git merge --no-edit origin/gerardo`.
- Funcionalidad nueva o cambio de contrato: SDD (spec, plan, tareas, implementación). Defecto contra la spec vigente: ODD. Ver [ADR-0018](documentation/adr/0018-metodologia-sdd-y-odd.md).
- El código de producto se implementa con `claude --agent orchestrator`.
- Un cambio que modifica lo que describe este README o un README de módulo lo actualiza en la misma fusión.

El proyecto usa GitHub Spec-kit. Los comandos `/speckit-*` ya vienen en el repositorio. El ciclo es `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement` → `/speckit-converge`. Para reinstalarlos o actualizarlos, corré `make speckit-init` ([guía](documentation/speckit.md)).

## Licencia

Propietaria, de uso interno (NC-001.13). Todavía no hay archivo `LICENSE`.

## Mapa de trazabilidad

Los archivos congelados remiten a esta sección. El mapa «sección original → archivo», la tabla de features y las notas de la conversión a Spec-kit están en [`documentation/mapa-de-trazabilidad.md`](documentation/mapa-de-trazabilidad.md).
