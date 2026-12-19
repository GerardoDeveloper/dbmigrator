---
description: Corre pruebas, lee logs y prueba la UI en Chrome, y corrige hasta que no queden errores (015 FR-029 a FR-034).
---

Aplicá el ciclo de autocorrección de `CLAUDE.md` sobre el cambio actual$ARGUMENTS.

1. Identificá qué tocaste (`git diff --stat`) y qué pruebas lo cubren.
2. Delegá en el subagente `verify-runner` las pruebas más chicas que lo cubren y después `make verify`, en Docker. Te devuelve solo el resumen; si necesitás más detalle, pedíselo a él en vez de leer el log completo.
3. Si algo falla: `verify-runner` ya leyó la salida completa y los logs (`docker compose logs`, `stderr` de los sidecars, `reports/`); con su resumen, escribí la causa probable en una línea y corregí el código. Nunca la prueba.
4. Si tocaste la UI (`src/frontend/` o cualquier archivo de Angular): `make dev-web`, abrí la página en Chrome, recorré el flujo afectado, leé la consola y la red, sacá una captura y corré `axe-core`. Cerrá con `make test-e2e`.
5. Volvé a correr solo lo que falló. Al final, `make verify` completo.
6. Antes de cada corrección, preguntate si la solución es **mediocre** según «Rigor, no parches» de `CLAUDE.md`. Si lo es, no la emparches: escribí la lección, descartá el código de producción del componente (las pruebas se quedan) y rehacelo desde la especificación. Una sola reescritura por tarea.
7. Contá los intentos por falla. A los 5 intentos, o con el mismo error 3 veces, pará: anotá en `Documentacion/handoff.md` y `Documentacion/PROGRESS.md` qué probaste y la salida real, y pedí ayuda.
8. Antes de terminar, registrá cada falla en la tabla «Qué falló y por qué» de `Documentacion/handoff.md` y, si su causa se puede repetir, como lección en `CLAUDE.md` siguiendo el formato y la deduplicación de «Lecciones aprendidas».
9. Escribí la entrada de `Documentacion/PROGRESS.md` con la plantilla de ese archivo: comando, código de salida, ruta `reports/verify/<fecha-hora>.log`, intentos del ciclo, consola de Chrome (si tocaste la UI), reescritura sí/no con su motivo y qué agente documentó. Sin esa evidencia (SC-007), la tarea no está cerrada.

Al terminar, informá: comandos corridos, salida real resumida, intentos usados y si la consola de Chrome quedó limpia.

Prohibido para salir del ciclo: debilitar, saltear o borrar pruebas; apagar reglas; cambiar la spec; tocar claves de firma o aprobar releases; usar AWS real o bases de producción.
