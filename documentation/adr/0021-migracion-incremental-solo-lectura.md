# ADR-0021: Migración incremental sin tocar el origen (`watermark` y `log`), con corte validado

> Para quién: quien implemente o revise la feature 017 y necesite saber por qué la captura de cambios nunca crea nada en el origen, por qué PostgreSQL no tiene modo `log` y por qué el corte exige validación completa. Hace falta haber leído `documentation/specs/017-migracion-incremental/spec.md` y la regla de «origen siempre solo lectura» de la constitución.

**Estado**: Propuesto (2026-12-19), pendiente de ratificar por Gerardo · **Decisor**: agente (opción más segura y simple), a pedido de Gerardo (2026-12-19).

## Contexto
Gerardo pidió migrar con poca caída: carga completa y después solo los cambios. Las herramientas del mercado lo resuelven con triggers, slots lógicos o habilitando CDC. Eso cambia el origen, que en DBMigrator es **siempre solo lectura**. Además, una captura mal hecha pierde cambios (transacciones largas, relojes) o rompe producción (WAL retenido). Y un corte mal validado entrega datos incompletos.

## Opciones
1. **Solo `watermark`.** Segura y simple, pero lenta en tablas enormes (relee por marca) y no ve borrados por sí sola.
2. **`watermark` + modo `log` desde objetos que el DBA ya preparó.** Elegida. Sin tocar el origen y con buen rendimiento donde el DBA ya dejó el registro.
3. **Triggers en el origen.** Descartada: modifican el origen, suman costo a cada escritura de producción, pueden fallar y dejar el origen inconsistente, y exigen permisos de DDL.
4. **Slot lógico de PostgreSQL.** Descartada: consumirlo avanza un estado del servidor origen; un slot abandonado retiene WAL y puede llenar el disco de producción.
5. **Que DBMigrator habilite CDC o Change Tracking, o suplemental logging.** Descartada: es configurar el origen. Si falta, el preflight muestra el script para el DBA.

## Decisión
- Dos modos detrás del puerto `ChangeSource` (Strategy): `watermark` (lecturas con margen de solapamiento) y `log` (solo desde lo que el DBA ya preparó: CT/CDC de SQL Server, binlog `ROW` de MySQL/MariaDB, LogMiner de Oracle).
- La columna de marca de `watermark` solo puede ser una que cambia en cada UPDATE (`rowversion`, `timestamp` mantenido por el motor o por trigger); cada delta fija un límite superior `hi`, relee una ventana de solapamiento y deduplica por upsert (NC-017.9).
- Los deltas no se permiten sobre tablas destino con `transactionalWrites: none`; los digests esperados de `TARGET_DRIFT` se guardan por chunk en la App DB (NC-017.10).
- En producción, la cadena se programa con una aprobación de alcance `chain` con vencimiento y tope de 30 días (`MAX_CHAIN_APPROVAL_DAYS`; NC-016.16, ADR-0020).
- Los borrados de `watermark` se detectan comparando digests por chunk y Merkle de 008, con el comparador de 018.
- PostgreSQL usa solo `watermark`; el modo `log` queda como idea en `documentation/IDEAS.md`.
- Tablas sin clave: solo recarga completa en cada delta.
- Entre deltas, deriva del destino → `TARGET_DRIFT`; posición perdida → nueva carga base.
- El corte exige confirmación tipada del congelamiento, último delta y validación L1/L2 completa antes de `completed`.
- Los lectores de log por motor se ubican con la matriz de 011 y su ADR en `documentation/adr/drivers/<motor>.md`.

### Addendum 2026-12-28: corte, deriva y estados (NC-017.12 a NC-017.15, ADR-0030)
Suma a la decisión de arriba, que queda como registro.
- Último delta del corte: `hi` es la hora del origen posterior al congelamiento, sin restar el margen (NC-017.12).
- Deriva: clave HMAC por cadena y verificación antes de aplicar (NC-017.13).
- `delta_apply` es destructiva. En producción exige backup verificado. Una tabla sin clave usa siempre `staging_swap`; si el destino no lo admite, queda fuera de la cadena (NC-017.14).
- La cadena tiene una tabla de estados cerrada (NC-017.15).

## Consecuencias
- El origen no cambia: se prueba con un usuario de solo lectura.
- Hay motores sin modo `log` (PostgreSQL) y orígenes sin columna monótona que solo admiten recarga completa.
- La cadena puede romperse (binlog purgado, retención de CT vencida) y exige nueva carga base; es el costo de no retener nada en el origen.
- Hay una dependencia de orden: 018 (comparador) y 016 (CLI y programación) antes de 017 (orden de la Etapa 12: 018 → 019 → 016 → 017).
- Leer el binlog registra una conexión de réplica en el origen y LogMiner ejecuta procedimientos de sesión; no cambian datos ni configuración, pero hay que ratificarlo con Gerardo.

## Condición de revisión
Se revisa si (a) Gerardo decide ofrecer un modo `log` para PostgreSQL con un procedimiento seguro para el *slot*, (b) un motor ofrece captura de cambios de solo lectura sin configuración previa, o (c) las pruebas en `test-hardened` muestran pérdidas con el margen de solapamiento por defecto.
