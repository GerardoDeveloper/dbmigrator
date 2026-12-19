# Spec-kit en DBMigrator

**Para quién es:** desarrolladores que van a escribir o implementar una feature con el ciclo SDD del proyecto. Supone Git, Docker y Claude Code instalados. No hace falta conocer Spec-kit.

## Qué es y qué está versionado

[Spec-kit](https://github.com/github/spec-kit) es la herramienta de GitHub que organiza el desarrollo guiado por especificación (SDD): cada feature pasa por spec, plan, tareas e implementación. En DBMigrator, los comandos `/speckit-*` son skills de Claude Code, y ya están versionados en el repo:

- `.claude/skills/speckit-*/SKILL.md`: las nueve skills (analyze, checklist, clarify, constitution, converge, implement, plan, specify, tasks).
- `.specify/scripts/bash/`, `.specify/templates/`, `.specify/workflows/` e `.specify/integrations/`: scripts y plantillas que usan esas skills.
- `.specify/init-options.json` e `.specify/integration.json`: versión y configuración con la que se generó todo.
- `.specify/.gitignore`: ignora `.specify/feature.json`, que es estado local de cada equipo.

La constitución está en `.specify/memory/constitution.md`. `make speckit-init` nunca la modifica.

Las features nuevas se crean en `documentation/specs/NNN-*/`, no en `specs/`. Ese cambio de ruta ya está hecho en el script de creación, en la skill `speckit-specify` y en las plantillas de plan y tareas.

El CLI `specify` solo sirve para instalar los comandos o para subir su versión. Usar los comandos no lo necesita.

## Usar los comandos en Claude Code

No hace falta instalar nada. Desde Claude Code, en la raíz del repo, el ciclo es:

```
/speckit-specify     # crea la feature en documentation/specs/NNN-<nombre>/
/speckit-clarify     # resuelve ambigüedades antes de planificar
/speckit-plan
/speckit-tasks
/speckit-analyze
/speckit-implement
/speckit-converge
```

No corras `/speckit-constitution`. La constitución ya existe, y solo se cambia con una enmienda aprobada por Gerardo.

## Cuándo correr `make speckit-init`

Corrélo cuando:

- `make verify` falla en el control de Spec-kit (ver [problemas frecuentes](#problemas-frecuentes)).
- Cambió `SPECIFY_CLI_VERSION` en `docker/dev/tools.lock`.
- Borraste por error archivos de `.claude/skills/` o `.specify/`.

Lo corrés desde el anfitrión. El target reenvía el trabajo al contenedor `dev`:

```bash
make speckit-init
```

El script hace esto, en orden:

1. Comprueba que el `specify` del contenedor sea la versión de `tools.lock`.
2. Guarda una copia de las rutas que son del proyecto: `.specify/memory`, `CLAUDE.md`, `README.md`, `documentation/`, `.claude/agents`, `.claude/commands` y `.claude/settings.json`.
3. Corre `specify init --here --force --non-interactive --integration claude --script sh --ignore-agent-tools`.
4. Si `specify` cambió alguna de esas rutas, la restaura y termina con error. Así no pisa la constitución ni la documentación en silencio.
5. Adapta las rutas a `documentation/specs/`.
6. Corre `scripts/dev/check-speckit.sh`.

Al terminar, revisá los cambios con `git status` y `git diff`. Recién después commitealos.

## Subir de versión

1. Cambiá `SPECIFY_CLI_VERSION` en `docker/dev/tools.lock`.
2. Regenerá `docker/dev/specify-cli.lock` dentro del contenedor `dev`. Antes guardá las líneas de comentarios de la cabecera, porque el comando no las escribe:

   ```bash
   grep '^#' docker/dev/specify-cli.lock > /tmp/cabecera-specify.txt
   docker compose -f docker/compose.yaml run --rm dev sh -c 'echo "specify-cli==<versión>" > /tmp/in.txt && uv pip compile /tmp/in.txt --universal --python-version 3.13 --generate-hashes --no-header -o docker/dev/specify-cli.lock'
   { cat /tmp/cabecera-specify.txt; cat docker/dev/specify-cli.lock; } > /tmp/specify-cli.nuevo && mv /tmp/specify-cli.nuevo docker/dev/specify-cli.lock
   ```

3. Reconstruí la imagen, porque el `Dockerfile` copia el lock al construirse:

   ```bash
   docker compose -f docker/compose.yaml build dev
   ```

4. Reinstalá los comandos y revisá el resultado:

   ```bash
   make speckit-init
   git status
   git diff
   ```

5. Corré el control completo y anotá su salida en `documentation/PROGRESS.md`:

   ```bash
   make verify
   ```

## Instalar el CLI fuera de Docker (opcional)

Podés instalar el CLI en tu equipo para mirar su ayuda o probar una versión:

```bash
uv tool install specify-cli==1.5.1
```

Lo soportado es el contenedor `dev`. Fuera de Docker, la versión no está fijada por hash, y `make speckit-init` siempre usa la de la imagen. Para los comandos `/speckit-*` no hace falta.

## Problemas frecuentes

| Mensaje (o síntoma) | Causa | Qué hacer |
|---|---|---|
| `.specify/init-options.json es de la versión X y tools.lock fija Y` | Cambió la versión en `tools.lock` y no se reinstaló | `make speckit-init` |
| `quedan rutas a specs/ en vez de documentation/specs/` | Spec-kit volvió a generar la ruta por defecto | `make speckit-init` |
| `falta .claude/skills/speckit-<nombre>/SKILL.md` o `falta .specify/...` | Faltan archivos versionados | `make speckit-init` |
| `specify X no coincide con tools.lock (Y)` | La imagen `dev` es vieja | `docker compose -f docker/compose.yaml build dev`, y después `make speckit-init` |
| `No está el CLI specify` | Se corrió fuera del contenedor | Usá `make speckit-init`, que reenvía al contenedor |
| `specify modificó <ruta>: se restaura desde la copia` | `specify` intentó cambiar una ruta protegida | No lo fuerces. El script ya la restauró. Revisá la versión instalada antes de seguir y anotalo en `documentation/DECISIONS.md` |

`make verify` corre `check-speckit.sh`, así que estos mensajes también aparecen ahí.
