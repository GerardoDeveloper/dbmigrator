# Tareas: Comparador de esquemas y datos, y estimador

**Entrada**: `spec.md`, `plan.md`, `quickstart.md` · **Prerrequisitos** (según `documentation/ROADMAP.md`, Etapa 12): Etapas 5 y 6 cerradas (008, 009 y la UI de 010). Puede correr en paralelo con las Etapas 7 a 10. Es la **primera** de las cuatro features de la Etapa 12 (018 → 019 → 016 → 017): 017 usa `ChunkDiffService` y 016 implementa los comandos `compare` y `estimate` de la CLI y el origen «desde plantilla» (T065 a T067 de 016; NC-016.15).
**Etapa del ROADMAP**: la **12**, todas las tareas (primera feature de la etapa).

## Fase 0: Decisiones — inicio de la Etapa 12
- [ ] T001 Registrar NC-018.1 a NC-018.14 (NC-018.11 viene de la reauditoría del 2026-12-19 y NC-018.12 a NC-018.14, del Analyze del 2026-12-28; resueltas, pendientes de ratificar por Gerardo) y ADR-0022 en `documentation/DECISIONS.md`.
- [ ] T002 Confirmar con las features 016 y 017 dos contratos: la tabla de códigos de salida de `compare` y `estimate` (NC-018.9) y la firma del puerto `ChunkDiffService` que consume 017.
- [ ] T003 Enmienda de 002 (`/speckit-clarify`): tipo de operación `compare` en el TraceStore, con identificador propio, estados y HMAC, y el generador de reportes aceptándola como fuente (NC-018.1).

## Fase 1: Dominio, puertos y protocolo — base de todo
- [ ] T004 [P] Tipos de dominio del comparador en `src/backend/domain/comparison/`: `ComparisonSpec`, `SchemaDifference`, `TableComparison`, `RowDifference`, con esquemas Zod en los bordes. Sin E/S. Además crea `ObjectPair` en `src/backend/domain/pairing/` (lugar neutral; 019 T005 solo le agrega `pairOrigin`; tercera auditoría, H-43). Los estados de la operación `compare` incluyen `paused` (NC-018.14).
- [ ] T005 [P] Tipos de dominio del estimador en `src/backend/domain/estimation/`: `Estimate`, `TableEstimate`, `PhaseEstimate`, `CalibrationSample` (incluye filas y bytes escritos y tiempo de escritura, FR-019). Filas y bytes en `bigint` o *string* decimal (FR-022).
- [ ] T006 Puertos `SchemaComparator`, `ChunkDiffService` y `StatisticsProvider` en `src/backend/application/ports/`, y *capability* opcional `tableStatistics` en el manifest del plugin (puerto opcional, NC-004.1). Sin `if/switch` por motor.
- [ ] T007 Contract tests de los tres puertos con dobles de prueba; `depcruise` verde (la matriz de capas de §4.2 no se rompe).
- [ ] T008 Verificar si el protocolo de la 011 expone el digest de un rango y la relectura por rango fuera de un Run. Si no, agregar esa operación **de solo lectura** al protocolo y a los drivers que ya soportan L2, con pruebas de contrato (FR-005).

**Salida**: puertos y tipos compilados, contract tests en verde, capas verificadas y el protocolo cubre el digest de rango sin Run.

## Fase 2: Comparador de esquema (US1) — P1
- [ ] T009 Comparación de la introspección normalizada: columnas, tipos, nulabilidad, clave primaria, índices, restricciones y *collation* (FR-003), reutilizando la normalización de la huella de 007 FR-015.
- [ ] T010 Clasificación de cada diferencia (`only_in_source`, `only_in_target`, `different`, `compatible`, `not_comparable`) con la matriz de compatibilidad de 004 y renombrados explícitos (FR-002, FR-004).
- [ ] T011 Presencia de objetos programables (procedimientos, funciones, vistas, *triggers*), sin comparar cuerpos (FR-003).
- [ ] T012 Pruebas de la fase: esquemas idénticos → «sin diferencias» explícito; columna de más; tipo distinto compatible y con pérdida; objeto sin permiso de lectura → `not_comparable`. **Propiedad**: comparar un esquema consigo mismo da cero diferencias, e intercambiar origen y destino intercambia `only_in_source` por `only_in_target`.

**Salida**: historia 1 demostrada con la prueba independiente; propiedades en verde.

