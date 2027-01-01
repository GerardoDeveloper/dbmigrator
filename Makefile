# DBMigrator: punto de entrada único (015 T002, FR-015). Todo corre dentro del contenedor `dev` (Art. XV):
#   - Fuera del contenedor, cada target se reenvía a `docker compose -f docker/compose.yaml run --rm dev make <target>`.
#   - Dentro (DBM_IN_CONTAINER=1) corre directo.
# Excepciones que corren en el anfitrión porque necesitan los servicios de Docker: db-up, aws-emulator-up y test-aws.
# Los targets cuyo código todavía no existe fallan con un mensaje que dice qué tarea los habilita: no simulan éxito.
# `make help` (objetivo por defecto) lista los targets.

COMPOSE := docker compose -f docker/compose.yaml
# Variables que se reenvían al contenedor si el usuario las define: ENGINE (make test-hardened ENGINE=postgresql, ci.yml),
# LANG_TARGET y LAYER (make test-mutation LANG_TARGET=ts LAYER=lib, nightly.yml). Si un workflow pasa otra variable a make,
# sumala acá.
# SKIP_DOCS y GITHUB_ACTIONS no van acá: las pasa docker/compose.yaml desde el entorno (make exporta a la receta lo
# definido en su línea de comandos), así llegan igual con `make verify SKIP_DOCS=1` y con `docker compose run`.
# Se leen con $(value …) y quedan como variables simples: make no expande su texto nunca, ni al usarlas ni al exportarlas
# a una receta, así un «$(shell …)» en el valor es texto. Cada una va al contenedor como un solo argumento entre comillas
# simples (shell_quote): un valor con espacios, «;» o comillas llega entero, no corre como comando ni suma otro target.
# Solo cuentan si vienen de la línea de comandos de make ($(origin …) = «command line»): una variable con el mismo nombre
# exportada en el shell por otra herramienta no cambia qué corre (un LAYER olvidado haría parcial y verde una corrida
# completa). ci.yml y nightly.yml las pasan en la línea de comandos, y RUN_DEV las reenvía igual al contenedor.
from_command_line = $(if $(filter command line,$(origin $(1))),$(value $(1)))
override ENGINE := $(call from_command_line,ENGINE)
override LANG_TARGET := $(call from_command_line,LANG_TARGET)
override LAYER := $(call from_command_line,LAYER)
shell_quote = '$(subst ','\'',$(1))'
FORWARD_VARS := $(if $(ENGINE),$(call shell_quote,ENGINE=$(ENGINE))) \
  $(if $(LANG_TARGET),$(call shell_quote,LANG_TARGET=$(LANG_TARGET))) \
  $(if $(LAYER),$(call shell_quote,LAYER=$(LAYER)))
# Enlaza el contenedor con el usuario del anfitrión para que los archivos generados no queden de root.
HOST_USER := DBM_UID=$$(id -u) DBM_GID=$$(id -g)
RUN_DEV = $(HOST_USER) $(COMPOSE) run --rm dev make $@ $(FORWARD_VARS)
DB_SERVICES := postgres mysql mariadb sqlserver

.DEFAULT_GOAL := help
.PHONY: help verify speckit-init test-unit test-integration test-hardened test-e2e test-e2e-web test-mutation test-tla test-aws aws-emulator-up dev dev-web dev-gallery bench db-up docs build-linux build-windows test-legacy-sqlserver

