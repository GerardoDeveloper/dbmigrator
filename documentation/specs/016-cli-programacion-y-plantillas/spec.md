# Especificación de Feature: CLI headless, programación de corridas y plantillas de plan

**Rama de feature**: `016-cli-programacion-y-plantillas`
**Creada**: 2026-12-19
**Estado**: Borrador — **añadida por pedido de Gerardo (2026-12-19: «Aplica también todas las mejoras a los spec»); se entrega en la Etapa 12 del `documentation/ROADMAP.md`** (amplía §1.4 del spec original, que dejaba la ejecución headless fuera de v1; ver `.specify/memory/supersede.md`)
**Entrada**: Gerardo pidió tres mejoras: correr migraciones desde scripts o CI con el mismo plan guardado (CLI headless), dejar corridas armadas dentro de una ventana de mantenimiento (programación) y exportar e importar planes reutilizables entre equipos (plantillas).

> Orden interno de la Etapa 12: 018 (comparador) → 019 (mapeo a destino existente) → **016** → 017. Las plantillas y la CLI guardan y validan los pares de 019 (019 T028 y T029). Esta feature no depende de 017, pero 017 la usa: un delta se puede programar con recurrencia y correr desde la CLI.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — CLI headless (P1)
Como operador quiero correr desde un script o un CI el mismo plan que ya revisé en la app, en un servidor Linux sin entorno gráfico, para automatizar migraciones sin perder las garantías de la app.

**Prueba independiente**: instalar solo `dbmigrator-cli` en un contenedor Linux sin WebKitGTK ni sesión gráfica, validar un plan, correrlo contra bases de prueba y comprobar el código de salida, la traza y que ningún secreto aparece en `argv`, entorno, logs ni `ps`.

**Escenarios**:
1. **Dado** un plan guardado, **cuando** corro `dbmigrator-cli plan validate plan.dbmplan.json`, **entonces** imprime el resultado, no escribe nada en ninguna base y sale con código 0 (válido) o 40 (entrada inválida).
2. **Dado** un destino de desarrollo y una estrategia no destructiva, **cuando** corro `run start --plan plan.dbmplan.json --confirm <nombre-exacto-del-destino>`, **entonces** la migración corre, el progreso va a `stderr`, el resultado a `stdout` y el código de salida es 0 si completó.
3. **Dado** un servidor sin *secret service*, **cuando** corro un comando que necesita el vault, **entonces** la CLI pide la contraseña maestra en la terminal sin eco; en una tubería la lee de `--password-fd <n>`; **nunca** acepta `--password` ni una variable de entorno con secretos.
4. **Dado** que la app está abierta con el mismo perfil de usuario, **cuando** corro la CLI, **entonces** sale con código 80 y dice quién tiene el bloqueo.
5. **Dado** un Run en curso desde la CLI, **cuando** presiono Ctrl+C una vez, **entonces** pide una pausa con checkpoint; **cuando** lo presiono otra vez, **entonces** pide cancelar con la semántica de 007/009; nunca se mata el proceso a mitad de un COMMIT sin clasificar.
6. **Dado** `--json`, **cuando** termina un comando, **entonces** `stdout` es un único JSON con `cliOutputSchemaVersion`.

### Historia 2 — Aprobación desatendida para producción (P1)
Como responsable de un destino `production` quiero aprobar una vez, con mis ojos y mis manos, una corrida que después va a correr sola desde la CLI o programada, para que ningún script pueda saltearse la confirmación tipada.

**Prueba independiente**: crear una aprobación tras Revisión, checklist y confirmación tipada; correr con ella (pasa); reusarla (código 70); correrla vencida, con otro plan o con otro destino (código 70); alterar un byte del archivo (código 70).

