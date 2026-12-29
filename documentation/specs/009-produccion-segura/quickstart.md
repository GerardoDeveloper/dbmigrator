# Quickstart: validación de Producción

1. Marcar el destino como `production`: verificar color rojo, perfil «Seguro para producción», checklist y confirmación tipada en Revisión.
2. Configurar una ventana de 2 minutos con zona IANA; verificar que al cerrarse el Run se pausa con checkpoint y que reanuda al abrirse la siguiente. Reiniciar la app con el Run pausado: sigue en `paused` (007 NC-007.22). Cerrar la ventana durante la validación: pausa y, al reabrirse, vuelve a `validating` (007 NC-007.1).
3. Pulsar «Parada de emergencia» (un solo clic) y medir el tiempo hasta detener la escritura (< 10 s); verificar el registro en `security_event`.
4. Elegir `database_snapshot` en un origen que no lo declara → la validación del plan lo rechaza.
5. Elegir `frozen_source` en producción → Revisión exige confirmar que el origen está congelado.
6. Con una estrategia destructiva sobre destino `production` sin backup ni `staging_swap` → no se puede confirmar.
7. Ejecutar un dry-run: preflight, L0, DDL validado y `EXPLAIN`, sin escribir.
8. Revisar en el reporte la sección «Impacto en el entorno productivo».
