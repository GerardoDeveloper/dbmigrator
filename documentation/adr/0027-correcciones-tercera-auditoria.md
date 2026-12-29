# ADR-0027: Correcciones de la tercera auditoría de la spec

> Para quién: quien necesite saber qué cambió después de la tercera auditoría del 2026-12-21, por qué se eligió cada opción y dónde quedó escrita cada regla. Hace falta haber leído `.specify/memory/constitution.md` (Arts. II, VII y XVIII) y `.specify/memory/supersede.md`.

**Estado**: Aceptado (2026-12-21) · **Decisor**: Gerardo: «aplicá los fix con lo recomendado». No cambia la constitución (sigue en 1.10.1).

## Contexto
Una tercera auditoría de la spec encontró 64 hallazgos: 0 N0 (bloqueantes), 11 N1, 33 N2 y 20 N3. Los N1 son contradicciones que dejaban una promesa de la spec imposible de cumplir: un TLS heredado que relaja a todo el proceso Go, un cuelgue que reanudaba un lote con `COMMIT` en vuelo, una parada de emergencia que un modal podía bloquear, o un modelo formal que siempre encontraría un contraejemplo. Los demás son huecos entre documentos (etapas, tareas sin dueño, restos de Electron) y erratas. Cada hallazgo traía una opción recomendada y Gerardo aprobó todas. Este ADR junta las decisiones por tema; el texto normativo vive en cada `spec.md`, en `supersede.md` y en los anexos.

## Opciones
1. **Corregir caso por caso, sin registro común.** Descartada: se pierde el hilo (por ejemplo, por qué la parada de emergencia toca a 009, 010 y 012 a la vez).
2. **Un ADR por tema.** Descartada: son decisiones chicas y acopladas; repetirían el mismo contexto.
3. **Un ADR resumen, con cada decisión apuntando a su NC o FR.** Elegida, igual que en ADR-0025.

## Decisión
Se aplican los 64 hallazgos con la opción recomendada. Se agrupan así. Las NC nuevas quedan «opción recomendada, pendiente de ratificar por Gerardo».

### 1. Integridad de lote y reanudación (H-03, H-08, H-11, H-38)
- **NC-001.14** (nueva): tras un cuelgue, el supervisor reinicia `engine` y reanuda solo si no queda ningún lote con `COMMIT` en vuelo. Si había lotes en `sent_unacked` o sin `CommitState` final, el Run pasa a `commit_uncertain` y no se reanuda automáticamente (NC-007.14, NC-011.7). Cubre 001 US2 AC4, 001 T025 y 007.
- **NC-007.19** (nueva): en un destino existente, la huella del destino se calcula por tabla emparejada y se recalcula antes de cada tabla y al reanudar. Un cambio da `TARGET_SCHEMA_CHANGED` por tabla y, en `run:start`, `PLAN_CHANGED` con `target_schema_changed`. El caso 5 de NC-007.12 (rango vacío) pasa a `manual_intervention_required` cuando la tabla es preexistente. NC-006.8 suma las estrategias de modo `existing` (por defecto `append`; `upsert`, `truncate_and_load`). 019 T003 cita NC-006.8 y NC-007.19, y 019 T020 deja de depender de ella. Tarea nueva: 007 T041.
- **NC-008.8 y NC-019.13**: L0 en un destino existente usa **las claves leídas del origen** con el filtro y el snapshot del Run, consultadas en el destino por lista de claves en trozos (como NC-007.16 (2)), sin acumular en memoria. Antes decían «las claves del ledger», pero el ledger no guarda claves por fila y sin ledger (`none`, sin permiso) no hay conjunto. Igual en ADR-0024 §7, 008 T027 y 019 T020.
- **NC-007.12 y NC-017.7**: al final del Run (o de cada delta) se eliminan las **filas** del Run; la tabla `_dbm_batch_ledger` la borra `results:dropOldTables` cuando queda vacía (NC-007.16). Antes decían «se elimina el ledger».
- **NC-003.5**: la credencial rotada durante un Run se usa **desde la próxima reanudación** (pausa y `ResumeRun`), no «en la próxima reconexión»: las credenciales viajan solo en `StartRun`, `ResumeRun` y `Connect` (NC-003.3, 011 FR-005). Tarea nueva: 003 T023.

### 2. Parada de emergencia, atajos y WebView (H-06, H-25 a H-29)
- La parada de emergencia tiene como tecla por defecto `Ctrl+Shift+F12` (009 T011). Al configurarla se valida contra el catálogo y contra `Ctrl+C/V/X/Z/Y/A`, y exige un modificador (010 FR-012).
- Tiene **ámbito global**: vale con un modal abierto y durante `isComposing` (IME), y abre su confirmación por encima del diálogo (010 FR-012, US6, T017).
- **Quién la registra**: el shell, con el plugin global-shortcut solo del lado Rust y sin permiso para el WebView; emite un evento que trae la ventana al frente y abre la confirmación (012 FR-001).
- La lista de atajos pasa de `Ctrl+/` a **`Shift+F1`**: en distribuciones es/latam la tecla `Slash` escribe «-» y `Ctrl+-` es el zoom del WebView (010 FR-012, US6, T018).
- Cada atajo capturado hace `preventDefault`; el shell desactiva las aceleradoras del navegador y la recarga (WebView2 `AreBrowserAcceleratorKeysEnabled=false`; `Alt+←` es `history.back`, F5 y `Ctrl+R` recargan). Fila nueva en la tabla de 012 FR-004.
- Un solo catálogo: 009 T011 registra su atajo en el catálogo de 010 FR-012; el catálogo y su servicio (T018, sin pantalla de ayuda) se adelantan a la tarea que primero lo necesite, con dependencia explícita (H-29).

