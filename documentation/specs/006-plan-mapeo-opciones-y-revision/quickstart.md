# Quickstart: validación de Plan, mapeo, opciones y revisión

1. Conectar origen y destino de prueba; seleccionar 3 tablas y verificar dependencias.
2. Activar el SQL libre avanzado e ingresar `id > 100; DROP TABLE x` → se rechaza con el motivo; con el AST restringido solo se pueden armar condiciones válidas.
3. Armar `created_at >= '2025-01-01'` → conteo visible con «Contar filas con filtro».
4. Editar un mapeo `LOSSY` sin reconocerlo → el botón «Continuar» queda deshabilitado.
5. Abrir Revisión: verificar DDL y confirmaciones de §11.7; editar una opción tras la vista previa e iniciar → `PLAN_CHANGED` y se exige nueva vista previa.
6. Exportar el plan a JSON e importarlo en una instalación limpia.