**Escenarios**:
1. **Dado** un plan que apunta a un destino `production`, **cuando** corro `run start` sin aprobación, **entonces** sale con código 70 y no abre ninguna conexión al destino.
2. **Dado** un plan confirmado que pasó Revisión y la checklist de producción, **cuando** una persona corre `approval create --plan plan.dbmplan.json` e ingresa el nombre exacto de la base destino, **entonces** se escribe un `*.dbmapproval.json` firmado, con validez de 72 h por defecto.
3. **Dado** una aprobación válida, **cuando** corro `run start --plan plan.dbmplan.json --approval x.dbmapproval.json`, **entonces** arranca y la aprobación queda consumida para siempre.
4. **Dado** una aprobación ya consumida, vencida o de otro plan, **cuando** la uso, **entonces** el código es 70 con el motivo exacto.
5. **Dado** cualquier intento de `--yes` o `--force`, **cuando** lo paso, **entonces** la CLI lo rechaza como argumento desconocido (código 40): no existe forma de saltear la aprobación.

### Historia 3 — Programación de corridas (P2)
Como operador quiero dejar armada una corrida para la ventana de mantenimiento del sábado a la madrugada, para no tener que estar presente.

**Prueba independiente**: con un reloj simulado, programar corridas y avanzar el tiempo: arranca dentro de la tolerancia, queda `missed` fuera de ella y no arranca si el plan o el esquema cambiaron.

**Escenarios**:
1. **Dado** un plan confirmado con `respectMaintenanceWindows = true`, **cuando** programo una hora fuera de toda ventana, **entonces** la app no me deja guardar y muestra las ventanas válidas.
2. **Dado** un Run programado y la app abierta o en la bandeja, **cuando** llega la hora, **entonces** pasa de `scheduled` a `preflight` y corre el preflight completo.
3. **Dado** que la app estaba cerrada a la hora acordada, **cuando** la abro 10 min después (tolerancia de 15), **entonces** arranca; **cuando** la abro 40 min después, **entonces** queda `missed`, se avisa y no se ejecuta.
4. **Dado** un destino `production`, **cuando** programo, **entonces** exige una aprobación desatendida cuya validez cubre la hora programada.
5. **Dado** que entre la programación y la hora cambió el `previewHash`, la huella de esquema o venció la aprobación, **cuando** llega la hora, **entonces** no arranca, el estado es `SCHEDULE_INVALIDATED` y se avisa.
6. **Dado** un equipo sin sesión abierta, **cuando** elijo «Programar en el sistema operativo», **entonces** la app genera el comando de la CLI y el archivo del planificador (XML de Programador de tareas en Windows; unidad y *timer* de `systemd --user` en Linux), explica cómo instalarlo y **no registra nada por su cuenta**.

### Historia 4 — Plantillas de plan (P2)
Como líder de un equipo quiero exportar un plan como plantilla sin conexiones atadas y que otro equipo la importe y la aplique a sus propias bases.

**Prueba independiente**: exportar una plantilla, importarla en otra instalación, instanciarla con otros perfiles y comprobar que el plan resultante pasa por Revisión y confirmación; importar archivos maliciosos y comprobar que se rechazan.

**Escenarios**:
1. **Dado** un plan, **cuando** lo exporto como plantilla, **entonces** el `.dbmtemplate.json` no lleva perfiles, hosts ni secretos, y la UI muestra su SHA-256.
2. **Dado** una plantilla con una ranura de origen «PostgreSQL 12–16», **cuando** la instancio con un perfil MySQL, **entonces** la app lo rechaza.
3. **Dado** un parámetro `${fechaDesde}` de tipo `date`, **cuando** lo ligo, **entonces** el filtro lo recibe como valor parametrizado, nunca pegado en el SQL.
4. **Dado** una plantilla con SQL libre del modo avanzado, **cuando** la instancio, **entonces** se marca y exige que revise ese SQL de forma explícita.
5. **Dado** un archivo con un campo `password`, **cuando** lo importo, **entonces** se rechaza completo.
6. **Dado** una plantilla con un `templateSchemaVersion` viejo, **cuando** la importo, **entonces** se migra a la versión vigente y se muestra qué cambió.

