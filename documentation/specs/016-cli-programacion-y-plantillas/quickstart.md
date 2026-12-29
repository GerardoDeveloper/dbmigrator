# Quickstart: validar la feature 016

Ningún ejemplo lleva secretos en la línea de comandos. La contraseña maestra se escribe en la terminal sin eco o llega por un descriptor de archivo.

1. **CLI sin entorno gráfico**: en un contenedor Linux sin WebKitGTK, instalar el `.tar.gz` y correr `dbmigrator-cli plan validate plan.dbmplan.json`. Esperado: código 0.
2. **Ver el hash**: `dbmigrator-cli plan preview plan.dbmplan.json --json`. Anotar el `previewHash`.
3. **Corrida en desarrollo**: `dbmigrator-cli run start --plan plan.dbmplan.json --confirm mi_base_destino`. El progreso sale por `stderr`; el resultado, por `stdout`; `echo $?` muestra 0 o 10.
4. **Contraseña en una tubería** (servidor sin *secret service*): `dbmigrator-cli run resume <runId> --password-fd 3 3< /ruta/al/archivo-con-la-clave` (el descriptor sale de un archivo con permisos `0600` o de un gestor de secretos; nunca de una variable de entorno). Probar que `--password x` se rechaza con código 40.
5. **Producción sin aprobación**: apuntar el plan a un destino `production` y correr `run start --plan <archivo>`. Esperado: código 70 y ninguna conexión al destino. Probar que `--yes` se rechaza.
6. **Producción con aprobación**: pasar Revisión, checklist y confirmación tipada; correr `dbmigrator-cli approval create --plan plan.dbmplan.json` en una terminal interactiva (escribir el identificador del destino y tipear la contraseña maestra); después `run start --plan plan.dbmplan.json --approval plan.dbmapproval.json`. Repetir el mismo comando: código 70 (uso único).
7. **Ctrl+C**: durante un Run, una vez (pausa con checkpoint) y otra vez (cancela). Revisar con `run status <runId>`.
8. **Una sola instancia**: con la app abierta, correr `run start` o `run cancel`: código 80, con la explicación de cómo mandar la señal. `run status <runId>` y `schedule list` responden igual y no escriben en la base. `run pause` no existe (código 40). `run start --schedule <id> --plan plan.dbmplan.json` también es código 40.
9. **Programar**: en la app, programar un plan para dentro de 5 min con tolerancia de 15; cerrar la app 25 min; reabrir. Esperado: esa ocurrencia queda `missed`, con aviso (si es recurrente, la serie sigue). Exportar los archivos del SO y comprobar que **no** se instalaron. Correr `run start --schedule <id>` con la aprobación vencida o consumida: `SCHEDULE_INVALIDATED`, código 65, no 70 (ajustado 2026-12-29, revisión independiente, RI-12).
10. **Plantilla**: `dbmigrator-cli template export --plan plan.dbmplan.json --out base.dbmtemplate.json`; importarla en otra instalación e instanciarla con otros perfiles; el plan resultante pasa por Revisión. Importar un archivo con un campo `password`: se rechaza.
11. **Secretos**: durante cualquier corrida, `ps -ef` y el entorno del proceso no muestran la contraseña ni ningún secreto.
