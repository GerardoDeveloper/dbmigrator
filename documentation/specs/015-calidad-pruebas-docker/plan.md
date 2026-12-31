# Plan de implementación: Calidad, pruebas, Docker, OWASP y documentación

**Feature**: `015-calidad-pruebas-docker` · **Spec**: `spec.md` · **Investigación**: `research.md`

## Resumen
Requisitos transversales que se aplican **desde las Fases 1–2** de la feature 001 (Preparación y Fundacional) y en todas las siguientes. No agregan funcionalidad: cambian cómo se escribe, prueba, revisa, documenta y ejecuta todo.

## Estructura nueva en el repositorio

```
.devcontainer/devcontainer.json
.claude/settings.json           # permisos: permite el ciclo, bloquea publicación y firma (FR-031)
.claude/commands/
  autocorregir.md               # ciclo de autocorrección, /autocorregir (FR-029)
.claude/agents/
  orchestrator.md               # sesión principal: reparte, prueba, devuelve y junta (Fable 5.1; FR-044)
  expert-core-ts.md             # TS de plataforma (Opus 5.5)
  expert-migration.md           # motor de migración e integridad (Opus 5.5)
  expert-plugins-ts.md          # plugins y dialectos (Opus 5.5)
  expert-drivers-go.md          # sidecar Go (Opus 5.5)
  expert-drivers-java.md        # sidecar Java (Opus 5.5)
  expert-shell-rust.md          # shell Tauri (Opus 5.5)
  expert-frontend-angular.md    # UI (Opus 5.5)
  expert-platform-ops.md        # Docker, CI/CD e infraestructura (Opus 5.5)
  code-reviewer.md              # revisión (Fable 5.1)
  test-breaker.md               # pruebas adversariales (Opus 5.5)
  verify-runner.md              # corre pruebas y lee logs, solo informa (Haiku)
  doc-writer.md                 # documentación de rutina (Haiku)
  doc-writer-arquitectura.md    # arquitectura y ADR (Sonnet)
.claude/worktrees/              # un árbol por encargo; no se versiona (FR-044)
.github/pull_request_template.md
docker/
  dev/Dockerfile                # toolchains fijados
  compose.yaml                  # perfiles dev, test-*, docs, build-linux
  hardened/<motor>/             # configuración endurecida, CA, usuarios, init
  toxiproxy/ · samba-ad/ · bastion/
  data/                         # generadores de datos adversariales
documentation/ (nuevos, sin tocar el texto fuente conservado)
  onboarding.md · arquitectura.md · glosario.md · code-review-checklist.md
  pruebas.md · docker.md · docker-excepciones.md · SECURITY.md (mapeo OWASP)
Makefile                        # verify, test-* (incl. test-aws y test-tla), dev-web, aws-emulator-up, db-up, bench, docs, build-linux
src/backend/tla-tsTest/         # modelos tla-ts (<tema>.tla.ts), README.md y fixtures; única carpeta con modelos (FR-043, T034)
```

Para correr la app en Docker (FR-016, T003), `compose.yaml` suma un servicio propio de la app con noVNC, el puerto 6080 solo en `127.0.0.1` y un volumen con nombre para sus datos; noVNC y el servidor VNC van fijados en `docker/dev/tools.lock`.

## Verificación formal (FR-043, ADR-0026)

```mermaid
flowchart LR
    M["Modelo <tema>.tla.ts<br/>src/backend/tla-tsTest/"] --> R["make test-tla<br/>npx tla -noGenerateSpecTE -workers 1<br/>-checkDeadlock -strictThrows"]
    R -->|"código 0"| OK["Sigue; evidencia en PROGRESS.md"]
    R -->|"11 a 14"| T["Leer la traza estado por estado<br/>causa en una línea"]
    T -->|"defecto del diseño o del código"| C["Corregir diseño o código y luego el modelo<br/>nunca la propiedad"]
    T -->|"el modelo no refleja la spec"| F["Corregir el modelo y citar el FR"]
    R -->|"10, 75 a 77, 150, 151"| F
    C --> R
    F --> R
```

`make test-tla` entra en `make verify`. Los agentes siguen el ciclo de FR-029 a FR-031 (5 intentos, corte a la tercera repetición) y la regla de rigor de FR-034.

## Equipo de agentes (FR-044, ADR-0028)

El orquestador es la sesión principal (`claude --agent orchestrator`). Los expertos trabajan cada uno en su árbol y no se hablan entre sí.

```mermaid
flowchart TD
    O["orchestrator (Fable 5.1)<br/>prepara y reparte"] -->|"encargo: commit base y archivos exclusivos"| E["expert-* (Opus 5.5)<br/>árbol y rama agent/tarea-experto"]
    E -->|"commit con salida real"| P["verify-runner corre las pruebas<br/>test-breaker intenta romperlo"]
    P -->|"devolución: hallazgos numerados"| E
    P -->|"ronda sin fallos nuevos"| W["doc-writer documenta en el árbol"]
    W --> M["orchestrator: git merge --no-ff<br/>de a una rama"]
    M -->|"conflicto en código"| E
    M --> V["make verify sobre lo integrado"]
    V -->|"falla"| E
    V -->|"verde"| R["code-reviewer (Fable 5.1)"]
    R --> D{"orchestrator decide"}
    D -->|"cambios o rehacer"| E
    D -->|"aprobado"| C["cierra: PROGRESS.md, tasks.md,<br/>handoff.md y push a gerardo"]
```

