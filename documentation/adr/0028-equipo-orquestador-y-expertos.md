# ADR-0028: Equipo de agentes con un orquestador y expertos (enmienda 1.11.0)

> Para quién: quien vaya a implementar una tarea con agentes, o a cambiar el equipo o sus modelos. Hace falta haber leído `.specify/memory/constitution.md` (Arts. XIII, XVII y XX) y «Delegación en subagentes» de `CLAUDE.md`.

**Estado**: Aceptado (2026-12-26) · **Decisor**: Gerardo pidió el equipo. Los detalles los eligió el agente y Gerardo los ratificó el 2026-12-26 (NC-015.2 a NC-015.5).

## Contexto
Gerardo pidió (2026-12-26) un modelo orquestador, Fable 5.1, que haga las pruebas, junte el código de los demás agentes y les devuelva los resultados para que ajusten. Cada uno de esos agentes es experto en algo particular y usa Opus 5.5.

Hasta ahora había un agente principal que escribía el código y delegaba solo tareas aisladas (015 FR-033). Ese agente revisaba con su propio contexto un diseño que él mismo había armado.

La regla de enmienda (Gobernanza) exige ADR, constitución con versión nueva y revisión de los `plan.md` afectados.

## Opciones
1. **Seguir con un agente principal y subagentes genéricos.** Descartada: no cumple el pedido, y quien decide es quien escribió.
2. **Orquestador como subagente de una sesión normal.** Descartada: la lista de agentes permitidos (`Agent(...)`) solo vale en la sesión principal, y los expertos quedarían anidados, contra «un subagente no delega» (FR-033).
3. **Orquestador como sesión principal y expertos como subagentes de primer nivel.** Elegida.

## Decisión
Opción 3. Se agrega el **Art. XX** a la constitución (versión **1.11.0**, menor: agrega un principio) y **FR-044**, **SC-014** y **T035** a la feature 015. El contrato completo está en FR-044.

| Rol | Agente | ID del modelo |
|---|---|---|
| Orquestar | `orchestrator` | `claude-fable-5-1` |
| Implementar | 8 `expert-*` | `claude-opus-5-5` |
| Romper | `test-breaker` | `claude-opus-5-5` (antes Sonnet) |
| Revisar | `code-reviewer` | `claude-fable-5-1` (antes Sonnet) |
| Correr pruebas y documentar | `verify-runner`, `doc-writer`, `doc-writer-arquitectura` | Haiku, Haiku, Sonnet (sin cambios) |

Se arranca con `claude --agent orchestrator`. Los puntos centrales:
- El orquestador **no escribe** código de producto ni sus pruebas.
- Cada encargo tiene su árbol (`.claude/worktrees/<tarea>-<experto>`), su rama (`agent/<tarea>-<experto>`) y archivos exclusivos.
- Las ramas se juntan con `git merge --no-ff`, de a una.
- La documentación sigue en el Art. XVII.

Claude Code acepta el ID completo de un modelo en el campo `model:`. Se usa el ID completo, y no un alias como `opus`, para que el modelo no cambie solo. Si el modelo fijado no está disponible, Claude Code usa otro: el orquestador lo anota en `documentation/PROGRESS.md`.

## Consecuencias
- La constitución queda en **1.11.0**.
- Los `plan.md` de las otras features re-verifican el Art. XX en su próximo `/speckit-plan`; el artículo no cambia su diseño.
- Cuesta más: varios agentes en modelos grandes. Se acota con máximo 3 subagentes a la vez y los límites de FR-031 y FR-034.
- Hay más pasos de Git: árboles, ramas `agent/*` y fusiones.
- **Limitación declarada**: ningún control automático comprueba qué modelo corrió ni si el juicio del orquestador fue bueno. Se cumple por proceso y queda en `PROGRESS.md`.
- El ciclo todavía no se probó de punta a punta. Lo hace T035.
- Las contradicciones halladas al escribirlo están en «Contradicciones encontradas» de `documentation/specs/015-calidad-pruebas-docker/spec.md`.

## Verificación
- `grep '^model:' .claude/agents/*.md` muestra los modelos de la tabla.
- Punto «Equipo (FR-044)» de la lista de revisión y de la plantilla de PR.
- `documentation/PROGRESS.md` lista, por tarea, encargos, modelo de cada agente y rondas de devolución (SC-014).

## Condición de revisión
Revisar este ADR si un modelo fijado se retira o deja de estar disponible, si el costo resulta excesivo, si las fusiones entre árboles generan conflictos de forma recurrente, si la especialidad de un experto no alcanza o sobra, o si Claude Code cambia cómo se restringen o se lanzan los agentes.
