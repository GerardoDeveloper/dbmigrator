# ADR-0016: Enmiendas 1.6.0, 1.6.1 y 1.6.2 de la constitución

> Para quién: quien necesite saber por qué la constitución llegó a la versión 1.6.2 y qué cambió en cada paso. No hace falta conocer las features; sí haber leído `.specify/memory/constitution.md`.

**Estado**: Aceptado (2026-12-13) · **Decisor**: el usuario pidió las reglas de 1.6.0 y 1.6.1; la redacción de 1.6.2 es un parche derivado de una auditoría de consistencia y se aplicó con su visto bueno.

## Contexto
La constitución se enmendó tres veces el mismo día (2026-12-13), cada vez por la feature 015. Las dos primeras ya figuran en `Documentacion/DECISIONS.md` y en `Documentacion/REVISION.md`; la tercera surgió de una auditoría que encontró redacciones desparejas. Este ADR junta las tres en un solo lugar para que el historial se lea de corrido.

La regla de enmienda (Gobernanza) exige: ADR, actualización de la constitución con incremento de versión (mayor, menor o parche según el cambio) y revisión de los `plan.md` afectados.

## Opciones
1. **Un ADR por enmienda.** Más trazable por versión, pero tres archivos para un mismo día y un mismo tema.
2. **Un ADR para las tres** (elegida), con una sección por versión.
3. **Solo filas en `Documentacion/DECISIONS.md`.** Es el estado previo; no deja el porqué ni las consecuencias.

## Decisión
Opción 2. Registra las tres enmiendas así.

### 1.6.0 (menor): artículos XIII a XVII
- **Qué agrega**: XIII calidad de código, simplicidad e idioma (código en inglés, comentarios en `es-AR`, revisión obligatoria); XIV pruebas que intentan romper el código y emulación de producción (NO NEGOCIABLE); XV todo en Docker; XVI OWASP (ASVS 5.0 nivel 2, Top 10:2025, CWE Top 25, CIS); XVII documentación escrita por Haiku o Sonnet, nunca Opus ni Fable.
- **Qué ajusta**: Art. IX (el idioma de la documentación por función pasa a `es-AR`, reemplaza NC-011.2) y Art. VIII (reforzado por XIV).
- **Por qué es menor**: agrega principios sin cambiar ni eliminar los existentes.
- **Origen**: pedido del usuario del 2026-12-13; feature 015.

### 1.6.1 (parche): flujo por tarea y alcance del Art. XVII
- **Qué cambia**: el paso 3 del flujo de desarrollo incorpora el ciclo de autocorrección (antes y después de `test-breaker`, máximo 5 intentos por falla), la regla «Rigor, no parches» (una solución mediocre se descarta y se rehace desde la especificación, una vez por tarea), la delegación en subagentes y el registro de fallas y lecciones (memoria viva).
- **Aclaración del Art. XVII**: `Documentacion/handoff.md`, las lecciones de `CLAUDE.md` y las entradas de `Documentacion/PROGRESS.md` y del índice de `Documentacion/DECISIONS.md` son registros de trabajo del agente principal, no documentación; los ADR sí son documentación.
- **Por qué es parche**: no agrega ni quita principios; formaliza lo que `CLAUDE.md` ya aplicaba (la fila de `DECISIONS.md` que decía «pendiente de incorporar» queda reemplazada).
- **Origen**: feature 015, FR-029 a FR-034.

### 1.6.2 (parche): redacción
- **Art. IX**: la documentación por función nombra también **Java** y **Javadoc** (decía «TypeScript, Go o Rust» y «TSDoc, GoDoc o rustdoc»). Java es lenguaje de sidecar desde ADR-0003; la omisión era un descuido, no una exclusión.
- **Art. V**: recoge la regla de **privacidad del usuario**. Nunca se envía el email ni otro dato personal del usuario en el `User-Agent`, en ninguna cabecera, URL o cuerpo de una petición a un servicio externo; rige para los agentes y para la app (updater y cualquier cliente HTTP), con el nombre genérico `DBMigrator/<versión>`. La regla ya estaba en `CLAUDE.md`; la constitución solo la nombra. Su verificación es 015 FR-035.
- **Gobernanza**: aclara que, entre constitución y anexo, prevalece el anexo salvo lo que `supersede.md` marca como reemplazado, y remite a la sección «Precedencia» de `Documentacion/ESTADO-VIGENTE.md`, que repite el mismo orden.
- **Por qué es parche**: no cambia ninguna obligación del código; hace explícito lo que ya regía.

## Consecuencias
- La constitución queda en **1.6.2** con fecha de última enmienda 2026-12-13. `spec.md` y `plan.md` de la 015 y `Documentacion/handoff.md` deben citar esa versión.
- Las herramientas de documentación (`check:docs`) deben cubrir Javadoc en la misma medida que TSDoc, GoDoc y rustdoc (015 T008).
- La regla de privacidad pasa a tener una verificación automática (`check:forbidden`) y un punto en la lista de revisión (015 FR-035, T026).
- Quien cite «constitución 1.6.0» o «1.6.1» en un documento vivo debe actualizar la referencia; los textos congelados no se tocan.

## Condición de revisión
Revisar este ADR si una enmienda posterior (1.7.0 o superior) cambia el flujo por tarea, el alcance del Art. XVII o la lista de lenguajes del Art. IX, o si la regla de privacidad deja de poder verificarse con los controles de FR-035.
