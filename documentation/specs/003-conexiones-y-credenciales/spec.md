# Especificación de Feature: Conexiones y credenciales

**Rama de feature**: `003-conexiones-y-credenciales`
**Creada**: 2026-12-12 (revisada 2026-12-12: seguridad en tránsito y vault alineados con §10)
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§9.9, §10.2–10.5, §10.7, §10.8, §11.2, §27.5 «Paso 1»; Fase 3 de §18)

> **Fuente normativa**: `implementation-details/seguridad-de-credenciales-y-transito.md` y `ux-conexion-y-confirmacion-segura.md` (texto sin modificar). Este `spec.md` las organiza y registra las aclaraciones. Ante una diferencia rige el orden del ADR-0019: `supersede.md` → constitución con enmiendas → anexos A–E → este `spec.md` → `plan.md` → `tasks.md`; el texto fuente vale salvo lo que `supersede.md` marca como reemplazado o ajustado (ajustado 2026-12-29, segundo Analyze, menores).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Guardar y probar una conexión sin exponer secretos (Prioridad: P1)

Como operador quiero crear perfiles de origen y destino, probarlos y guardarlos con las credenciales cifradas, para reutilizarlos sin reescribir contraseñas ni exponerlas.

**Por qué esta prioridad**: sin conexiones no hay migración; la seguridad de credenciales es obligatoria (constitución V).

**Prueba independiente**: crear un perfil, probar la conexión y comprobar que ningún secreto aparece en App DB, logs, trazas ni respuestas IPC.

**Escenarios de aceptación**:
1. **Dado** un formulario válido, **cuando** pulso «Probar conexión», **entonces** veo el diagnóstico paso a paso (DNS, TCP, TLS con detalle del certificado, autenticación, versión del servidor, permisos detectados) con mensajes de error accionables (§11.2).
2. **Dado** un perfil guardado, **cuando** inspecciono la App DB, **entonces** el perfil guarda solo un `secretRef` y el secreto está cifrado (almacén de claves del SO o contraseña maestra; NC-012.2); el renderer nunca recibe el secreto y solo puede «reemplazar contraseña», no verla.
3. **Dado** la opción «No guardar contraseña», **cuando** la elijo, **entonces** la contraseña se pide en cada ejecución; es visible y predeterminada para perfiles productivos (§9.9).
4. **Dado** un error de conexión, **cuando** se registra, **entonces** el mensaje y los logs no contienen la contraseña ni la cadena de conexión completa.
5. **Dado** origen y destino con la misma identidad de servidor y base, **cuando** intento continuar, **entonces** se bloquea; «Siguiente» solo se habilita si ambas conexiones probaron OK (§11.2).

---

### Historia de usuario 2 — Vault de secretos y contraseña maestra (Prioridad: P1)

Como usuario de Linux sin *keyring* quiero que la app exija una contraseña maestra, para no guardar secretos con cifrado débil.

**Escenarios de aceptación**:
1. **Dado** que el almacén de claves del SO no está disponible o es débil (equivalente de `basic_text`; NC-012.2), **cuando** guardo credenciales, **entonces** la app exige una contraseña maestra.
2. **Dado** una contraseña maestra, **cuando** `core` deriva la clave (NC-003.6), **entonces** se usa `crypto.scrypt` (N = 2^17, r = 8, p = 1, `maxmem` 256 MB, salt de 16 bytes) y AES-256-GCM (IV de 12 bytes por secreto, tag de 16 bytes); se guardan parámetros, salt, IV y tag junto al texto cifrado, con un verificador HMAC (§10.3).
3. **Dado** un vault desbloqueado, **cuando** pasa el tiempo de inactividad (15 min por defecto, configurable), **entonces** se bloquea; cada desbloqueo se audita.

---

### Historia de usuario 3 — TLS seguro por defecto y degradación explícita (Prioridad: P1)

Como responsable de seguridad quiero TLS verificado por defecto y que toda degradación sea explícita, visible y auditada.

