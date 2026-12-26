# Pantalla de Ejecución y barra de progreso global

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §11.8 (líneas 1364–1436).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 11.8 Ejecución
- **Barra de progreso global de 0% a 100%** (detalle obligatorio en 11.8.1), velocidad (filas/s, MB/s), tiempo restante estimado y tiempo transcurrido.
- Tabla por tabla: estado (pendiente, cargando, índices, validando, ok, error), filas hechas / total, velocidad, reintentos.
- Fase actual del pipeline (Sección 9.2).
- Panel de logs en vivo (virtualizado, filtrable por nivel, sin datos sensibles).
- Botones: Pausar / Reanudar / Cancelar (con confirmación). Al cerrar la ventana con un Run activo: preguntar (pausar y cerrar / seguir y minimizar / cancelar). Bandeja del sistema solo si está disponible (en algunos escritorios Linux no existe).
- Botón de **parada de emergencia** siempre visible (Sección 22.6).
- Notificación del SO al terminar.

#### 11.8.1 Barra de progreso global (0% → 100%)

> Requisito: desde el momento en que se inicia la migración, la pantalla de Ejecución muestra una **barra de progreso** con el **porcentaje de avance** de todo el proceso, que empieza en **0%** y llega a **100%** únicamente cuando la migración terminó correctamente. El porcentaje debe ser **honesto** (refleja trabajo real), **monótono** (nunca retrocede) y **estable** (no salta de forma errática).

**Ubicación y aspecto**
- Arriba de todo en Ejecución, a todo el ancho, siempre visible (fija al hacer scroll). Altura mínima de 12 px, con el porcentaje en número grande al lado (`63%`) y debajo una línea de detalle: `812 M de 1.240 M filas · 2,0 TB de 3,2 TB · Fase: Carga de datos · Restan ~2 h 10 min`.
- Debajo de la barra, una **tira de fases** (Preflight · Base · Esquema · Datos · Índices · Secuencias · Cambio final · Verificación · Cierre) que marca la fase actual y las completadas (✓); las fases que no aplican al plan no se muestran.
- Porcentaje entero (`63%`); si la duración estimada supera 1 hora, se muestra con un decimal (`63,4%`) para que el usuario vea movimiento.
- La barra lateral (27.3) y el título de la ventana muestran el mismo porcentaje (`63% — DBMigrator`), igual que la **barra de tareas del SO** con `BrowserWindow.setProgressBar(fracción, { mode })` (modos `normal`, `paused`, `error` en Windows; en Linux solo donde el escritorio lo soporte, sin fallar si no).

**Estados visuales** (color + ícono + texto, nunca solo color)
| Estado del Run | Barra | Texto |
|---|---|---|
| `preflight` sin estimaciones todavía | 0%, con animación sutil de "calculando" (sin animación si `prefers-reduced-motion`) | "Preparando… 0%" |
| `running` | Azul (`primary`) | "63% · Carga de datos" |
| `throttled` | Ámbar, sigue avanzando | "63% · Velocidad reducida por carga del servidor" |
| `paused` (manual, ventana, governor) | Ámbar, detenida | "63% · En pausa: <motivo> · se reanuda a las 22:00" |
| `validating` | Azul | "92% · Verificando integridad" |
| `completed` / `completed_with_warnings` | Verde, 100% | "100% · Migración completada" / "100% · Completada con advertencias" |
| `failed` | Roja, queda en el último valor | "71% · La migración se detuvo por un error" + botón "Ver detalle" |
| `cancelled` | Gris, queda en el último valor | "40% · Migración cancelada" |
| `rolling_back` | Barra propia de rollback de 0% a 100% | "Revirtiendo cambios… 35%" |