## Fase 3: Comparador de datos (US2) — P1
- [ ] T013 Sesiones de solo lectura en ambos lados: apertura en modo solo lectura del motor y una **guardia** del adaptador que rechaza cualquier sentencia que no sea de lectura (FR-001). Sin `TargetLock`, sin tablas de control, sin DDL (NC-018.5).
- [ ] T014 Tubería por niveles: L0 conteos → digests L1/L2 por chunk con la codificación canónica y Merkle por tabla, con la clave HMAC propia de la comparación (FR-005, NC-018.2). El tipo canónico sale del plan; sin plan (por nombre o desde plantilla), es el común sin pérdida de 008 NC-008.10 y, si no hay, se informa diferencia de tipo, la columna no entra al digest y la operación queda `completed_with_warnings`. Desde un plan, L0 y L1/L2 leen el origen con su filtro de filas; el destino, entero; por nombre no hay filtro (FR-002) (ajustado 2026-12-29, tercer Analyze, TA-10).
- [ ] T015 `ChunkDiffService`: en los chunks distintos, `LocateDivergentRows` y lista de claves faltantes, sobrantes y distintas con las columnas que difieren, con memoria acotada al chunk (FR-006). La localización y la relectura leen el origen con el filtro del plan (FR-002) (ajustado 2026-12-29, tercer Analyze, TA-10).
- [ ] T016 Tablas sin clave (NC-008.4, cubos y multiconjuntos, con B y el tope de NC-008.9) y tipos no verificables (NC-008.5): resultado `verified_with_warnings` o `partial` según corresponda (FR-007).
- [ ] T017 Valores ocultos por defecto: el resultado lleva claves y nombres de columna; opción de valores solo con reporte cifrado y nunca para columnas sensibles; claves como HMAC (no cifradas) cuando alguna columna es sensible o `sensitiveData = true`, en todas las salidas, traza y `--json` incluidos (salvo los límites del checkpoint, cifrados: NC-018.13); los valores nunca van a la terminal, tampoco interactiva (FR-008, NC-018.3, NC-018.11, NC-018.13).
- [ ] T018 Sistema vivo: aviso «no atómico» y relectura única de los chunks distintos, con la clase `changed_during_compare` (FR-009, NC-018.4).
- [ ] T019 Producción: Load Governor y ventanas cuando un lado es `production`; fuera de ventana no arranca; si se cierra, pausa con checkpoint y queda `paused` (`running ⇄ paused`) (FR-010, NC-018.5, NC-018.14). Esta tarea guarda el checkpoint y entrega el caso de uso que la reanuda por su id, respetando la ventana; la CLI (15 y `--resume`) es de 016 T065 (ajustado 2026-12-29, tercer Analyze, TA-28). También entrega el caso de uso que cancela una pausada, con test de que `trace:rotate` se rechaza con ella en la lista y pasa después de terminarla o cancelarla (002 NC-002.13) (ajustado 2026-12-29, tercer Analyze, TA-07). Al tomar el bloqueo de instancia, una `running` sin proceso vivo pasa a `paused` si tiene checkpoint válido, o a `failed` si no; una `paused` conserva claves y checkpoint fuera de la retención (NC-018.14), con test de los dos casos y de la retención. Restablecer el vault cancela las pausadas, también al completar un restablecimiento cortado (003 NC-003.7 (5) y (8); 003 T025), con test. `AbortSignal` en toda la tubería (FR-024). Si alguna columna es sensible o `sensitiveData=true`, los límites de rango del checkpoint se guardan cifrados con la clave de datos de la comparación, que se crea, se guarda y se borra como su clave HMAC (NC-018.14; 008 NC-008.6); test: una pausa con PK sensibles no deja límites en claro y la reanudación tras reiniciar los descifra (ajustado 2026-12-29, tercer Analyze, TA-28).
- [ ] T020 Pruebas de la fase: (a) **el comparador no escribe en ningún lado**: con usuarios solo lectura en ambos, termina bien y el registro de sentencias tiene cero no-lecturas (SC-003); (b) **alteración de 1 byte** detectada y localizada por su clave (SC-002); (c) **propiedad**: comparar una migración recién validada da cero diferencias en todos los pares de la matriz (SC-001; sin `append` ni `upsert` sobre tablas con filas previas); (d) memoria O(1) con tablas 10× más grandes (SC-005); (e) tabla sin clave, tipo desconocido y XML no canonicalizable; (f) sistema vivo con inserciones concurrentes; (g) lado `production` fuera de ventana; (h) sin plan: par con tipo común sin pérdida (entero y decimal) da el mismo digest y par sin tipo común informa diferencia de tipo, no compara esa columna y la operación queda `completed_with_warnings`, nunca `completed` (NC-008.10); (i) migración con filtro de filas comparada desde su plan da cero diferencias, también en L0, y una fila de más en el destino se informa (FR-002, SC-001) (ajustado 2026-12-29, tercer Analyze, TA-10). En `test-hardened`.

