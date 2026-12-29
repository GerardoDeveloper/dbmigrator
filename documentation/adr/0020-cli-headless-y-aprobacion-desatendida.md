# ADR-0020: CLI headless como binario propio y aprobación desatendida firmada para producción

> Para quién: quien implemente o revise la feature 016 y necesite saber por qué la CLI es un binario aparte, cómo desbloquea el vault sin secretos en argumentos ni entorno, y por qué producción exige una aprobación firmada de uso único. Hace falta haber leído `.specify/memory/constitution.md` (Arts. V, VII y XII), la feature 012 (shell y sidecar) y `documentation/specs/016-cli-programacion-y-plantillas/spec.md`.

**Estado**: Propuesto (2026-12-19) · **Decisor**: agente, a partir del pedido de Gerardo del 2026-12-19; **pendiente de ratificar por Gerardo**. Documenta NC-016.1, NC-016.3 y NC-016.8.

## Contexto
Gerardo pidió correr migraciones desde scripts o CI con el mismo plan guardado. Eso trae cuatro problemas que se resuelven juntos:

1. **Sin pantalla**. El ejecutable de la app es Tauri y enlaza el WebView (WebKitGTK en Linux). Un servidor sin entorno gráfico no lo arranca.
2. **Secretos**. Un script suele pasar la contraseña por argumento o por variable de entorno. Ambos se ven con `ps` y en `/proc`, y quedan en el historial. La constitución (Art. V) lo prohíbe.
3. **Producción**. La app exige confirmación tipada de una persona (NC-003.1). Un script no tiene persona. Si le damos una bandera para saltear la confirmación, cualquier script la usa.
4. **Dos escritores**. `core` es el único escritor de `trace.db`. Si la app y la CLI corren a la vez sobre el mismo perfil de usuario, hay dos.

## Opciones

**Sobre el binario**
1. **Un modo `--headless` en el ejecutable de la app.** Descartada: el binario sigue enlazado al WebView y no arranca sin las bibliotecas gráficas, que es justo el caso de uso.
2. **Una CLI en Node que hable con `core`.** Descartada: hay que instalar y empaquetar otro Node en servidores, y duplica la supervisión de `core`, el almacén de claves y la verificación del manifiesto, que ya están en Rust.
3. **Binario propio `dbmigrator-cli`, en Rust, en el mismo *workspace* que el shell, que reutiliza sus *crates*.** **Elegida.** Es chico, no arrastra la UI y no suma lógica de negocio: parsea, pasa a `core` por la tubería enmarcada y muestra.

**Sobre el desbloqueo del vault**
1. **`--password` o una variable de entorno.** Descartada: viola el Art. V y se filtra por `ps`, `/proc` y el historial del intérprete.
2. **Un archivo de contraseña en disco.** Descartada: es un secreto en reposo sin protección del SO.
3. **Almacén de claves del SO y, si no hay, terminal sin eco o `--password-fd <n>`.** **Elegida.** Es lo que ya hace la app donde existe el almacén; el descriptor sirve para tuberías sin pasar por `argv` ni entorno.

**Sobre producción desatendida**
1. **Una bandera `--yes` o `--force`.** Descartada: cualquier script la puede pasar; quita a la persona del circuito.
2. **Una aprobación firmada reutilizable.** Descartada: un archivo robado serviría para siempre.
3. **Una aprobación firmada de uso único, con validez y atada al plan, al destino y al `previewHash`.** **Elegida.** La persona confirma una vez, con Revisión, checklist y confirmación tipada, y el archivo solo vale para ese plan exacto, ese destino y una ejecución. Se firma en `core` con HMAC-SHA256 y una clave del vault: sin el vault no se puede falsificar.

**Sobre la instancia**
1. **Dejar que app y CLI corran juntas.** Descartada: dos procesos podrían escribir `trace.db` y romper el escritor único.
2. **Bloqueo exclusivo del directorio de datos.** **Elegida**, con código 80 y un mensaje que dice quién lo tiene.

