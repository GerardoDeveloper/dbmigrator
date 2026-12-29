# Plan de implementación: Migración incremental

**Feature**: `017-migracion-incremental` · **Spec**: `spec.md` · **ADR**: `documentation/adr/0021-migracion-incremental-solo-lectura.md`

## Resumen
Sumar cadenas de sincronización (carga base + deltas + corte) sin tocar el origen. El plano de decisión (cadena, posiciones, corte) vive en TS; la lectura del registro de cambios se ubica según la matriz de la 011. Se reutilizan los Runs, el ledger y la integridad que ya existen.

## Contexto técnico
- **Puerto nuevo** `ChangeSource` (`application/ports`) con dos implementaciones por **Strategy**, elegidas por *capabilities* en el *composition root*: `WatermarkChangeSource` y `LogChangeSource`. Patrón: Strategy, porque hay dos algoritmos intercambiables de captura con la misma suite de *contract tests*.
- **Capability nueva** `incrementalCapture`: lista de modos y lo que ofrece cada uno (tipo de marca, margen mínimo). PostgreSQL solo declara `watermark`.
- **Estrategia nueva** `delta_apply` (upsert + borrado por clave) sobre el mecanismo de lotes de 007. Usa el ledger `_dbm_batch_ledger` de NC-007.12 y NC-007.16 (007 FR-017) y las mismas reglas de `commit_uncertain`. No se permite sobre tablas con `transactionalWrites: none` (NC-017.10). Es destructiva: en producción exige backup verificado, y las tablas sin clave se recargan con `staging_swap` (NC-017.14). Aplica upserts de padres a hijas y después borrados de hijas a padres (FR-011); el borrado adelantado de un choque de clave única (a) va antes del upsert de esa fila, en su propio lote. Un padre faltante, un choque con una fila viva fuera del delta o una hija que frena un borrado se traen por clave (NC-017.17). Una tabla con clave que se recarga con `staging_swap` queda sin sus FK entrantes hasta el final del delta (FR-011). El rollback de la cadena restaura por clave las tablas con clave, sin `CASCADE` (007 NC-007.28). Los *triggers* activos del destino se desactivan, también en el rollback, y una reactivación pendiente frena el delta; la de un *trigger*, también toda carga base nueva. Una restricción que no valida deja las tablas `failed`. Con `staging_swap` y `drop_and_create` los *triggers* propios se recrean en la tabla nueva (NC-017.14, NC-017.15; ajustado 2026-12-29, revisión independiente). La posición avanza por tabla (NC-017.13). La base no admite `append` ni `upsert` (NC-017.15) (ajustado 2026-12-29, revisión independiente, RI-1, RI-3, RI-4 y RI-8).
- **Borrados**: dependen del comparador de la feature 018 (digests por chunk y Merkle de 008). Por eso 018 se cierra antes.
- **Lectores de log por motor**, según `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`, con ADR en `documentation/adr/drivers/<motor>.md` **antes** de codificar. Hipótesis (no decisión): binlog de MySQL/MariaDB en Go (E/S de protocolo y bombeo); CT/CDC de SQL Server en el driver Go del motor; LogMiner de Oracle según el driver del motor (Node en modo Thin o Java para Oracle < 12.1). Los gates de 011 mandan.
- **Dominio**: `SyncChain`, `DeltaRun`, `ChangePosition` en `src/backend/domain/`, sin E/S; las transiciones de la cadena se validan igual que las de 007. Los estados de cada delta son los de 007.
- **TraceStore**: la posición y la cadena se guardan con HMAC. Solo `core` escribe en `trace.db`. Los digests esperados por chunk (`TARGET_DRIFT`), con una clave HMAC por cadena, se guardan en la App DB por un Repository: los calcula el Run base, se actualizan al cerrar cada chunk y se verifican antes del primer efecto, una vez por delta y chunk (NC-017.10, NC-017.13). Si el orden de la clave difiere, la unidad es un cubo de *hash*; los rangos extremos son abiertos y se parten al crecer (NC-017.10, NC-017.13) (ajustado 2026-12-29, revisión independiente, RI-5 y RI-10).
- **UI**: asistente de cadena (Revisión, estado, corte). Tokens e i18n, estados vacío/carga/error, confirmación tipada para el corte.

## Arquitectura

```
application
  SyncChainService ──► ChangeSource (puerto)
        │                 ├─ WatermarkChangeSource  (SELECT por marca + margen)
        │                 └─ LogChangeSource        (CT/CDC, binlog, LogMiner)
        ├─► delta_apply (upsert + delete por clave, ledger _dbm_batch_ledger)
        ├─► Comparador de 018 (digests por chunk + Merkle → claves a borrar)
        └─► Integridad 008 (L1/L2 completos en el corte)

plugins (capability incrementalCapture) ──► drivers: TS | Go | Java (ADR por motor)
origen: SOLO LECTURA (usuario de solo lectura; sin DDL, sin triggers, sin slots)
destino: bloqueo por delta (007 FR-014) + Load Governor (009)
```

