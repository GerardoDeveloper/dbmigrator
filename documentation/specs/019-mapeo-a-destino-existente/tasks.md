# Tareas: Mapeo a un destino existente

**Entrada**: `spec.md`, `plan.md`, `quickstart.md` · **Prerrequisitos** (según `documentation/ROADMAP.md`, Etapa 12): Etapas 5 y 6 cerradas (006, 007, 008 y la UI de 010) y 004. Es la **segunda** de las cuatro features de la Etapa 12 (018 → 019 → 016 → 017): reutiliza `ObjectPair` de 018 (T004 de 018) y 016 guarda y valida los pares en sus plantillas y su CLI. Puede correr en paralelo con las Etapas 7 a 10.
**Etapa del ROADMAP**: la **12**, todas las tareas. La 019 es la dueña del modo `existing`: en la misma etapa se hacen 007 T041, la parte `existing` de 007 T038 y T039, 008 T027 y 006 T019, junto con T020 y T021 (ajustado 2026-12-28, Analyze, AN-32).

## Fase 0: Decisiones — inicio de la feature
- [ ] T001 Registrar NC-019.1 a NC-019.14 (NC-019.12 a NC-019.14 vienen de la reauditoría del 2026-12-19; resueltas; NC-019.3 ratificada por Gerardo el 2026-12-19, las demás pendientes de ratificar) y ADR-0024 en `documentation/DECISIONS.md`.
- [ ] T002 Confirmar tres contratos: con 018, el lugar neutral de `ObjectPair` y que el comparador acepta los pares de un plan; con 016, el formato de los pares dentro de una plantilla (por nombre) y que la CLI trata un par `suggested` como entrada inválida; con 017, que sigue en `derived` (sin mapeo a destino existente).
- [x] T003 *(Hecha: las enmiendas a 006, 007 y 008 quedaron escritas como NC-006.7, NC-007.17 y NC-008.8 en la reauditoría del 2026-12-19; NC-019.3 ratificada por Gerardo, nada queda pendiente de la tarjeta de decisión. Completada el 2026-12-21 (tercera auditoría, H-11): NC-006.8 (estrategias permitidas en modo `existing`) y NC-007.19 (huella del destino por tabla emparejada, `TARGET_SCHEMA_CHANGED`, `PLAN_CHANGED`/`target_schema_changed`, caso 5 de NC-007.12 → `manual_intervention_required` en tablas preexistentes).)* Enmiendas por `/speckit-clarify`: **006** (renombrado como elección entre lo existente, estrategias recortadas y `append` por defecto en este modo, `targetMode`), **007** (huella de esquema también del destino emparejado, `TARGET_SCHEMA_CHANGED`, NC-007.12 caso 5 en tablas preexistentes) y **008** (integridad con datos previos en el destino, NC-019.11). NC-019.3 ya está ratificada: `LOSSY` bloquea.
- [ ] T004 Verificar con el contrato de 004 que cada plugin lleva el tipo nativo **introspeccionado** a su tipo canónico (004 FR-004) con largo, precisión, escala y nulabilidad, y que la matriz de fidelidad cubre la contención entre tipos de la misma familia. Si falta, abrir una tarea en 004 y no avanzar la Fase 2.