## Eficiencia algorítmica (FR-045, ADR-0029)

No agrega capas ni dependencias. Cada función que depende de N declara su complejidad. T036 activa los controles por lenguaje:

| Control | Dónde |
|---|---|
| Prueba de escala (N y 10·N, cuenta operaciones) | Junto a las pruebas de cada función |
| Prueba de heap de `core` y `engine` | Con 007 T007 (Etapa 4) |
| *Benchmarks* y regresión | 007 FR-008, FR-016 y T027, sin cambios |
| Lint | ESLint `no-restricted-syntax`, `prealloc`, PMD *performance*, `clippy::perf` |
| Juicio | `test-breaker` y `code-reviewer` |

## Flujo por tarea (agentes)

El «Desarrollador» de este diagrama es un `expert-*` y el principal es `orchestrator` (FR-044).

```mermaid
flowchart TD
    P["orchestrator (agente principal)"] -->|"reparte y delega (FR-033, FR-044)"| S["Subagentes: expert-*, verify-runner, Explore, test-breaker, code-reviewer, doc-writer"]
    D["Desarrollador (expert-*): código + pruebas propias"] --> A{"Ciclo de autocorrección /autocorregir (FR-029 a FR-031)"}
    A -->|"falla, hasta 5 intentos"| A
    A -->|"mediocre (FR-034)"| R["Rehacer desde la especificación: lección primero, una vez por tarea"]
    R --> A
    A -->|"corte: 5 intentos o 3 veces el mismo error"| H["Pedir ayuda a una persona; registrar en documentation/handoff.md y PROGRESS.md"]
    A -->|"verde"| T["test-breaker intenta romper el código"]
    T -->|"fallos"| A
    T -->|"ronda sin fallos nuevos"| W["doc-writer (Haiku) o doc-writer-arquitectura (Sonnet)"]
    W --> V["make verify en Docker, con evidencia"]
    V -->|"falla"| A
    V -->|"verde"| C["code-reviewer"]
    C -->|"rehacer"| R
    C -->|"cambios"| A
    C -->|"aprobado + CI verde"| L["PROGRESS.md (con el extracto real inline), documentation/handoff.md y lecciones en CLAUDE.md"]
    L --> M["Fusión: PR de gerardo a develop"]
```

Orden: `doc-writer` documenta **antes** del `make verify` completo, porque la documentación por función es requisito de `check:docs` y sin ella `verify` no pasa. Antes de documentar, el experto verifica su árbol con `make verify SKIP_DOCS=1` (NC-015.9); la documentación va en la misma fusión que el código. `make verify` falla si existe `src/` sin sus manifiestos (`package.json`, `go.mod`, `Cargo.toml`, `build.gradle*`) y corre `gitleaks`. Como `reports/verify/*.log` está en `.gitignore`, las entradas de `PROGRESS.md` llevan el extracto real inline (hasta 30 líneas).

## Herramientas por lenguaje

| | TypeScript / Angular | Go | Java | Rust |
|---|---|---|---|---|
| Lint y límites | ESLint, angular-eslint | golangci-lint | Checkstyle, PMD, Error Prone | Clippy |
| Unitarias | Vitest, Angular Testing Library | `go test` | JUnit 5 | `cargo test` |
| Propiedades | fast-check | `rapid` | jqwik | proptest |
| Fuzzing | fast-check | fuzzing nativo | Jazzer | cargo-fuzz |
| Mutación | Stryker | gremlins | PIT | cargo-mutants |
| Dependencias | OSV-Scanner | `govulncheck` | OWASP Dependency-Check | `cargo audit`, `cargo deny` |
| Documentación | TSDoc + `check:docs` | GoDoc + `check:docs` | Javadoc + `check:docs` | rustdoc + `check:docs` |

Transversal: Semgrep o CodeQL, gitleaks (en `make verify` y en CI; ajustado 2026-12-29, tercer Analyze, TA-18), Trivy, SBOM CycloneDX, Toxiproxy, Samba AD.

## Verificación de la constitución
Arts. I a XX (ajustado 2026-12-28, Analyze, AN-41).

