# Especificación de Feature: Plan, mapeo, opciones y revisión

**Rama de feature**: `006-plan-mapeo-opciones-y-revision`
**Creada**: 2026-12-12 (revisada 2026-12-12 contra el original)
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§9.12, §9.13, §10.6, §11.3–11.5, §11.7, §11.11, §11.12, §27.5 pasos 2–5; Fases 6–9 y 12 de §18)

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Seleccionar objetos y filtrar datos (Prioridad: P1)

Como operador quiero elegir qué esquemas, tablas y columnas migrar, y filtrar filas con una condición segura, para migrar solo lo necesario.

**Por qué esta prioridad**: define el alcance del Run; sin esto no hay plan.

**Prueba independiente**: seleccionar tablas en un origen de prueba, aplicar un filtro y ver el conteo estimado y la validación de la condición sin ejecutar datos.

**Escenarios de aceptación**:
1. **Dado** el árbol del origen, **cuando** selecciono objetos, **entonces** veo dependencias (FK, vistas) y advertencias de objetos faltantes.
2. **Dado** un filtro armado con el AST restringido de §9.12 (`and/or/not`, comparación, `is_null`, `in`, `between`), **cuando** lo valido, **entonces** se acepta y se muestra el conteo («Contar filas con filtro», `schema:countRows`).
3. **Dado** el modo avanzado de SQL libre (desactivado por defecto), **cuando** lo activo, **entonces** exige parser del dialecto, rechaza múltiples sentencias, DDL, DML, comentarios, subconsultas, referencias externas y funciones prohibidas, se muestra siempre en Revisión y requiere aceptación explícita (§9.12). Una condición con DDL/DML se rechaza con el motivo.

---

### Historia de usuario 2 — Revisar y editar el mapeo de tipos y nombres (Prioridad: P1)

Como operador quiero ver el mapeo sugerido, ajustarlo y reconocer las pérdidas, para controlar el resultado antes de ejecutar.

**Escenarios de aceptación**:
1. **Dado** el mapeo calculado, **cuando** lo reviso, **entonces** veo por columna origen→destino, indicadores verde (exacto), amarillo (`LOSSY`) y rojo (`UNSUPPORTED`), y por tabla solo las estrategias que soporta el destino (`staging_swap` recomendada, `create`, `drop_and_create`, `truncate_and_load`, `append`, `upsert`) (§11.4).
2. **Dado** una columna `LOSSY`, **cuando** intento continuar sin reconocerla, **entonces** el plan no se puede confirmar.
3. **Dado** un renombrado de tabla/columna, **cuando** lo guardo, **entonces** se valida contra colisiones y reglas del destino.

---

### Historia de usuario 3 — Opciones de migración con valores seguros por defecto (Prioridad: P1)

Como operador quiero configurar estrategia, modo, rendimiento y validación con valores seguros por defecto, para no tener que entender todos los parámetros.

**Escenarios de aceptación**:
1. **Dado** el paso de opciones, **cuando** lo abro, **entonces** veo opciones básicas y un modo avanzado con descripciones y riesgo.
2. **Dado** `MigrationOptions`, **cuando** guardo, **entonces** se valida con Zod; es el único esquema de opciones del Run (no hay variantes). Cada opción del catálogo de §11.12 tiene su campo en `MigrationOptions`, en `AppSettings` o en el esquema del plugin, y cada campo tiene su opción. Los ajustes globales no entran en el plan ni en su hash.
3. **Dado** un preset, **cuando** lo aplico, **entonces** completa las opciones y permite guardar uno propio (canales `presets:*`; ver NC-006.5).

---

### Historia de usuario 4 — Revisar el plan y la vista previa de DDL (Prioridad: P1)

Como operador quiero ver un resumen del plan con el DDL que se ejecutaría, el riesgo y el hash del plan, para confirmar con conocimiento.

**Escenarios de aceptación**:
1. **Dado** el plan completo, **cuando** abro Revisión, **entonces** veo lo que exige §11.7: resumen, acciones destructivas en rojo, advertencias, DDL completo, opciones elegidas (diff contra defaults), checkboxes obligatorios, modo de consistencia explicado, impacto en producción, checklist de producción, plan de rollback y niveles de integridad.
2. **Dado** acciones destructivas, **cuando** confirmo, **entonces** debo escribir exactamente el nombre de la base destino (§11.7; ver NC-003.1).
3. **Dado** un cambio en el plan después de la vista previa, **cuando** intento ejecutar, **entonces** `run:start` recalcula el preview y, si el hash difiere, rechaza con `PLAN_CHANGED` (§12.1). También rechaza si cambió la identidad de origen o destino (NC-006.4); `run:resume` hace la misma verificación de identidad (ajustado 2026-12-29, segundo Analyze, ER-03).
4. **Dado** el plan, **cuando** lo exporto, **entonces** se descarga como JSON versionado (`planSchemaVersion`); también se puede ejecutar una simulación (dry-run) y medir velocidad (`plan:measureSpeed`).

