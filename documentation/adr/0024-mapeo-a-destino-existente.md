# ADR-0024: Mapeo a un destino existente como modo opt-in del plan, con pares 1:1, tipos sin pérdida y estrategias que no tocan la estructura

> Para quién: quien implemente o revise la feature 019. Hace falta haber leído `documentation/specs/019-mapeo-a-destino-existente/spec.md` y la feature 006 (plan y mapeo).

**Estado**: Aceptado (2026-12-26) · **Decisor**: Gerardo. Eligió la regla de tipos (NC-019.3, «Compatible y sin pérdida») el 2026-12-19 y ratificó este ADR y NC-019.1, 019.2 y 019.4 a 019.11 con la opción recomendada el 2026-12-26. Redactado por el agente de documentación a partir del diseño del agente principal, por pedido de Gerardo (2026-12-19).

## Contexto
Gerardo pidió poder elegir tablas y columnas **tanto en el origen como en el destino**, porque a veces el destino no tiene los mismos nombres (el sistema se migró a otra tecnología o se renombraron campos), con un check en la interfaz y un aviso de que las columnas emparejadas deben ser del mismo tipo. Hoy 006 calcula el destino a partir del origen y solo permite renombrar con texto libre. Cuatro tensiones marcan el diseño.

1. **El destino ya existe y no es nuestro.** Lo usa otro sistema. Un error de emparejamiento carga datos en la columna equivocada o pierde información, y no se puede «recrear».
2. **Ya hay un concepto de par.** 018 definió `ObjectPair` para el comparador. Un segundo tipo para el mapeo duplicaría la idea y haría que comparar «desde un plan» necesite conversiones.
3. **Las estrategias de 007 asumen que el Run controla la estructura.** `create`, `drop_and_create` y `staging_swap` reemplazan tablas; en un destino existente eso destruye lo que otro sistema espera.
4. **008 y 007 suponen que el destino lo creó el Run.** La integridad compara conteos totales y la reconciliación de lotes inciertos usa «tabla creada por este Run».

## Opciones
**Cómo se activa**
1. **Check opt-in, apagado por defecto.** Elegida: sin el check, todo sigue igual que hoy.
2. Reemplazar el mapeo calculado por el de destino existente. Descartada: rompe el flujo actual y obliga a introspeccionar siempre.

**Cómo se elige el destino**
1. **Seleccionar entre los objetos reales del destino, 1:1, con sugerencia por nombre que la persona debe confirmar.** Elegida.
2. Texto libre validado contra colisiones (lo que hace 006). Descartada: permite nombres que no existen y errores de tipeo en identificadores.
3. Aceptar solo las sugerencias automáticas. Descartada: un nombre igual no garantiza el mismo significado.

**Regla de tipos**
1. **El tipo destino debe ser el mismo o contener al del origen sin pérdida; `LOSSY` y `UNSUPPORTED` bloquean.** Elegida por Gerardo el 2026-12-19.
2. Permitir `LOSSY` con reconocimiento explícito, como 006. Descartada: el pedido dice «mismo tipo» y Gerardo ratificó la regla el 2026-12-19.
3. Exigir tipo idéntico. Descartada: bloquearía `varchar(50)` → `varchar(100)` y `int` → `bigint`, que son seguros.

**Estrategias**
1. **Solo `append`, `upsert` y `truncate_and_load`, por defecto `append`.** Elegida.
2. Ofrecer todas. Descartada: tres de ellas reemplazan estructura.

**Tipo del par**
1. **Reutilizar `ObjectPair` de 018 con `pairOrigin`.** Elegida.
2. Un tipo nuevo de mapeo. Descartada: duplica el concepto.

**Transformaciones**
1. **Sin transformaciones (1:1).** Elegida; las transformaciones van a `documentation/IDEAS.md`.
2. Unir o partir columnas con expresiones. Descartada: es otra feature, con su propio riesgo de inyección y de verificación de integridad.