## Fase 1: Dominio, puertos y módulo genérico — base de todo
- [ ] T005 Agregar `pairOrigin` (`suggested`/`confirmed`, con quién y cuándo confirmó) a `ObjectPair`, que 018 T004 ya crea en `src/backend/domain/pairing/` (H-43); `domain/comparison/` lo importa de ahí. Esquemas Zod en los bordes. Sin E/S ni cambio de contrato para 018.
- [ ] T006 [P] Tipos de dominio: `TargetMode`, `PairVerdict`, `TargetSchemaSnapshot`, y la ampliación de `TableMapping`/`ColumnMapping` (006) con `target` y `pairOrigin`. Contratos IPC con Zod (`mapping:loadTarget` paginado, `mapping:suggest`, `mapping:setPair`, `mapping:clearPair`, `mapping:evaluatePair`; nombres a fijar acá).
- [ ] T007 [P] Módulo `src/backend/lib/name-pairing/`: empareja dos listas de nombres con una función de normalización recibida por parámetro; marca ambigüedades (más de una coincidencia) sin elegir. Sin imports de capas ni `shared`, sin estado global, con pruebas y `README.md` (Art. II 1.10.0).
- [ ] T008 *Capability* `writableGeneratedColumns` en el manifest del plugin (por tipo de columna: *identity*, calculada) y puerto `ColumnCompatibility` en `src/backend/application/ports/`. Contract tests con dobles de prueba; `depcruise` verde. Sin `if/switch` por motor.

**Salida**: tipos y puertos compilados, contract tests en verde, capas verificadas y el módulo `lib` con su README.

## Fase 2: Emparejar y evaluar tipos (US2 y US3) — P1
- [ ] T009 Evaluación de compatibilidad en `src/backend/domain/mapping/compatibility/` como **Strategy por familia canónica** (texto, entero, decimal, fecha/hora, binario) con una única entrada `evaluateColumnPair`: contención de largo, rango, precisión y escala; nulabilidad; «no verificable» si el plugin no puede asegurar. Toda la regla de NC-019.3 vive acá y en ningún otro lugar. Todas las variantes pasan la misma suite de *contract tests*.
- [ ] T010 Caso de uso de sugerencia: introspecciona el destino (solo lectura, paginado), sugiere por nombre sin distinguir mayúsculas y sin prefijo de esquema con `lib/name-pairing`, y deja sin sugerir lo ambiguo. Todo par sale `suggested` (FR-004).
- [ ] T011 Reglas del emparejamiento: 1:1 en tablas y columnas, solo objetos existentes en el destino, identificadores por `quoteIdent` sobre la lista blanca ampliada (FR-003). Rechazo con motivo claro.
- [ ] T012 Pruebas de la fase: **tabla de pares** de la Historia 3 con resultado esperado (`varchar(80)`→`varchar(120)`, `int`→`bigint`, `decimal(10,2)`→`decimal(12,2)` aceptados; los inversos, `decimal(12,1)`, `varchar`→`int`, `timestamp`→`date` y `NULL`→`NOT NULL` bloqueados). **Propiedades**: un tipo siempre se contiene a sí mismo; si A contiene a B y B contiene a C entonces A contiene a C; la evaluación no depende del orden de las columnas. Sugerencia con `Users`/`USERS` sin sugerir. Cruzada por todos los pares de motores de la matriz (SC-002).

**Salida**: historias 2 y 3 demostradas con sus pruebas independientes; SC-002 en verde.

