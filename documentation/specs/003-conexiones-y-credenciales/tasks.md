---
description: "Lista de tareas de la feature 003 — Conexiones y credenciales"
---

# Tareas: Conexiones y credenciales

**Prerrequisitos**: features 001 y 002. **Origen**: Fase 3 de §18. Pruebas primero (deben fallar).
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».
**Etapas** (`documentation/ROADMAP.md`): Etapa 2 para T001–T012, T014, T017, T018, T020, T021, T023, T024, T025 y T026 (agregada 2027-01-01, hueco encontrado en 015 T017) (la prueba de reanudación de T023 se cierra en la Etapa 4); Etapa 3 para T013 y T022 (TS y Go; la parte Java de T022, en la Etapa 8); Etapa 4 para T015, T016 y T019.

## Fase 1: Preparación
- [ ] T001 [P] NC-003.1 a NC-003.5 (resueltas): ya incorporadas en `spec.md`; sin trabajo propio. Se prueban en T015 (NC-003.1), 011 T030 (NC-003.2, autenticación integrada), T006 (NC-003.3, credenciales solo en memoria), T010 (NC-003.4, entornos) y T023 (NC-003.5, rotación); se conserva el ID para trazabilidad
- [ ] T002 [P] Esquemas Zod `ConnectionProfile`/`ProfileInput` (§6.2) en `src/backend/shared/contracts/`
- [ ] T003 [P] Puerto `SecretVault` en `src/backend/application/ports/SecretVault.ts`

**Salida**: los esquemas Zod y el puerto compilan con TSDoc; base de SC-001.

## Fase 2: Fundacional
- [ ] T004 Migración de App DB (`profiles`, `secrets`, `vault_meta`; §14) en `src/backend/infrastructure/app-db/`. Esta tarea es dueña de esas tres tablas; el mecanismo de migraciones es de 001 T042 (Analyze, AN-40)
  - Campos con restricciones (`001-fundacion-plataforma/data-model.md`): `profiles.id` clave primaria; `profiles.data` `NOT NULL` (JSON validado con Zod al leer); `secrets.ref` clave primaria; `secrets.backend` `NOT NULL` ∈ `os_keystore|master_password` (NC-012.2; reemplaza a `safe_storage`); `secrets.ciphertext` y `secrets.created_at` `NOT NULL`; `vault_meta.id` con `CHECK (id = 1)`
- [ ] T005 Repositorio de perfiles con validación Zod al leer (registro dañado → marcado, nunca descartado en silencio)

**Salida**: la App DB guarda solo `secretRef` en el perfil (FR-001) y un registro dañado queda marcado; base de SC-001.

## Fase 3: Historia 1 — Perfiles y prueba de conexión (P1)
- [ ] T006 [P] [US1] Test de canarios: el secreto no aparece en App DB/logs/trazas/IPC/DOM en `tests/unit/security/canary.test.ts`
- [ ] T007 [P] [US1] Test de `TestConnection` por pasos (DNS, TCP, TLS, autenticación, versión, permisos) con dobles
- [ ] T008 [US1] Implementar `SaveProfile` y `TestConnection` en `src/backend/application/use-cases/profiles/`
- [ ] T009 [US1] Controladores IPC `profiles:*` en `src/backend/main/ipc/controllers/`
- [ ] T010 [US1] Pantalla del Paso 1 en `src/frontend/features/connections/` generada desde `manifest.connectionForm` (usa los componentes base de 010 Fases 1–2, Etapa 1); las pestañas usan `dbm-tabs` (010 FR-013, depende de 010 T019). En la Etapa 2 usa el tipo `ConnectionForm` (esa parte de 004 T001 se adelanta) y un manifiesto falso de prueba; los plugins reales llegan en la Etapa 3

**Salida**: SC-001 (canarios sin fugas) y SC-004 (diagnóstico paso a paso, timeout 15 s); FR-007, FR-008 y FR-011.

