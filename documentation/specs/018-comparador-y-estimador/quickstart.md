# Quickstart: validar la feature 018

1. **Esquema**: crear dos bases con una columna de más, un tipo distinto y un índice faltante. Comparar el esquema desde la UI; el reporte debe listar exactamente esas tres diferencias y la presencia de un procedimiento que está en un solo lado.
2. **Cero diferencias**: migrar una tabla con `make` (perfil de prueba) hasta `verified` y comparar origen y destino: el resultado es «sin diferencias» (SC-001). No uses `append` ni `upsert` sobre una tabla con filas previas.
3. **Una fila alterada**: cambiar un valor en el destino y comparar. El reporte muestra la **clave** y el **nombre de la columna**, y **no** el valor. Activar la opción de valores: el valor aparece solo en un reporte cifrado, nunca en la terminal y nunca en una columna sensible. Marcar una columna como sensible: las claves salen como HMAC en todas las salidas (NC-018.13).
4. **Solo lectura**: repetir los pasos 1 a 3 con usuarios sin permiso de escritura en ambos lados; deben terminar bien y el registro de sentencias no debe tener ninguna que escriba (SC-003).
5. **Sistema vivo**: insertar filas en el origen mientras se compara. El reporte dice «comparación no atómica»; pedir la relectura de los chunks distintos y comprobar que lo que ya coincide queda como `changed_during_compare`.
6. **Sin clave**: comparar una tabla sin clave primaria; el reporte da filas sobrantes y faltantes con conteo, sin claves (NC-008.4).
7. **Borrador de plan**: pedir el borrador desde un diff con tablas con clave; verificar que entra a Revisión y no se ejecuta solo, y que las filas sobrantes no generan borrados.
8. **CLI**: `dbmigrator-cli compare --plan <archivo> --json`; revisar el código de salida (0 sin diferencias, 10 con diferencias).
9. **Estimador**: abrir el preflight de un plan con ventanas de mantenimiento; ver por tabla filas, bytes y espacio en el destino, el rango p50–p90 con la etiqueta «estimación» y la fecha de fin en tu zona. Sin historial, la escritura queda «sin medir» (`plan:measureSpeed` solo aporta la lectura): el rango sale marcado «sin medir» y nunca como un número único (NC-018.12).
10. **Estadísticas viejas**: dejar una tabla sin estadísticas; la confianza debe quedar en «baja» y la app debe ofrecer el conteo exacto sin ejecutar `ANALYZE`.
11. **Calibración**: correr cinco migraciones del mismo par de motores; la sexta estimación debe decir «calibrada con 5 corridas». Antes, sin corridas dice «sin medir» y con 1 a 4, «pocas muestras» (ajustado 2026-12-29, revisión independiente, RI-14).
