# Plan de implementación: Motores ampliados

**Feature**: `013-motores-ampliados` · **Spec**: `spec.md` · **Investigación**: `research.md`

## Resumen
Sumar motores y formatos sin tocar el núcleo: cada uno entra como plugin (`DialectPlugin`) o, en la nube, como perfil de servicio sobre un plugin existente. El lenguaje de cada driver lo decide el marco de la 011.

## Contexto técnico
- **Plugins nuevos** (TS, plano de control): `db2` (con variante `informix` vía DRDA), `sybase-ase`, `hana`, `teradata`, `firebird`, `access`, `dbf`, `excel` y `mongodb` (Etapa 10).
- **Plano de datos** según ADR por motor: en proceso (TS), sidecar Go (011) o sidecar Java (014).
- **Capabilities nuevas**: `fileBased` (formatos de escritorio), `serviceProfiles` (nube), `tokenAuth` (IAM/Entra ID).
- **Puertos afectados**: `ConnectionFactory` (rutas de archivo y tokens), `TargetLock` (bloqueo de archivo), `BackupProvider` (copia de archivo / sin respaldo nativo en nube), `PermissionProbe` (roles de servicio).

## Arquitectura

```
engine ─┬─ drivers TS en proceso (motores modernos con driver Node maduro)
        ├─ dbm-driver-go  (estático): SQL Server, HANA, Firebird, …
        └─ dbm-driver-jvm (Java 25, feature 014): Db2, Informix, SAP ASE,
                           Teradata, Oracle < 12.1, Access, Excel
```

## Verificación de la constitución
Se verifica contra la versión 1.10.1 (reauditoría 2026-12-19, hallazgo 36): Art. II (`lib`) y XVIII abajo.

| Artículo | Estado | Nota |
|---|---|---|
| II. Capas y módulos genéricos (`lib`) | ✅ | Cada motor es un plugin con sus nombres de motor dentro de `src/backend/plugins/` y `src/backend/drivers/`; lo genérico de un driver (tramas, colas, redacción) va en la `lib` de su lenguaje y no conoce motores. NC-013.8: cada motor declara `transactionalWrites` y `supportsLedger` |
| XII. Lenguajes por fortaleza | ✅ | Sidecars Go y Java (constitución 1.10.1, feature 014) |
| XVIII. Patrones de diseño | ✅ | Cada motor nuevo es una variante: plugin de dialecto elegido por registro o *capabilities* (Strategy), sin `switch` por motor y sin Factory por motor; conversión de tipos propia por motor con la misma suite de *contract tests* |
| XIX. SDD/ODD | ✅ | Cada motor nuevo es funcionalidad nueva y va por SDD con su ADR en `documentation/adr/drivers/`; un defecto de un motor ya entregado va por ODD, salvo que cambie un puerto |
| Dependencias y licencias (001 FR-027) | ✅ | Drivers fuera de la lista no se redistribuyen: los aporta el usuario o se descargan a pedido (FR-009) |
| Integridad (008) | ✅ | Tipos nuevos entran a la codificación canónica y a los vectores dorados antes de declararse soportados |

## Riesgos
- **R-1**: SAP ASE depende de que el usuario consiga jConnect del SDK de SAP (NC-013.1).
- **R-2**: La JVM suma tamaño, memoria y un toolchain (feature 014, riesgos R-1 a R-3).
- **R-3**: Excel y Access como destino tienen semántica limitada (sin tipos fuertes, sin claves, límites de filas): el reporte debe decir qué se perdió.
- **R-4**: Costo de pruebas contra servicios reales en la nube (NC-013.6).
- **R-5**: Teradata y z/OS requieren licencias o entornos difíciles de conseguir para CI.