**Escenarios de aceptación**:
1. **Dado** un perfil nuevo, **cuando** lo creo, **entonces** TLS está habilitado en modo `verify-full` (certificado y hostname); SQL Server usa `encrypt: true` y `trustServerCertificate: false`, y MySQL `rejectUnauthorized: true`.
2. **Dado** que quiero degradar a `require`/`disable`, **cuando** lo confirmo, **entonces** se muestra el badge rojo «Conexión no segura» en Conexiones y Revisión.
3. **Dado** un servidor con certificado propio, **cuando** cargo una CA en PEM (`caPath`), **entonces** se valida con `verify-ca`.
4. **Dado** `NODE_TLS_REJECT_UNAUTHORIZED=0`, **cuando** se revisa el código, **entonces** está prohibido (check automático).
5. **Dado** una degradación aceptada, **cuando** corre el Run, **entonces** queda en `security_event` y en el reporte.
6. **Dado** TLS heredado (SQL Server antiguo), **cuando** se habilita, **entonces** se aplican las condiciones de la feature 005 (§29.3).

---

### Historia de usuario 4 — Confirmación segura antes de escribir en el destino (Prioridad: P2)

Como operador quiero ver origen y destino claramente y confirmar de forma proporcional al riesgo, para no escribir en la base equivocada.

**Escenarios de aceptación**:
1. **Dado** la pantalla de Revisión, **cuando** la abro, **entonces** veo origen y destino como tarjetas separadas (host, puerto, base, usuario, TLS, servidor identificado), el entorno con banda de riesgo y nunca solo con color.
2. **Dado** cualquiera de estas condiciones, **cuando** intento confirmar, **entonces** se bloquea: origen y destino con la misma identidad, TLS requerido no verificado, credenciales faltantes o tipos `UNSUPPORTED` (§9.9).
3. **Dado** un destino `production`, **cuando** confirmo, **entonces** debo marcar «Entiendo el impacto y autorizo la ejecución» y completar la confirmación tipada: escribir el nombre exacto de la base destino; si además la acción es destructiva, mantener el botón 3 s (NC-003.1).
4. **Dado** el botón primario, **cuando** está disponible, **entonces** indica la acción real («Ejecutar migración en PRODUCCIÓN»), permanece deshabilitado hasta completar el preflight y no admite doble envío.

---

### Historia de usuario 5 — Túnel SSH y mínimo privilegio (Prioridad: P3)

Como operador quiero conectarme por túnel SSH y trabajar con permisos mínimos.

**Escenarios de aceptación**:
1. **Dado** un perfil con túnel SSH (`ssh2`), **cuando** conecto por primera vez, **entonces** se muestra el fingerprint SHA256 del host (TOFU) y se guarda; si cambia, la conexión se bloquea.
2. **Dado** el conector de origen, **cuando** abre una sesión, **entonces** es `READ ONLY`; cualquier intento de escritura lanza `SourceWriteForbiddenError` (única excepción: *database snapshot* de SQL Server, §10.5/§29.5).
3. **Dado** un usuario de origen que puede escribir, **cuando** corre el preflight, **entonces** se advierte.

---

### Historia de usuario 6 — Exportar e importar perfiles (Prioridad: P3)

Como operador quiero exportar e importar perfiles sin secretos, o con secretos solo en un archivo cifrado con contraseña.

**Escenarios de aceptación**:
1. **Dado** `profiles:export`, **cuando** no incluyo secretos, **entonces** el archivo no contiene ninguno.
2. **Dado** que incluyo secretos, **cuando** exporto, **entonces** el archivo se cifra con AES-256-GCM y clave derivada con `scrypt` (parámetros de §10.3).

### Casos límite

