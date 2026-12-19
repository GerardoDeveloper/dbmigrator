# ADR por motor (decisión de lenguaje del driver)

> Para quién: quien vaya a codificar el driver de un motor. Supone haber leído la matriz `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md` y el Art. XII de la constitución.

## Qué va acá

Un archivo por motor con la decisión de en qué lenguaje se escribe su driver: TypeScript (en proceso), Go o Java (sidecar). Se escribe **antes** de codificar el driver (Art. XII). Un motor que ya funciona y no falla un gate no se migra. Rust no se usa para drivers.

Los ADR de arquitectura general (spikes, enmiendas, CI) no van acá: viven en `documentation/adr/`.

## Nombre

`<motor>.md`, en minúsculas y sin versión: `postgresql.md`, `sqlserver.md`, `oracle.md`, `db2.md`. Si dos variantes tienen lenguajes distintos (Oracle 12.1+ en TS y anterior en Java), van en el mismo archivo, en secciones separadas.

## Qué contiene

Sigue la plantilla de ADR: contexto, opciones, decisión, consecuencias, condición de revisión. Además:

1. El resultado de los gates eliminatorios y el puntaje de `documentation/specs/011-drivers-nativos-go-rust/decision-framework.md`, con la medición real.
2. El desempate, si lo hubo (a favor de Go).
3. Versión fijada del driver y su mínimo de servidor medido (lección L-005 de `CLAUDE.md`).
4. Qué *capabilities* declara el plugin.

Lo escribe `doc-writer-arquitectura`. El índice de ADR de `documentation/DECISIONS.md` lo enlaza.

## Estado

Todavía no hay ADR por motor: se crean en la etapa de cada motor (`documentation/ROADMAP.md`).