### Casos límite
- `run start` interrumpido por Ctrl+C justo durante un COMMIT: el lote se clasifica (`commit_uncertain` o confirmado por el ledger, NC-007.12) y el código es 30 si queda incierto; no 130.
- Reloj del equipo cambiado, huso horario o cambio de horario de verano entre la programación y la hora: la hora se guarda como instante UTC más la zona IANA; una hora local inexistente o repetida se rechaza al guardar con un mensaje claro.
- Dos Runs programados a la misma hora sobre el mismo destino: el segundo falla con `TARGET_LOCKED` (007 FR-014) y no espera.
- Vault bloqueado a la hora programada: no hay credenciales; espera dentro de la tolerancia y, pasada, queda `missed`.
- Archivo de aprobación o plantilla enorme, con JSON profundamente anidado o con claves repetidas: se rechaza por tamaño, profundidad o duplicados antes de interpretarlo.
- El equipo se apaga a mitad de un Run programado: al reabrir, el Run queda en el estado que dicta 007 (recuperación); nunca se relanza solo.
- La CLI recibe una pérdida de la tubería hacia `core`: sale con código 20 si el Run no empezó a escribir, o 30 si había un lote incierto.
- Aprobación firmada con una clave del vault que se rotó: no valida (código 70) y pide crear otra.

## Requisitos *(obligatorio)*

### Requisitos funcionales

**CLI headless**
- **FR-001**: La CLI DEBE ser un binario propio, `dbmigrator-cli`, escrito en Rust en el mismo *workspace* que el shell (`src/backend/shell/`), **sin WebView ni WebKitGTK**, para correr en servidores Linux sin entorno gráfico (NC-016.1). No tiene lógica de negocio: parsea argumentos, los pasa a `core` por la misma tubería enmarcada de 012 y muestra la respuesta.
- **FR-002**: La CLI DEBE reutilizar los *crates* del shell para (a) el almacén de claves del SO, (b) lanzar y supervisar `core` y (c) verificar el manifiesto de integridad (012 FR-014) **antes** de lanzar `core`; si falla, no arranca.
- **FR-003**: La CLI DEBE distribuirse en los instaladores de Windows y Linux y en un `.tar.gz` para servidores Linux. No hay otras plataformas.
- **FR-004**: Comandos (nombres en inglés): `plan validate <archivo>`, `plan preview <archivo>` (muestra el `previewHash`), `run start --plan <archivo> [--approval <archivo>] [--confirm <nombre-destino>]`, `run status|pause|resume|cancel <runId>`, `report export <runId> --format pdf|html|json --out <ruta>`, `approval create --plan <archivo>` (interactivo), `template export|import|instantiate`, `schedule list|cancel`, y `compare` y `estimate` (definidos por 018).
- **FR-005**: Cada comando DEBE ofrecer salida de texto para personas y `--json` para scripts con un esquema versionado (`cliOutputSchemaVersion`). El progreso va a `stderr`; `stdout` lleva solo el resultado. Un cambio incompatible del esquema sube la versión.
- **FR-006**: Los **códigos de salida son fijos** y forman parte del contrato público (NC-016.2):

  | Código | Significado |
  |---|---|
  | 0 | `completed` |
  | 10 | `completed_with_warnings` |
  | 20 | `failed` |
  | 30 | `commit_uncertain`, `recovery_required` o `manual_intervention_required`: requiere una persona, nunca se reintenta |
  | 40 | entrada inválida (plan, plantilla o argumentos) |
  | 50 | vault o credenciales |
  | 60 | preflight rechazado (incluye `TARGET_LOCKED`, `SOURCE_SCHEMA_CHANGED` y ventana cerrada) |
  | 70 | aprobación ausente, vencida, consumida o que no coincide |
  | 80 | otra instancia en uso |
  | 130 | cancelado por señal |

  Un código no listado es un defecto. Si hay dos causas, gana el código del estado más grave para la integridad (30 sobre 20; 20 sobre 10).