## Fase 3: Columnas sin pareja y estrategias (US4) — P1
- [ ] T013 Reglas de columnas sin pareja: origen sin pareja → omitida con advertencia; destino sin pareja → debe aceptar `NULL`, tener `DEFAULT`, ser *identity*/autogenerada o calculada; si no, bloquea el plan con el nombre de la columna (FR-009).
- [ ] T014 Columnas *identity* y calculadas del destino: no se eligen como destino salvo la *capability* `writableGeneratedColumns`; con ella, se permite y se avisa en Revisión que el DBA ajusta secuencias (FR-010).
- [ ] T015 Estrategias del modo: solo `append`, `upsert` y `truncate_and_load`, por defecto `append`; las otras tres no se ofrecen. `truncate_and_load` y `upsert` con confirmación reforzada de 006 Historia 4, en rojo en Revisión, y con backup verificado, confirmación tipada de que el otro sistema está detenido (siempre; registrada en `run_confirmation`), aviso de que la app no puede impedir escrituras ajenas, comparación de `rowsBefore` justo antes de escribir (si cambió, `TARGET_ROWS_CHANGED`: la tabla no escribe nada, queda `failed` y las demás siguen) y lo de 009 en producción (FR-011, FR-013, NC-019.12, NC-019.15).
- [ ] T016 `upsert`: la clave de conflicto debe estar emparejada con una PK o única del destino con el mismo conjunto de columnas; si no, no se ofrece y se explica (FR-012).
- [ ] T017 Escritura con los nombres del destino: verificar que `BulkWriter` y `Upserter` usen la lista de columnas destino de cada par y que el orden de carga use las FK del destino real. Ningún DDL de estructura sobre tablas emparejadas; las tablas auxiliares del Run (ledger) siguen sus reglas (FR-014).
- [ ] T018 Pruebas de la fase: **el registro de sentencias no tiene ningún `CREATE`, `ALTER` ni `DROP` sobre las tablas emparejadas** (SC-004); destino `NOT NULL` sin `DEFAULT` bloquea; `identity` sin la *capability* se rechaza; `upsert` sin clave emparejada no se ofrece; `truncate_and_load` pide la frase; `truncate_and_load` y `upsert` sin la confirmación de que el otro sistema está detenido no se ejecutan, y un `rowsBefore` cambiado da `TARGET_ROWS_CHANGED`, deja esa tabla `failed` sin ninguna escritura y las demás siguen (NC-019.15). En `test-hardened`.

**Salida**: historia 4 demostrada; SC-004 en verde.

## Fase 4: Plan, hash, revalidación, integridad y reporte (US5) — P2
- [ ] T019 Plan: `targetMode`, `target` y `pairOrigin` entran al `previewHash` junto con la huella del destino de cada tabla emparejada; `planSchemaVersion` + 1 (valor actual a leer del código) con lectura de planes viejos como `derived`; un plan con pares `suggested` no se confirma (FR-016, NC-019.7, NC-019.8).
- [ ] T020 Integridad por pares (008): L0 y digests comparan por los pares y solo sobre lo cargado; `rowsBefore` guardado en el preflight; reglas por estrategia de NC-019.11 y NC-019.13 (conjunto de claves tal como se leyeron en cada chunk, consultado en el destino por lista de claves en trozos y sin acumular en memoria; con `truncate_and_load` vale el conteo total); sin clave → `verified_with_warnings`. Esta tarea es dueña de comparar por pares, de `rowsBefore` y de las reglas por estrategia; la comparación por conjunto de claves es de 008 T027 y se reutiliza, no se duplica.
- [ ] T021 Revalidación: el preflight de 007 reintrospecciona el destino y rechaza con `PLAN_CHANGED` (motivo `target_schema_changed`); antes de cada tabla se recalcula su huella y, si cambió, se detiene con `TARGET_SCHEMA_CHANGED` mostrando la diferencia (FR-017). Sin reintento automático. Esta tarea es dueña de la reintrospección en el preflight y de las pruebas de punta a punta; la huella por tabla y sus errores en el motor son de 007 T041, y el salto de fases de NC-007.17 es de 007 T038 y T039.
- [ ] T022 Reporte de 002: sección con los pares (origen y destino, quién y cuándo confirmó), columnas sin pareja y avisos, en HTML, PDF y JSON con `reportSchemaVersion` (FR-019).
- [ ] T023 Pruebas de la fase: renombrar una columna emparejada entre Revisión y preflight → `PLAN_CHANGED` en el 100 % (SC-005); alteración durante el Run → solo esa tabla se detiene; plan viejo sin `targetMode` se lee como `derived`; con el check apagado la suite de 006/007 pasa sin cambios y el plan es equivalente (SC-001); **propiedad**: aceptado el par y cargado con `truncate_and_load`, 008 da `verified` en todos los pares de la matriz (SC-006).

**Salida**: historia 5 demostrada; SC-001, SC-005 y SC-006 en verde.

