# Plan de implementación: Calidad, pruebas, Docker, OWASP y documentación

**Feature**: `015-calidad-pruebas-docker` · **Spec**: `spec.md` · **Investigación**: `research.md`

## Resumen
Requisitos transversales que se aplican **desde la Fase 0** de la feature 001 y en todas las siguientes. No agregan funcionalidad: cambian cómo se escribe, prueba, revisa, documenta y ejecuta todo.

## Estructura nueva en el repositorio

```
.devcontainer/devcontainer.json
.claude/agents/
  code-reviewer.md              # revisión (Sonnet)
  test-breaker.md               # pruebas adversariales (Sonnet)
  doc-writer.md                 # documentación de rutina (Haiku)
  doc-writer-arquitectura.md    # arquitectura y ADR (Sonnet)
.github/pull_request_template.md
docker/
  dev/Dockerfile                # toolchains fijados
  compose.yaml                  # perfiles dev, test-*, docs, build-linux
  hardened/<motor>/             # configuración endurecida, CA, usuarios, init
  toxiproxy/ · samba-ad/ · bastion/
  data/                         # generadores de datos adversariales
docs/ (nuevos, sin tocar el texto fuente conservado)
  onboarding.md · arquitectura.md · glosario.md · code-review-checklist.md
  pruebas.md · docker.md · docker-excepciones.md · SECURITY.md (mapeo OWASP)
Makefile                        # verify, test-* (incl. test-aws), dev-web, aws-emulator-up, bench, docs, build-*
```

## Flujo por tarea (agentes)

```
desarrollador ──código + pruebas propias──► test-breaker ──fallos──► desarrollador
      ▲                                         │ (sin fallos nuevos)
      └────────────── cambios ◄── code-reviewer ◄┘
                                     │ aprobado + CI verde
                                     ▼
                         doc-writer (Haiku/Sonnet) ──► fusión
```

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

Transversal: Semgrep o CodeQL, gitleaks, Trivy, SBOM CycloneDX, Toxiproxy, Samba AD.

## Constitution Check
| Artículo | Estado |
|---|---|
| XIII a XVII (nuevos, 1.6.0) | Se crean con esta feature |
| Flujo por tarea y alcance del Art. XVII (1.6.1) | Cumple: FR-029 a FR-034 implementan el flujo enmendado; sin desvíos |
| IX (documentación por función) | Ajustado: comentarios en español de Argentina (reemplaza NC-011.2) |
| VIII (pruebas primero) | Reforzado por XIV |

## Riesgos
- **R-1**: Pruebas en el perfil endurecido son más lentas: paralelizar por motor y cachear imágenes.
- **R-2**: Compilación de Windows en Docker es experimental: mantener el *runner* Windows como camino principal de release.
- **R-3**: La regla de modelo para la documentación no se puede verificar automáticamente: se declara en el PR y la revisa el agente revisor.
- **R-4**: Motores sin contenedor (SQL Server 2008–2016, Db2 z/OS, IBM i, Teradata): VM por script o entorno del cliente (`docs/docker-excepciones.md`).