help: ## Lista los targets
	@printf 'Targets de DBMigrator (todo corre en Docker; ver docker/compose.yaml):\n\n'
	@printf '  %-22s %s\n' \
	  verify 'Controles de la etapa: npm ci, npm run verify, check:docs, actionlint, terraform, shellcheck, lecciones, Spec-kit y lo que exista del producto' \
	  'verify SKIP_DOCS=1' 'Lo mismo sin check:docs, con AVISO: solo el árbol de un experto; en CI falla (015 T008, NC-015.9)' \
	  speckit-init 'Instala o actualiza los comandos /speckit-* y las plantillas de Spec-kit (015 FR-040)' \
	  test-unit 'Pruebas unitarias: npm ci y npm run test' \
	  test-integration 'Pruebas de integración: npm ci y npm run test:integration; avisa si todavía no hay pruebas (job de CI: 001 T035)' \
	  test-hardened 'Pruebas contra servidores endurecidos, ENGINE=<motor> (pendiente: 015 T012-T016)' \
	  test-e2e 'E2E de Linux con xvfb y tauri-driver (pendiente: 015 T011)' \
	  test-e2e-web 'Pruebas web en Chromium fijado contra make dev-web y prueba de su oráculo, perfil test-e2e (015 T022)' \
	  test-mutation 'Mutación con umbral por capa que no puede bajar: LANG_TARGET=ts (por defecto), LAYER=<capa> para una sola; go, java y rust, pendientes de 015 T010' \
	  test-tla 'Modelos tla-ts de src/backend/tla-tsTest/ y sus fixtures (60 s por modelo; también en make verify, 015 T034)' \
	  test-aws 'Prueba de humo contra AWS Emulator, nunca AWS real (015 T021)' \
	  aws-emulator-up 'Levanta AWS Emulator en 127.0.0.1:9297 (015 T021)' \
	  dev 'App de escritorio con tauri dev y los sidecars core y engine (pendiente: 012 T001-T002, 015 T003/T028)' \
	  dev-web 'Angular en 127.0.0.1:4200, todavía sin IPC simulado (nace con 001 T020): npm ci y npm run dev:web (015 T022)' \
	  dev-gallery 'Galería de componentes de shared-ui en 127.0.0.1:4200 (mismo puerto que dev-web): npm ci y npm run dev:gallery (010 T016)' \
	  bench 'Benchmarks: npm ci y npm run test:bench; avisa si todavía no hay benchmarks (los primeros: 007 T027)' \
	  db-up 'Levanta PostgreSQL, MySQL, MariaDB y SQL Server 2022 de prueba' \
	  docs 'Control de documentación: npm ci y npm run check:docs (015 T008)' \
	  build-linux 'Instaladores Linux sin firmar sobre Ubuntu 22.04 (pendiente: feature 012)' \
	  build-windows 'Instalador NSIS sin firmar: nativo en Windows o cargo-xwin experimental (pendiente: 015 T004/T028)' \
	  test-legacy-sqlserver 'SQL Server 2008-2016 en VM Hyper-V creadas por script, solo Windows (pendiente: 015 T028)' \
	  help 'Esta lista'

ifneq ($(DBM_IN_CONTAINER),1)
# ---- Fuera del contenedor: se reenvían al servicio `dev` ----

# test-integration y test-hardened van a necesitar `make db-up` antes (los motores viven en el anfitrión de Docker); se agrega
# cuando existan las pruebas, para no bajar imágenes de varios GB para un target que hoy falla.
verify speckit-init test-unit test-integration test-hardened test-mutation test-tla bench docs build-linux build-windows:
	@$(RUN_DEV)

# El E2E necesita pantalla: corre en el servicio `test-e2e`, cuyo comando es `xvfb-run --auto-servernum make test-e2e`.
test-e2e:
	@$(HOST_USER) $(COMPOSE) --profile test-e2e run --rm test-e2e

# Mismo servicio (imagen con Chromium fijado en DBM_CHROMIUM), sin pantalla: Chromium corre headless. Sin puertos publicados.
test-e2e-web:
	@$(HOST_USER) $(COMPOSE) --profile test-e2e run --rm test-e2e make $@

# El servidor de Angular (127.0.0.1:4200) y, más adelante, noVNC de `make dev` publican sus puertos con --service-ports.
dev dev-web dev-gallery:
	@$(HOST_USER) $(COMPOSE) run --rm --service-ports dev make $@

# Motores de prueba (PostgreSQL, MySQL, MariaDB, SQL Server 2022) en el perfil test-integration; puertos solo en 127.0.0.1.
db-up:
	$(COMPOSE) --profile test-integration up -d --wait $(DB_SERVICES)

# Necesitan el servicio `aws-emulator`, que vive en el anfitrión; fuerzan AWS_ENDPOINT_URL al emulador (scripts/ci/aws-guard.sh).
aws-emulator-up:
	@bash scripts/dev/aws-emulator.sh up

test-aws:
	@bash scripts/dev/aws-emulator.sh test

# Corre en el anfitrión Windows con Hyper-V (no en Docker): crea las VM de SQL Server 2008-2016 por script con ediciones
# gratuitas (FR-036, documentation/docker-excepciones.md).
test-legacy-sqlserver:
	@bash scripts/dev/pending.sh $@ "015 T028 (VM Hyper-V por script con SQL Server Express/Developer e ISOs de evaluación de Windows Server)"

else
# ---- Dentro del contenedor: corren directo ----

# make test-mutation valida LANG_TARGET contra la lista cerrada (la del `case` de scripts/dev/test-mutation.sh) antes de
# correr nada: una sola palabra de la lista, o vacío (= ts). Así no entra «--ready», que sale 0 sin mutar, ni un valor
# que la receta pegaría como comando. Los demás targets no usan LANG_TARGET.
# LAYER pasa por lo mismo contra la lista de scripts/mutation-layers.ts (las capas de scripts/quality-thresholds.ts con
# mínimo de mutación; solo se calcula si hay LAYER), y solo vale con ts. $(error) sale con 2, como test-mutation.sh.
MUTATION_LANGS := ts go java rust
ifneq ($(filter test-mutation,$(MAKECMDGOALS)),)
ifneq ($(filter-out $(MUTATION_LANGS),$(LANG_TARGET))$(word 2,$(LANG_TARGET)),)
$(error LANG_TARGET='$(LANG_TARGET)' no es un lenguaje del proyecto: usá uno de $(MUTATION_LANGS))
endif
ifneq ($(LAYER),)
MUTATION_LAYERS := $(shell node scripts/mutation-layers.ts)
# Si la lista falla (un archivo sin capa), ya nombró la causa en stderr: no se la presenta como un LAYER inválido.
ifneq ($(.SHELLSTATUS),0)
$(error LAYER='$(LAYER)' no se validó: scripts/mutation-layers.ts salió con $(.SHELLSTATUS))
endif
ifneq ($(filter-out $(MUTATION_LAYERS),$(LAYER))$(word 2,$(LAYER)),)
$(error LAYER='$(LAYER)' no es una capa con mutación: usá una de $(MUTATION_LAYERS))
endif
ifneq ($(filter-out ts,$(LANG_TARGET)),)
$(error LAYER solo vale con LANG_TARGET=ts: go, java y rust no se parten por capa)
endif
endif
endif

