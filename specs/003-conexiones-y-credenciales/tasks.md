---
description: "Lista de tareas de la feature 003 — Conexiones y credenciales"
---

# Tareas: Conexiones y credenciales

**Prerrequisitos**: features 001 y 002. **Origen**: Fase 3 de §18. Pruebas primero (deben fallar).
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-003.1 a NC-003.5 (resueltas)
- [ ] T002 [P] Esquemas Zod `ConnectionProfile`/`ProfileInput` (§6.2) en `src/shared/contracts/`
- [ ] T003 [P] Puerto `SecretVault` en `src/application/ports/SecretVault.ts`

## Fase 2: Fundacional
- [ ] T004 Migración de App DB (`profiles`, `secrets`, `vault_meta`; §14) en `src/infrastructure/app-db/`
- [ ] T005 Repositorio de perfiles con validación Zod al leer (registro dañado → marcado, nunca descartado en silencio)

## Fase 3: Historia 1 — Perfiles y prueba de conexión (P1) 🎯 MVP
- [ ] T006 [P] [US1] Test de canarios: el secreto no aparece en App DB/logs/trazas/IPC/DOM en `tests/unit/security/canary.test.ts`
- [ ] T007 [P] [US1] Test de `TestConnection` por pasos (DNS, TCP, TLS, autenticación, versión, permisos) con dobles
- [ ] T008 [US1] Implementar `SaveProfile` y `TestConnection` en `src/application/use-cases/profiles/`
- [ ] T009 [US1] Controladores IPC `profiles:*` en `src/main/ipc/controllers/`
- [ ] T010 [US1] Pantalla del Paso 1 en `src/renderer/features/connections/` generada desde `manifest.connectionForm`

## Fase 4: Historia 2 — Vault (P1)
- [ ] T011 [P] [US2] Tests del vault con almacén de claves del SO (doble) y `MasterPasswordVault` (scrypt N=2^17, `maxmem` 256 MB; ver §28.3 #30)
- [ ] T012 [US2] Implementar vaults, detección de `basic_text`, bloqueo por inactividad (15 min) y auditoría de desbloqueos

## Fase 5: Historia 3 — TLS (P1)
- [ ] T013 [P] [US3] Tests de integración con Toxiproxy: certificado no confiable, CA propia, degradación auditada
- [ ] T014 [US3] Implementar política TLS por perfil, badge «Conexión no segura» y `security_event`

## Fase 6: Historia 4 — Confirmación segura (P2)
- [ ] T015 [P] [US4] E2E de confirmación de producción, origen=destino, TLS inválido, doble envío en `tests/e2e/confirm.spec.ts`
- [ ] T016 [US4] Implementar `ConfirmPlan` (`src/application/use-cases/planning/`) y registro en `run_confirmation` (aplicar NC-003.1)

## Fase 7: Historia 5 — SSH y mínimo privilegio (P3)
- [ ] T017 [P] [US5] Test de integración con servidor SSH en Docker (TOFU y cambio de host key)
- [ ] T018 [US5] Implementar túnel `ssh2` en `src/infrastructure/ssh-tunnel/` (propuesto)
- [ ] T019 [US5] `SourceWriteForbiddenError` y advertencia de preflight por usuario de origen con permiso de escritura

## Fase 8: Historia 6 — Exportar/importar perfiles (P3)
- [ ] T020 [US6] `profiles:export`/`profiles:import` sin secretos por defecto o con archivo cifrado (AES-256-GCM + scrypt)

## Pulido
- [ ] T021 Validar `quickstart.md`; registrar la salida de `make verify` en `docs/PROGRESS.md`

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T022 [P] Confianza en el almacén del SO (FR-014) en drivers TS y Go; test con una CA privada instalada solo en el SO.

## Dependencias
Fase 1 → 2 → US1 → (US2, US3 en paralelo) → US4 → US5 → US6. US4 requiere el plan (feature 006) para el hash real; usar un doble hasta entonces.