---

### Historia de usuario 5 — Centro de configuración (Prioridad: P3)

Como administrador quiero un centro de configuración con los ajustes globales y por motor, para adaptar la herramienta a mi entorno sin tocar archivos.

**Escenarios de aceptación**:
1. **Dado** el Centro de configuración, **cuando** cambio una opción, **entonces** se valida, se persiste y queda auditada.
2. **Dado** un ajuste de plugin, **cuando** el plugin lo declara, **entonces** aparece en la sección del motor (el origen de esos ajustes es NC-004.2).

---

### Historia de usuario 6 — Objetos programáticos (vistas, funciones, procedimientos, triggers) (Prioridad: P2)

Como operador quiero ver y decidir qué objetos programáticos se migran, se traducen o se omiten, para no perder lógica de negocio sin saberlo.

**Escenarios de aceptación**:
1. **Dado** triggers, vistas, funciones y procedimientos en el origen, **cuando** reviso el plan, **entonces** cada uno tiene uno de los seis estados de `SchemaObjectStatus` (`migrated_automatically`, `migrated_manual_required`, `supported_not_migrated`, `unsupported_destination`, `requires_review`, `excluded_by_user`) y la migración automática solo se permite si el plugin declara traducción y despliegue seguros para esa combinación de origen, destino, versión, permisos y objeto (§9.13).
2. **Dado** un objeto no migrado automáticamente, **cuando** termina el Run, **entonces** queda listado en el reporte con su DDL exportado.
3. **Dado** triggers del destino, **cuando** se migra, **entonces** permanecen activos por defecto; desactivarlos exige confirmación, trazabilidad y verificación de reactivación (§9.13).

### Casos límite

- Selección vacía o tabla sin PK ni índice único → estrategia de chunking alternativa o bloqueo con motivo.
- Nombres duplicados tras normalizar mayúsculas/minúsculas o longitud máxima.
- Dependencias circulares entre FKs → orden diferido de constraints.
- Plan editado en otra pestaña/sesión (versión obsoleta).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: El sistema DEBE ofrecer selección de objetos con árbol de origen, dependencias y filtros. [§11.3]
- **FR-002**: Los filtros de filas DEBEN modelarse con el AST restringido de §9.12 por defecto; el SQL libre es un modo avanzado explícito con las reglas de §9.12/§10.6, siempre visible en Revisión, y rechaza siempre las subconsultas (NC-006.9). `EXPLAIN` controla el costo del filtro. [§9.12, §10.6, §11.3] (ajustado 2026-12-28, Analyze, AN-22)
- **FR-003**: El mapeo DEBE ser editable por el usuario con validación de colisiones y reconocimiento de pérdidas. [§11.4] *(ampliado: feature 019, 2026-12-19 — con el check «Mapear a un destino existente» el destino se **elige** entre los objetos reales del destino, 1:1, en lugar de escribirse; ver `documentation/specs/019-mapeo-a-destino-existente/spec.md`)*
- **FR-004**: `MigrationOptions` DEBE definirse con Zod, con valores seguros por defecto. El catálogo de la UI se corresponde 1:1 con los campos de `MigrationOptions`, `AppSettings` y el esquema de cada plugin (SC-003). [§11.6, §11.12.2] (ajustado 2026-12-28, Analyze, AN-47)
- **FR-005**: La revisión DEBE cumplir todo el contenido de §11.7 (incluida la confirmación reforzada para acciones destructivas y el hash SHA-256 del plan guardado al confirmar) y exigir nueva vista previa ante cambios. [§11.7, §12.1]
- **FR-006**: El plan DEBE ser exportable/importable como JSON versionado. [§11.5, §26.4] *(ampliado: feature 016, 2026-12-19 — las plantillas de plan `.dbmtemplate.json` extienden este requisito; ver `documentation/specs/016-cli-programacion-y-plantillas/spec.md`)*
- **FR-007**: El Centro de configuración DEBE exponer los ajustes de §11.12 (incluidos los de plugins) con validación y auditoría. [§11.11, §11.12]
- **FR-008**: Los objetos programáticos DEBEN descubrirse, clasificarse con `SchemaObjectStatus`, exportar su DDL y reportarse. [§9.13]
- **FR-009**: El flujo del wizard DEBE seguir los pasos 2–5 de §27.5 (selección, mapeo, opciones, revisión). [§27.5]
- **FR-010** *(añadido: ANALISIS-DE-BRECHAS 2.3)*: Revisión DEBE mostrar el **mapa de dependencias** de los objetos programáticos (qué procedimiento, vista, función o *trigger* lee, escribe o llama a qué objeto), con filtro por tabla y por objeto, cuando el plugin declare `objectDependencies` (004 FR-011). Debe avisar siempre que el SQL dinámico (`EXEC(@sql)`, `sp_executesql`) no se detecta. El mapa se incluye en el reporte (002) como subsección de «Objetos no migrados» (§24.2 punto 13), no como sección 16 (ajustado 2026-12-28, Analyze, AN-45).

