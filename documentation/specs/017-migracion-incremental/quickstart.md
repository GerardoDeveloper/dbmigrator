# Quickstart: validar la feature 017

1. **Cadena**: hacer una carga base de una tabla con columna monótona, cambiar filas en el origen y correr un delta; verificar con L1/L2 que el destino coincide con una carga completa.
2. **Solo lectura**: correr la cadena con un usuario del origen sin permisos de escritura; no debe haber ningún error de permisos ni objetos nuevos en el origen.
3. **Borrados**: borrar filas en el origen, correr un delta y verificar que desaparecen en el destino.
4. **Sin clave**: una tabla sin clave debe mostrar el aviso de recarga completa en Revisión.
5. **Deriva**: cambiar una fila en el destino entre deltas. En `watermark`, el siguiente delta debe detenerse con `TARGET_DRIFT`. En `log`, se detiene si toca ese chunk; si no, lo detecta el corte (NC-017.13).
6. **Corte**: confirmar el congelamiento, correr el último delta (su `hi` sigue NC-017.12 y NC-017.16), comprobar que identity y secuencias del destino quedaron resincronizadas y correr la validación L1/L2 completa; la cadena pasa a `completed` solo si no hay diferencias. Repetir con una transacción abierta en el origen: el corte no avanza. Abortar un corte antes del primer efecto: la cadena vuelve a `active`.
7. **Posición perdida**: en un origen con modo `log`, purgar el binlog (o vencer la retención de CT) antes del delta; debe aparecer `CHAIN_POSITION_LOST` y pedir una nueva carga base.
8. **Rollback**: revertir una cadena con deltas aplicados. El destino vuelve al estado de la carga base y la cadena queda `blocked_drift` con motivo `delta_reverted`. Si alguien insertó filas después, la app avisa y pide confirmación tipada (007 NC-007.25). Con un delta en pausa, el rollback no se ofrece hasta cancelar ese Run. En una cadena `failed` en el corte se ofrece hasta descartar el backup con `dropOldTables`, y la cadena sigue `failed` (NC-017.14).
