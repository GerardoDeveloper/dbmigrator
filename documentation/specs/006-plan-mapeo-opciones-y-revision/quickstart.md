# Quickstart: validación de Plan, mapeo, opciones y revisión

1. Conectar origen y destino de prueba; seleccionar 3 tablas y verificar dependencias.
2. Activar el SQL libre avanzado e ingresar `id > 100; DROP TABLE x` → se rechaza con el motivo; con el AST restringido solo se pueden armar condiciones válidas. `id IN (SELECT id FROM y)` también se rechaza, sin opción que lo habilite.
3. Armar `created_at >= '2025-01-01'` → conteo visible con «Contar filas con filtro».
4. Editar un mapeo `LOSSY` sin reconocerlo → el botón «Continuar» queda deshabilitado.
5. Abrir Revisión: verificar DDL y confirmaciones de §11.7; editar una opción tras la vista previa e iniciar → `PLAN_CHANGED` y se exige nueva vista previa. Cambiar el host del perfil destino tras confirmar e iniciar → `PLAN_CHANGED` con `target_identity_changed`.
6. Exportar el plan a JSON e importarlo en una instalación limpia.
7. Cerrar la app a mitad del wizard y reabrir el borrador: conserva lo tipeado y no guarda contraseñas.