- **FR-007**: **Señales**: SIGINT y SIGTERM (Ctrl+C) piden una pausa con checkpoint, igual que el botón Pausar; una segunda señal pide cancelar con la semántica de 007 y 009. La CLI nunca mata el proceso a mitad de un COMMIT sin clasificar. En Windows, Ctrl+C y Ctrl+Break siguen la misma regla.
- **FR-008**: **Vault sin secretos en argumentos ni entorno** (Art. V). La CLI DEBE desbloquear el vault con el almacén de claves del SO, como la app; si no hay (servidor sin *secret service*), con la contraseña maestra leída de la terminal **sin eco** o de un descriptor de archivo (`--password-fd <n>`, para tuberías). DEBE rechazar `--password` y cualquier variable de entorno que contenga secretos (código 40, sin eco del valor). El shell trata esa contraseña como bytes opacos de paso: no la guarda ni la registra (NC-012.9).
- **FR-009**: Las conexiones se referencian **por nombre de perfil del vault**. El plan no lleva secretos (006). Un perfil inexistente es código 50.
- **FR-010**: **Una sola instancia**: `core` es el único escritor de `trace.db`; un bloqueo exclusivo sobre el directorio de datos impide que la app y la CLI (o dos CLI) corran a la vez sobre el mismo perfil de usuario del SO. Si el bloqueo está tomado, la CLI sale con código 80 y un mensaje con quién lo tiene (proceso y desde cuándo), sin volcar datos personales (NC-016.8).
- **FR-011**: Cada corrida de la CLI DEBE dejar la misma traza que la de la app (002), con `initiator = cli` y el usuario del SO, y registrar la intención antes de cada efecto (Art. VI). Los reportes salen del TraceStore.
- **FR-012**: Para un destino que **no** es `production` y una estrategia **no** destructiva, `--confirm <nombre-exacto-del-destino>` alcanza. Para un destino `production` o una estrategia destructiva, la CLI DEBE exigir una aprobación desatendida (FR-013). No existe `--yes`, `--force` ni equivalente.
- **FR-013**: **Aprobación de ejecución desatendida** (`*.dbmapproval.json`): la crea una persona desde la UI o con `approval create` interactivo, **después** de pasar Revisión, la checklist de producción (009 FR-010) y la confirmación tipada (NC-003.1). Queda atada a (a) el `previewHash` y el `confirmationId` del plan (NC-006.4), (b) el perfil destino, (c) una ventana de validez (72 h por defecto, máximo 30 días) y (d) un **uso único**. La firma `core` con HMAC-SHA256 y una clave del vault (NC-016.3). `approval create` nunca corre sin terminal interactiva.
- **FR-014**: Al validar una aprobación, `core` DEBE comprobar firma (en tiempo constante), validez, perfil destino, `previewHash` recalculado y que no esté consumida, en ese orden y sin abrir conexiones. El **consumo es atómico** y se registra en la App DB junto con el `runId` antes de la primera conexión de escritura; una aprobación consumida no se reusa aunque el Run falle (hace falta otra). Reanudar con `run resume` el mismo Run que la consumió no necesita una nueva, pero repite preflight y bloqueo (NC-016.3).
- **FR-015**: La creación, el consumo y el rechazo de aprobaciones se auditan en `security_event` con cadena HMAC (003 FR-010). El archivo de aprobación no contiene secretos.