**Cálculo del porcentaje** (`application/progress/ProgressCalculator.ts`, función pura, sin dependencias de UI)
- El total se divide en **fases ponderadas** según el trabajo estimado del plan. Pesos base: Preflight 2, Baseline L0 3, Esquema 2, **Datos 70**, Índices y constraints 10, Secuencias 1, Cambio final (staging-swap) 1, **Verificación 10**, Cierre 1. Las fases que no aplican (por ejemplo `schema_only`, L2 desactivado, sin staging-swap) se eliminan y sus pesos se redistribuyen proporcionalmente, de modo que la suma siempre es 100.
- **Dentro de la fase Datos** el avance se mide en **bytes confirmados en el destino / bytes estimados** (no en filas, porque las tablas anchas pesan más), sumando todas las tablas. Los bytes estimados salen del catálogo en el preflight y se **reajustan** a medida que se planifican chunks reales; si una tabla resulta más grande que lo estimado, el denominador crece.
- **Índices**: proporcional al tamaño estimado de cada índice. **Verificación**: chunks verificados / chunks totales por nivel activo. Las demás fases avanzan por pasos completados.
- **Monotonía**: el valor mostrado es `max(valorAnterior, valorCalculado)`; si un reajuste del denominador bajaría el porcentaje, la barra se queda quieta hasta que el trabajo real la alcance (nunca retrocede). Los reintentos y re-migraciones de chunks no restan avance.
- **Tope**: mientras el Run no esté en estado terminal exitoso, el valor máximo mostrado es **99%** (el 100% se reserva para "terminado de verdad": validación completa, cierre y reporte generado).
- **Reanudación**: al reanudar un Run, el porcentaje se recalcula desde el TraceStore (chunks confirmados y verificados) y la barra continúa desde ese valor, no desde 0%.
- **ETA**: media móvil exponencial de la velocidad de los últimos 5 minutos aplicada al trabajo restante de cada fase; durante pausas se muestra "En pausa" en lugar de una ETA; si la estimación es poco confiable (primeros 60 s o variación alta) se muestra "Calculando tiempo restante…".
- Se emite en el `ProgressSnapshot` (12.1) a lo sumo 4 veces por segundo; la UI anima la transición entre valores (≤ 250 ms, sin animación con `prefers-reduced-motion`).

**Contrato** (`shared/contracts/progress.ts`)
```ts
export const ProgressSnapshot = z.object({
  runId: z.uuid(),
  status: z.enum(RUN_STATUSES),
  percent: z.number().min(0).max(100),          // ya monótono y con tope 99 hasta terminar
  currentPhase: PhaseCode,                      // z.enum de los códigos de fase de 9.2 (fuente única, como RUN_STATUSES)
  phases: z.array(z.object({ code: PhaseCode, weight: z.number(), percent: z.number().min(0).max(100),
                             state: z.enum(['pending', 'active', 'done', 'skipped']) })),
  rowsDone: z.string(), rowsTotalEstimated: z.string(),     // bigint como string
  bytesDone: z.string(), bytesTotalEstimated: z.string(),
  throughput: z.object({ rowsPerSecond: z.number(), mbPerSecond: z.number() }),
  etaSeconds: z.number().int().nonnegative().nullable(),    // null = no confiable o en pausa
  pauseReason: z.string().nullable(),
  tables: z.array(z.object({ ref: z.string(), percent: z.number().min(0).max(100), state: z.string() })), // solo las visibles/paginadas
  emittedAt: z.iso.datetime(),
});
```

**Progreso por tabla**: cada fila de la tabla de Ejecución tiene su propia mini-barra (0–100%) con el mismo cálculo restringido a esa tabla (datos + índices + verificación de esa tabla).

**Accesibilidad**
- `role="progressbar"` con `aria-valuemin="0"`, `aria-valuemax="100"`, `aria-valuenow` y `aria-valuetext` ("63 por ciento, carga de datos, restan unas 2 horas").
- Anuncio por `aria-live="polite"` cada 10% y en cada cambio de estado (pausa, error, completado), nunca en cada actualización.

**Trazabilidad**: cada 1% de avance (o cada 60 s) se registra el porcentaje en el TraceStore (`event` con tipo `progress_checkpoint`), lo que permite dibujar en el reporte la curva de avance en el tiempo (24.2, punto 12).

**Tests obligatorios**
- Unit + property-based de `ProgressCalculator`: siempre entre 0 y 100; nunca decrece ante cualquier secuencia de eventos (incluidos reajustes de estimación, reintentos y re-migraciones); 100 si y solo si el estado es `completed` o `completed_with_warnings`; redistribución correcta de pesos para cada combinación de fases; reanudación devuelve el mismo valor que tenía antes de la interrupción.
- Componente: render de cada estado de la tabla anterior, `aria-*` correctos, formato con y sin decimal.
- E2E: un Run real arranca mostrando 0%, el porcentaje crece de forma monótona (muestreado cada 500 ms), llega a 100% al terminar y coincide con el título de la ventana; Run cancelado queda en gris con su último valor; Run reanudado continúa desde el valor previo.
