# Quickstart: validación de Trazabilidad y reportes

## Escenario 1 — Append-only y cadena HMAC
1. Insertar eventos en `security_event`; intentar `UPDATE`/`DELETE` → debe fallar (`append-only`).
2. Alterar una fila a mano y ejecutar la verificación de cadena → debe detectar la manipulación.

## Escenario 2 — TraceStore caído
1. Ejecutar un Run de prueba y hacer inaccesible `trace.db`.
2. Verificar que main escribe `trace-journal-<runId>.ndjson`; restaurar y comprobar la reimportación sin pérdida ni duplicados.

## Escenario 3 — Reconstrucción
1. Tras un Run completo, consultar `v_run_summary`, `v_table_summary`, `v_timeline`.
2. Reconstruir plan, opciones, confirmaciones y transiciones solo desde las trazas.

## Escenario 4 — Reporte
1. Exportar HTML, PDF, JSON y CSV; abrir el HTML sin red.
2. Confirmar las 15 secciones, el formato `es-AR` y el semáforo.
3. «Verificar reporte» → válido; alterar un byte del archivo → inválido.
4. Buscar «canarios» sembrados en los datos de prueba: no deben aparecer en reporte, trazas ni diagnóstico.

## Escenario 5 — Historial
1. Filtrar por estado/entorno; abrir detalle; clonar plan → el wizard abre un borrador nuevo.

## Escenario 6 — Retención y rotación
1. Reducir la retención, purgar y verificar el registro en `security_event`. Un Run pausado y viejo no pierde filas y aparece listado (NC-002.13).
2. «Rotar archivo de trazas» con un Run abierto → se rechaza con la lista. Sin trabajo abierto → archivo firmado de solo lectura; la cadena continúa.