- Cadena de conexión pegada: se parsea para rellenar campos y nunca se guarda tal cual (§11.2).
- Campo de contraseña: no se persiste en drafts, historial, telemetría, URL, clipboard, logs ni errores; se limpia al salir de la pantalla (§9.9).
- Pérdida de la contraseña maestra, rotación de credenciales durante un Run y Linux sin `keyring` en Wayland/escritorios sin bandeja: **no definidos** en el original (ver NC-003.5).
- Instancia con nombre de SQL Server: ver feature 005.

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: Las contraseñas, passphrases y tokens DEBEN cifrarse (mecanismo por NC-012.2; `safeStorage.encryptString` quedó reemplazado, feature 012) y guardarse en la App DB como BLOB; el perfil guarda solo `secretRef`. [§10.2]
- **FR-002**: Las credenciales DEBEN descifrarse solo en `core` justo antes de iniciar el Run y pasarse al proceso motor por tubería enmarcada (nunca por argv, variables de entorno ni archivos); NUNCA al renderer. [§10.2, §12.2]
- **FR-003**: El `SecretVault` DEBE exigir contraseña maestra cuando el backend es `basic_text` o no hay cifrado, con scrypt/AES-256-GCM de §10.3, y bloquearse por inactividad (15 min por defecto). El bloqueo cierra las credenciales que no usa un Run o una comparación en ejecución (las de un Run `paused` también), no las firmas en curso (NC-003.8). [§10.3] (ajustado 2026-12-29, tercer Analyze, TA-22)
- **FR-004**: TLS DEBE estar habilitado por defecto en `verify-full`; la degradación DEBE exigir confirmación explícita y mostrar badge rojo «Conexión no segura»; DEBE permitirse CA propia (PEM). [§10.4, §11.2]
- **FR-005**: El túnel SSH DEBE usar verificación obligatoria de host key (TOFU). Lo abre el proceso que abre la conexión: `ssh2` en Node para drivers TS; `x/crypto/ssh` en el sidecar Go y el equivalente Java en el sidecar Java para motores atendidos por ellos, con la política de *host key* de `core`, que la guarda y la envía en `Connect` (feature 011, FR-014; 014 T023). [§10.4]
- **FR-006**: El origen DEBE abrirse siempre `READ ONLY` y toda escritura DEBE lanzar `SourceWriteForbiddenError`. [§10.5, §7.2]
- **FR-007**: La pantalla de conexión DEBE generarse desde `manifest.connectionForm` del plugin (sin código por motor) e incluir selector de entorno, pestañas SSL/TLS, Túnel SSH y Avanzado, y «Pegar cadena de conexión». [§11.2]
- **FR-008**: «Probar conexión» DEBE devolver `ConnectionDiagnostics` paso a paso (DNS, TCP, TLS, autenticación, versión, permisos). [§11.2, §12.1 `profiles:test`]
- **FR-009**: La pantalla de conexión y la de Revisión DEBEN cumplir todas las reglas de §9.9 (campos de contraseña, enmascarado, bloqueos de confirmación, botón primario, protección contra *shoulder surfing*, tests obligatorios). [§9.9]
- **FR-010**: Las acciones de §10.8 (crear/editar/borrar perfil, test de conexión, preview, confirmación, desbloqueo del vault, exportaciones, etc.) DEBEN auditarse en `security_event` con cadena HMAC (feature 002). [§10.8]
- **FR-011**: Los logs NO DEBEN registrar valores de filas, contraseñas ni cadenas de conexión completas (`pino` `redact`). [§10.7]
- **FR-012**: La exportación/importación de perfiles DEBE excluir secretos por defecto y, si se incluyen, cifrarlos con contraseña. [§10.2]
- **FR-013** *(añadido)*: Para motores atendidos por un sidecar (Go o Java), los pasos TLS y de autenticación del probador se ejecutan en el sidecar (`Probe`), para probar la misma pila que usará la migración (feature 011, FR-014).
- **FR-014** *(añadido: ANALISIS-DE-BRECHAS 2.4)*: Además del archivo CA por perfil, la verificación TLS DEBE poder usar el almacén de certificados del SO (CA corporativas instaladas por la empresa), elegible por perfil y sin desactivar la verificación. Node: opción `--use-system-ca` del binario empaquetado (confirmar en S2 de 012); Go: almacén del sistema de `crypto/x509`; Java: la CA del almacén del SO entra a la JVM como *trust store* adicional (014 T023). El probador muestra qué raíz validó el certificado.

### Entidades clave

- **ConnectionProfile** (con `secretRef`, `environment`, TLS, túnel SSH, `extraOptions`, `loadLimits`), **SecretRecord / VaultMeta**, **ConnectionDiagnostics**, **RunConfirmation**.

## Criterios de éxito *(obligatorio)*

- **SC-001**: Un test de canarios no encuentra el secreto sembrado en App DB, logs, trazas, reportes, DOM ni respuestas IPC. [§9.9, §24.3]
- **SC-002**: El 100% de las degradaciones TLS queda en `security_event` y en el reporte.
- **SC-003**: En Linux sin keyring la app no permite guardar secretos sin contraseña maestra.
- **SC-004**: La prueba de conexión devuelve el diagnóstico paso a paso con mensajes accionables; el timeout de conexión por defecto es de 15 s (§7.2).

## Supuestos

