# ADR-0030: Correcciones del Analyze de Spec-kit (enmienda 1.12.1)

> Para quién: quien necesite saber qué cambió después del Analyze del 2026-12-27, por qué se eligió cada opción y dónde quedó escrita cada regla. Hace falta haber leído `.specify/memory/constitution.md` (Arts. IV, V, VII, IX y XVII) y `.specify/memory/supersede.md`.

**Estado**: Aceptado (2026-12-28) · **Decisor**: Gerardo: «Aplica los fix recomendados a cada uno». Las NC nuevas siguen **pendientes de ratificación una por una**. Constitución: pasa de 1.12.0 a **1.12.1** (parche).

## Contexto
El 2026-12-27 se corrió `/speckit-analyze` sobre el commit `77fc967`. Encontró **50 hallazgos**: 8 críticos, 28 altos y 14 medios. Informe: <https://claude.ai/artifact/YFcfwKJGbqYBfoqw1VRVmp>.

Los críticos son de integridad: una recuperación o un *rollback* que podía borrar filas ajenas, una validación por cubos sin tope de memoria, un destino ya pisado cuando la validación fallaba y reglas de reanudación que se contradecían entre sí. Los demás son tareas sin dueño, orden de etapas imposible de cumplir, reglas que dos documentos contaban distinto y requisitos sin tarea.

Cada hallazgo traía una opción recomendada y Gerardo aprobó todas. Este ADR junta las decisiones por tema. El texto normativo vive en cada `spec.md`, en `supersede.md` y en la constitución.

## Opciones
1. **Corregir caso por caso, sin registro común.** Descartada: se pierde por qué una regla de recuperación toca a 007, 008, 018 y 019 a la vez.
2. **Un ADR por tema.** Descartada: son decisiones chicas y acopladas; repetirían el mismo contexto.
3. **Un ADR resumen, con cada decisión apuntando a su NC o tarea.** Elegida, igual que en ADR-0025 y ADR-0027.

## Decisión
Se aplican los 50 hallazgos con la opción recomendada. Las NC nuevas quedan «opción recomendada, pendiente de ratificar por Gerardo».

### 1. Integridad de los datos (007, 008)
- **NC-007.20** (AN-01 a 03): en una tabla que el Run no creó, la recuperación y el *rollback* nunca truncan ni borran por rango. `append` sin clave sobre una tabla preexistente se permite con aviso «no se puede reanudar». Sin evidencia fila por fila: `manual_intervention_required` o «no reversible». El *rollback* de `truncate_and_load` desde el backup verificado compara antes el conteo actual con el que dejó el Run; si cambió, avisa que se pierden las filas posteriores y exige confirmación tipada. Tareas 007 T047, T021 y T022.
- **NC-007.21** (AN-09): con `staging_swap`, la puerta del `cutover` exige siempre el conteo del *staging* y L1 (en vuelo, no relee), más L2 (relee el *staging*) si el plan lo tiene activo; en producción L2 es obligatorio.
- **NC-007.22** (AN-10): pausa y reinicio no son recuperación. Un Run `paused` sano sigue `paused`; un cuelgue sin lotes abiertos pasa por `resuming`, no por `recovery_required`.
- **NC-007.23** (AN-11): la identidad del lote suma `generation`; cada *chunk* se re-migra una sola vez y la limpieza previa depende de la estrategia.
- **NC-007.24** (AN-14): cuándo se usa el bombeo directo `CopyChunk`: misma instancia de sidecar, ambos con la capability, plan dentro del conjunto cerrado y *digest* L1 en el sidecar. Tareas 007 T045, 011 T038 y 014 T024.
- **NC-008.9** (AN-04): cantidad de cubos con tope y repartición del cubo que lo supera. Tarea 008 T029.
- **NC-008.10** (AN-12): los dos lados se codifican con el tipo canónico del plan. Sin plan (comparador de 018), con el tipo común sin pérdida de NC-019.3; si no hay, se informa diferencia de tipo, la columna no entra al *digest* y la comparación no termina `completed`. Tareas 008 T030 y 018 T014.
- Orquestador de fases y estrategias destructivas sin tarea (AN-05): 007 T042 y T043. Casos de uso de Resultados (AN-33): 007 T044 y 008 T028. Pruebas de NC-007.21 a 23: 007 T048.

### 2. Incremental, comparador y destino existente (017, 018, 019)
- **NC-017.12** (AN-15): el último delta del corte toma `hi` después del congelamiento, sin restar el margen.
- **NC-017.13** (AN-16, 17): deriva con una clave HMAC por cadena y verificación antes de aplicar.
- **NC-017.14** (AN-18): `delta_apply` es destructiva y en producción exige backup verificado. Una tabla sin clave cuyo destino no admite `staging_swap` queda fuera de la cadena: el preflight lo dice y se migra con un Run completo aparte.
- **NC-017.15** y **NC-018.14** (AN-50): estados de la cadena y su comparación.
- **NC-018.12** (AN-19): criterios medibles del estimador. **NC-018.13** (AN-20): valores solo en el reporte cifrado.
- **NC-019.15** (AN-13): congelar es una confirmación de la persona; la app no puede frenar escrituras ajenas. Si `rowsBefore` cambió antes de escribir, el código es `TARGET_ROWS_CHANGED`: la tabla no escribe nada, queda `failed` y las demás siguen.
- **Modo `existing`** (AN-32): la 019 es su dueña y las tareas pasan a la Etapa 12.

