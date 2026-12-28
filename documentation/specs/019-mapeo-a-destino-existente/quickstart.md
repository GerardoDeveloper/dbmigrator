# Quickstart: validar la feature 019

Usá el ejemplo de la spec: origen SQL Server con `dbo.Clientes(ClienteID int, NombreCompleto varchar(80) NULL, Telefono varchar(20) NULL)` y destino PostgreSQL con `public.customers(customer_id bigint, full_name varchar(120) NOT NULL, phone varchar(20), created_at timestamp DEFAULT now())`, creado de antemano. Levantá los motores con `make db-up`.

1. **Apagado por defecto**: abrí el paso de mapeo de un plan nuevo. El check «Mapear a un destino existente» está apagado y el plan sale igual que antes (SC-001). Corré la suite de 006 y 007 sin cambios.
2. **Encender y ver el destino**: encendé el check. Aparecen dos listas: tablas y columnas del origen y del destino real. El registro de sentencias muestra solo lecturas de catálogo.
3. **Sugerencias**: `Clientes` y `customers` no coinciden, así que no hay sugerencia. Creá un caso con `NOMBRE` y `nombre`: se sugiere el par y queda «sugerido». Intentá confirmar el plan: no se puede (SC-003).
4. **Emparejar a mano**: elegí `customers` para `Clientes`, `customer_id` para `ClienteID`, `full_name` para `NombreCompleto` y `phone` para `Telefono`. El selector solo ofrece objetos del destino; no hay texto libre.
5. **Tipos**: `int` → `bigint` y `varchar(20)` → `varchar(20)` se aceptan. `varchar(80)` → `varchar(120)` se acepta. Probá el camino inverso (`varchar(120)` → `varchar(80)`): el par se bloquea con el motivo «largo», sin botón para aceptar igual.
6. **Nulabilidad**: `NombreCompleto` acepta `NULL` y `full_name` es `NOT NULL`: el par se bloquea. Cambiá la columna del destino a que acepte `NULL` o elegí otra y el par se acepta.
7. **Columnas sin pareja**: `created_at` queda sin pareja pero tiene `DEFAULT`: el plan sigue válido y la Revisión lo informa. Agregá una columna `NOT NULL` sin `DEFAULT` al destino y volvé a abrir: el plan queda bloqueado con su nombre.
8. **Estrategias**: solo se ofrecen `append`, `upsert` y `truncate_and_load` (por defecto `append`). Elegí `upsert` sin emparejar la clave con la PK del destino: no se ofrece, con el motivo.
9. **Destructiva**: elegí `truncate_and_load`. Aparece en rojo en la Revisión y pide escribir el nombre de la base destino (006 Historia 4) y la confirmación tipada de que el otro sistema está detenido; la pantalla dice que la app no puede impedir escrituras ajenas. No se confirma con un clic ni con Enter. Insertá una fila en `customers` entre el preflight y la carga: como cambió `rowsBefore`, la tabla queda `failed` con `TARGET_ROWS_CHANGED` sin escribir nada y las demás siguen (NC-019.15).
10. **Sin DDL**: ejecutá el Run con `append`. El registro de sentencias no tiene ningún `CREATE`, `ALTER` ni `DROP` sobre `customers` (SC-004).
11. **Destino que cambia**: confirmá el plan y, antes de ejecutar, renombrá `phone` en el destino. El preflight rechaza con `PLAN_CHANGED` (motivo `target_schema_changed`) (SC-005).
12. **Integridad**: con `truncate_and_load`, la validación de 008 da `verified`. Con `append` sobre una tabla con filas previas, el conteo final es el previo más lo cargado y la validación mira solo lo cargado (NC-019.11).
13. **Reporte y export**: abrí el reporte de 002: tiene la sección de pares, las columnas sin pareja y los avisos. Exportá el plan a JSON y comprobá `targetMode: "existing"` y el `planSchemaVersion` nuevo.
14. **Plantilla y CLI**: guardá una plantilla de 016 con los pares y, con un plan que tenga un par «sugerido», corré `dbmigrator-cli plan validate <archivo>`: falla por entrada inválida y no confirma nada.
15. **Teclado y lector de pantalla**: hacé todo el emparejamiento sin mouse; cada par anuncia su estado (sugerido, confirmado, bloqueado) y `axe-core` no reporta violaciones.