**Salida**: historia 2 demostrada; SC-001, SC-002, SC-003 y SC-005 en verde.

## Fase 4: Traza, reporte, borrador de plan, CLI y UI (US3) — P1
- [ ] T021 Registro de la operación `compare` en el TraceStore: intención antes del primer efecto, HMAC de digests y resumen, estados (FR-011). **Bloqueada por T003.**
- [ ] T022 Reporte de comparación (HTML, PDF y JSON con `reportSchemaVersion`) por el generador de 002, con la sección «comparación no atómica» y sin datos de filas salvo T017. Muestra el filtro de filas usado y, si el plan viene con su Run en la traza, explica los faltantes por filas rechazadas (007 NC-007.29) (ajustado 2026-12-29, tercer Analyze, TA-10).
- [ ] T023 Borrador de plan de sincronización: solo tablas con clave, estrategia `upsert`, filas sobrantes listadas y sin borrado, tablas sin clave fuera con su motivo; entra a Revisión con su `previewHash` (FR-012, NC-018.10). Copia el filtro de filas usado, con test (ajustado 2026-12-29, tercer Analyze, TA-10).
- [ ] T024 Movida a 016 T065 (comando `dbmigrator-cli compare`; el origen «desde plantilla» de FR-002 va en 016 T067). 018 deja el caso de uso y los códigos de NC-018.9 listos para que 016 los enchufe.
- [ ] T025 Pantalla de comparación en `src/frontend/`: selector de pares (plan, nombre; la opción «plantilla» la suma 016 T067) (ajustado 2026-12-29, tercer Analyze, TA-31), reanudar o cancelar una comparación `paused` (T019), niveles, opción de valores, resultados por tabla; tokens, i18n, estados vacío/carga/error, WCAG 2.2 AA y `axe-core` (FR-025).
- [ ] T026 Pruebas de la fase: **canarios** en las tablas; ninguno aparece en la traza, los logs, la consola ni un reporte sin cifrar (HTML, PDF, JSON); los valores de fila solo están en el reporte cifrado, con opt-in y nunca de columnas sensibles (SC-004); «Verificar reporte» recalcula el HMAC; el borrador no se ejecuta sin Revisión ni confirmación; E2E con Chrome y `tauri-driver`.

**Salida**: historia 3 demostrada (UI, reporte y borrador de plan); SC-004 en verde. El comando `compare` de la CLI se valida en 016 T065.

## Fase 5: Estimador (US4) — P2
- [ ] T027 [P] Adaptadores de `StatisticsProvider` por plugin, declarados con la *capability* `tableStatistics`: filas, tamaño promedio de fila y fecha de las estadísticas. Solo lectura; nunca `ANALYZE` ni equivalentes (NC-018.8).
- [ ] T028 Volumen y espacio por tabla: filas × tamaño promedio, LOB aparte, y espacio en el destino con *staging*, copias `_dbm_bak_*` y ledger según la estrategia (FR-015).
- [ ] T029 Duración por fase con la parte de lectura de `plan:measureSpeed`, usando una medición ya hecha o pedida aparte, con la velocidad de escritura solo de la calibración histórica (la lee de la App DB si ya existe) y «sin medir» si no hay historia (NC-018.12), pesos de NC-007.3, L2 y tope del Load Governor (FR-016).
- [ ] T030 Fecha y hora de fin con ventanas de mantenimiento, en UTC y convertida a la zona de la persona para mostrar (FR-017, FR-022).
- [ ] T031 Rango p50/p90 y confianza (alta, media, baja), con las constantes de NC-018.6 y NC-018.8 en un solo lugar (FR-018, FR-021). Sin velocidad medida, rango amplio marcado «sin medir», nunca un número único (FR-014, NC-018.12). Con 1 a 4 muestras, p90 = p50 × 1,5, marcado «pocas muestras» (NC-018.6).
- [ ] T032 Integración con el preflight de 007: se corre ahí y a pedido; aviso cuando no entra en las ventanas y la estrategia no pausa (FR-014, FR-020). El espacio insuficiente sigue bloqueando el preflight existente.
- [ ] T033 Pantalla de estimación en el preflight; etiqueta «estimación» siempre visible, nunca un número único (FR-025). El comando `dbmigrator-cli estimate` fue **movido a 016 T066**.
- [ ] T034 Pruebas de la fase: plan con estadísticas conocidas (filas, bytes y espacio exactos); estadísticas ausentes y viejas (confianza baja, rango más ancho, ninguna sentencia de escritura); fin estimado con ventanas que cruzan medianoche y cambio de huso; números `bigint` sin `Number()`; 500 tablas en menos de 5 s sin contar `plan:measureSpeed` (SC-007, NC-018.12); sin historial, la escritura queda «sin medir» aunque haya medición de lectura, y el resultado es un rango marcado «sin medir»; con 1 y con 4 muestras, p90 = p50 × 1,5 y marca «pocas muestras».

