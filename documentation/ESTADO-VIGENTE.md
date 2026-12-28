# Estado vigente de DBMigrator (una página)

> Punto de entrada. Resume lo que **rige hoy** después de todas las features y aclaraciones. **Es un resumen no normativo**: si algo de acá difiere de `.specify/memory/supersede.md`, de la constitución, de un anexo, de un `spec.md`, `plan.md` o `tasks.md`, el que está mal es este resumen y se corrige (orden completo en «Precedencia»).

## Qué es

Aplicación de escritorio para migrar bases de datos entre motores con trazabilidad completa, verificación de integridad y protecciones para producción. Interfaz en español de Argentina (`es-AR`, con voseo). Plataformas: Windows 10 1809+/11 y Server 2016+ (x64 y ARM64) y Linux con WebKitGTK 4.1 (x64 y ARM64).

## Procesos

| Proceso | Lenguaje | Qué hace |
|---|---|---|
| Shell | Rust (Tauri 2, mínimo) | Ventana, capacidades, almacén de claves del SO, updater firmado, supervisa `core`; renderiza PDF como proceso hijo `--render-pdf` |
| UI | Angular 22 + TypeScript 6.0.x | Solo presentación; habla con `core` por comandos Tauri tipados |
| `core` | Node 24.21.0 (sidecar) | Raíz de composición, único escritor del TraceStore, bóveda, autorización de operaciones |
| `engine` | Node 24.21.0 (sidecar) + `worker_threads` | Planifica y ejecuta la migración; lanza y supervisa los drivers |
| `dbm-driver-go` | Go (binario estático) | SQL Server (todas las versiones, con SSPI/Kerberos/NTLM), SAP HANA, Firebird |
| `dbm-driver-jvm` | Java 25 LTS (`jlink`) | Db2/Informix, SAP ASE, Teradata, Oracle anterior a 12.1, Access, Excel |

`engine` ⇄ drivers: Protobuf enmarcado sobre `stdin`/`stdout`; `stdout` es solo del protocolo. El bombeo directo (`CopyChunk`) se usa por tabla solo si la misma instancia de sidecar atiende origen y destino y se cumplen las demás condiciones de NC-007.24.

## Correcciones del Analyze (2026-12-28, ADR-0030)

Las NC citadas están pendientes de ratificación por Gerardo.

- **Integridad**: en una tabla que el Run no creó, nunca se trunca ni se borra por rango (NC-007.20). `staging_swap` valida el *staging* antes del intercambio (NC-007.21). Pausa y reinicio no son recuperación (NC-007.22). El lote lleva `generation` (NC-007.23).
- **Validación**: cubos con tope (NC-008.9) y el tipo canónico lo fija el plan (NC-008.10).
- **Incremental y destino existente**: último delta del corte, deriva con clave por cadena, `delta_apply` destructiva y estados de la cadena (NC-017.12 a 15). La app no puede frenar escrituras ajenas: la persona confirma que detuvo el otro sistema (NC-019.15).
- **Plataforma**: una sola derivación de la contraseña maestra, scrypt + AES-256-GCM en `core` (NC-003.6). El filtro SQL libre rechaza las subconsultas (NC-006.9). `targetMode` es `derived` o `existing`.
- **CLI**: no hay `run pause`; `run status` y `schedule list` solo leen; un Run vivo se controla con señales (NC-016.18, 16.19).
- **Calidad**: *mutation score* de 70 % en Go, Java y Rust (80 % en `lib`; NC-015.8). La documentación llega en la misma fusión que el código (NC-015.9).
- **Informix** va con Informix JDBC y plugin propio, sin DRDA.

## Motores

| Motor | Driver | Etapa (`documentation/ROADMAP.md`) |
|---|---|---|
| PostgreSQL, MySQL/MariaDB, SQLite, Oracle 12.1+ | TS (`pg`, `mysql2`, `better-sqlite3`, `oracledb` Thin) | 3 |
| SQL Server 2008 a 2025 | Go (`go-mssqldb`) | 4 |
| Variantes en la nube de los anteriores | Igual que su motor | 7 |
| Db2/Informix, SAP ASE, Oracle anterior a 12.1 | Java (JCC, jConnect, `ojdbc8`) | 8 |
| Firebird, SAP HANA / Teradata | Go / Java | 9 |
| Access, Excel / dBase-FoxPro / MongoDB | Java / según gates de 011 / según gates de 011 | 10 |

## Etapa 12 (features 016, 017, 018 y 019, añadidas 2026-12-19)

