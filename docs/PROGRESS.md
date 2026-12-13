# Progreso

> Bitácora de trabajo. Una entrada por tarea cerrada, con la **salida real** de `make verify` (no un resumen). Nunca se declara «hecho» algo que no se ejecutó (constitución, Art. VIII). La etapa actual sale de `ROADMAP.md`.

**Etapa actual**: 0 (spikes, entorno y compras). **Estado**: no empezada; el repositorio contiene solo la especificación.

## Plantilla de entrada

```
### AAAA-MM-DD · <feature>/<tarea> · <título corto>
- Etapa: <n>
- Agente: <desarrollador> · Revisó: code-reviewer · Rompió: test-breaker (<n> rondas)
- Documentó: <doc-writer (Haiku) | doc-writer-arquitectura (Sonnet) | no aplica>
- Qué se hizo: <una o dos líneas>
- Decisiones: <ADR o NC, si hubo>
- Comando: <el comando exacto, p. ej. `make verify`>
- Código de salida: <0 o el real>
- Log completo: `reports/verify/<fecha-hora>.log`
- Intentos del ciclo de autocorrección: <n por falla; «0» si pasó a la primera> (SC-007)
- Consola de Chrome (solo si toca la UI): <sin errores ni advertencias nuevas | detalle>
- Reescritura: <no | sí: motivo> (una sola por tarea, FR-034)
- Salida de `make verify`:
  <pegar la salida real, no un resumen>
- Pendiente: <lo que queda, o «nada»>
```

## Entradas

### 2026-12-13 · transversal · Auditoría de la especificación y el plan (sin código de producto)
- Etapa: 0 (preparación; no cierra ninguna tarea de la etapa)
- Agente: principal (Opus) con 3 auditorías `Explore` y 3 `doc-writer-arquitectura` · Revisó: no aplica (no hay código de producto) · Rompió: no aplica
- Documentó: doc-writer-arquitectura (Sonnet)
- Qué se hizo: auditoría integral y correcciones (ver `REVISION.md`, sección del 2026-12-13).
- Comando: `actionlint` 1.7.12, `zizmor --offline --min-severity medium .github/workflows` 1.33.1, `shellcheck -x scripts/ci/*.sh`, `terraform validate` 1.14.3 (provider aws 6.75.0 desde un espejo local) — **fuera del contenedor `dev`**, que todavía no existe (L-001)
- Código de salida: 0 en los cuatro
- Log completo: no aplica (corridas manuales del agente)
- Salida: actionlint sin hallazgos (con `.github/actionlint.yaml` para las etiquetas `bench` y `hyperv`); zizmor «No findings to report. Good job! (1 ignored, 14 suppressed)»; shellcheck sin hallazgos; terraform «Success! The configuration is valid.»
- Pendiente: repetir las cuatro dentro del contenedor `dev` al cerrar la Etapa 0; `make verify` todavía no existe.