## Fase 4: Historia 2 — Vault (P1)
- [ ] T011 [P] [US2] Tests del `ShellKeystoreVault` (con un doble del canal shell⇄core que entrega la clave del almacén del SO, 012 FR-007) y del `MasterPasswordVault` (scrypt N=2^17, `maxmem` 256 MB; deriva `core`, NC-003.6; ver §28.3 #30)
- [ ] T012 [US2] Implementar vaults, detección de `basic_text`, bloqueo por inactividad (15 min) y auditoría de desbloqueos. La auditoría va a `security_event`, y su cadena HMAC necesita la clave de 008 T026, que va después: hasta que existan 008 T026 y 002 T037, usa un doble del registro, que 002 T037 reemplaza. Esta tarea reemplaza el doble de `SecretVault` de 001 T043 (ajustado 2026-12-29, segundo Analyze, ER-47). El bloqueo (por inactividad o a pedido) sigue NC-003.8. **Salida**: con un reloj simulado, una credencial que no usa un Run o una comparación en ejecución ya no está en memoria; la de un Run `paused` tampoco, y reanudarlo pide desbloquear; la de un Run en ejecución y las claves de firma vivas siguen; empezar otro Run pide desbloquear. Los Runs son dobles hasta que exista 007. La firma de la traza y del reporte con el vault bloqueado se prueba en 002 T037 (ajustado 2026-12-29, tercer Analyze, TA-22)

**Salida**: SC-003 (Linux sin keyring exige contraseña maestra); FR-001 a FR-003.

## Fase 5: Historia 3 — TLS (P1)
- [ ] T013 [P] [US3] *(Etapa 3)* Tests de integración con Toxiproxy: certificado no confiable, CA propia, degradación auditada
- [ ] T014 [US3] *(Etapa 2)* Tests unitarios primero y después la política TLS por perfil (`verify-full` por defecto, degradación con confirmación), badge «Conexión no segura» y `security_event` con el escritor de 002 T037 (ajustado 2026-12-29, segundo Analyze, ER-42)
- [ ] T026 [P] [US3] *(Etapa 2; agregada 2027-01-01, hueco encontrado en 015 T017)* Tests primero y después la regla de `check:forbidden` que pide la historia 3, escenario 4: rechaza en el código TypeScript de producción (`src/`) `NODE_TLS_REJECT_UNAUTHORIZED`, `rejectUnauthorized: false` y `trustServerCertificate: true`. Usa el *parser* del lenguaje, no expresiones regulares (L-010). La degradación que la persona confirma (historia 3, escenario 2; 005 historia 1, escenario 2) sigue permitida: el valor sale del perfil, no de un literal. Depende de 001 T007. **Salida**: tres *fixtures*, uno por prohibición, hacen fallar `make verify`; los valores seguros (`rejectUnauthorized: true`, `trustServerCertificate: false`) y un valor calculado desde el perfil pasan; la salida real queda en `documentation/PROGRESS.md`.

**Salida**: SC-002 (100 % de las degradaciones TLS en `security_event` y en el reporte); FR-004 y FR-014.

## Fase 6: Historia 4 — Confirmación segura (P2)
- [ ] T015 [P] [US4] E2E de confirmación de producción, origen=destino, TLS inválido, doble envío en `tests/e2e/confirm.spec.ts`
- [ ] T016 [US4] Aportar a `ConfirmPlan` (su dueña es 006 T013) la regla de confirmación tipada de NC-003.1 y su registro en `run_confirmation` (la prueba es T015, que exige el nombre exacto de la base destino y la retención de 3 s en producción destructiva). Depende de 006 T013

**Salida**: FR-009 (reglas de §9.9, tests de teclado y axe en T015) y registro en `security_event` (FR-010).

## Fase 7: Historia 5 — SSH y mínimo privilegio (P3)
- [ ] T017 [P] [US5] Test de integración con servidor SSH en Docker (TOFU y cambio de host key)
- [ ] T018 [US5] Implementar túnel `ssh2` en `src/backend/infrastructure/ssh-tunnel/` (propuesto)
- [ ] T019 [US5] `SourceWriteForbiddenError` y advertencia de preflight por usuario de origen con permiso de escritura

**Salida**: FR-005 (host key verificada, TOFU) y FR-006 (origen solo-lectura).

## Fase 8: Historia 6 — Exportar/importar perfiles (P3)
- [ ] T020 [US6] `profiles:export`/`profiles:import` sin secretos por defecto o con archivo cifrado (AES-256-GCM + scrypt)

**Salida**: FR-012 (exportación sin secretos por defecto) y SC-001 aplicado al archivo exportado.

## Pulido
- [ ] T021 Validar `quickstart.md`; registrar la salida de `make verify` en `documentation/PROGRESS.md`

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T022 [P] Confianza en el almacén del SO (FR-014) en drivers TS y en los sidecars Go y Java (en Java, la CA entra a la JVM; 014 T023); test con una CA privada instalada solo en el SO.
- [ ] T023 [P] [US1] NC-003.5, rotación y vault bloqueado (H-17): test primero de que la credencial rotada durante un Run no se usa hasta la próxima reanudación (pausa → `ResumeRun` con la credencial nueva), y de que un vault bloqueado al reanudar pide desbloquear (diálogo de T025) y deja el Run en su estado. «Restablecer vault» se prueba en T025. Depende de T012, T025 y 007 (reanudación).

## Segundo Analyze (2026-12-29)

- [ ] T024 [P] [US1] *(Etapa 2; ER-24)* Tests primero y después el campo `environment` del perfil (`development | testing | staging | production`, NC-003.4; 009 FR-001): selector en el formulario y componente de insignia con color por entorno (producción = rojo) y texto, nunca solo color, como componente agnóstico en `src/frontend/shared-ui/` con los tokens de 010. Depende de T002, T005, T010 y 010 T004 y T016. **Salida**: prueba aislada del componente (los cuatro valores y `axe-core`) y test de que el perfil guarda y relee `environment`.
- [ ] T025 [US2] *(Etapa 2; ER-41)* Tests primero y después los canales `vault:unlock`, `vault:lock`, `vault:setMasterPassword` (§12.1) y `vault:reset` (NC-003.5) en `src/backend/main/ipc/controllers/`, el diálogo de desbloqueo en `src/frontend/features/connections/` y «Restablecer vault» (NC-003.5) con confirmación de acción destructiva (010 FR-008): borra las credenciales y las claves de firma, lista los Runs y cadenas abiertos y conserva los perfiles sin contraseña (NC-003.7). La contraseña no se guarda ni se registra. Tests de NC-003.7 con dobles de Run y de comparación: (1) se rechaza con un Run o una comparación en ejecución; (2) con uno abierto no se rechaza, se lista y la confirmación dice qué se pierde; (3) después todo Run con clave, abierto o cerrado, tiene `key_lost_at`, y reanudar, reprocesar o revalidar da `RUN_KEY_LOST`; un Run `draft`, `validated`, `confirmed` o `scheduled` no tiene clave, no se marca y corre después; (4) una cadena no terminal pasa a `blocked_drift` (`chain_key_lost`) en el mismo paso que la marca, con su Run todavía abierto; al resolverlo no vuelve al estado previo, y una con `rollback_incomplete` conserva el motivo; el Run delta de una cadena `cancelled` sin lotes inciertos termina `cancelled`, y cualquier otro `commit_uncertain`, resuelto o no, va a `manual_intervention_required → failed` (la transición es de 007; acá, un doble); (6) una firma vieja cuyo `key_id` figura en un restablecimiento registrado (también solo la intención en la App DB o el evento en la cola, sin firma) da «no verificable», nunca «alterado», y un `key_id` que no figura da «clave desconocida»; (8) la intención se registra en la App DB antes de borrar la primera clave, y un corte después de cada paso se completa al arrancar (marcas `key_lost_at`, cadenas, comparaciones, programaciones y evento). Cadenas, comparaciones y programaciones son dobles; las reales se enchufan en 017, 018 T019 y 016 T038 (ajustado 2026-12-29, tercer Analyze, TA-08). Depende de T009, T012, 001 T031, 002 T037, 008 T026, 010 T004 y 012 T019. **Salida**: E2E de desbloquear, bloquear y restablecer, y test de canarios sin la contraseña en logs ni respuestas.

## Dependencias
Fase 1 → 2 → US1 → (US2, US3 en paralelo) → US4 → US5 → US6. US4 (Etapa 4) requiere el plan y `ConfirmPlan` de la feature 006 (T013). T024 va después de T010; T025 después de T012, 008 T026 y 002 T037 (los tres de la Etapa 2), y T023 después de T025.
