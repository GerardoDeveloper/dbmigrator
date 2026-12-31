---
description: Corre pruebas, lee logs y prueba la UI en Chrome, y corrige hasta que no queden errores (015 FR-029 a FR-034).
---

Aplicá el ciclo de autocorrección de `CLAUDE.md` sobre el cambio actual$ARGUMENTS.

1. Identificá qué tocaste (`git diff --stat`) y qué pruebas lo cubren.
2. Delegá en el subagente `verify-runner` las pruebas más chicas que lo cubren y después `make verify`, en Docker. Te devuelve solo el resumen; si necesitás más detalle, pedíselo a él en vez de leer el log completo.
3. Si algo falla: `verify-runner` ya leyó la salida completa y los logs (`docker compose logs`, `stderr` de los sidecars, `reports/`); con su resumen, escribí la causa probable en una línea y corregí el código. Nunca la prueba.
3b. Si falla `make test-tla` (modelos `tla-ts` de `src/backend/tla-tsTest/`, 015 FR-043): `verify-runner` te devuelve el código de salida, la propiedad violada y la traza resumida (hasta 30 líneas). Con 11 (*deadlock*), 12 (invariante), 13 (vivacidad) o 14 (`assert`), leé la traza estado por estado y escribí la causa en una línea. Si es un defecto del diseño o del código, corregí eso y después el modelo; si el modelo no refleja la spec (falta un estado terminal con `process.exit()`, un paso imposible con `return`, o una equidad `@fair`/`@strongFair` que el mecanismo real sí garantiza), corregí el modelo y citá el FR. Con 10, 75 a 77, 124, 150 o 151 el error es del modelo. Nunca borres ni debilites una propiedad, achiques dominios, agregues `@fair` sin respaldo ni uses `-continue`/`-deadlock`, ni quites `-checkDeadlock`/`-strictThrows` (NC-015.11).
4. Si tocaste la UI (`src/frontend/` o cualquier archivo de Angular): `make dev-web`, abrí la página en Chrome, recorré el flujo afectado, leé la consola y la red, sacá una captura y corré `axe-core`. Cerrá con `make test-e2e`.
5. Volvé a correr solo lo que falló. Al final, `make verify` completo.
6. Antes de cada corrección, preguntate si la solución es **mediocre** según «Rigor, no parches» de `CLAUDE.md`. Si lo es, no la emparches: escribí la lección, descartá el código de producción del componente (las pruebas se quedan) y rehacelo desde la especificación. Una sola reescritura por tarea.
7. Contá los intentos por falla. A los 5 intentos, o con el mismo error 3 veces, pará: anotá en `documentation/handoff.md` y `documentation/PROGRESS.md` qué probaste y la salida real, y pedí ayuda.
8. Antes de terminar, registrá cada falla en la tabla «Qué falló y por qué» de `documentation/handoff.md` y, si su causa se puede repetir, como lección en `CLAUDE.md` siguiendo el formato y la deduplicación de «Lecciones aprendidas».
9. Orden de cierre de una tarea: `test-breaker` y su ciclo → `doc-writer` documenta las funciones **antes** del `make verify` completo (lo exige `check:docs`; un experto del equipo verifica antes su árbol con `SKIP_DOCS=1`, NC-015.9) → `make verify` completo en verde → `code-reviewer`. Después, la entrada de `documentation/PROGRESS.md`.
10. Escribí la entrada de `documentation/PROGRESS.md` con la plantilla de ese archivo: comando, código de salida y **el extracto real de la salida en línea** (hasta 30 líneas; `reports/verify/` está en `.gitignore`, así que la ruta del log es solo local), intentos del ciclo, consola de Chrome (si tocaste la UI), reescritura sí/no con su motivo y qué agente documentó. Marcá además la casilla de la tarea en `tasks.md`, que es la fuente de verdad de si está hecha. Sin esa evidencia (SC-007), la tarea no está cerrada.

Al terminar, informá: comandos corridos, salida real resumida, intentos usados y si la consola de Chrome quedó limpia.

Prohibido para salir del ciclo: debilitar, saltear o borrar pruebas; apagar reglas; cambiar la spec; tocar claves de firma o aprobar releases; usar AWS real o bases de producción.