**Programación de corridas**
- **FR-016**: Un **Run programado** es un plan confirmado más una hora de inicio con zona IANA y una recurrencia opcional. Se guarda en la App DB con el instante UTC resuelto y la zona.
- **FR-017**: 007 gana tres estados y tres transiciones: `confirmed → scheduled → preflight`, `scheduled → cancelled` y `scheduled → missed`. Un Run `scheduled` no tiene ningún efecto en origen ni destino.
- **FR-018**: Recurrencia: `once`, `daily` y `weekly` con días. No se soporta RRULE completo ni expresiones cron (NC-016.6).
- **FR-019**: **Ejecutor en la app**: corre si la app está abierta o minimizada a la bandeja (misma regla que las ventanas de 009). Si el vault está bloqueado a la hora, espera dentro de la tolerancia (FR-020).
- **FR-020**: Si a la hora acordada la app estaba cerrada, el equipo apagado o el vault bloqueado, el Run **no arranca tarde**: con una **tolerancia** (15 min por defecto, máximo 60) todavía arranca; pasada la tolerancia queda `missed` y se avisa. Nunca se ejecuta fuera de lo acordado (NC-016.5).
- **FR-021**: **Ejecutor del SO**: para equipos sin sesión abierta, la app **genera** el comando de la CLI y el archivo listo para el planificador (XML de Programador de tareas de Windows; unidad y *timer* de `systemd --user` en Linux) y explica cómo instalarlo. **No los registra por su cuenta**: no toca el SO sin la persona (NC-016.4). Esos archivos no contienen secretos ni rutas de aprobación editables por terceros sin aviso.
- **FR-022**: Con `respectMaintenanceWindows` (NC-006.3), la hora de inicio DEBE caer dentro de una ventana (009 FR-008); si no, la programación no se puede guardar. Una recurrencia se valida ocurrencia por ocurrencia al guardar y al arrancar.
- **FR-023**: Un destino `production` exige la aprobación desatendida de FR-013 con validez que cubra la hora programada. Como la aprobación es de uso único, en producción solo se permite `once` (NC-016.6).
- **FR-024**: Al arrancar, DEBE repetirse el preflight completo. Si cambió el `previewHash`, la huella de esquema (007 FR-015) o la aprobación venció o fue consumida, el Run **no arranca**: estado `SCHEDULE_INVALIDATED`, con aviso a la persona.
- **FR-025**: Mientras corre un Run programado, el shell DEBE pedirle al SO que no suspenda el equipo y soltar ese pedido al terminar o fallar.
- **FR-026**: `schedule list|cancel` de la CLI opera sobre las mismas programaciones. Crear y cancelar una programación se audita (003 FR-010).
- **FR-027**: Un Run programado sale con el mismo código y la misma traza que uno de la CLI, con `initiator = scheduler`.

**Plantillas de plan**
- **FR-028**: Una **plantilla** extiende 006 FR-006: es un plan sin conexiones atadas. Contiene **ranuras** de origen y destino (motor y rango de versiones admitidas), objetos por patrones de inclusión y exclusión, *overrides* de mapeo, opciones, transformaciones y filtros con parámetros.
- **FR-029**: Los **parámetros** son tipados (`${nombre}` con tipo). Se ligan siempre como valores parametrizados; **nunca se interpolan en SQL** (Art. V). Un tipo desconocido o un valor que no valida es código 40.
- **FR-030**: El archivo `.dbmtemplate.json` lleva `templateSchemaVersion`, autor, descripción y un SHA-256 del contenido canónico que la UI muestra. El SHA-256 permite comparar copias; no prueba quién la escribió.
- **FR-031**: La App DB guarda una **biblioteca de plantillas** (alta, baja, listado, búsqueda por motor).
- **FR-032**: **Instanciar** = elegir perfiles para las ranuras y ligar parámetros. El resultado es un plan normal que **siempre pasa** por validación, Revisión y confirmación (NC-006.4). Una plantilla nunca saltea ninguna.
- **FR-033**: **Importar es una entrada no confiable**: Zod, límite de tamaño, límite de profundidad, claves duplicadas rechazadas y filtros solo del AST restringido (NC-006.1). Cualquier campo de credenciales hace que se rechace el archivo completo (NC-016.7).
- **FR-034**: Una plantilla con SQL libre del modo avanzado se **marca** y exige revisión explícita de ese SQL al instanciar; sin esa revisión no se puede confirmar.
- **FR-035**: Las versiones viejas de `templateSchemaVersion` se migran a la vigente con funciones puras y pruebas por cada salto; una versión **más nueva** que la de la app se rechaza con un mensaje que dice qué versión hace falta.
- **FR-036**: `template export|import|instantiate` de la CLI usa los mismos casos de uso que la UI; `instantiate` produce un plan que todavía debe pasar por `plan validate` y la confirmación (FR-012).

