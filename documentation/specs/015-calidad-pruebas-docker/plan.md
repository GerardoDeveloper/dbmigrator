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
  code-reviewer.md              # revisión (Sonnet)
  test-breaker.md               # pruebas adversariales (Sonnet)
  verify-runner.md              # corre pruebas y lee logs, solo informa (Haiku)
  doc-writer.md                 # documentación de rutina (Haiku)
  doc-writer-arquitectura.md    # arquitectura y ADR (Sonnet)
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

## Verificación formal (FR-043, ADR-0026)

```mermaid
flowchart LR
    M["Modelo <tema>.tla.ts<br/>src/backend/tla-tsTest/"] --> R["make test-tla<br/>npx tla -noGenerateSpecTE -workers 1"]
    R -->|"código 0"| OK["Sigue; evidencia en PROGRESS.md"]
    R -->|"11 a 14"| T["Leer la traza estado por estado<br/>causa en una línea"]
    T -->|"defecto del diseño o del código"| C["Corregir diseño o código y luego el modelo<br/>nunca la propiedad"]
    T -->|"el modelo no refleja la spec"| F["Corregir el modelo y citar el FR"]
    R -->|"10, 75 a 77, 150, 151"| F
    C --> R
    F --> R
```

`make test-tla` entra en `make verify`. Los agentes siguen el ciclo de FR-029 a FR-031 (5 intentos, corte a la tercera repetición) y la regla de rigor de FR-034.

## Flujo por tarea (agentes)

```mermaid
flowchart TD
    P["Agente principal (orquestador)"] -->|"delega tareas aisladas (FR-033)"| S["Subagentes: verify-runner, Explore, test-breaker, code-reviewer, doc-writer"]
    D["Desarrollador: código + pruebas propias"] --> A{"Ciclo de autocorrección /autocorregir (FR-029 a FR-031)"}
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

Orden: `doc-writer` documenta **antes** de `make verify`, porque la documentación por función es requisito de `check:docs` y sin ella `verify` no pasa. `make verify` falla si existe `src/` sin sus manifiestos (`package.json`, `go.mod`, `Cargo.toml`, `build.gradle*`) y corre `gitleaks`. Como `reports/verify/*.log` está en `.gitignore`, las entradas de `PROGRESS.md` llevan el extracto real inline (hasta 30 líneas).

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

Transversal: Semgrep o CodeQL, gitleaks (en `make verify`) y TruffleHog (en CI), Trivy, SBOM CycloneDX, Toxiproxy, Samba AD.

## Verificación de la constitución
| Artículo | Estado |
|---|---|
| XIII a XIX (XIII a XVII nuevos en 1.6.0; XVIII en 1.7.0; XIX en 1.8.0) | Se crean con esta feature |
| Flujo por tarea y alcance del Art. XVII (1.6.1) | Cumple: FR-029 a FR-034 implementan el flujo enmendado; sin desvíos |
| Privacidad del usuario, Art. V (1.6.2) | Cumple: FR-035 la implementa con `check:forbidden`, la lista de revisión y los agentes; sin desvíos |
| Documentación por función con Java (1.6.2) | Cumple: `check:docs` cubre Javadoc (T008) |
| XVIII. Patrones de diseño elegidos por el problema (1.7.0; Strategy cuando es pertinente, 1.7.1; Atomic Design en la UI, Repository y Adapter, 1.9.0) | Cumple: FR-037 lo implementa con la guía `patrones-de-diseno.md`, la lista de revisión y T029 (singletons globales en `check:forbidden` y linters); FR-041 y T032 verifican Atomic Design con `depcruise`, lint y control de pruebas por componente; Art. XIII ajustado: los patrones del catálogo no requieren ADR |
| XIX. Metodología por tipo de cambio: SDD para construir, ODD para corregir (1.8.0) | Cumple: FR-038 la define y la lista de revisión la verifica; sin desvíos |
| II. Arquitectura limpia: módulos genéricos y agnósticos en el backend (1.10.0) | Cumple: FR-042 y T033 (a–e, uno por lenguaje, cada uno al aparecer su primer manifiesto) verifican `lib` con `depcruise`, `depguard`, ArchUnit, un control de crates (solo `shell/crates/`) y `check:forbidden`; ADR-0023 es el ADR que exige el Art. XIII para la carpeta nueva |
| XIV. Pruebas: verificación formal de diseños concurrentes (FR-043, ADR-0026) | Cumple: se suma como técnica **acotada** a diseños con concurrencia, fallas parciales o reanudación; no reemplaza ninguna técnica de FR-011 y FR-012; suma una dependencia fijada (Art. XIII: ADR-0026) |
| IX (documentación por función) | Ajustado: comentarios en español de Argentina (reemplaza NC-011.2) |
| VIII (pruebas primero) | Reforzado por XIV |

Versión de la constitución verificada: **1.10.1** (`documentation/adr/0016-enmiendas-constitucion-1-6.md`, `documentation/adr/0017-patrones-de-diseno.md`, `documentation/adr/0018-metodologia-sdd-y-odd.md` y `documentation/adr/0023-modulos-genericos-backend.md`).

## Riesgos
- **R-1**: Pruebas en el perfil endurecido son más lentas: paralelizar por motor y cachear imágenes.
- **R-2**: Compilación de Windows en Docker es experimental: mantener el *runner* Windows como camino principal de release.
- **R-3**: La regla de modelo para la documentación no se puede verificar automáticamente: se declara en el PR y la revisa el agente revisor.
- **R-5**: `tla-ts` es una herramienta 0.0.x, muy nueva y de un solo mantenedor (ADR-0026). Mitigación: versión exacta con integridad, modelos chicos, subir de versión como cambio revisado y respaldo con TLC sobre el `.tla`/`.cfg` equivalente.
- **R-4**: Motores sin contenedor (SQL Server 2008–2016, Db2 z/OS, IBM i, Teradata): VM por script o entorno del cliente (`documentation/docker-excepciones.md`).
