---
description: "Lista de tareas de la feature 008 — Integridad de datos"
---

# Tareas: Integridad de datos

**Prerrequisitos**: 002, 004, 007. **Origen**: §9.6 y `integrity.*` de §11.6. Pruebas primero (deben fallar).
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».
**Etapas del ROADMAP** (ajustado 2026-12-28, Analyze, AN-24 y AN-32): la **5** (integridad y producción segura), salvo estas tareas. **Etapa 2**: T026. **Etapa 3**: T002, T004, T006, T023, T025 y T030 (codificación canónica y vectores dorados; la salida de esa etapa exige codificación idéntica en TS y Go contra `tests/golden/`). **Etapa 12**: T027, con la feature 019.

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-008.1 a NC-008.5 (resueltas; NC-008.5 agrega decimal, fecha/hora, flotante, desconocido y XML): HMAC por Run, digest nativo, tipos nuevos y tablas sin PK en `documentation/CANONICAL_ENCODING.md`
- [ ] T002 [P] **Etapa 3 (adelantada: la necesita la salida de la Etapa 3)**. Crear `documentation/CANONICAL_ENCODING.md` con el formato por tipo (tag, longitud varint, reglas de §9.6)

**Salida**: `documentation/CANONICAL_ENCODING.md` (primer borrador de reglas ya creado el 2026-12-19) cubre todos los tipos canónicos con las reglas de NC-008.1 a NC-008.5 y la tabla de tags fijada (prueba de SC-002 en la Fase 3).

## Fase 2: Fundacional
- [ ] T003 Value object `Digest` en `src/backend/domain/value-objects/` y `MerkleTree` en `src/backend/domain/validation/` con tests
- [ ] T004 **Etapa 3 (adelantada: la necesita la salida de la Etapa 3)**. Implementar `CanonicalEncoder` en `src/backend/infrastructure/canonical-encoding/` con vectores conocidos (dorados) en `tests/golden/` y `tests/fixtures/`
- [ ] T005 Property-based: determinismo e independencia del motor de origen

**Salida**: `Digest`, `MerkleTree` y `CanonicalEncoder` pasan sus tests y el property-based; los vectores dorados existen para que el sidecar Go los reutilice (SC-002).

## Fase 3: Historia 2 — Codificación canónica (P1)
- [ ] T006 [P] [US2] **Etapa 3 (adelantada: la necesita la salida de la Etapa 3)**. Contract test de vectores conocidos por motor en `tests/contract/canonical-encoding.contract.test.ts`
- [ ] T007 [P] [US2] Tests de NFC/NFD, `CHAR(n)`, NULL vs cadena vacía, JSON (JCS), fecha/hora con precisión mínima común
- [ ] T008 [US2] Integrar el codificador en el pipeline (`CanonicalHasher`, §9.3) en `src/backend/application/pipeline/`

**Salida**: SC-002 demostrado (bytes idénticos para todos los motores soportados) y FR de codificación canónica cubiertos por T006–T007.

## Fase 4: Historia 3 — Digest por chunk y cubos hash (P1)
- [ ] T009 [P] [US3] Tests de digest *ordenado*, *multiset* y cubos hash (tablas sin PK según NC-008.4), con B, el tope, la repartición de un cubo grande y el valor repetido de NC-008.9
- [ ] T010 [US3] Implementar los tres modos de digest (cubos según NC-008.9: B nunca es la cantidad de chunks) y registrar el tipo por chunk en `table_chunk`

**Salida**: SC-004 demostrado (digest de una tabla grande con memoria O(1)) y los tres modos de digest pasan sus tests, también sobre tablas sin PK (NC-008.4).

## Fase 5: Historia 1 — Niveles L0–L7 (P1) — Etapa 5, núcleo de la feature
- [ ] T011 [P] [US1] Test: alterar 1 byte en el destino se detecta y se localiza (L2 + `LocateDivergentRows`)
- [ ] T012 [P] [US1] Test: `integrity.levels` rechaza la ausencia de L1 (esquema de §11.6)
- [ ] T013 [US1] Implementar L0, L1 y L7 en `src/backend/application/use-cases/validation/`
- [ ] T014 [US1] Implementar L2 (relectura + Merkle) y `LocateDivergentRows` (búsqueda binaria por sub-rangos)
- [ ] T015 [US1] Implementar L3, L4 (muestreo `sampleRowsPerTable`), L5 y L6
- [ ] T016 [US1] Calcular el resultado por tabla (`verified` | `verified_with_warnings` | `mismatch`) y re-migrar chunks si `autoRemigrateMismatchedChunks`: cada chunk una sola vez, con la limpieza por estrategia de 007 NC-007.23; `append` sobre una tabla preexistente no se re-migra. Con `staging_swap`, sobre el *staging* (007 NC-007.21)
- [ ] T017 [US1] Persistir en `validation_check` / `validation_result` y reflejar en la sección 7 del reporte (feature 002)

**Salida**: SC-001 (alteración de 1 byte detectada y localizada en el 100% de los casos) y SC-003 (SQL Server 2008 → PostgreSQL con L0–L7 en verde o con advertencias LOSSY explicadas) demostrados.

## Fase 6: Historia 4 — Evidencia autenticada y hash del lado del servidor (P2)
- [ ] T018 [P] [US4] Test: «Verificar reporte» detecta la alteración de 1 byte
- [ ] T019 [US4] HMAC-SHA256 de digests y raíces con la clave HMAC del Run; firma del resumen y del reporte con la clave por instalación (NC-008.6)
- [ ] T020 [US4] `ServerSideHasher` por plugin (`src/backend/plugins/<motor>/hashing/`) usado solo entre el mismo motor

**Salida**: NC-008.1 demostrada (sin la clave del Run no se fabrican filas con el mismo digest) y «Verificar reporte» detecta la alteración de 1 byte.