## Decisión
- Se crea el binario `dbmigrator-cli` (Rust, *workspace* de `src/backend/shell/`, sin WebView ni WebKitGTK). Reutiliza los *crates* propios de la app (`src/backend/shell/app-crates/`; `shell/crates/` es solo para módulos genéricos) para el almacén de claves, lanzar y supervisar `core` y verificar el manifiesto. Se confirma con un spike en la Etapa 0 de la feature; si el spike falla, este ADR se revisa.
- El vault se desbloquea con el almacén del SO o con la contraseña leída de la terminal sin eco o de `--password-fd <n>`. La CLI rechaza `--password` y cualquier variable de entorno con secretos. El shell trata la contraseña como bytes opacos de paso, se la entrega a `core` una vez y la pone en cero (NC-012.9).
- Para un destino `production` o una estrategia destructiva (salvo la programada fuera de producción, que se confirma al programar: 016 NC-016.22), la CLI exige una **aprobación de ejecución desatendida** (`*.dbmapproval.json`): creada por una persona tras Revisión, checklist de producción y confirmación tipada; atada al `previewHash` y al `confirmationId` (NC-006.4; reemplazado por 016 NC-016.22, ADR-0032: la aprobación guarda la confirmación completa, no un `confirmationId` de la traza; ajustado 2026-12-29, tercer Analyze) y al perfil destino; validez de 72 h por defecto y 30 días como máximo; uso único consumido de forma atómica; firmada por `core` con HMAC-SHA256. Crearla (`approval create`) exige terminal interactiva, escribir el identificador del destino y tipear la contraseña maestra en esa terminal; no alcanza con el almacén del SO desbloqueado (NC-016.13). Sin aprobación válida, código 70. Con `--schedule`, en cambio, una aprobación que no vale da `SCHEDULE_INVALIDATED` (65) (ajustado 2026-12-29, revisión independiente, RI-12). No existen `--yes` ni `--force`. Para una cadena incremental de 017 en producción existe una aprobación de alcance `chain` (hash del plan, huella del destino, id de la cadena, vencimiento con tope `MAX_CHAIN_APPROVAL_DAYS` = 30; NC-016.16). Ninguna reanudación automática toca un Run en `commit_uncertain`, `recovery_required` o `manual_intervention_required` (NC-016.14).
- Para destinos no productivos y estrategias no destructivas alcanza `--confirm <nombre-exacto-del-destino>`.
- Un bloqueo exclusivo sobre el directorio de datos impide que app y CLI corran a la vez sobre el mismo perfil de usuario (código 80).
- Los códigos de salida son fijos (0, 10, 15, 20, 25, 30, 40, 50, 60, 65, 70, 80, 130; ver NC-016.10). Los estados que necesitan a una persona comparten el 30 y no se reintentan.
- El comando generado para el planificador del SO lleva `--schedule <id>` y `--not-after <ISO-8601 UTC>`; la unidad de systemd fija `KillMode=mixed` y `TimeoutStopSec` = `SCHEDULED_STOP_TIMEOUT_S`; sin almacén de claves al dispararse, código 65 (`vault_unavailable`) (NC-016.11).
- La programación en el SO **genera** archivos y no los registra (NC-016.4).

### Addendum 2026-12-28: comandos sobre un Run vivo y planificador (NC-016.18, NC-016.19, ADR-0030)
Ajusta lo de arriba:
- `run status` y `schedule list` leen `trace.db` y la App DB en modo solo lectura y **no** toman el bloqueo: funcionan con otra instancia viva.
- `run pause` se elimina. Un Run vivo se pausa o cancela con las señales de 016 FR-007 al proceso dueño, o desde la app.
- `run resume`, `run cancel` y `schedule cancel` toman el bloqueo. Con una instancia viva salen con 80 y explican cómo mandar la señal. No se agrega canal ni *socket* (012 FR-005).
- El comando generado lleva `--schedule <id>` y la CLI calcula el límite de cada ocurrencia desde el ScheduleStore. `--not-after` queda solo para `once`. `SCHEDULED_STOP_TIMEOUT_S` = 60.

## Consecuencias
- La CLI corre en un servidor Linux sin entorno gráfico y comparte con la app la verificación de integridad, el vault y la traza (`initiator = cli`).
- Hay un binario más para firmar, empaquetar y probar en Windows y Linux, y un `.tar.gz` más.
- La aprobación **adelanta** la confirmación tipada: la persona confirma hoy y el script corre después. Se cumple el espíritu del Art. VII y de NC-003.1 (nombre exacto, una persona, hash atado), pero es una excepción de forma que hay que ratificar.
- Una corrida de CI en producción necesita una persona que cree la aprobación antes. Es intencional.
- Una aprobación de uso único impide la recurrencia en producción: queda limitada a `once` (NC-016.6), salvo la aprobación de alcance `chain` de las cadenas de 017 (NC-016.16).
- Los servidores sin *secret service* piden la contraseña maestra en cada corrida; no se guarda.
- La seguridad de la aprobación depende de la clave del vault: quien tiene el vault desbloqueado puede crear aprobaciones. Es el mismo límite de confianza que la app. **Riesgo residual** (reauditoría 2026-12-19, hallazgo 18): quien conoce la contraseña maestra y simula una terminal interactiva puede crear una aprobación; la exigencia de terminal, identificador del destino y contraseña tipeada eleva el costo, pero no lo elimina.
- La rotación de la clave de firma invalida las aprobaciones pendientes (código 70).

## Condición de revisión
Se revisa si (a) el spike S1 muestra que el binario no puede arrancar sin WebKitGTK reutilizando los *crates*, (b) Gerardo no ratifica la excepción de la aprobación desatendida o pide otro mecanismo, (c) aparece una necesidad real de recurrencia en producción que obligue a aprobaciones de varios usos, (d) se agrega una plataforma que no tiene almacén de claves ni terminal, o (e) un código de salida debe cambiar de significado (sube `cliOutputSchemaVersion`).
