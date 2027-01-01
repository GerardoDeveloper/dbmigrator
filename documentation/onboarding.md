# Onboarding: tu primer día en DBMigrator

**Para quién**: quien entra al proyecto, de junior a senior (personas y agentes).
**Qué supone**: saber usar Git y una terminal. No hace falta conocer Tauri, Spec-kit ni Claude Code.

> **Estado de esta guía (015 T028, pendiente).** Los comandos salen del `Makefile`. La guía **no se probó en una PC limpia**. Tampoco se midió que `make verify` tarde menos de 30 minutos (015 SC-001), ni se probó en Windows ni en ARM64. Si un paso falla, anotalo y corregí la guía.

## Antes de empezar

Necesitás Git, Docker con `docker compose` y `make`. No hace falta instalar Node, Rust, Go ni Java: vienen en la imagen `dev`. No hace falta ninguna cuenta paga.

La primera vez se construyen las imágenes y se bajan dependencias, así que necesitás red.

## Primer día, paso a paso

Todo se corre desde la raíz del repositorio.

1. **Cloná y parate en la rama de trabajo**, que es `gerardo`.

   ```bash
   git fetch origin gerardo
   git switch gerardo
   ```

2. **Mirá qué se puede correr.** `make help` no usa Docker.

   ```bash
   make help
   ```

3. **Verificá el entorno.**

   ```bash
   make verify
   ```

   Lo que tiene que pasar: al final, `verify: todos los controles que corresponden a esta etapa pasaron`. Las líneas `AVISO` dicen qué se omitió porque todavía no existe (por ejemplo, Go y Java). Si no tenés `make`, el equivalente es:

   ```bash
   docker compose -f docker/compose.yaml run --rm dev make verify
   ```

4. **Abrí la UI.**

   ```bash
   make dev-web
   ```

   Entrá a <http://127.0.0.1:4200>. Es Angular solo: todavía no está conectado a `core`. Cortalo con `Ctrl+C`.

5. **Mirá los componentes** con `make dev-gallery` (mismo puerto, así que no corre a la vez que `dev-web`).

6. **Si vas a probar contra bases reales**, levantalas con `make db-up` (detalle en [Docker](docker.md)).