**Salida**: historia 4 demostrada; SC-007 en verde.

## Fase 6: Calibración (US5) — P2
- [ ] T035 Tabla de calibración en la App DB (cambio de esquema con su migración y prueba): estimado, real, filas y bytes escritos, tiempo de escritura, par de motores, equipo y fecha, con valores decimales, filas y bytes como *string* (FR-019) (ajustado 2026-12-29, revisión independiente, RI-13).
- [ ] T036 Registro al cerrar cada Run: guarda real contra estimado, filas y bytes escritos y tiempo de escritura (RI-13); una corrida con falla o cancelada no cuenta (NC-018.7). **Salida**: test que lee de la App DB los tres datos de escritura de un Run cerrado.
- [ ] T037 Factor por mediana de las últimas 20 corridas, mínimo 5 muestras, acotado a [0,25; 4], sin mezclar equipos; etiqueta según las muestras: 0 = «sin medir», 1 a 4 = «pocas muestras», 5 o más = «calibrada con N corridas» (NC-018.6, NC-018.7) (ajustado 2026-12-29, revisión independiente, RI-14).
- [ ] T038 Pruebas de la fase: menos de 5 muestras no corrige; las etiquetas con 0, 1, 4 y 5 muestras son «sin medir», «pocas muestras», «pocas muestras» y calibrada; cada muestra guarda filas, bytes y tiempo de escritura (RI-13, RI-14); factor acotado; equipos distintos no se mezclan; **banco de calibración**: con 5 corridas previas, el real es menor o igual al p90 en al menos el 90 % de las corridas de la matriz, y se informa aparte la parte bajo el p50 (SC-006, NC-018.12).

**Salida**: historia 5 demostrada; SC-006 en verde o constantes ajustadas y registradas en `documentation/DECISIONS.md`.

## Transversal — acompaña a cada fase
- [ ] T039 Ayuda por código de error nuevo (010 FR-010) y por pantalla, con **test de CI** que falla si un código de error de esta feature no tiene su entrada en `src/frontend/assets/help/es/errores/` (y viceversa).
- [ ] T040 Matriz de pruebas de comparación por par de motores (todos los de la Etapa 3 y SQL Server, más los motores que existan al correr esta feature) en `test-hardened`, con TLS obligatorio y usuario de mínimo privilegio.
- [ ] T041 Documentación: `doc-writer` documenta cada función antes de `make verify`; actualizar el `README.md` si cambia lo que describe.

**Salida**: SC-001 a SC-007 demostrados y `make verify` en verde con la salida registrada en `documentation/PROGRESS.md`.

## Dependencias
Fase 0 → Fase 1 → Fase 2 (esquema) → Fase 3 (datos) → Fase 4 (T021 espera a T003). Las Fases 5 y 6 dependen solo de la Fase 1, de 007 y de 009, y pueden ir en paralelo con las Fases 2 a 4. T039 a T041 acompañan a cada fase. 017 usa `ChunkDiffService` (T015) y 016 integra `compare` y `estimate` (T065 y T066 de 016); por eso esta feature va primera dentro de la Etapa 12.
