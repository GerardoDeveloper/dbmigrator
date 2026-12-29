# Arquitectura de DBMigrator

**Para quién**: desarrolladores que entran al proyecto y necesitan ubicar cada proceso, capa y módulo antes de tocar código.
**Qué supone**: conocer Git, TypeScript y la idea de proceso hijo (sidecar). No hace falta haber leído las specs.
**Para qué**: dar la vista de conjunto que explica por qué el sistema está partido en procesos y capas, y dónde vive cada responsabilidad. El contrato de cada capa está en `CLAUDE.md` y en la constitución (`.specify/memory/constitution.md`).

## Contexto del sistema (C4, nivel 1)

Vacía. La completa 015 T020 con el diagrama de contexto.

## Contenedores (C4, nivel 2)

Vacía. La completa 015 T020 con los procesos y su lenguaje: shell, UI, `core`, `engine`, drivers Go y drivers Java.

## Componentes (C4, nivel 3)

Vacía. La completa 015 T020 con las capas de `src/backend/` y sus reglas de dependencia.

## Decisiones que sostienen la arquitectura

Las decisiones están en [`documentation/DECISIONS.md`](DECISIONS.md) (índice de ADR). Esta página las enlaza desde cada diagrama; no las repite.