### Entidades clave

- **MigrationPlan / PlanVersion** (inmutable, con hash)
- **MigrationOptions**
- **FilterExpression**
- **TableMapping / ColumnMapping**
- **SchemaObjectStatus** (objetos programáticos)
- **Preset**

## Criterios de éxito *(obligatorio)*

- **SC-001**: Un filtro SQL libre con DDL/DML, comentarios, subconsultas, múltiples sentencias o funciones prohibidas es rechazado en el 100% de los casos del corpus de pruebas. [AC Fase 6]
- **SC-002**: Un cambio en el plan, o en la identidad de origen o destino (NC-006.4), entre la vista previa y `run:start` produce `PLAN_CHANGED`. Un cambio de identidad antes de `run:resume` también. [§4.8, §12.1] (ajustado 2026-12-29, segundo Analyze, ER-03)
- **SC-003**: Cada opción del catálogo de §11.12 tiene su campo en `MigrationOptions`, `AppSettings` o el esquema del plugin, y viceversa (test de correspondencia en los dos sentidos); los ajustes globales no entran en el plan ni en su hash. (ajustado 2026-12-28, Analyze, AN-47)
- **SC-004**: E2E del wizard (pasos 2–5) con fixtures de origen/destino.

## Supuestos

- El plan es inmutable una vez confirmado; editar crea una versión nueva.
- Existen los canales `presets:*`; dónde se almacenan los presets es NC-006.5.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12 (opción recomendada): NC-006.1 — Por defecto, **constructor visual sobre el AST** restringido de §9.12. Modo avanzado opcional: SQL libre validado con el parser del dialecto, solo expresiones de lectura y **sin subconsultas**, sin excepción (NC-006.9). `EXPLAIN` (`QueryPlanInspector`) controla el costo del filtro. (ajustado 2026-12-28, Analyze, AN-22)]
- [RESUELTO 2026-12-12: NC-006.2 — `FilterExpression` = unión discriminada Zod: `{ kind: "ast", expr }` (esquema recursivo con `z.lazy`, 1:1 con el tipo de §9.12) | `{ kind: "sql", sql, dialect }`. El tipo TypeScript se deriva con `z.infer`. Que el modo `sql` esté habilitado por defecto o no depende de NC-006.1.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-006.3 — Se agregan a `MigrationOptions`: `autoResume: { enabled, maxAttempts, backoffSeconds }` (por defecto desactivado; `maxAttempts` de 1 a 10, por defecto 3; `backoffSeconds` de 1 a 300, por defecto 5; no es el `retry.maxAttempts` de reintentos del contrato congelado) y `respectMaintenanceWindows: boolean` (por defecto `true`). `maintenanceWindows` vacío = sin restricción; `respectMaintenanceWindows = false` ignora las ventanas y, en producción, exige confirmación tipada. Vale también para NC-009.3. La opción `captureBeforeImages` del contrato congelado y del catálogo §11.12 **no se ofrece**: sale del catálogo vigente (007 NC-007.25). (ajustado 2026-12-29, segundo Analyze, ER-07, ER-39)]
- [RESUELTO 2026-12-12 (opción recomendada): NC-006.4 — `ConfirmPlan` tiene canal propio `plan:confirm`, que recibe el `previewHash` que vio el usuario y devuelve un `confirmationId` atado a ese hash **y** a la identidad de origen y de destino: motor, host, puerto, base y entorno de cada perfil. `run:start` recibe `{ planId, confirmationId, typedConfirmation? }`; `core` recalcula el preview, vuelve a leer los dos perfiles y compara. `run:resume` verifica la misma identidad de origen y de destino, con el mismo rechazo `PLAN_CHANGED`. Rotar la credencial no cambia la identidad. Si algo difiere, `PLAN_CHANGED`; si lo que cambió es la identidad, con motivo `source_identity_changed` o `target_identity_changed`. Los servidores siguen fuera del `previewHash` (NC-006.10). (ajustado 2026-12-29, segundo Analyze, ER-03)]
- [RESUELTO 2026-12-12: NC-006.5 — Se agrega a la App DB `preset (id TEXT PRIMARY KEY, name TEXT NOT NULL, is_builtin INTEGER NOT NULL DEFAULT 0, options_json TEXT NOT NULL, schema_version INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`; `options_json` se valida con el esquema de `MigrationOptions` al leer.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-006.6 — Se agrega el paso del pipeline (ver NC-007.4) y se usa el puerto `ProgrammableObjects` (NC-004.1). En v1 se despliega solo lo que el usuario marcó como «traducido y aprobado»; el resto se exporta como DDL y se lista en el reporte. No hay traducción automática en v1.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 4 y 8): NC-006.7 — **`autoResume` y `roundingMode`.** (1) `autoResume` (NC-006.3) y `respectMaintenanceWindows` **no aplican** a un Run en `commit_uncertain`, `recovery_required` ni `manual_intervention_required` (NC-007.14): esos estados se reanudan solo por una persona (UI con confirmación tipada; CLI con TTY, id del Run y contraseña maestra tipeada, NC-016.14). El esquema Zod de `MigrationOptions` y el texto de la opción lo dicen. Reanudar desde `paused` en producción reutiliza la aprobación solo si el hash del plan y la huella del destino coinciden y la aprobación no venció. (2) **Mapeo de tipos**: cada `TypeMapping` con decimal o fecha/hora lleva `roundingMode`, por defecto `HALF_AWAY_FROM_ZERO`; **toda baja de escala o de precisión es `LOSSY`** y se aprueba en la Revisión con el modo de redondeo a la vista (NC-008.7).]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgo 14): NC-006.8 — **Modo del destino en el mapeo y en la Revisión.** El paso de mapeo y la Revisión muestran el modo (`targetMode: derived | existing`, feature 019; ajustado 2026-12-28, Analyze, AN-28). Hasta que 019 T019 lo habilite (Etapa 12), el esquema solo acepta `derived` (ajustado 2026-12-29, segundo Analyze, ER-40). Con `existing`, las tablas emparejadas se marcan «destino existente: solo datos» y la Revisión lista lo que **no** se hace (esquema, constraints e índices, secuencias y objetos programáticos; NC-007.17), lo que se valida (NC-008.8) y las estrategias destructivas con `[DESTRUCTIVA]` (NC-007.13, NC-019.12). Sin el check, la 006 sigue igual. **Estrategias en modo `existing`**: la estrategia por defecto es `append`; también se admiten `upsert` y `truncate_and_load` (las dos destructivas, NC-007.13; `truncate_and_load` se rechaza en una tabla con FK entrantes, 007 NC-007.28 (4)) (ajustado 2026-12-29, tercer Analyze, TA-01); `staging_swap` y `drop_and_create` no se ofrecen. La Revisión muestra la huella del destino por tabla y avisa si cambia (`TARGET_SCHEMA_CHANGED`, NC-007.19) (ajustado 2026-12-21, tercera auditoría, H-11).]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-22; pendiente de ratificar por Gerardo): NC-006.9 — **Sin subconsultas en el filtro.** El filtro SQL libre rechaza siempre las subconsultas; se quita la excepción de NC-006.1. `EXPLAIN` queda como control de costo del filtro.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-38; ratificada por Gerardo el 2026-12-29): NC-006.10 — **Qué entra en `previewHash`.** Entra **todo** el plan: tablas, mapeo, transformaciones, filtros, opciones (incluido `mode`), estrategias, `targetMode`, DDL previsto y huella del esquema de origen; con `existing`, también la huella del destino por tabla. La única lista de exclusiones, cerrada, es: nombres de perfil, servidores, fechas y estimaciones. La identidad de origen y destino se verifica aparte, con el `confirmationId` (NC-006.4; en ejecuciones desatendidas, además 016 FR-013). (ajustado 2026-12-29, segundo Analyze, ER-39)]