### 3. Plataforma, conexiones y plan (001 a 006, 010)
- Puerto `OperationAuthorizer` sin tarea (AN-06): 001 T059.
- **NC-003.6** (AN-21): una sola derivación, scrypt con AES-256-GCM, y la hace `core`. El shell solo pasa los bytes tipeados. Se suman *addenda* a ADR-0002 y ADR-0010.
- **NC-005.6** (AN-44): alcance medible de SC-002 y de la matriz de SQL Server.
- Huella del certificado fijado sin tarea (AN-23): 005 T017 y 011 T037.
- **NC-006.9** (AN-22): el filtro SQL libre rechaza siempre las subconsultas. **NC-006.10** (AN-38): qué entra en `previewHash`.
- AN-24, AN-28, AN-29, AN-34 a 36, AN-40 y AN-45 a 49: tareas nuevas (004 T022 y T023, 006 T020 y T021), dueños únicos (`check:docs`, `ConfirmPlan`, `database_snapshot`, App DB), un solo lugar de textos, campos con restricciones en las tareas y ajustes de esquema (`shell_version`, `trg_transition_no_delete`, `os_keystore`). El mapa de dependencias es una subsección del reporte, no una sección nueva.

### 4. Shell, drivers, CLI y calidad (011 a 016)
- **Shell** (AN-07): tareas para el almacén de claves (012 T019), el PDF (T020) y el updater (T021). Los *spikes* S5 y S6 no son producto. T018 se parte en T018a y T018b.
- **Watchdog** (AN-39): 012 FR-008 y T005 suman el watchdog de `process.ppid` en `engine` y el lanzamiento de `core` desde el hilo principal.
- **Informix** (AN-27): va con Informix JDBC en el sidecar Java y plugin `informix` propio; se quita el camino DRDA.
- **NC-016.18** (AN-25): `run status` y `schedule list` solo leen y no toman el bloqueo. `run pause` se elimina: un Run vivo se controla con señales al proceso dueño o desde la app. No se abre ningún canal ni *socket*.
- **NC-016.19** (AN-26, 43): el comando del planificador se identifica con `--schedule <id>`; `--not-after` queda para `once`; `SCHEDULED_STOP_TIMEOUT_S` = 60. 016 T026 y T032 copian las condiciones completas (AN-37). SC-008 se limita a `targetMode: derived`.
- **NC-015.8** (AN-43): umbral de *mutation score* por lenguaje: TypeScript como §16.8; Go, Java y Rust 70 %; los módulos de `lib` de Go, Java y Rust, 80 %.

### 5. Proceso y etapas (constitución, ROADMAP, 015)
- **NC-015.9** y constitución 1.12.1 (AN-08, 42): la documentación va en la misma fusión que el código, no en el mismo commit. El experto verifica su árbol con `make verify SKIP_DOCS=1`, prohibido en el árbol integrado y en CI. Son documentación los comentarios de documentación y los `.md`; no lo son los comentarios de línea ni los de las pruebas. Cierra la contradicción 3 de 015.
- **Orden de etapas** (AN-30 a 32): los controles de calidad van antes del primer código que controlan; la parte Rust de 011 pasa a la Etapa 1; 012 depende de 001 Fases 1 y 2 y de `ipc.ts`; la Etapa 8 de 013 requiere la Etapa 4.
- **Constitución en los planes** (AN-41): cada `plan.md` verifica 1.12.1 y declara eficiencia (Art. XIII) y experto (Art. XX).
- **Menores**: `check:docs` es de 015 T008 (AN-40); CONTINGENCY y SPEC_COVERAGE quedan con tarea (AN-48); 013 T001 suma NC-013.8; el protocolo de drivers suma Java a los vectores comunes.

### 6. Orden interno de la Etapa 2
- 003 T012 audita en `security_event`, y la cadena HMAC necesita la clave de 008 T026, que va después. T012 usa un doble del registro hasta que existan T026 y 002 T013; la integración real la cierra 002 T013.
- El PDF se reparte en dos *crates* (012 T020): el maquetador genérico en `src/backend/shell/crates/` y lo que conoce el reporte en `app-crates/`.

## Consecuencias
- Se suman tareas y NC que hay que mantener sincronizadas; cada decisión cita su NC o tarea.
- La recuperación es más conservadora: en tablas que el Run no creó, más casos terminan en `manual_intervention_required`. Se acepta: la integridad va primero (Art. I).
- Con L2 activo, la puerta sobre el *staging* suma una lectura antes del intercambio. A cambio, el destino original queda intacto si la validación falla.
- Un Run vivo ya no se pausa con un comando de la CLI: hace falta mandar la señal al proceso dueño.
- Con el equipo, un commit puede quedar sin documentar dentro de su rama. La regla se cumple al fusionar.
- Los archivos congelados no se tocaron: los cambios entran como NC en el `spec.md` vigente y filas de `supersede.md`.

## Condición de revisión
Se revisa si (a) Gerardo no ratifica alguna NC o pide otra opción, (b) un Analyze posterior encuentra contradicciones que esta lista no cubría, (c) las pruebas de 007 T047 o 008 T029 muestran que una regla no se puede cumplir, o (d) `SKIP_DOCS` deja llegar código sin documentar a `gerardo`.

## Contradicciones encontradas
- El pedido ubica la identidad del lote en `001/contracts` y en «§13.5». No existe ninguna de las dos: la identidad (`BatchIdentity`) está en §9.10 (`007/implementation-details/recuperacion-idempotencia-y-rollback.md`) y §13 es el logging. La fila de `supersede.md` usa §9.10.
- El pedido dice que el comando generado lleva «solo `--schedule <id>`» y también que «`--not-after` queda solo para `once`». Se escribió así: la recurrencia lleva solo `--schedule <id>` y `once` puede sumar `--not-after`.