Flujo de la cadena: declaración (`base_loading`) → base (con posición inicial) → `active` → delta 1 → … → delta N → corte (congelar, último delta, resincronizar identity y secuencias, L1/L2 completo) → `completed`. Los límites de cada delta dependen del tipo de marca (NC-017.16). El rollback de la cadena vuelve a la carga base (007 NC-007.25).

```mermaid
stateDiagram-v2
  [*] --> base_loading
  base_loading --> active
  base_loading --> blocked_uncertain
  base_loading --> blocked_drift
  blocked_uncertain --> base_loading
  blocked_uncertain --> active
  blocked_uncertain --> paused
  active --> blocked_uncertain
  active --> paused
  paused --> active
  paused --> blocked_uncertain
  active --> blocked_drift
  paused --> blocked_drift
  blocked_position_lost --> blocked_drift
  blocked_uncertain --> blocked_drift
  blocked_drift --> blocked_drift
  active --> base_loading
  active --> blocked_position_lost
  blocked_drift --> base_loading
  blocked_position_lost --> base_loading
  active --> cutover
  cutover --> active
  cutover --> base_loading
  cutover --> blocked_drift
  cutover --> blocked_position_lost
  cutover --> completed
  cutover --> completed_with_warnings
  cutover --> failed
```

Además, todo estado no terminal pasa a `cancelled`. Las condiciones de cada flecha están en NC-017.15. Una cadena `failed`, o `cancelled` con al menos un delta aplicado, admite rollback sin cambiar de estado (NC-017.14) (ajustado 2026-12-29, revisión independiente, RI-11).

## Verificación de la constitución
Versión de referencia: constitución **1.12.2** (Arts. I a XX). Se detallan los Arts. II (módulos genéricos en `lib`), XIII (eficiencia), XVIII (patrones) y XX (equipo).

| Artículo | Estado | Nota |
|---|---|---|
| II (1.10.x). Módulos genéricos y capas | ✅ | La lógica de cadenas, posiciones y corte es de dominio y va en `domain`/`application`. Lo genérico (por ejemplo, la ventana de solapamiento sobre marcas opacas) puede ir en `lib` solo si no conoce cadenas ni motores; no se especula |
| Origen solo lectura | ✅ | FR-001; prueba con usuario de solo lectura (SC-001); triggers y *slots* descartados en el ADR-0021 |
| VII. Fallas ambiguas | ✅ | Sin reintento automático; ledger y reglas de 007 (FR-018) |
| Memoria O(1) | ✅ | Chunks y lotes acotados; sin listas completas de claves (FR-019) |
| XII. Lenguajes por fortaleza | ✅ | Decisiones en TS; lectores de log por la matriz de 011; Rust no se usa para drivers |
| XVIII. Patrones de diseño | ✅ | Strategy para `ChangeSource`; sin `switch` por motor |
| XIX. SDD/ODD | ✅ | Funcionalidad nueva y contrato nuevo (puerto): SDD |
| XIII. Eficiencia algorítmica | ✅ | Dependen de N: lectura del delta, O(filas cambiadas); detección de borrados y deriva en `watermark`, O(filas) por delta con memoria de un chunk; digests esperados, O(chunks), leídos por páginas; transiciones de la cadena, O(1) |
| XX. Equipo (015 FR-044) | ✅ | `expert-migration` (cadena, `delta_apply`, corte, `tla-ts`); `expert-drivers-go`, `expert-drivers-java` y `expert-plugins-ts` (lectores de log según su ADR); `expert-frontend-angular` (asistente) |
| Secretos solo en `core` | ✅ | FR-021 |
| Integridad (008) | ✅ | Corte con L1/L2 completos (NC-017.4) |

## Riesgos
- **R-1**: `watermark` depende de una columna monótona fiable; una tabla sin ella solo admite recarga completa.
- **R-2**: Transacciones largas y relojes desfasados pueden dejar filas atrás; se mitigan con el margen y con la validación del corte. Supuesto declarado (H-09): ninguna transacción del origen dura más que el margen de NC-017.2 (en SQL Server, `MIN_ACTIVE_ROWVERSION()` lo elimina); el modelo `tla-ts` lo acota y el reporte advierte que no se verifica.
- **R-3**: El binlog o la retención de CT pueden vencer entre deltas: la cadena se rompe y exige nueva carga base (FR-015).
- **R-4**: LogMiner y la lectura del binlog requieren permisos y configuración que pone el DBA; el preflight debe explicarlo bien.
- **R-5**: Costo de pruebas por motor en `test-hardened` (CT/CDC, binlog, LogMiner).
- **R-6**: La detección de borrados depende del comparador de 018; si se atrasa, 017 queda sin borrados en `watermark`.