### 3. Secretos, plataformas y procesos (H-07, H-12, H-24, H-31)
- **NC-012.9 y 012 FR-007/FR-018 (b)**: la clave maestra se entrega **una sola vez por proceso `core`**. Tras un reinicio de `core`, el shell la vuelve a leer del almacén del SO (o vuelve a pedir la contraseña maestra) y se la entrega una vez al `core` nuevo. «Sesión» ya no se usa.
- **H-12**: el mínimo de Linux es «Linux con WebKitGTK 4.1: Ubuntu 22.04/24.04, Debian 12/13, Fedora vigente» (NC-012.1); `supersede.md` suma la fila que reemplaza «glibc ≥ ~2.28, Ubuntu 20.04, Debian 11, Rocky 8».
- **H-24**: 001 FR-003, FR-011 y FR-019 dejan de nombrar APIs de Electron: rutas por la API de Tauri, `tauri-bridge` como único módulo con `@tauri-apps/api`, ventana y CSP al orden del shell (012 FR-004).
- **NC-012.10**: en Linux, para `engine` el respaldo es el watchdog en `worker_thread` (L-004) y, para los drivers Go y Java, la lectura de `stdin` en un hilo dedicado; `PR_SET_PDEATHSIG` queda solo para `core`.
- **012 T017** y la parte (b) de **T018** van en la Etapa 2, con 003 T011 (H-30).

### 4. Drivers y sidecars (H-01, H-02, H-04, H-14, H-15, H-23, H-37)
- **NC-005.5** (nueva): el TLS heredado de SQL Server corre en una **instancia dedicada de `dbm-driver-go`**, que `engine` lanza con `GODEBUG=tlsrsakex=1` (y `x509negativeserial=1` si la medición lo exige) solo en el entorno de ese proceso y `tlsmin=1.0` en el DSN. `GODEBUG` es de todo el proceso, así que con una sola instancia relajaría TLS para todas las conexiones. 011 FR-004 pasa a «un binario por lenguaje, una o más instancias». Prueba de AC4: otra conexión del mismo Run rechaza el intercambio de clave RSA. Tarea nueva: 011 T036.
- 005 FR-002 y AC5 aceptan SQL, NTLM, Kerberos o autenticación integrada (NC-003.2; 011 T030).
- **H-04**: los checks de RDS PostgreSQL van en `src/backend/plugins/postgres/preflight/`, detrás de un puerto genérico de preflight; `application/preflight/` solo orquesta (Art. II, `check:forbidden`).
- **H-14, H-15**: los vectores dorados son de TS, Go y Java (y del PDF en Rust para el modelo del reporte); `Probe`, túnel SSH y CA del almacén del SO cubren al sidecar Go **o** Java. Tarea nueva: 014 T023.
- **H-37**: un jar nuevo o cambiado se aplica reiniciando el sidecar Java, nunca en caliente ni con un Run activo que lo use (ADR-0015, 014 FR-004, T007).
- **H-23**: la matriz de lenguajes suma MongoDB (Go, ADR-0012, `mongo-driver/v2` 2.3.1; L-005) y dBase/FoxPro (por decidir con el marco, Etapa 10).

### 5. Integridad numérica y claves (H-33 a H-36; NC-008.1)
- **NC-008.1**: la clave HMAC del Run se genera en `core` y viaja a `engine` y a los sidecars Go **y Java**, como las credenciales. `CANONICAL_ENCODING.md` lo refleja (H-34).
- 008 T019: HMAC de digests y raíces con la clave del Run; firma del resumen y del reporte con la clave por instalación (NC-008.6).
- La codificación canónica se implementa tres veces (TS, Go y Java) y fija el NaN canónico: `0x7FF8000000000000` (`0x7FC00000` en float32). Una baja de ancho es LOSSY (NC-008.7): el origen se convierte al ancho del destino antes de codificar.