- El original no define recuperación de la contraseña maestra (ver NC-003.5).
- Los tests de §9.9 (axe, teclado, contraste, no filtración de secretos, doble confirmación de producción, origen=destino, TLS inválido, timeout, cancelación) son obligatorios.

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12 (opción recomendada): NC-003.1 — Regla única: **(a)** cualquier escritura sobre un destino `production` o cualquier acción destructiva (en cualquier entorno) exige escribir el **nombre exacto de la base destino**; **(b)** si se dan las dos cosas (producción y destructiva), además una segunda acción: mantener presionado el botón 3 s. La palabra fija `MIGRAR` desaparece (el nombre de la base es más difícil de escribir por inercia). Vale también para NC-009.5.]
- [RESUELTO 2026-12-12: NC-003.2 — **Sí en v1, completa, en el sidecar Go** (`go-mssqldb`). `authMethod` para SQL Server: `password | ntlm | kerberos | windows_integrated | none`. `windows_integrated` = SSPI con el usuario de la sesión de Windows (sin secreto guardado; solo en equipos Windows). `kerberos` = en Linux, con *ticket* de `kinit` (caché de credenciales) o *keytab* elegido por el usuario; el vault guarda la ruta, nunca el contenido. `ntlm` = dominio\usuario + contraseña en el vault. Las pruebas necesitan un dominio de pruebas (Active Directory) junto a las VM de NC-005.3.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-003.3 — Cada worker abre sus propias conexiones. `engine` recibe las credenciales en `StartRun`/`ResumeRun` y las pasa a cada worker **una vez**, por un `MessagePort` privado (nunca en `workerData`, que puede terminar en logs). Viven solo en memoria, en un objeto que se sobrescribe al terminar, cancelar o fallar el Run; en pausa se conservan solo mientras el vault sigue abierto: al bloquearse se borran (NC-003.8). Para motores en Go, viajan en `Connect` (011) con la misma regla. (ajustado 2026-12-29, tercer Analyze, TA-22)]
- [RESUELTO 2026-12-12: NC-003.4 — Valores: `development | testing | staging | production` (§22.1 es la fuente). Etiquetas: «Desarrollo / Pruebas / Staging / Producción». «Es réplica» es un indicador aparte (`isReplica: boolean`), no un entorno. Las reglas de §9.9 para `development` se aplican también a `testing`.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-003.5 — **Contraseña maestra olvidada**: no hay recuperación (por diseño); la acción «Restablecer vault» (canal `vault:reset`, ajustado 2026-12-29, segundo Analyze, ER-41) borra las credenciales y también las claves de firma (NC-003.7) y conserva los perfiles sin contraseña, para volver a cargarlas (ajustado 2026-12-29, tercer Analyze, TA-08). **Rotación durante un Run**: el perfil se actualiza y la credencial rotada se usa desde la próxima reanudación (pausa → `ResumeRun`), porque las credenciales solo viajan en `StartRun`/`ResumeRun`/`Connect` (NC-003.3; 011 FR-005) (ajustado 2026-12-21, tercera auditoría, H-17; tarea T023). **Vault bloqueado al reanudar**: la reanudación pide desbloquearlo; el Run queda en su estado y una reanudación automática espera con notificación.]
- [RESUELTO 2026-12-28 (opción recomendada, Analyze de Spec-kit, AN-21; pendiente de ratificar por Gerardo): NC-003.6 — **Una sola derivación.** La contraseña maestra se deriva con scrypt (N = 2^17, r = 8, p = 1, `maxmem` 256 MB) y se cifra con AES-256-GCM. Deriva `core`; el shell solo pasa los bytes que tipea la persona. El Argon2id con XChaCha20 de ADR-0010 fue del spike y no va al producto.]
- [RESUELTO 2026-12-29 (opción recomendada, tercer Analyze de Spec-kit, TA-08; ratificada por Gerardo el 2026-12-31): NC-003.7 — **Restablecer vault borra también las claves de firma.** Se borran las credenciales, la clave por instalación y las claves de Run (HMAC y de datos, 008 NC-008.6), de cadena y de comparación. (1) Se rechaza mientras haya un Run o una comparación en ejecución. (2) Con Runs o cadenas abiertos (002 NC-002.13) **no** se rechaza (quien olvidó la contraseña no podría cerrarlos), pero se listan y la confirmación tipada dice qué se pierde. (3) Después, **todo** Run que tenía clave, abierto o cerrado, queda marcado con `migration_run.key_lost_at`. Las claves de un Run se generan al entrar a `preflight`, no al crearlo: uno que todavía no entró (`draft`, `validated`, `confirmed`, `scheduled`) no se marca. El marcado no se puede reanudar, reprocesar ni revalidar (error `RUN_KEY_LOST`), y sus PK cifradas ya no se leen (se informa así). Sí se puede cancelar, llevar a rollback o cerrar según 007 NC-007.1, con las credenciales cargadas de nuevo. Un lote incierto se resuelve con el ledger, que no usa la clave, pero el Run no sigue: el Run delta de una cadena `cancelled` sin lotes inciertos termina `cancelled`, y cualquier otro `commit_uncertain`, resuelto o no, va a `manual_intervention_required → failed` (007 NC-007.1). De ahí al rollback, que no empieza con lotes inciertos sin comprobar (la sonda tampoco usa la clave) y verifica con una clave efímera (007 NC-007.25). (4) Una cadena no terminal pasa a `blocked_drift` con motivo `chain_key_lost` en el mismo paso que marca `key_lost_at`, **sin esperar** a que su Run cierre. La salida es una nueva carga base, que crea una clave nueva, o cancelar. El Run cerrado se exige recién para iniciar la base nueva o el rollback: si sigue abierto, antes se lo cancela o resuelve, y la cadena sigue en `blocked_drift`; no vuelve al estado previo. Una que ya estaba en `blocked_drift` con `rollback_incomplete` conserva ese motivo. (5) Las comparaciones pausadas se cancelan. Las programaciones cuya aprobación se firmó con la clave vieja quedan `invalidated`. (6) Cada firma lleva el identificador de su clave (`key_id`). Un reporte o una traza firmados con una clave que ya no existe se informa «no verificable: la clave se restableció el <fecha>», nunca «alterado», solo si ese `key_id` figura en un restablecimiento registrado: la intención de (8) en la App DB o su evento en la cola de NC-003.8 ya cuentan, aunque falte la firma. Si no figura, se informa «clave desconocida: no se puede confiar» y se trata como falla. «Alterado» es solo cuando la clave existe y la firma no coincide. (7) La cadena de `security_event` sigue: el primer evento con la clave nueva registra el restablecimiento, con los `key_id` borrados, y referencia el último HMAC anterior; la cola de NC-003.8 se firma después de él. (8) **Restablecimiento cortado**: antes de borrar la primera clave se registra la intención en la App DB, con los `key_id` a borrar. Al arrancar, antes de cualquier otra escritura, se la completa: marcas `key_lost_at` y cadenas (en el mismo paso), comparaciones, programaciones y evento. Cada paso es repetible.]
- [RESUELTO 2026-12-29 (opción recomendada, tercer Analyze de Spec-kit, TA-22; ratificada por Gerardo el 2026-12-31): NC-003.8 — **El bloqueo por inactividad cierra las credenciales, no las firmas en curso.** Al bloquearse (por inactividad o a pedido), `core` borra de memoria las credenciales que no usa un Run o una comparación **en ejecución** en este proceso, y la clave maestra derivada. Un Run `paused` pierde las suyas (también las que tiene `engine`) y pide desbloquear al reanudar (NC-003.5). Conserva: (a) la clave por instalación, desde el primer desbloqueo hasta que el proceso termina: firma, pero no abre ninguna credencial; (b) las claves del Run (HMAC y de datos), la de la cadena y las de la comparación (HMAC y de datos), mientras ese Run o esa comparación sigan vivos en este proceso, también en pausa, y en el Run hasta que cierra y su reporte está generado. Se sobrescriben al terminar y nunca salen de `core`, salvo la HMAC del Run (008 NC-008.6). Un Run que empieza, se reanuda tras reiniciar la app o cualquier acción que necesite una credencial pide desbloquear. Un evento de seguridad anterior al primer desbloqueo no se escribe sin firma en `security_event` (es solo-agregar y `hmac` es obligatorio). Va a una cola en la App DB (`pending_security_event`: hora, código, actor; sin secretos). Al primer desbloqueo pasan a `security_event` en orden, firmados, con su hora original y la marca `signed_late`; el id de la cola se guarda en `security_event.pending_event_id` (`UNIQUE`, admite `NULL`), así un corte no lo duplica. La verificación dice cuántos hay pendientes.]