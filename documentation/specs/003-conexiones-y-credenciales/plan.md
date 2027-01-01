# Plan de implementación: Conexiones y credenciales

**Rama**: `003-conexiones-y-credenciales` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001 (IPC, App DB), 002 (auditoría)

## Resumen

Implementar el `SecretVault` (almacén de claves del SO + contraseña maestra; NC-012.2), la gestión de perfiles, el probador de conexión paso a paso, la política TLS, el túnel SSH (`ssh2`) y la pantalla del Paso 1 con la confirmación segura previa a ejecutar.

## Contexto técnico

**Lenguaje/versión**: TypeScript estricto
**Dependencias principales**: almacén de claves del SO (NC-012.2), `crypto.scrypt` y AES-256-GCM de Node (sin dependencias nativas, §28.4), `ssh2` (§10.4), Zod
**Almacenamiento**: App DB (`profiles`, `secrets`, `vault_meta`; §14)
**Pruebas**: unit (vault con doble del almacén de claves), integración con Toxiproxy (TLS/latencia), E2E del Paso 1, tests de canarios, axe y teclado (obligatorios por §9.9)
**Restricciones**: sin secretos en renderer/logs/trazas/reportes; degradaciones TLS siempre auditadas

## Verificación de la constitución

*Verificada contra la constitución 1.12.2 (Arts. I a XX).*

| Principio | Estado |
|---|---|
| II. Arquitectura limpia y módulos genéricos (`lib`, 1.10.1) | ✅ El almacén de claves del SO vive en el shell Rust; `core` lo usa por el puerto `ShellChannel` implementado en `infrastructure` (Adapter donde corre la tecnología). Lo genérico que surja (p. ej. redacción de secretos) va en `src/backend/lib/` y no importa capas |
| V. Seguridad por defecto | ✅ Una sola derivación de la contraseña maestra, en `core` (NC-003.6) |
| XIII. Eficiencia algorítmica | ✅ Sin funciones que dependan del volumen o del esquema migrado; listar, exportar e importar perfiles es O(n), n = perfiles |
| XX. Equipo (015 FR-044) | ✅ `expert-core-ts` (perfiles, vaults, IPC), `expert-shell-rust` (almacén de claves, 012), `expert-frontend-angular` (Paso 1), `expert-drivers-go` y `expert-drivers-java` (`Probe` y túnel en sus sidecars) |
| VII. Producción | ✅ confirmación reforzada |
| XI. UX segura | ✅ NC-003.1 resuelta: se escribe el nombre exacto de la base destino; en producción destructiva, además se mantiene 3 s (ver `spec.md`) |
| XVIII. Patrones de diseño (1.8.1) | ✅ Adapter para el almacén de claves del SO (una implementación por plataforma, elegida en el *composition root*); Strategy para el método de autenticación solo si hay dos o más variantes con el mismo contrato. Sin Service Locator ni Singleton global |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; un defecto del vault o del probador que cambia un contrato (puerto, IPC/Zod) corta a SDD |

## Estructura de la documentación

```text
documentation/specs/003-conexiones-y-credenciales/
├── spec.md · plan.md · quickstart.md · tasks.md
└── implementation-details/
    ├── seguridad-de-credenciales-y-transito.md   # §10.2–10.5, 10.7, 10.8
    └── ux-conexion-y-confirmacion-segura.md      # §9.9, §11.2, §27.5 Paso 1
```

## Estructura del código fuente (según §5; lo no listado en §5 se marca «propuesto»)

```text
src/backend/application/ports/SecretVault.ts                  # (§5)
src/backend/application/use-cases/profiles/                   # SaveProfile, TestConnection, DeleteProfile (§5)
src/backend/application/use-cases/planning/ConfirmPlan.ts     # (§5; dueña: 006 T013; acá solo la regla de confirmación tipada)
src/backend/infrastructure/secrets/                           # ShellKeystoreVault (clave maestra que custodia el shell en el almacén de claves del SO y entrega a `core` una vez por sesión por la tubería shell⇄core, 012 FR-007), MasterPasswordVault (respaldo; reemplaza a `SafeStorageVault`, feature 012, NC-012.2)
src/backend/infrastructure/app-db/                            # profiles, secrets, vault_meta (§5; settings y drafts son de 001 T042)
src/backend/infrastructure/ssh-tunnel/                        # (propuesto)
src/backend/main/ipc/controllers/                             # profiles:*, vault:* (§5, §12.1)
src/frontend/features/connections/                    # (§5)
```

## Seguimiento de complejidad

| Desviación | Por qué | Alternativa rechazada |
|---|---|---|
| Dos implementaciones de vault | almacén de claves débil o ausente en Linux sin keyring | Aceptar `basic_text` dejaría secretos legibles |
