# DBMigrator: punto de entrada único (015 T002, FR-015). Todo corre dentro del contenedor `dev` (Art. XV):
#   - Fuera del contenedor, cada target se reenvía a `docker compose -f docker/compose.yaml run --rm dev make <target>`.
#   - Dentro (DBM_IN_CONTAINER=1) corre directo.
# Excepciones que corren en el anfitrión porque necesitan los servicios de Docker: db-up, aws-emulator-up y test-aws.
# Los targets cuyo código todavía no existe fallan con un mensaje que dice qué tarea los habilita: no simulan éxito.
# `make help` (objetivo por defecto) lista los targets.

COMPOSE := docker compose -f docker/compose.yaml
# Variables que se reenvían al contenedor si el usuario las define (ej.: make test-hardened ENGINE=postgresql).
FORWARD_VARS := $(if $(ENGINE),ENGINE=$(ENGINE))
# Enlaza el contenedor con el usuario del anfitrión para que los archivos generados no queden de root.
HOST_USER := DBM_UID=$$(id -u) DBM_GID=$$(id -g)
RUN_DEV = $(HOST_USER) $(COMPOSE) run --rm dev make $@ $(FORWARD_VARS)
DB_SERVICES := postgres mysql mariadb sqlserver

.DEFAULT_GOAL := help
.PHONY: help verify test-unit test-integration test-hardened test-e2e test-mutation test-aws aws-emulator-up dev-web bench db-up docs build-linux

help: ## Lista los targets
	@printf 'Targets de DBMigrator (todo corre en Docker; ver docker/compose.yaml):\n\n'
	@printf '  %-18s %s\n' \
	  verify 'Controles de la etapa: actionlint, terraform, shellcheck, lecciones y lo que exista del producto' \
	  test-unit 'Pruebas unitarias (pendiente: 001 T006/T008)' \
	  test-integration 'Pruebas de integración contra los motores (pendiente)' \
	  test-hardened 'Pruebas contra servidores endurecidos, ENGINE=<motor> (pendiente: 015 T012-T016)' \
	  test-e2e 'E2E de Linux con xvfb y tauri-driver (pendiente: 015 T011/T022)' \
	  test-mutation 'Pruebas de mutación (pendiente: 015 T010)' \
	  test-aws 'Prueba de humo contra AWS Emulator, nunca AWS real (015 T021)' \
	  aws-emulator-up 'Levanta AWS Emulator en 127.0.0.1:9297 (015 T021)' \
	  dev-web 'Angular con IPC simulado en 127.0.0.1:4200 (pendiente: 015 T022)' \
	  bench 'Benchmarks (pendiente)' \
	  db-up 'Levanta PostgreSQL, MySQL, MariaDB y SQL Server 2022 de prueba' \
	  docs 'Genera la documentación (pendiente: 015 T020)' \
	  build-linux 'Compila los binarios Linux sobre Ubuntu 22.04 (pendiente: feature 012)' \
	  help 'Esta lista'

ifneq ($(DBM_IN_CONTAINER),1)
# ---- Fuera del contenedor: se reenvían al servicio `dev` ----

# test-integration y test-hardened van a necesitar `make db-up` antes (los motores viven en el anfitrión de Docker); se agrega
# cuando existan las pruebas, para no bajar imágenes de varios GB para un target que hoy falla.
verify test-unit test-integration test-hardened test-e2e test-mutation bench docs build-linux:
	@$(RUN_DEV)

# El servidor de Angular publica su puerto (solo 127.0.0.1:4200) con --service-ports.
dev-web:
	@$(HOST_USER) $(COMPOSE) run --rm --service-ports dev make $@

# Motores de prueba (PostgreSQL, MySQL, MariaDB, SQL Server 2022) en el perfil test-integration; puertos solo en 127.0.0.1.
db-up:
	$(COMPOSE) --profile test-integration up -d --wait $(DB_SERVICES)

# Necesitan el servicio `aws-emulator`, que vive en el anfitrión; fuerzan AWS_ENDPOINT_URL al emulador (scripts/ci/aws-guard.sh).
aws-emulator-up:
	@bash scripts/dev/aws-emulator.sh up

test-aws:
	@bash scripts/dev/aws-emulator.sh test

else
# ---- Dentro del contenedor: corren directo ----

verify:
	@bash scripts/dev/verify.sh

test-unit:
	@bash scripts/dev/pending.sh $@ "001 T006 y T008 (Vitest y package.json) y las pruebas de cada feature"
test-integration:
	@bash scripts/dev/pending.sh $@ "001 T008 y las pruebas de integración de cada feature (los motores salen de make db-up)"
test-hardened:
	@bash scripts/dev/pending.sh $@ "015 T012 a T016 (perfil endurecido por motor)"
test-e2e:
	@bash scripts/dev/pending.sh $@ "015 T011 y T022 (tauri-driver y Playwright en el perfil test-e2e)"
test-mutation:
	@bash scripts/dev/pending.sh $@ "015 T010 (mutación por lenguaje)"
dev-web:
	@bash scripts/dev/pending.sh $@ "015 T022 (Angular con IPC simulado) sobre el renderer de la feature 010"
bench:
	@bash scripts/dev/pending.sh $@ "001 T006 (proyecto bench de Vitest) y los benchmarks de cada feature"
docs:
	@bash scripts/dev/pending.sh $@ "015 T020 (esqueleto de documentación) y T008 (check:docs)"
build-linux:
	@bash scripts/dev/pending.sh $@ "la feature 012 (shell Tauri en src-tauri/)"

# Estos tres necesitan Docker del anfitrión: dentro del contenedor no tienen sentido.
db-up aws-emulator-up test-aws:
	@echo "make $@ corre en el anfitrión (necesita Docker): ejecutalo fuera del contenedor dev." >&2; exit 1

endif