## Pulido
- [ ] T021 Validar `quickstart.md`; registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Salida**: `make verify` en verde con su salida real en `documentation/PROGRESS.md` y criterios de salida de la Etapa 5 (ROADMAP) cumplidos para esta feature.

## Brechas de codificación canónica (NC-008.5)
- [ ] T022 [P] Tests endurecidos (`test-hardened`) de XML con re-serialización en SQL Server y Oracle: Canonical XML 1.1 en ambos lados cuando coincide y comparación «semántica» con tope `verified_with_warnings` cuando no (NC-008.5, hallazgo 29).
- [ ] T023 **Etapa 3 (adelantada, junto con T004)**. Generar y congelar los vectores dorados (entrada lógica → bytes canónicos en hexadecimal) en `tests/golden/` y volcarlos a la sección «Vectores» de `documentation/CANONICAL_ENCODING.md`; la fija la tabla de tags de T002, sin inventar bytes. Cubre al menos: `NULL` vs `''`, decimal `1.2300` y `-0.00`, `float32` `-0.0`, NaN, `timestamp` sin zona vs `timestamptz`, NFC vs NFD, UUID de SQL Server. **Salida**: TS y Go producen los mismos bytes (SC-002).
- [ ] T024 [P] Tests de NC-008.5: decimal LOSSY con conversión del origen y conteo de filas cambiadas, tipo desconocido que bloquea Revisión y tope `verified_with_warnings` al aceptarlo, y `float32`/`float64` con anchos distintos.

## Reauditoría 2026-12-19 (NC-008.6, NC-008.7, NC-008.8)
- [ ] T025 [P] Reglas de NC-008.7 en `documentation/CANONICAL_ENCODING.md` (sección «Reglas de la reauditoría») y sus vectores dorados en `tests/golden/`, comunes a TS y Go: `roundingMode` `HALF_AWAY_FROM_ZERO` con baja de escala y de precisión, `timestamptz → datetime` en reloj de pared UTC, Oracle `''` = NULL, fecha cero de MySQL (`zero-date` y política a NULL), `numeric` `+inf`/`-inf`/`nan`, y `CHAR` frente a `VARCHAR`. Se hace junto con T023 (Etapa 3). **Salida**: TS y Go producen los mismos bytes para cada regla (SC-002).
- [ ] T026 [P] **Etapa 2** (adelantada, AN-24; depende de 003 T012). Tests primero y luego implementación de las dos claves de NC-008.6: la clave HMAC por Run se genera en `core`, se guarda cifrada en el vault asociada al `runId`, sobrevive a un reinicio de la app y se borra con la retención del Run; la clave por instalación firma reportes y traza y no firma digests (y viceversa). Misma regla para la clave por comparación de la feature 018 y la clave por cadena de la 017 (NC-017.13). En la Etapa 2 el test recalcula un HMAC sobre bytes de prueba; la reanudación real la cubren 007 T010 y T019 de esta feature. **Salida**: la cadena de la traza usa la clave **por instalación** (NC-008.6); test de reinicio con el mismo HMAC y test de que cada clave rechaza la firma de la otra. 002 T013, T025 y T034 dependen de esta tarea. 003 T012 va antes y audita en `security_event` con un doble del registro hasta que existan esta tarea y 002 T013; la integración real la cierra 002 T013.
- [ ] T027 [US1] **Etapa 12**, con la feature 019. Validación sobre destino existente (NC-008.8): L0 y L2 con el conjunto de claves tal como se leyeron en cada chunk, consultado en el destino por lista de claves en trozos y sin acumular en memoria (conteo y digest sobre ese conjunto, no por rango; conteo total con `truncate_and_load`) y L5/L6 acotados a lo que creó o cargó el Run. Esta tarea es dueña de la comparación por conjunto de claves en el caso de uso de validación; 019 T020 es dueña de comparar por pares, de `rowsBefore` y de las reglas por estrategia, y la reutiliza. Depende de 007 T037 (consulta por lista de claves en trozos, NC-007.16) y de 019 T003. **Salida**: test con un destino que ya tiene filas ajenas al Run: la validación da `verified` y no `mismatch`.

## Analyze de Spec-kit (2026-12-28)

- [ ] T028 [US1] Caso de uso `revalidate` (AN-33; NC-002.9) en `src/backend/application/use-cases/validation/`: pasa por `OperationAuthorizer` y registra la intención. El canal es de 002 T030. Depende de 001 T059, T014 y 002 T030. **Etapa 5**. **Salida**: test de que revalida un Run terminado sin escribir en las tablas migradas y de que sin autorización no corre.
- [ ] T029 [P] [US3] Prueba de memoria del digest (NC-008.9, SC-004) en `tests/bench/` (propuesto): N y 10·N filas en una tabla de un solo flujo sin clave, con un cubo que supera el tope y un valor muy repetido. Depende de T010 y T014. **Etapa 5**. **Salida**: la memoria no crece con 10·N (prueba de heap, sin reloj).
- [ ] T030 [P] [US2] Regla y vectores dorados de NC-008.10 (tipo canónico del plan) en `documentation/CANONICAL_ENCODING.md` y `tests/golden/`: entero y decimal, boolean y numérico, uuid y texto; TS y Go. Depende de T004 y T006. **Etapa 3**. **Salida**: origen y destino con tipos nativos distintos dan los mismos bytes en TS y Go; una conversión con pérdida da diferencia.

## Dependencias
Fundacional → US2 → US3 → US1 → US4. L1 (T013) depende del pipeline de la feature 007. T026 (Etapa 2) solo depende de 003 T012. T030 va con T004 y T006. T027 va con la 019 (Etapa 12). T028 depende de 001 T059.
