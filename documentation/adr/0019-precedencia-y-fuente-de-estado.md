# ADR-0019: Precedencia lineal entre documentos, fuente de las versiones y del estado, y quién escribe qué (constitución 1.8.1)

> Para quién: quien necesite saber qué documento manda cuando dos se contradicen, de dónde sale una versión de herramienta, dónde se mira si una tarea está hecha y quién escribe cada tipo de documento. Hace falta haber leído `.specify/memory/constitution.md` (Gobernanza y Art. XVII) y `.specify/memory/supersede.md`.

**Estado**: Aceptado (2026-12-19) · **Decisor**: Gerardo, a partir del análisis de riesgos del 2026-12-19. Enmienda de parche (1.8.1): aclara redacción, no cambia ni agrega principios.

## Contexto
El análisis de riesgos encontró cinco problemas de gobierno documental. Los cinco hacen que un agente pueda elegir una fuente vieja o contradictoria sin darse cuenta.

0. **Sesiones que arrancan de una base vieja.** Las ramas de hilo `claude/*` salen de la rama predeterminada, cuyo `CLAUDE.md` tiene una semana: rutas `docs/` viejas y sin los Arts. XVIII y XIX.

1. **Precedencia circular.** La nota inicial de la constitución decía que el anexo prevalece sobre la constitución. `ESTADO-VIGENTE.md` decía que él prevalece sobre el «texto fuente» y que la constitución prevalece sobre él. Los Arts. XIII–XIX no están en ningún anexo, así que ese orden no los cubre.
2. **Versiones desde un archivo congelado.** La constitución mandaba a `001/research.md` para las «versiones exactas». Ese archivo dice Electron 44.6.0 y TypeScript 7.0.2, ambos reemplazados. Además `go` estaba en 1.26.12 en `docker/dev/tools.lock`, contra la spec que pide 1.27.x. Los comandos de Spec-kit leen `research.md` sin pasar por `supersede.md`.
3. **Estado de las tareas en dos lugares.** Una tarea figuraba hecha en `PROGRESS.md` y sin tildar en `tasks.md`, o al revés.
4. **Quién escribe qué.** El Art. XVII dice que solo Haiku o Sonnet escriben documentación, incluidos los ADR. `CLAUDE.md` le pedía los ADR al agente principal. Y el flujo por tarea corría `make verify` antes que `doc-writer`, pero `check:docs` exige la documentación de cada función.

## Opciones
1. **Dejar el orden como está y corregir caso por caso.** Descartada: la circularidad reaparece con cada documento nuevo.
2. **Orden lineal único, repetido igual en la constitución, `supersede.md` y `ESTADO-VIGENTE.md`; este último declarado no normativo.** Elegida.
3. **Que `ESTADO-VIGENTE.md` sea normativo.** Descartada: es un resumen de una página; si manda, cualquier resumen mal hecho cambia el proyecto.

Para las versiones: (a) mantener `research.md` como fuente y editarlo (descartada: está congelado); (b) fuente única `docker/dev/tools.lock` más `supersede.md` y los ADR aceptados, con `research.md` histórico (elegida).

Para el estado: (a) `PROGRESS.md` como fuente (descartada: es un registro cronológico, difícil de consultar); (b) la casilla de `tasks.md` como fuente y `PROGRESS.md` como evidencia (elegida).

## Decisión
0. **Inicio de sesión**: paso 0 de `CLAUDE.md`: `git fetch origin gerardo`; si `HEAD` no contiene `origin/gerardo`, se trabaja desde `origin/gerardo` y se relee `CLAUDE.md` desde ahí. Gerardo fusiona `gerardo` → `develop` → `master` seguido (o cambia la rama predeterminada) para que las sesiones nuevas arranquen con las reglas vigentes.
1. **Precedencia**, de mayor a menor: (1) `supersede.md`, en lo que reemplaza o ajusta; (2) la constitución con todas sus enmiendas (Arts. I–XIX), de modo que una enmienda siempre prevalece sobre un texto más viejo de un anexo; (3) los anexos A–E; (4) `spec.md`; (5) `plan.md`; (6) `tasks.md`. `ESTADO-VIGENTE.md` es un resumen no normativo: si difiere, se corrige el resumen.
2. **Versiones de herramientas**: valen `docker/dev/tools.lock` (con *hashes*), `supersede.md` y los ADR aceptados. `001/research.md` es histórico. Se agregan filas a `supersede.md` (Electron → Tauri 2, TypeScript 6.0.x, Go 1.27.5). Los comandos de Spec-kit aplican `supersede.md` antes de usar `research.md` o cualquier texto congelado.
3. **Estado de una tarea**: la casilla de `tasks.md` es la fuente de verdad; `PROGRESS.md` es el registro de evidencia (comando, código de salida y extracto real en línea, porque `reports/verify/*.log` no se versiona).
4. **Quién escribe qué**: documentación (`spec.md`, `plan.md`, `tasks.md`, aclaraciones, enmiendas y ADR) la escribe un agente de documentación (`doc-writer-arquitectura` para ADR y arquitectura). Registros de trabajo (`handoff.md`, lecciones, `PROGRESS.md`, filas de `DECISIONS.md`): el agente principal. El flujo por tarea pasa a: código con pruebas → autocorrección → `test-breaker` → autocorrección → `doc-writer` → `make verify` → `code-reviewer` → `PROGRESS.md`.

## Consecuencias
- Hay un solo orden, sin ciclos, y los Arts. XIII–XIX quedan cubiertos.
- Un agente que encuentra «Electron 44.6.0» en un archivo congelado sabe que no lo usa: va a `tools.lock`.
- Si `tasks.md` y `PROGRESS.md` discrepan, se corrige `PROGRESS.md` o se destilda la casilla según la evidencia; nunca se decide por el que se leyó primero.
- El agente de documentación entra una vez más por tarea, antes de `verify`. Cuesta un paso, pero evita que `check:docs` falle por algo que el flujo todavía no había hecho.
- Costo conocido: el mantenimiento de las filas de `supersede.md` sigue siendo manual.

## Condición de revisión
Se revisa si (a) aparece un tercer documento normativo que no entra en la lista, (b) `check:docs` pasa a ejecutarse después de la documentación de forma automática o deja de exigir la documentación por función, o (c) se automatiza la consistencia entre `tasks.md` y `PROGRESS.md` (por ejemplo, un `check` que las compare).