### 6. Verificación formal con `tla-ts` (H-09, H-10, H-32, H-39 a H-44, H-58, H-59)
- **NC-017.11 y 017 FR-025 (b)**: «sin huecos» pasa a un **supuesto declarado**: ninguna transacción del origen dura más que el margen de NC-017.2 (en SQL Server, `MIN_ACTIVE_ROWVERSION()` elimina el supuesto). El modelo acota la duración a ≤ margen y el reporte advierte que el supuesto no se verifica. Sin esto el modelo siempre encuentra el contraejemplo y no se puede debilitar la propiedad (CLAUDE.md lo prohíbe).
- **015 FR-043 y NC-015.1**: el fixture con el fallo va en `src/backend/tla-tsTest/fixtures/` y corre como **prueba negativa** (pasa solo si `tla` devuelve 11 a 14); los modelos reales deben devolver 0. `make test-tla` termina distinto de 0 e imprime el código de `tla` de cada modelo que falla. Se agrega el código **124** (tiempo agotado: error del modelo, se achica o se parte); el tope de 60 s es fijo. La justificación de la carpeta se corrigió (la raíz no rompe FR-007a) y `tests/tla-tsTest/` queda como alternativa para la ratificación.
- `make test-tla` entra al `Makefile` como stub pendiente de 015 T034 (en `.PHONY`, ayuda y `pending.sh`).
- 007 T040 depende de 015 T034 y de 007 T028, T034 y T035; el modelo incluye la consulta del ledger por `idempotency_key` al reanudar. 016 FR-046 (b): la CLI nunca se termina por una señal propia a mitad de un `COMMIT`; una muerte externa deja el lote `commit_uncertain`.

### 7. Etapas, tareas y erratas (H-05, H-13, H-16 a H-22, H-45 a H-57, H-60 a H-64)
- **H-05**: 010 T019 (`dbm-tabs`) pasa a la Etapa 1 con T016; la Etapa 6 de 010 es «T006–T015, T017 y T018».
- 001 FR-009 elige patrones por problema según el Art. XVIII (§4.5 es un catálogo orientativo); 001 T052 habla de las 19 features. 003 US4 AC3: se escribe el nombre exacto de la base destino y, si además es destructiva, se mantiene el botón 3 s (NC-003.1).
- **NC-004.6**: MongoDB queda «ajustado por `supersede.md`»: obligatorio en la Etapa 10. 005 y 006: etiquetas de historia corregidas y APIs de `tedious` reemplazadas por las de `go-mssqldb`.
- 002: las columnas `batch` ya no son «opcionales» (NC-002.3); `supersede.md` suma la fila para el `data-model.md` congelado.
- 018 T004 crea `ObjectPair` directamente en `domain/pairing/`; 019 T005 solo agrega `pairOrigin`.
- `supersede.md`: `PhaseCode` de **12** valores. Constitución citada como 1.10.1 en los `plan.md`.
- `DECISIONS.md`: ADR-0023 y ADR-0027 en el índice, tres filas que estaban fuera de la tabla movidas adentro y recuento de ratificaciones corregido (181 NC, 112 pendientes; método en ese archivo).

### Addendum 2026-12-28: snapshot del Run (NC-008.8, NC-019.13, ADR-0030)
Donde arriba dice «con el filtro y el snapshot del Run», vale «las claves tal como se leyeron en cada chunk, con el filtro del Run». En `per_chunk` no hay un snapshot único. El texto de arriba queda como registro.

## Consecuencias
- Cuatro tareas nuevas (011 T036, 014 T023, 003 T023, 007 T041) y tres NC nuevas (NC-001.14, NC-005.5, NC-007.19) que mantener sincronizadas; cada decisión cita su NC o FR.
- Costo: una segunda instancia de `dbm-driver-go` para los perfiles heredados (más memoria y un proceso más que supervisar) y un `GODEBUG` que solo existe en ese proceso.
- Un cuelgue con un lote en vuelo ya no se reanuda solo: exige a una persona. A cambio, desaparece la posibilidad de una escritura doble.
- El modelo de marcas de agua queda verificable, con un supuesto explícito sobre la duración de las transacciones. Riesgo residual: un origen con transacciones más largas que el margen pierde filas en el incremental por `watermark`; el reporte lo advierte.
- Los archivos congelados no se tocaron: los cambios entran como NC en el `spec.md` vigente y filas de `supersede.md`.

## Condición de revisión
Se revisa si (a) la medición de 011 T035 muestra que `x509negativeserial` también hace falta o que Go cambia el manejo de `tlsrsakex`, (b) una auditoría posterior encuentra contradicciones nuevas entre la constitución y los `spec.md` que esta lista no cubría, (c) el shell no puede registrar el atajo global en algún entorno de escritorio (por ejemplo, Wayland), o (d) Gerardo cambia alguna de las opciones aplicadas o decide mover `src/backend/tla-tsTest/` a `tests/tla-tsTest/`.

## Contradicciones encontradas
Ninguna por parte del grupo que escribió este ADR. Los textos de las carpetas de las features se corrigieron en paralelo por otros agentes y se citan aquí por su ID; si algún ID o ubicación final difiere, manda el `spec.md` correspondiente. Dos puntos para confirmar: 003 T023 se escribe en la Etapa 2 pero su prueba de reanudación se cierra en la Etapa 4 (depende de la reanudación de 007), y 007 T041 va en la Etapa 5 porque depende de 007 T030.