**Transversales**
- **FR-037**: Las decisiones viven en `core` (`application`/`domain`); el shell Rust solo hace SO, almacén de claves y supervisión; la UI solo muestra (matriz de 011). Prohibido `if/switch` por motor (Art. XVIII).
- **FR-038**: Toda función, método y closure con nombre de lo nuevo lleva su documentación según `documentation/specs/011-drivers-nativos-go-rust/documentation-standard.md`, con el porqué.
- **FR-039**: Todo es gratis y local (015 FR-036): ninguna función de esta feature llama a un servicio externo. Si alguna petición saliera, usaría `DBMigrator/<versión>` y ningún dato personal (015 FR-035).
- **FR-040**: La UI nueva (programar, aprobar, biblioteca de plantillas) usa tokens e i18n, tiene estados vacío, carga y error, cumple WCAG 2.2 AA y ninguna acción destructiva se confirma con un clic ni con Enter (NC-003.1).

### Entidades clave
- **CliInvocation**: comando, argumentos validados, `cliOutputSchemaVersion`, código de salida; no guarda secretos.
- **UnattendedApproval**: `approvalId`, `planId`, `previewHash`, `confirmationId`, perfil destino, `notBefore`, `notAfter`, `consumedAt`, `consumedByRunId`, firma HMAC-SHA256, `keyId` (qué clave del vault firmó, no la clave).
- **ScheduledRun**: `scheduleId`, `planId`, `confirmationId`, `startAtUtc`, `timeZone` (IANA), `recurrence` (`once` | `daily` | `weekly` + días), `toleranceMinutes`, `approvalId?`, estado (`scheduled`, `missed`, `cancelled`, `SCHEDULE_INVALIDATED`).
- **PlanTemplate**: `templateSchemaVersion`, `sha256`, autor, descripción, `slots` (origen y destino), patrones de inclusión y exclusión, *overrides*, opciones, transformaciones, filtros, `parameters`.
- **TemplateParameter**: nombre, tipo, valor por defecto opcional, restricciones.
- **OsSchedulerArtifact**: comando de la CLI y archivo del planificador generados; no se registran.

## Criterios de éxito *(obligatorio)*
- **SC-001**: `dbmigrator-cli` arranca y corre una migración de punta a punta en un contenedor Linux sin WebKitGTK ni entorno gráfico.
- **SC-002**: Los diez códigos de salida de FR-006 tienen cada uno al menos una prueba de integración que lo produce, y ningún camino de la CLI termina con un código fuera de la tabla.
- **SC-003**: En toda la batería de pruebas, **cero** apariciones de un secreto en `argv`, entorno, `stdout`, `stderr`, logs, trazas, reportes y salida de `ps` (se prueba con un secreto centinela).
- **SC-004**: Ninguna combinación de argumentos arranca una escritura sobre un destino `production` sin una aprobación válida; 100 % de los intentos con aprobación vencida, consumida, alterada o de otro plan o destino devuelven 70.
- **SC-005**: Con un reloj simulado, 100 % de los Runs programados dentro de la tolerancia arrancan y 0 % de los que la superan, y ningún Run programado arranca con un `previewHash` o una huella de esquema distintos.
- **SC-006**: Ctrl+C durante un Run deja el Run en un estado clasificado (pausado, cancelado o incierto) en el 100 % de 50 repeticiones con la señal enviada en puntos aleatorios, incluido el COMMIT.
- **SC-007**: El 100 % de los archivos de un corpus adversarial de plantillas y aprobaciones (secretos, SQL interpolado, JSON gigante, claves duplicadas, versiones futuras) se rechaza sin tocar ninguna base.
- **SC-008**: Una plantilla exportada e importada en otra instalación, instanciada con otros perfiles, produce un plan con el mismo `previewHash` que el plan original cuando las ranuras y los parámetros coinciden.
- **SC-009**: La CLI no registra nada en el SO: tras todas las pruebas, el planificador del SO no tiene ninguna tarea nueva.

