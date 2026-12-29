# Quickstart: validación del Motor de migración

1. **Smoke**: migrar un esquema pequeño PG→PG con Docker; verificar conteos y estado `completed`.
2. **Dry-run**: ejecutar `isDryRun` y comprobar que no se escribe nada en el destino.
3. **Memoria**: migrar 10× más filas y comprobar que la memoria del proceso motor se mantiene.
4. **Reanudación**: enviar SIGKILL al proceso motor a mitad del Run; reabrir y reanudar; comparar conteos/hashes con una ejecución sin cortes. Repetir con `append` sobre una tabla preexistente sin clave y con filas ajenas: la tabla queda en `manual_intervention_required` y las filas ajenas siguen ahí (NC-007.20); las demás tablas terminan y se validan, se genera el reporte y el Run queda `manual_intervention_required` (NC-007.27). Cambiar el servidor o la base de un perfil y reanudar: `PLAN_CHANGED`. Cortar entre un `CREATE` de la tabla y su registro: al reanudar queda `manual_intervention_required` (NC-007.20). Con un Run en `paused`, reiniciar la app: sigue en `paused` (NC-007.22). Pausar durante la validación y reanudar: vuelve a `validating` (NC-007.1).
5. **Staging-swap**: provocar un error antes del intercambio y, aparte, con L2 activo, una diferencia en `_dbm_stage_<tabla>_<sufijo>` (NC-007.26); en los dos casos no hay intercambio y el destino original queda intacto (NC-007.21).
6. **Governor**: inyectar latencia con Toxiproxy y observar `throttle_decision` en las trazas.
7. **Rollback**: ejecutar un Run con error y revertir; verificar restauración. Con `append` sobre una tabla preexistente, el rollback informa «no reversible» y no borra nada. Con `truncate_and_load`, `upsert`, `drop_and_create`, `create` y `staging_swap`, insertar una fila después del Run y revertir: avisa la pérdida y pide confirmación tipada (NC-007.25). Si la tabla no existía antes del Run, el rollback la borra.
8. **Progreso**: confirmar que no se muestra 100% hasta generar el reporte (NC-002.11).
