---
description: "Lista de tareas de la feature 008 — Integridad de datos"
---

# Tareas: Integridad de datos

**Prerrequisitos**: 002, 004, 007. **Origen**: §9.6 y `integrity.*` de §11.6. Pruebas primero (deben fallar).
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-008.1 a NC-008.4 (resueltas): HMAC por Run, digest nativo, tipos nuevos y tablas sin PK en `docs/CANONICAL_ENCODING.md`
- [ ] T002 [P] Crear `docs/CANONICAL_ENCODING.md` con el formato por tipo (tag, longitud varint, reglas de §9.6)

## Fase 2: Fundacional
- [ ] T003 Value object `Digest` en `src/domain/value-objects/` y `MerkleTree` en `src/domain/validation/` con tests
- [ ] T004 Implementar `CanonicalEncoder` en `src/infrastructure/canonical-encoding/` con vectores conocidos en `tests/fixtures/`
- [ ] T005 Property-based: determinismo e independencia del motor de origen

## Fase 3: Historia 2 — Codificación canónica (P1)
- [ ] T006 [P] [US2] Contract test de vectores conocidos por motor en `tests/contract/canonical-encoding.contract.test.ts`
- [ ] T007 [P] [US2] Tests de NFC/NFD, `CHAR(n)`, NULL vs cadena vacía, JSON (JCS), fecha/hora con precisión mínima común
- [ ] T008 [US2] Integrar el codificador en el pipeline (`CanonicalHasher`, §9.3) en `src/application/pipeline/`

## Fase 4: Historia 3 — Digest por chunk y cubos hash (P1)
- [ ] T009 [P] [US3] Tests de digest *ordenado*, *multiset* y cubos hash (tablas sin PK según NC-008.4)
- [ ] T010 [US3] Implementar los tres modos de digest y registrar el tipo por chunk en `table_chunk`

## Fase 5: Historia 1 — Niveles L0–L7 (P1) 🎯 MVP
- [ ] T011 [P] [US1] Test: alterar 1 byte en el destino se detecta y se localiza (L2 + `LocateDivergentRows`)
- [ ] T012 [P] [US1] Test: `integrity.levels` rechaza la ausencia de L1 (esquema de §11.6)
- [ ] T013 [US1] Implementar L0, L1 y L7 en `src/application/use-cases/validation/`
- [ ] T014 [US1] Implementar L2 (relectura + Merkle) y `LocateDivergentRows` (búsqueda binaria por sub-rangos)
- [ ] T015 [US1] Implementar L3, L4 (muestreo `sampleRowsPerTable`), L5 y L6
- [ ] T016 [US1] Calcular el resultado por tabla (`verified` | `verified_with_warnings` | `mismatch`) y re-migrar chunks si `autoRemigrateMismatchedChunks`
- [ ] T017 [US1] Persistir en `validation_check` / `validation_result` y reflejar en la sección 7 del reporte (feature 002)

## Fase 6: Historia 4 — Evidencia autenticada y hash del lado del servidor (P2)
- [ ] T018 [P] [US4] Test: «Verificar reporte» detecta la alteración de 1 byte
- [ ] T019 [US4] HMAC-SHA256 de digests, raíces y resumen con la clave del `SecretVault`
- [ ] T020 [US4] `ServerSideHasher` por plugin (`src/plugins/<motor>/hashing/`) usado solo entre el mismo motor

## Pulido
- [ ] T021 Validar `quickstart.md`; registrar la salida de `make verify` en `docs/PROGRESS.md`

## Dependencias
Fundacional → US2 → US3 → US1 → US4. L1 (T013) depende del pipeline de la feature 007.