`make test-mutation` ya corre para TypeScript; es lenta y no hace falta el primer día ([guía de pruebas](pruebas.md#mutación)).

La app de escritorio (`make dev`) **todavía no se puede abrir**: falta el shell de Tauri (012) y noVNC (015 T003). Los instaladores (`make build-linux`, `make build-windows`) y `make test-e2e` también están pendientes.

## Qué leer, en orden

1. [`documentation/handoff.md`](handoff.md): dónde quedó la última sesión.
2. [`documentation/ESTADO-VIGENTE.md`](ESTADO-VIGENTE.md): lo que rige hoy. Es un resumen no normativo.
3. [`documentation/arquitectura.md`](arquitectura.md) y [`documentation/glosario.md`](glosario.md).
4. [`CLAUDE.md`](../CLAUDE.md): reglas críticas y lecciones aprendidas.
5. El `spec.md`, `plan.md` y `tasks.md` de tu feature, en `documentation/specs/NNN-*/`.

Si dos documentos se contradicen, el orden es: `.specify/memory/supersede.md` → constitución → anexos → `spec.md` → `plan.md` → `tasks.md` (ADR-0019). Anotá la contradicción; no la resuelvas por tu cuenta.

## Dónde está cada cosa

| Buscás | Está en |
|---|---|
| Reglas no negociables | `.specify/memory/constitution.md` |
| Qué texto viejo quedó reemplazado | `.specify/memory/supersede.md` |
| Specs y tareas | `documentation/specs/NNN-*/` |
| Decisiones (ADR) | `documentation/adr/`, índice en `documentation/DECISIONS.md` |
| Evidencia de lo hecho | `documentation/PROGRESS.md` |
| Código de la UI | `src/frontend/` |
| Resto del código | `src/backend/` |
| Pruebas | `tests/` (las de componentes van junto al código, en `src/frontend/`) |
| Controles de calidad | `scripts/` ([README](../scripts/README.md)) |
| Versiones de herramientas | `docker/dev/tools.lock` |

## Cómo se trabaja

### Antes de tocar código: SDD u ODD

- **SDD** (spec, plan, tareas, implementación): funcionalidad nueva, cambio de comportamiento o de un contrato.
- **ODD**: un defecto contra la spec vigente. Primero una prueba que falla por la causa, después el fix mínimo.

Pasá a SDD si el fix toca más de un módulo, cambia un contrato, cambia el comportamiento esperado o suma una dependencia. Ante la duda, SDD. Detalle en [ADR-0018](adr/0018-metodologia-sdd-y-odd.md).

Por qué: la spec es la fuente de verdad. Si se ajusta la spec al código, nadie sabe qué debía hacer.

### Flujo por tarea

1. Código con sus pruebas.
2. Autocorrección (`/autocorregir`): a los 5 intentos sobre la misma falla, o si el mismo error se repite 3 veces, pará y pedí ayuda.
3. `test-breaker` intenta romperlo y se corrige el código, nunca la prueba.
4. `doc-writer` documenta las funciones (sin eso no pasa `check:docs`).
5. `make verify` completo en verde.
6. `code-reviewer` aprueba.
7. Entrada en `PROGRESS.md` con la salida real y casilla en `tasks.md`.

### El equipo de agentes

Las tareas de implementación se arrancan así:

```bash
claude --agent orchestrator
```

El `orchestrator` reparte, hace probar, devuelve hallazgos y junta. No escribe código de producto. Los agentes `expert-*` lo escriben, cada uno en su árbol (`.claude/worktrees/<tarea>-<experto>`, rama `agent/<tarea>-<experto>`) y con archivos exclusivos. Un experto verifica su árbol con `make verify SKIP_DOCS=1`; el resultado integrado se verifica sin esa variable.

El ciclo completo **todavía no se probó de punta a punta** (015 T035).

### Ramas

- Todo lo que subas va a `gerardo`.
- Antes de empujar: `git fetch origin gerardo`. Si avanzó, `git merge --no-edit origin/gerardo`.
- Nunca *force push* ni *rebase* sobre `gerardo`, `develop` o `master`.
- No abras PR contra `develop` ni `master`: lo decide Gerardo.

## Delegación en subagentes (015 FR-033)

El agente principal guarda el plan y toma las decisiones. Las tareas aisladas van a subagentes. Por qué: así su contexto recibe conclusiones y no volcados de archivos ni logs.

### Qué se delega y a quién

| Tarea | Subagente |
|---|---|
| Búsquedas y lecturas amplias | `Explore` (integrado) |
| Correr pruebas o `make verify` y leer logs | `verify-runner` (Haiku) |
| Código de producto | `expert-*` (Opus 5.5), repartidos por `orchestrator` |
| Pruebas adversariales | `test-breaker` (Opus 5.5) |
| Revisión antes de fusionar | `code-reviewer` (Fable 5.1) |
| Documentación | `doc-writer` (Haiku) o `doc-writer-arquitectura` (Sonnet) |
| Spikes e investigación web | `general-purpose`, uno por spike |

**No se delega**: las decisiones de diseño o alcance, lo que necesita aprobación de una persona, firmas y releases, ni una búsqueda que se resuelve con una o dos herramientas. Un subagente no delega a otro. Hay hasta 3 en paralelo.

### Cómo se pide

El pedido es lo único que sabe el subagente. Decí objetivo, archivos o comandos, lo que ya descartaste y el formato de respuesta. Ejemplo:

```text
Objetivo: correr las pruebas unitarias del árbol /ruta/al/arbol.
Comando: make test-unit.
Ya descartado: el lock de npm está al día.
Respondé: pasa o falla, comando y código de salida, archivo:línea del primer
error y hasta 30 líneas de salida real. No edites nada.
```

### Cómo se verifica lo que vuelve

- Un «pasa» sin la salida real no cuenta.
- Mirá que estén el comando exacto y el código de salida.
- Abrí el `archivo:línea` citado antes de actuar.
- Con un experto, comprobá que el commit existe y que solo tocó sus archivos (`git diff --stat <base>`).
- `verify-runner` guarda el log en `reports/verify/`, que no se versiona. La evidencia va **en línea** en `PROGRESS.md`.
- Solo el agente principal escribe `handoff.md` y las lecciones de `CLAUDE.md`.

La prueba de `verify-runner` con una falla sembrada se hizo el 2027-01-01 y pasó (015 T024). Encontró el `archivo:línea`, dio el extracto real y no editó nada. Su «causa probable» fue solo una hipótesis, y estaba equivocada en el detalle. Usá el resumen para ubicar la falla; la causa la confirma quien corrige.

## Problemas frecuentes

| Síntoma | Qué hacer |
|---|---|
| `make <target>` falla y nombra una tarea | Es esperado: ese target todavía no tiene código. |
| `No space left on device` | Mirá `docker system df` y `df -h /`. Borrá solo lo tuyo (L-008). |
| `npm ci` intenta compilar `better-sqlite3` y falla | Instalá con `bash scripts/dev/npm-run.sh` dentro del contenedor. |
| `npm ci no puede borrar node_modules` | Lo instaló otro usuario. Borralo con ese usuario y volvé a correr. |
| `check:docs` falla | Falta TSDoc en una función. Lo escribe `doc-writer`. |
| `make test-e2e-web` borra `node_modules` a mitad de otra corrida | No lo corras a la vez que otro control sobre el mismo árbol. |
| El build falla detrás de un proxy | Ver [Docker → proxy](docker.md#problemas-frecuentes). |

## Tu primer cambio

1. Elegí una tarea sin marcar en el `tasks.md` de la feature, en orden.
2. Clasificala: SDD u ODD.
3. Seguí el flujo por tarea.
4. Si cambiás algo que describe un `README.md`, actualizalo en la misma fusión.