## Decisión
1. El modo es un **check «Mapear a un destino existente»** del paso de mapeo, apagado por defecto. El plan guarda `targetMode` (`derived` o `existing`).
2. Con el modo activo se introspecciona el destino en solo lectura. La persona empareja tabla con tabla y columna con columna, **1:1** y **solo entre objetos existentes**. La app sugiere por nombre igual sin distinguir mayúsculas y sin prefijo de esquema; la sugerencia queda `suggested` hasta que la persona la confirma, y un plan con pares `suggested` no se confirma. La CLI nunca confirma.
3. Un par se acepta si el tipo destino es el mismo o contiene al del origen sin pérdida según la matriz de 004; `LOSSY`, `UNSUPPORTED` o no verificable bloquean con el motivo. Origen que acepta `NULL` con destino `NOT NULL` bloquea.
4. Columna del origen sin pareja: no se migra y se advierte. Columna del destino sin pareja: debe aceptar `NULL`, tener `DEFAULT`, ser autogenerada o calculada; si no, bloquea el plan. *Identity* y calculadas solo se eligen con la *capability* `writableGeneratedColumns`.
5. Estrategias: `append` (por defecto, no destructiva), `upsert` (clave emparejada con PK o única del destino) y `truncate_and_load` (confirmación reforzada). `upsert` y `truncate_and_load` son destructivas (NC-007.13) y exigen backup verificado (nativo o copia `_dbm_bak_*`, exceptuada como objeto auxiliar), escrituras congeladas (bloqueo de tabla donde el motor lo soporta; si no, confirmación tipada de que el otro sistema está detenido) y, en producción, todo lo de 009 (NC-019.12). Ningún DDL de estructura sobre las tablas emparejadas, y se saltean las fases `schema`, `constraints_indexes`, `sequences` y `programmable_objects` (NC-007.17).
6. El par forma parte del plan: entra al `previewHash` con la huella del destino, al export JSON (`planSchemaVersion` + 1), a las plantillas de 016 (pares por nombre, revalidados al instanciar) y al reporte de 002. El preflight reintrospecciona el destino y rechaza con `PLAN_CHANGED` (motivo `target_schema_changed`); antes de cada tabla, `TARGET_SCHEMA_CHANGED`.
7. La integridad de 008 compara por los pares y solo sobre lo que cargó el Run, con reglas por estrategia (NC-019.11): L0 usa el conjunto de claves leídas del origen con el filtro y el snapshot del Run, consultado en el destino por lista de claves en trozos y sin acumular en memoria (NC-019.13, NC-008.8; Ajuste 2026-12-21, H-08: el ledger no guarda claves por fila); con `truncate_and_load`, las escrituras congeladas hacen válido el conteo total.
8. Arquitectura: compatibilidad como Strategy por familia canónica en `domain`, sin `if/switch` por motor; sugerencia por nombre como módulo genérico `lib/name-pairing/`; UI con Atomic Design; sin dependencias nuevas.

### Addendum 2026-12-28: congelar y snapshot (NC-019.15, ADR-0030)
Reemplaza dos puntos de la decisión de arriba, que queda como registro.
- Punto 5: no hay «bloqueo de tabla». `TargetLock` es cooperativo y no frena a otro sistema. Se exige siempre la confirmación tipada de que el otro sistema está detenido. Si `rowsBefore` cambió antes de escribir, la tabla falla con `TARGET_ROWS_CHANGED` (NC-019.15).
- Punto 7: no hay «snapshot del Run» ni «escrituras congeladas» garantizadas. L0 usa las claves tal como se leyeron en cada chunk (NC-019.13, NC-008.8). El conteo total con `truncate_and_load` vale por la confirmación de la persona.

## Consecuencias
**Positivas**
- Migrar a un sistema ya armado deja de exigir que los nombres coincidan.
- Nada se carga en una columna por una coincidencia de nombre que nadie miró.
- No se toca la estructura del destino: el otro sistema que lo usa no se rompe.
- Un solo concepto de par (`ObjectPair`) para mapear y para comparar.
- Con el check apagado no cambia nada: riesgo cero para lo que ya funciona.

**Negativas y costos**
- Hay que enmendar 006, 007 y 008 (renombrado, estrategias por modo, huella del destino y reglas de integridad con datos previos).
- Bloquear `LOSSY` es más estricto que 006 y 004 FR-006; puede ser incómodo si el destino usa tipos algo más chicos a propósito.
- La compatibilidad entre motores distintos tiene casos finos (largo en bytes contra caracteres); ante la duda se bloquea, lo que puede dar falsos bloqueos.
- No hay transformaciones: una columna que en el destino es la unión de dos del origen no se puede migrar con esta feature.
- La reconciliación de lotes inciertos de 007 NC-007.12 (caso 5) cae en intervención manual en tablas preexistentes de motores sin ledger.
- Esta feature no ajusta secuencias ni contadores del destino.
- 017 (incremental) sigue sin usar este modo.

## Condición de revisión
Se revisa si (a) Gerardo no ratifica alguna de las aclaraciones NC-019.1 a NC-019.11; (b) aparece el pedido de transformaciones (idea I-010); (c) 017 necesita cargar sobre un destino existente; (d) un motor no puede introspeccionar el destino en solo lectura o no puede declarar la compatibilidad de un par (entonces el par queda bloqueado como «no verificable» o se amplía el contrato de 004); o (e) las pruebas por par de motores muestran falsos bloqueos frecuentes que justifiquen afinar la regla.

## Contradicciones encontradas
Las de `documentation/specs/019-mapeo-a-destino-existente/spec.md`, sección «Contradicciones encontradas» (`LOSSY` en 006/004; renombrado de 006; estrategias de 006/007; NC-007.12 caso 5; huella de 007 FR-015; 008; 017).