Automatización, comparación, mapeo a un destino existente e incremental, antes de la campaña final (Etapa 11). **016**: CLI headless `dbmigrator-cli` (binario Rust sin WebView, códigos de salida fijos, vault sin secretos en argumentos ni entorno, aprobación desatendida firmada para producción), programación de corridas y plantillas de plan. **017**: migración incremental **solo lectura** (carga inicial, deltas por `watermark` o por `log` ya preparado por el DBA, corte con validación completa; sin replicación continua ni modo log de PostgreSQL). **018**: comparador de esquemas y datos sin migrar (valores ocultos por defecto) y estimador de tiempo y volumen como rango p50/p90. **019**: modo opt-in «Mapear a un destino existente» (apagado por defecto) en el paso de mapeo: la persona elige tablas y columnas del origen y del destino real, 1:1, con sugerencia por nombre que debe confirmar; solo se aceptan tipos iguales o que contienen al origen sin pérdida (regla de tipos NC-019.3 ratificada por Gerardo el 2026-12-19); estrategias solo `append`, `upsert` y `truncate_and_load`, sin DDL de estructura sobre las tablas emparejadas; sin transformaciones. Orden interno 018 → 019 → 016 → 017; las integraciones con la CLI y las plantillas (`compare`, `estimate`, pares de 019) son tareas de 016. Detalle en `documentation/ROADMAP.md`.

## Seguridad

Los secretos viven solo en `core`; el shell Rust toca únicamente la clave maestra del vault (la lee del almacén del SO, se la pasa a `core` una vez por proceso `core` y la pone en cero; tras un reinicio de `core` la vuelve a leer o a pedir) y, como bytes opacos de paso, lo que el usuario tipea (NC-012.9, ADR-0010). Credenciales en el almacén del SO con contraseña maestra de respaldo; HMAC-SHA256 con clave por Run en la traza; manifiesto de integridad con *hashes*; updater con firma; bloqueo del destino y huella de esquema; *staging-swap* con backup `_dbm_bak_*` y backup nativo opcional. OWASP ASVS 5.0 nivel 2, Top 10:2025, CWE Top 25 y CIS (`documentation/SECURITY.md`, pendiente: se crea en 015 T017; esqueleto en 001 T009). Las claves de firma, la clave del updater y la aprobación de releases son de **una persona, nunca de un agente** (NC-011.6).

**Privacidad del usuario**: nunca se envía el email ni otro dato personal del usuario en el `User-Agent`, en ninguna cabecera, URL o cuerpo de una petición a un servicio externo. Rige para los agentes y para la app (updater y cualquier cliente HTTP); se usa un nombre genérico de cliente, `DBMigrator/<versión>` (015 FR-035).

## Reglas de calidad

Código en inglés; comentarios y documentación en `es-AR`. SOLID, Clean Code y la arquitectura más simple que cumpla (constitución **1.12.1**). **Patrones de diseño** (Art. XVIII, constitución 1.10.0): en el backend, **módulos genéricos y agnósticos** en la `lib` de cada lenguaje (Art. II, ADR-0023); en la UI, **Atomic Design** (`shared-ui/` agnóstico por niveles, páginas que conectan stores, `OnPush`, prueba aislada por componente); Repository para los datos propios y Adapter para toda tecnología externa cuando son pertinentes; creacionales, estructurales y de comportamiento, más Repository o CQRS; Strategy por composición cuando un algoritmo o política tiene variantes intercambiables; el agente elige el más acorde a cada problema, o ninguno, y lo nombra con su porqué; prohibido el Singleton global (guía en `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md`). Todo corre en Docker; `make verify` es el comando paraguas (`documentation/docker-excepciones.md`, se crea en 015 T005, lista lo que no corre en Docker). Flujo por tarea (constitución 1.8.0): **ciclo de autocorrección** (`/autocorregir`, máximo 5 intentos por falla), **«Rigor, no parches»** (una solución mediocre se descarta y se rehace desde la especificación, una vez por tarea), `test-breaker` intenta romper cada cambio, `doc-writer` documenta las funciones **antes** del `make verify` completo (lo exige `check:docs`; el experto verifica su árbol con `SKIP_DOCS=1`, que todavía no existe: 015 T008), `code-reviewer` aprueba, y la documentación la escriben solo Haiku o Sonnet. La casilla de `tasks.md` es la fuente de verdad de si una tarea está hecha; `PROGRESS.md` guarda la evidencia. El agente principal **delega** las tareas aisladas en subagentes (`verify-runner`, `test-breaker`, `code-reviewer`, `doc-writer`) y recibe conclusiones, no logs. **Memoria viva**: las fallas corregidas dejan una lección en `CLAUDE.md` y una fila en `documentation/handoff.md`. Documentación en cada función (TS, Go, Java, Rust). **Verificación formal** (015 FR-043, ADR-0026, propuesto): solo para diseños con concurrencia, fallas parciales o reanudación (ledger de lotes, parada de emergencia, ciclo de vida de procesos, bloqueo y señales, marca de agua), con modelos `tla-ts` 0.0.22 en `src/backend/tla-tsTest/` y `make test-tla` dentro de `make verify`; los agentes corrigen el diseño, el código o el modelo según el código de salida, sin debilitar propiedades.