verify:
	@bash scripts/dev/verify.sh

# Spec-kit (015 FR-040): corre `specify init` con la versión fijada, protege la constitución, CLAUDE.md y documentation/,
# y adapta las rutas a documentation/specs/. El resultado se versiona: para usar /speckit-* no hace falta el CLI.
speckit-init:
	@bash scripts/dev/speckit-init.sh

# Instalan con npm ci (lock exacto, sin scripts de instalación ni hooks; scripts/dev/npm-run.sh) y corren el proyecto de
# Vitest. Un proyecto sin archivos de prueba sale con 0 y una línea «AVISO: … no tiene pruebas todavía» que nombra la tarea
# que trae las primeras (scripts/vitest-project.ts); con archivos, cualquier falla cuenta.
test-unit:
	@bash scripts/dev/npm-run.sh test
test-integration:
	@bash scripts/dev/npm-run.sh test:integration
test-hardened:
	@bash scripts/dev/pending.sh $@ "015 T012 a T016 (perfil endurecido por motor)"
test-e2e:
	@bash scripts/dev/pending.sh $@ "015 T011 (tauri-driver en el perfil test-e2e; las pruebas web en Chromium ya corren con make test-e2e-web)"
# Levanta dev:web, espera a que responda, corre npm run test:e2e:web y siempre baja el servidor (scripts/dev/e2e-web.sh).
# Después, la prueba del oráculo: la misma prueba del renderer contra páginas con fallas sembradas tiene que fallar (unos
# 15 s; usa los node_modules que instaló e2e-web.sh).
test-e2e-web:
	@bash scripts/dev/e2e-web.sh
	@bash scripts/dev/test-e2e-web-oracle-adversarial.sh
# Mutación por lenguaje (001 T034, 015 T010): ts corre Stryker y el puntaje por capa, o de una sola con LAYER; go, java y
# rust fallan con la tarea que los habilita; otro valor falla con 2 (scripts/dev/test-mutation.sh, que también le da a
# nightly.yml su matriz).
test-mutation:
	@bash scripts/dev/test-mutation.sh "$(LANG_TARGET)" "$(LAYER)"
# npm ci y después cada modelo con tla-ts (scripts/dev/test-tla.sh): los fixtures tienen que dar 12 y 0, los modelos reales 0.
test-tla:
	@bash scripts/dev/npm-run.sh test:tla
dev:
	@bash scripts/dev/pending.sh $@ "012 T001 y T002 (src/backend/shell/ y los sidecars core y engine) y 015 T003/T028 (noVNC)"
# Servidor de Angular (015 T022); el IPC simulado todavía no existe y nace con 001 T020. Escucha en 0.0.0.0:4200 dentro
# del contenedor, porque el puerto publicado llega por la interfaz del contenedor y no por su loopback; afuera se publica solo en 127.0.0.1:4200 (servicio
# `dev` de docker/compose.yaml, con --service-ports). `npm run dev:web` fuera de Docker sigue en localhost.
dev-web:
	@bash scripts/dev/npm-run.sh dev:web -- --host 0.0.0.0
dev-gallery:
	@bash scripts/dev/npm-run.sh dev:gallery -- --host 0.0.0.0
bench:
	@bash scripts/dev/npm-run.sh test:bench
# Control de documentación de TypeScript (015 T008): npm ci y npm run check:docs, lo mismo que corre make verify.
docs:
	@bash scripts/dev/npm-run.sh check:docs
build-linux:
	@bash scripts/dev/pending.sh $@ "la feature 012 (shell Tauri en src/backend/shell/)"
build-windows:
	@bash scripts/dev/pending.sh $@ "015 T004 (cargo-xwin, experimental) y T028; el camino principal es el PC Windows del usuario"

# Estos necesitan el anfitrión (Docker o Hyper-V): dentro del contenedor no tienen sentido.
db-up aws-emulator-up test-aws test-legacy-sqlserver:
	@echo "make $@ corre en el anfitrión (necesita Docker): ejecutalo fuera del contenedor dev." >&2; exit 1

endif
