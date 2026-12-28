# Quickstart: validación del Motor de migración

1. **Smoke**: migrar un esquema pequeño PG→PG con Docker; verificar conteos y estado `completed`.
2. **Dry-run**: ejecutar `isDryRun` y comprobar que no se escribe nada en el destino.
3. **Memoria**: migrar 10× más filas y comprobar que la memoria del proceso motor se mantiene.
4. **Reanudación**: enviar SIGKILL al proceso motor a mitad del Run; reabrir y reanudar; comparar conteos/hashes con una ejecución sin cortes. Repetir con `append` sobre una tabla preexistente sin clave y con filas ajenas: la tabla queda en `manual_intervention_required` y las filas ajenas siguen ahí (NC-007.20). Con un Run en `paused`, reiniciar la app: sigue en `paused` (NC-007.22).
5. **Staging-swap**: provocar un error antes del intercambio y, aparte, con L2 activo, una diferencia en `_dbm_stage_<tabla>`; en los dos casos no hay intercambio y el destino original queda intacto (NC-007.21).
6. **Governor**: inyectar latencia con Toxiproxy y observar `throttle_decision` en las trazas.
7. **Rollback**: ejecutar un Run con error y revertir; verificar restauración. Con `append` sobre una tabla preexistente, las filas ajenas sobreviven (NC-007.20). Con `truncate_and_load`, insertar una fila después del Run y revertir: avisa la pérdida y pide confirmación tipada.
8. **Progreso**: confirmar que no se muestra 100% hasta generar el reporte (NC-002.11).
