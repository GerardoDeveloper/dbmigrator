# Quickstart: validación de Integridad de datos

1. Migrar una base de prueba con los 8 niveles (L0–L7) activos → todas las tablas `verified`.
2. Intentar desactivar L1 en las opciones → el esquema lo rechaza (`L1 no puede desactivarse`).
3. Alterar un valor en el destino (SQL manual) y repetir L2 → se detecta el chunk y `LocateDivergentRows` aísla la fila; la tabla queda en `mismatch`.
4. Revisar el reporte: la fila figura por su PK (cifrada si `sensitiveData`) y no aparece el valor alterado.
5. Ejecutar la suite de vectores conocidos en dos motores → bytes idénticos.
6. Probar una tabla con orden de PK distinto entre motores (colación) → se usa *multiset*; el tipo de digest queda registrado.
7. Mismo motor con `useServerSideHashWhenSameEngine = true` → se usa `ServerSideHasher`.
8. Medir memoria durante L2 en una tabla grande → constante. Repetir con una tabla sin clave (cubos, NC-008.9) y 10 veces más filas.
9. Con `staging_swap` y L2 activo, alterar una fila en `_dbm_stage_<tabla>_<sufijo>` antes del intercambio → no hay intercambio y el destino original queda intacto (007 NC-007.21).
10. Con `append` sobre una tabla preexistente con filas ajenas → la validación por lote da `verified`. Cortar entre el `COMMIT` de un lote y su verificación, cambiar ese rango en el origen y reanudar → la tabla queda `verified_with_warnings` (NC-008.11).
