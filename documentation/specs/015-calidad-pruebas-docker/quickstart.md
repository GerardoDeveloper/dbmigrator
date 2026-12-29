# Quickstart: validar la feature 015

1. En un equipo con solo Docker y Git: `docker compose run --rm dev make verify` → todo en verde (SC-001).
2. Introducir a propósito un error de límite en una función (p. ej. `<` en vez de `<=`): la suite de mutación o el agente `test-breaker` lo detecta.
3. Correr una migración PostgreSQL → SQL Server en `test-hardened`: TLS obligatorio con CA privada, usuario sin privilegios de administrador, Toxiproxy cortando la conexión a mitad. La migración se recupera o falla con un error claro, nunca con datos corruptos.
4. Abrir `documentation/onboarding.md`: un desarrollador junior entiende cómo arrancar sin ayuda.
5. Revisar un PR: la plantilla pide aprobación del revisor, CI verde y el modelo que escribió la documentación (Haiku o Sonnet).

## Validación de FR-026 a FR-035

6. **AWS solo por el emulador (FR-026 a FR-028)**: `make aws-emulator-up && make test-aws` pasa. Después, `AWS_ENDPOINT_URL=https://s3.amazonaws.com scripts/ci/publish-aws.sh` (o `make test-aws` con ese endpoint) **se niega a correr** con código distinto de cero y sin haber llamado a AWS. Con el endpoint del emulador, corre.
7. **Ciclo de autocorrección (FR-029 a FR-031)**: sembrar un error en una función (p. ej. invertir una comparación), correr `/autocorregir` y comprobar que el agente corrige el **código** (no la prueba), vuelve a correr lo que falló y termina con `make verify` en verde. Sembrar uno que no se pueda arreglar: debe cortar a los 5 intentos o a la tercera repetición del mismo error y anotar lo probado en `documentation/handoff.md` y `documentation/PROGRESS.md`.
8. **UI en el navegador (FR-030)**: con un cambio en `src/frontend/`, el ciclo corre `make dev-web`, deja captura y registro de consola en `reports/`, y la consola queda sin errores ni advertencias nuevas; cierra con `make test-e2e`.
9. **Memoria viva (FR-032)**: agregar a «Lecciones aprendidas» de `CLAUDE.md` una línea con formato roto, un número repetido o un email: `make verify` falla en cada caso. Una lección bien formada pasa.
10. **Delegación (FR-033)**: pedirle a `verify-runner` que corra `make test-unit` con una falla sembrada. Devuelve resultado, comando con código de salida, `archivo:línea`, un extracto real de hasta 30 líneas y la ruta `reports/verify/<fecha-hora>.log`; `git status` confirma que **no editó** nada.
11. **Rigor (FR-034)**: forzar un caso mediocre (p. ej. un `catch` que traga el error para pasar una prueba). `code-reviewer` devuelve el veredicto **rehacer**; la entrada de `documentation/PROGRESS.md` trae «reescritura: sí» con el motivo, y una segunda reescritura de la misma tarea hace fallar el control de T025.
12. **Privacidad (FR-035)**: agregar un fixture con `User-Agent: nombre@dominio.com`: `check:forbidden` falla. La prueba del cliente HTTP de la app confirma que el `User-Agent` saliente es `DBMigrator/<versión>`.

## Validación local sin costo (FR-036)

13. En el PC propio, sin cuentas ni pagos y sin GitHub Actions: `make verify`, `make test-integration`, `make test-aws`, `make test-e2e` y `make dev` corren en local. `make build-linux` (o `make build-windows`) deja un instalador sin firmar. En Windows con Hyper-V, `make test-legacy-sqlserver` crea las VM de SQL Server 2008–2016. Las excepciones están en `documentation/docker-excepciones.md`.

## Validación del equipo de agentes (FR-044)

14. **Modelos fijados**: `grep '^model:' .claude/agents/*.md` muestra `claude-fable-5-1` en `orchestrator` y `code-reviewer`, y `claude-opus-5-5` en los 8 `expert-*` y en `test-breaker`.
15. **Un ciclo completo**: arrancar `claude --agent orchestrator` y pedirle una tarea chica con un fallo sembrado. Mientras corre, `git worktree list` muestra un árbol en `.claude/worktrees/` con su rama `agent/<tarea>-<experto>`. Tiene que haber al menos una devolución con hallazgos numerados, la fusión `--no-ff` y `make verify` en verde. El experto puede usar `make verify SKIP_DOCS=1` en su árbol; sobre lo integrado se corre sin eso y la documentación entra en la misma fusión (NC-015.9).
16. **Registro**: la entrada de `documentation/PROGRESS.md` lista el commit base, los encargos, el modelo con el que corrió cada agente y las rondas de devolución. `git diff --stat <base> <commit del experto>` muestra solo archivos de su encargo.

## Probar la app en Docker, en la PC y en el servidor (FR-016)

Requiere 015 T003: hasta entonces `make dev` todavía no abre la app. Usá solo bases de prueba, sin datos reales.

17. **En la PC**: comprobá con `docker version` que el Docker Engine sea 28 o posterior (vale también para el servidor) y corré `make dev`. Abrí `http://127.0.0.1:6080` y entrá con la contraseña que muestra la terminal. Cambia en cada arranque. La app pide además la contraseña maestra.
18. **En el servidor** (opcional, Linux x64): entrá por SSH y corré `make dev` dentro de `tmux` (`tmux new -s dbm`), para que siga si se corta la conexión; volvés con `tmux attach -t dbm`. No abras el 6080 en el firewall.
19. **Desde la PC**: abrí el túnel, dejalo corriendo y entrá a `http://127.0.0.1:6081`. Usa el 6081 para no chocar con un `make dev` local.

    ```sh
    ssh -N -o ExitOnForwardFailure=yes -L 6081:127.0.0.1:6080 <usuario>@<servidor>
    ```

20. **Comprobar**: desde otro equipo, `http://<servidor>:6080` no responde. Después de recrear el contenedor, los datos de la app siguen.
21. **Al terminar en el servidor**: con la app detenida, borrá el volumen de datos, porque guarda conexiones y trazas. **Es irreversible.** El nombre del volumen lo fija 015 T003.

    ```sh
    docker volume rm <volumen>
    ```
