# Quickstart: validación del Motor de migración

1. **Smoke**: migrar un esquema pequeño PG→PG con Docker; verificar conteos y estado `completed`.
2. **Dry-run**: ejecutar `isDryRun` y comprobar que no se escribe nada en el destino.
3. **Memoria**: migrar 10× más filas y comprobar que la memoria del proceso motor se mantiene.
4. **Reanudación**: enviar SIGKILL al proceso motor a mitad del Run; reabrir y reanudar; comparar conteos/hashes con una ejecución sin cortes.
5. **Staging-swap**: provocar un error antes del intercambio; el destino original debe quedar intacto.
6. **Governor**: inyectar latencia con Toxiproxy y observar `throttle_decision` en las trazas.
7. **Rollback**: ejecutar un Run con error y revertir; verificar restauración.
8. **Progreso**: confirmar que no se muestra 100% hasta generar el reporte (NC-002.11).