**Eficiencia algorítmica** (Art. XIII, constitución 1.12.0, 015 FR-045, ADR-0029): en todos los lenguajes y SQL, la menor complejidad temporal y espacial que cumpla la spec, después de lo correcto y seguro. Cada función que depende del volumen o del esquema declara su complejidad; O(n²) o peor necesita justificación aceptada. Se comprueba con pruebas de escala, prueba de heap en Node, lint y revisión (015 T036).

**Metodología** (Art. XIX, constitución 1.8.0, ADR-0018): funcionalidad nueva, cambio de comportamiento o de contrato → **SDD** (spec, plan, tareas, implementación). Defecto contra la spec vigente, en un solo módulo y sin tocar contratos → **ODD**: prueba que reproduce el fallo, fix mínimo, mismas puertas de calidad y registro breve en `documentation/PROGRESS.md`. Si cruza el corte o la spec está mal, pasa a SDD. Ante la duda, SDD.

**Equipo de agentes** (Art. XX, constitución 1.11.0, 015 FR-044, ADR-0028): las tareas de implementación se arrancan con `claude --agent orchestrator`. El orquestador (Fable 5.1) reparte, hace probar, devuelve los hallazgos y junta; no escribe código de producto. Ocho expertos `expert-*` (Opus 5.5) escriben el código, cada uno en su árbol y con archivos exclusivos. `test-breaker` usa Opus 5.5 y `code-reviewer` Fable 5.1. La documentación la siguen escribiendo Haiku o Sonnet. El ciclo todavía no se probó de punta a punta (015 T035).

## Flujo de ramas

Los agentes empujan siempre a la rama `gerardo`. Gerardo fusiona `gerardo` → `develop`; `master` es la rama estable y predeterminada, y los tags de release `v*.*.*` los crea una persona desde `master`. CI corre en los PR y en cada push a `gerardo`, `develop` y `master`. El *rollback* se dispara desde un ref de tag. Las sesiones nuevas de los agentes parten de la rama predeterminada, que puede tener reglas viejas: Gerardo fusiona `gerardo` → `develop` → `master` seguido (o cambia la rama predeterminada) para que arranquen con las reglas vigentes. Mientras tanto, cada sesión hace `git fetch origin gerardo` y trabaja desde `origin/gerardo`.

## CI/CD

GitHub Actions (`.github/workflows/`): CI en cada PR, análisis de seguridad semanal, nightly con motores fuera de Docker, release por tag con firma, SBOM y procedencia SLSA, y publicación en AWS S3 + CloudFront por OIDC con aprobación humana. Las pruebas que tocan AWS corren contra **AWS Emulator**, nunca contra una cuenta real (015 FR-026). Detalle en `documentation/ci-cd.md`.

**Desarrollo sin costo** (decisión del usuario, 2026-12-13): los builds salen sin firmar hasta el primer release público (el certificado Authenticode se compra entonces); los runners propios son PC del usuario, solo para `nightly.yml`; las cuentas de nube usan créditos gratuitos; el presupuesto de minutos de Actions (~2.000 por mes) está en `documentation/ci-cd.md`. Todo (la app y las pruebas) corre en el PC del usuario; GitHub se usa solo para versionar (rama `gerardo`) y Actions es un espejo que no hace falta para validar (015 FR-036).

## Orden de lectura

1. Este archivo.
2. `.specify/memory/constitution.md` (reglas no negociables).
3. `documentation/ROADMAP.md` (qué se construye y en qué orden).
4. `.specify/memory/supersede.md` (qué texto viejo quedó reemplazado).
5. `CLAUDE.md` (reglas para agentes) y `documentation/DECISIONS.md` (ADRs).
6. El `spec.md`, `plan.md` y `tasks.md` de la feature en la que vas a trabajar.

## Precedencia

Orden lineal, de mayor a menor (constitución 1.12.1, ADR-0019):

1. `.specify/memory/supersede.md`, en lo que marca como reemplazado o ajustado.
2. La constitución con todas sus enmiendas (Arts. I–XX). Una enmienda siempre prevalece sobre un texto más viejo de un anexo.
3. Los anexos A–E.
4. El `spec.md` de la feature.
5. El `plan.md`.
6. El `tasks.md`.

Este archivo no está en la lista: es un resumen no normativo. Si difiere de algo de arriba, se corrige este archivo.