| Artículo | Estado |
|---|---|
| IX y XVII. Documentación en la misma fusión y su alcance (1.12.1) | Cumple: NC-015.9 y T008 (`SKIP_DOCS`); sin control automático de quién escribió |
| XIII. Eficiencia en esta feature | Los controles propios (`check:docs`, `check:forbidden`, memoria viva) recorren los archivos una vez: O(n) con n = archivos o bytes del repositorio |
| XX. Implementación de esta feature | `expert-platform-ops` (Docker, CI, controles y scripts); `expert-core-ts` y `expert-frontend-angular` en las reglas de lint de su código; `expert-shell-rust` y `expert-drivers-*` en las de su lenguaje |
| XIII a XIX (XIII a XVII nuevos en 1.6.0; XVIII en 1.7.0; XIX en 1.8.0) | Se crean con esta feature |
| Flujo por tarea y alcance del Art. XVII (1.6.1) | Cumple: FR-029 a FR-034 implementan el flujo enmendado; sin desvíos |
| Privacidad del usuario, Art. V (1.6.2) | Cumple: FR-035 la implementa con `check:forbidden`, la lista de revisión y los agentes; sin desvíos |
| Documentación por función con Java (1.6.2) | Cumple: `check:docs` cubre Javadoc (T008) |
| XVIII. Patrones de diseño elegidos por el problema (1.7.0; Strategy cuando es pertinente, 1.7.1; Atomic Design en la UI, Repository y Adapter, 1.9.0) | Cumple: FR-037 lo implementa con la guía `patrones-de-diseno.md`, la lista de revisión y T029 (singletons globales en `check:forbidden` y linters); FR-041 y T032 verifican Atomic Design con `depcruise`, lint y control de pruebas por componente; Art. XIII ajustado: los patrones del catálogo no requieren ADR |
| XIX. Metodología por tipo de cambio: SDD para construir, ODD para corregir (1.8.0) | Cumple: FR-038 la define y la lista de revisión la verifica; sin desvíos |
| II. Arquitectura limpia: módulos genéricos y agnósticos en el backend (1.10.0) | Cumple: FR-042 y T033 (a–e, uno por lenguaje, cada uno al aparecer su primer manifiesto) verifican `lib` con `depcruise`, `depguard`, ArchUnit, un control de crates (solo `shell/crates/`) y `check:forbidden`; ADR-0023 es el ADR que exige el Art. XIII para la carpeta nueva |
| XIV. Pruebas: verificación formal de diseños concurrentes (FR-043, ADR-0026) | Cumple: se suma como técnica **acotada** a diseños con concurrencia, fallas parciales o reanudación; no reemplaza ninguna técnica de FR-011 y FR-012; suma una dependencia fijada (Art. XIII: ADR-0026) |
| XX. Equipo de agentes: orquestador y expertos (1.11.0) | Cumple: FR-044, SC-014 y T035 lo implementan con `.claude/agents/`; la documentación sigue en el Art. XVII; ADR-0028. Sin control automático del modelo ni del juicio: se registra en `PROGRESS.md` |
| XIII. Eficiencia algorítmica (aclaración 1.12.0) | Cumple: FR-045, SC-015 y T036 la implementan con pruebas de escala, prueba de heap, lint y revisión; sin capas ni dependencias nuevas; ADR-0029. Ningún control prueba que la complejidad sea la mínima |
| IX (documentación por función) | Ajustado: comentarios en español de Argentina (reemplaza NC-011.2) |
| VIII (pruebas primero) | Reforzado por XIV |

Versión de la constitución verificada: **1.12.2** (`documentation/adr/0031-correcciones-segundo-analyze.md`, `documentation/adr/0030-correcciones-analyze-speckit.md`, `documentation/adr/0016-enmiendas-constitucion-1-6.md`, `documentation/adr/0017-patrones-de-diseno.md`, `documentation/adr/0018-metodologia-sdd-y-odd.md`, `documentation/adr/0023-modulos-genericos-backend.md`, `documentation/adr/0028-equipo-orquestador-y-expertos.md` y `documentation/adr/0029-eficiencia-algoritmica.md`).

## Riesgos
- **R-1**: Pruebas en el perfil endurecido son más lentas: paralelizar por motor y cachear imágenes.
- **R-2**: Compilación de Windows en Docker es experimental: mantener el *runner* Windows como camino principal de release.
- **R-3**: La regla de modelo para la documentación no se puede verificar automáticamente: se declara en el PR y la revisa el agente revisor.
- **R-5**: `tla-ts` es una herramienta 0.0.x, muy nueva y de un solo mantenedor (ADR-0026). Mitigación: versión exacta con integridad, modelos chicos, subir de versión como cambio revisado y respaldo con TLC sobre el `.tla`/`.cfg` equivalente.
- **R-4**: Motores sin contenedor (SQL Server 2008–2016, Db2 z/OS, IBM i, Teradata): VM por script o entorno del cliente (`documentation/docker-excepciones.md`).
- **R-6**: Fable 5.1 y Opus 5.5 cuestan más y pueden no estar disponibles, o retirarse cuando haya modelos nuevos (FR-044). Mitigación: equipo fijo, máximo 3 en paralelo, registro honesto en `PROGRESS.md` del modelo que corrió y cambio de modelo solo por ADR.
- **R-7**: Los árboles de trabajo en paralelo pueden chocar en Docker (puertos, volúmenes, disco, L-008) o no ver los datos de Git dentro del contenedor. Sin probar todavía: lo comprueba la corrida de prueba de T035.
- **R-8**: Una prueba de escala no ve los recorridos que no pasan por un doble, y con N chico el cociente de O(n log n) puede superar 15 sin que haya un defecto. Mitigación: N ≥ 1.000 (con N = 1.000 crece 13,3×), `test-breaker` y la revisión de la complejidad declarada (FR-045).