## Fase 5: Interfaz (US1 a US5) — P1/P2
- [ ] T024 [P] Molécula `src/frontend/shared-ui/molecules/pair-row/`: elemento de origen, selector del destino, estado (`suggested`, `confirmed`, `blocked`, sin pareja) y motivo. Agnóstica (`input()`/`model()`/`output()`), `OnPush`, prueba aislada (entradas, salidas, estados, teclado, `axe-core`).
- [ ] T025 [P] Organismo `src/frontend/shared-ui/organisms/pairing-board/`: dos listas (origen y destino) con las filas de `pair-row`, sin arrastrar como única vía (WCAG 2.2, 2.5.7), anuncio de estado a lectores de pantalla. Misma prueba aislada.
- [ ] T026 Página de la feature en `src/frontend/features/plan/pages/`: check «Mapear a un destino existente» apagado por defecto, aviso de tipos compatibles (FR-007), conexión con el store NgRx Signals y la Facade, estados vacío/carga/error, tokens e i18n `es-AR`. Check deshabilitado con el motivo si el perfil no puede leer el catálogo. Revisión con pares, columnas sin pareja y avisos; bloqueo de confirmación (FR-020).
- [ ] T027 Pruebas de la fase: E2E con Chrome y `tauri-driver` del recorrido completo del quickstart; solo con teclado; consola sin errores ni advertencias nuevas; ninguna acción destructiva con un clic ni con Enter.

**Salida**: recorrido completo en la UI, con `axe-core` limpio.

## Fase 6: Plantillas y CLI (US6) — P2
- [ ] T028 Movida a 016 T068 (plantillas con pares por nombre y modo, revalidados al instanciar; FR-021). 019 deja el formato de los pares listo para que 016 lo use.
- [ ] T029 Movida a 016 T069 (CLI: `targetMode: existing`, par `suggested` = entrada inválida, la CLI nunca confirma sugerencias).
- [ ] T030 Pruebas de la fase: plantilla exportada, importada e instanciada produce el mismo `previewHash` con el mismo destino (como 016 SC-008); par roto → sin confirmar; CLI con sugerencias → entrada inválida (SC-003). Se ejecutan cuando 016 T068 y T069 existen.

**Salida**: historia 6 demostrada; SC-003 en verde.

## Transversal — acompaña a cada fase
- [ ] T031 Ayuda por código de error nuevo (010 FR-010; `TARGET_SCHEMA_CHANGED`, `TARGET_ROWS_CHANGED` y los motivos de bloqueo de par) con **test de CI** que falla si un código de esta feature no tiene su entrada en `src/frontend/assets/help/es/errores/` (y viceversa).
- [ ] T032 Matriz de pruebas por par de motores (todos los de la Etapa 3 y SQL Server, más los que existan al correr esta feature) en `test-hardened`, con TLS obligatorio y usuario de mínimo privilegio; incluye rendimiento de 1.000 tablas × 100 columnas en menos de 2 s (SC-007).
- [ ] T033 Documentación: `doc-writer` documenta cada función antes de `make verify`; actualizar el `README.md` de la raíz y el de `lib/name-pairing/` si cambia lo que describen.

**Salida**: SC-001 a SC-007 demostrados y `make verify` en verde con la salida registrada en `documentation/PROGRESS.md`.

## Dependencias
Fase 0 → Fase 1 → Fase 2 → Fase 3 → Fase 4 → Fase 5 → Fase 6. La Fase 5 puede arrancar con T024 y T025 apenas termine la Fase 1 (los componentes son agnósticos). T004 bloquea la Fase 2. T005 espera a 018 T004. T020 espera a 008 T027; T021, a 007 T041. T031 a T033 acompañan a cada fase. T028 y T029 pasaron a 016 (T068 y T069); esta feature va antes que 016 dentro de la Etapa 12 para que 016 las implemente al crear la CLI y las plantillas.