## Aclaraciones (todas resueltas)
- [RESUELTO 2026-12-19: NC-016.1 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* La CLI es un **binario propio** `dbmigrator-cli` (Rust, mismo *workspace* que el shell, **sin WebView**), no un modo del ejecutable de la app. Motivo: el ejecutable de la app enlaza WebKitGTK y no arranca en un servidor sin entorno gráfico; un binario aparte reutiliza los *crates* sin arrastrar la UI. Descartado: un `--headless` en el binario de la app. Se confirma con un spike en la Etapa 0 de la feature. Ver ADR-0020.]
- [RESUELTO 2026-12-19: NC-016.2 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Códigos de salida fijos: 0, 10, 20, 30, 40, 50, 60, 70, 80 y 130 (FR-006). Los estados que requieren a una persona (`commit_uncertain`, `recovery_required`, `manual_intervention_required`) comparten el 30 para que un CI no los trate como una falla común reintentable. Se numera de a 10 para poder agregar códigos sin renumerar.]
- [RESUELTO 2026-12-19: NC-016.3 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Producción desatendida exige una **aprobación firmada de uso único**, creada por una persona después de Revisión, checklist y confirmación tipada. Validez por defecto de 72 h y máximo de 30 días. Firma HMAC-SHA256 de `core` con una clave del vault. Sin `--yes` ni `--force`. Descartado: una bandera de confirmación en la línea de comandos, porque cualquier script la podría pasar. Ver ADR-0020.]
- [RESUELTO 2026-12-19: NC-016.4 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Para programar en el SO, la app **genera** los archivos y las instrucciones, pero **no registra** la tarea. Motivo: registrar tareas modifica el SO y crea persistencia que corre sin que nadie mire; la persona debe hacerlo a conciencia.]
- [RESUELTO 2026-12-19: NC-016.5 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Tolerancia de **15 min** por defecto y **60** como máximo. Pasada, el Run queda `missed`; no hay «ponerse al día». Motivo: la ventana de mantenimiento es un acuerdo con otras personas; correr fuera de ella es peor que no correr.]
- [RESUELTO 2026-12-19: NC-016.6 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Recurrencia limitada a `once`, `daily` y `weekly` con días, sin RRULE completo ni cron. En destinos `production` solo `once`, porque la aprobación es de uso único. Una aprobación para varias ocurrencias, si hiciera falta, va a `documentation/IDEAS.md`.]
- [RESUELTO 2026-12-19: NC-016.7 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* Las plantillas **no llevan secretos** ni conexiones: se rechaza el archivo entero ante cualquier campo de credenciales (no se «limpia» en silencio). El SHA-256 es de integridad, no de autoría: no hay firma de plantillas en esta versión.]
- [RESUELTO 2026-12-19: NC-016.8 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* La exclusión mutua es por **perfil de usuario del SO** (directorio de datos), no por perfil de conexión. Un segundo perfil de usuario del SO en el mismo equipo tiene su propio directorio de datos y su propia traza. El mensaje del código 80 nombra el proceso y la hora, no al usuario ni rutas personales.]
- [RESUELTO 2026-12-19: NC-016.9 — *(opción más segura y simple elegida por el agente; pendiente de ratificar por Gerardo)* La contraseña maestra solo entra por terminal sin eco o `--password-fd`. Un Run programado en la app depende del vault ya desbloqueado en la sesión; no se guarda la contraseña para «desbloquear solo».]

## Contradicciones encontradas
- `CLAUDE.md` (Reglas críticas, «Trazabilidad») y 006 NC-006.3 dicen «solo main escribe en `trace.db`»; desde 012 el escritor único es `core`. Esta spec usa `core` (FR-010). No se resolvió en los textos viejos.
- La constitución (Art. V, «instancia única») la define para el WebView y la app. Esta spec la extiende a la CLI (FR-010, NC-016.8); si Gerardo prefiere que la CLI y la app puedan correr juntas con perfiles de datos distintos, hay que enmendar ese punto.
- Art. VII y NC-003.1 exigen confirmación tipada en el momento de la acción; la aprobación desatendida la **adelanta** en el tiempo (la persona confirma hoy, el script corre mañana). Se cumple el espíritu (nombre exacto, una persona, `previewHash` atado), pero es una excepción de forma que Gerardo debería ratificar con NC-016.3.
- El brief pide recurrencia y destino `production` juntos en 017 (sincronizaciones periódicas); con la aprobación de uso único (FR-014) eso no cierra. Queda como límite de NC-016.6 hasta que se decida.
