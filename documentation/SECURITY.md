# Seguridad de DBMigrator

**Para quién**: quien revisa la seguridad del producto y quien implementa un control.
**Qué supone**: conocer OWASP ASVS, TLS y el manejo de secretos.
**Para qué**: asociar cada control con su estado y con la prueba que lo verifica. **Una fila sin prueba no cuenta como control cubierto.**
**Cubre**: 015 T017 (FR-018) y 001 T032 (tabla FR-004 de la [feature 012](specs/012-shell-tauri-y-sidecar-node/spec.md)).

## Cómo leerlo

| Estado | Significa |
|---|---|
| Cubierto | Hay una prueba de hoy que ejerce el control descripto en la fila |
| Parcial | Se prueba solo una parte, o corre un control que no tiene prueba propia |
| Pendiente | No hay prueba. La fila dice qué tarea la trae, o «sin tarea» |
| No aplica | El control no tiene sentido en esta app. La fila dice por qué |

- El estado sale de leer las pruebas. Esta versión no las ejecutó: la evidencia de corridas está en [PROGRESS.md](PROGRESS.md).
- El shell de Tauri (`src/backend/shell/`) todavía no existe en `gerardo`. Sus controles están pendientes. Los *spikes* no cuentan.
- Las pruebas de permisos y de procesos valen para Linux. En Windows no están verificadas.
- `csp.spec.ts` corre con `make test-e2e-web`. No entra en `make verify` ni en [ci.yml](../.github/workflows/ci.yml).

Resumen: de 55 filas, **13 cubiertas, 16 parciales, 25 pendientes y 1 no aplica**.

## Límite de confianza

```mermaid
flowchart LR
  UI[WebView: Angular] -->|comandos tipados, pendiente 012| SH[Shell Rust, pendiente]
  SH -->|tramas| CORE[core: valida con Zod]
  CORE -->|tramas| ENG[engine]
  ENG -->|pendiente 011 y 014| DRV[sidecars de drivers]
  DRV -->|TLS, pendiente| DB[(bases)]
```

## Controles de la tabla FR-004 (001 T032)

| ID | Control en Tauri | Aplica | Estado | Prueba o tarea |
|---|---|---|---|---|
| F-01 | WebView sin Node | Sí | Pendiente | 001 T028 y T030, 012 T001 |
| F-02 | Lista cerrada de comandos y capacidades mínimas | Sí | Parcial | [depcruise][dc]: la API de Tauri solo entra por el puente. Faltan comandos y capacidades: 012 T004, 001 T030 |
| F-03 | Un comando tipado por canal; `core` revalida con Zod | Sí | Parcial | `core`: [safeHandler][sh], [router][rt]. Shell: 012 T004 |
| F-04 | CSP estricta | Sí | Parcial | [csp.spec][csp]: build real en Chromium con una CSP escrita en la prueba. Faltan `tauri.conf.json` y el WebView: 012 T001, 001 T028 |
| F-05 | Navegación, ventanas nuevas y permisos bloqueados | Sí | Pendiente | 001 T028 y T030 |
| F-06 | Protocolo propio que sirve el *build*, sin servidor remoto | Sí | Pendiente | 012 T001, 001 T030 |
| F-07 | *Fuses* de Electron | No: Electron ya no se usa; lo reemplazan D-06 y S-01 | No aplica | No lleva prueba |
| F-08 | Instancia única | Sí | Parcial | `core` bloquea la carpeta de datos: [bloqueo][il], [dos procesos][inst]. Falta la ventana del shell: 001 T030 |
| F-09 | Sin DevTools en producción | Sí | Pendiente | 001 T028 y T030: la [salida de la Fase 1 de la 012](specs/012-shell-tauri-y-sidecar-node/tasks.md) les asigna los E2E por fila de FR-004 |
| F-10 | Aceleradoras del navegador y recarga desactivadas | Sí | Pendiente | 001 T028 y T030, por la misma salida de la 012; 010 T018 |

## Entrada y salida

| ID | Control | Aplica | Estado | Prueba o tarea |
|---|---|---|---|---|
| V-01 | `core` valida cada pedido y respuesta; rechaza canales desconocidos; no repite valores ni *stack* | Sí | Cubierto | [safeHandler][sh], [adversarial][sha], [router][rt] |
| V-02 | El shell valida el esquema antes de reenviar | Sí | Pendiente | 012 T004 |
| V-03 | Tramas con marca y tamaño máximo; una inválida corta el canal | Sí (lado TypeScript) | Cubierto | [decoder][dec], [adversarial][fra], [canal][chn] |
| V-04 | `stdout` es solo del protocolo | Sí | Cubierto | [guarda][sg], [procesos][sp], [lint][eps] |
| V-05 | Topes de recursos: pedidos en curso y tasa de `log:write` | Sí | Cubierto | [cupos][rs], [tasa][lw] |
| V-06 | Nombres de archivo sin separadores de ruta | Sí: exportaciones y reportes | Parcial | [función][fn]: todavía nadie la usa |
| V-07 | SQL parametrizado en la App DB | Sí | Parcial | El código usa `?`. No hay prueba con entrada hostil (sin tarea) |
| V-08 | SQL sobre bases migradas: valores parametrizados y `quoteIdent` | Sí | Pendiente | 007 T028. Ninguna tarea de la 004 nombra `quoteIdent` |
| V-09 | Escape de datos de la base en el reporte HTML | Sí: nombres y errores vienen de la base | Pendiente | Sin tarea: la spec 002 no lo pide; falta aclararlo en la 002 antes de su implementación (Etapa 2). 002 T019 solo prueba canarios |
| V-10 | CSV sin inyección de fórmulas al abrirlo en una planilla | Sí: reporte y traza | Pendiente | Sin tarea: la spec 002 no lo pide; falta aclararlo en la 002 antes de su implementación (Etapa 2) |

## Secretos y datos

| ID | Control | Aplica | Estado | Prueba o tarea |
|---|---|---|---|---|
| S-01 | Entorno mínimo por hijo; sin secretos en `argv`, entorno ni `stderr` | Sí | Parcial | `core` a `engine`: [canarios][sp], [lanzador][cpl]. Shell y drivers: 012 T006 |
| S-02 | Los logs redactan secretos y no serializan objetos ajenos | Sí | Cubierto | [redacción][rdl], [logger][rd], [adversarial][pla] |
| S-03 | `core` redacta el `stderr` de `engine` antes de registrarlo | Sí | Pendiente | 012 T006 |
| S-04 | Bóveda: cifrado, contraseña maestra, bloqueo por inactividad | Sí | Pendiente | 003 T011, T012 y T025. Hoy hay un doble siempre bloqueado |
| S-05 | El shell entrega la clave maestra una vez y la pone en cero | Sí | Pendiente | 012 T019, T017 y T018b |
| S-06 | Canarios de punta a punta: App DB, logs, trazas, reportes, DOM e IPC | Sí | Pendiente | 003 T006, 002 T019 |
| S-07 | Paquete de diagnóstico sin secretos | Sí | Pendiente | 002 T031 |
| S-08 | Datos y logs solo para el dueño (`0600` y `0700`) | Sí | Cubierto (Linux) | [App DB][adb], [logs][cpr], [carpeta y enlaces][il] |
| S-09 | Sin secretos en el repositorio | Sí | Cubierto | gitleaks sobre la historia y el árbol de trabajo en [verify.sh][ver], y sobre la historia en el job `secrets-scan` de [ci.yml](../.github/workflows/ci.yml). Pruebas con un secreto sembrado: [siembra][tss] y [adversarial][tssa] |

## Comunicaciones y criptografía

| ID | Control | Aplica | Estado | Prueba o tarea |
|---|---|---|---|---|
| C-01 | TLS `verify-full` por defecto; degradar se confirma y se audita | Sí | Pendiente | 003 T013 y T014; 005 T017; 011 T036 |
| C-02 | Prohibido `NODE_TLS_REJECT_UNAUTHORIZED=0` (003, historia 3) | Sí | Pendiente | 003 T026. Hoy `check:forbidden` no lo busca |
| C-03 | CA del almacén del sistema | Sí | Pendiente | 003 T022 |
| C-04 | Túnel SSH con verificación de *host key* | Sí | Pendiente | 003 T017 y T018 |
| C-05 | HMAC de la traza y firma de reportes | Sí | Pendiente | 008 T026; 002 T004, T013 y T025 |
| C-06 | Sin email ni datos personales en `User-Agent`, cabeceras o URL | Sí | Parcial | [literales][pri]. Falta mirar las cabeceras reales del updater: 012 T021 |

## Autorización, errores y auditoría

| ID | Control | Aplica | Estado | Prueba o tarea |
|---|---|---|---|---|
| A-01 | Toda operación que cambia una base pide permiso a un servicio central | Sí | Parcial | [política][rla], [compilador][opa]. Aún no hay operaciones ni registro real: 002 |
| A-02 | Origen siempre de solo lectura | Sí | Pendiente | 003 T019 |
| A-03 | Confirmación proporcional antes de escribir | Sí | Pendiente | 003 T015 y T016 |
| A-04 | Eventos de seguridad en `security_event` | Sí | Pendiente | 003 T012, 002 T037 |
| L-01 | Una falla de arranque se informa con código, sin rutas, y deshace lo hecho | Sí | Cubierto | [arranque][stu], [pila][und] |
| L-02 | Un error de la UI no lleva secretos a la consola | Sí | Cubierto | [errores][dse] |
| L-03 | Ningún proceso queda huérfano | Sí | Parcial | [`core` y `engine`][orp]. Shell: 012 T005 |

## Cadena de suministro, publicación y servidores de prueba

| ID | Control | Aplica | Estado | Prueba o tarea |
|---|---|---|---|---|
| D-01 | `npm ci` con *lock* y sin scripts no permitidos | Sí | Cubierto | [prueba de npm][npm] |
| D-02 | Crates: avisos, licencias y orígenes (`cargo deny`) | Sí | Parcial | [verify-rust.sh][vr] con [deny.toml][deny]; todavía no hay *workspace* |
| D-03 | Dependencias vulnerables | Sí | Parcial | OSV-Scanner sobre cada `package-lock.json` en [verify.sh][ver], con base sin conexión y excepciones acotadas ([siembra][tos] y [adversarial][tosa]). Además, OSV en [security.yml][sec] y Trivy en [ci.yml](../.github/workflows/ci.yml). Go, Rust y Java quedan pendientes: se suman con su primer manifiesto (015 T027) |
| D-04 | Análisis estático de seguridad (SAST) | Sí | Parcial | CodeQL en [security.yml](../.github/workflows/security.yml), para Actions, TypeScript, Go, Java y Rust. Solo corre si el repositorio es público o si `HAS_GHAS` vale `true`; en un repo privado sin GHAS queda saltado. Sin prueba propia (015 T018) |
| D-05 | SBOM CycloneDX y procedencia | Sí | Parcial | SBOM del repositorio en el trabajo `scan-images` de [ci.yml](../.github/workflows/ci.yml), guardado 30 días como `sbom-repositorio`. El de la publicación lo declara [release.yml][rel]. Sin prueba propia (015 T018) |
| D-06 | Manifiesto de *hashes* de todo lo que se ejecuta o carga | Sí | Pendiente | 012 T010 |
| D-07 | Instaladores y updater firmados | Sí | Pendiente | 012 T011 y T021. Las claves son de una persona |
| D-08 | Workflows con acciones fijadas y revisados | Sí | Parcial | zizmor en [ci.yml](../.github/workflows/ci.yml); sin prueba propia |
| D-09 | Escaneo de imágenes y configuración | Sí | Parcial | Trivy en [ci.yml](../.github/workflows/ci.yml); sin prueba propia |
| D-10 | Los agentes no pueden publicar ni firmar | Sí | Cubierto | [prueba de bloqueos][den] |
| D-11 | Las pruebas nunca usan AWS real | Sí | Cubierto | [prueba de la guarda][aws] |
| D-12 | Política IAM de publicación (por ejemplo, sin borrar objetos) | Sí: releases | Cubierto | `make verify` corre [scripts/iamcheck](../scripts/iamcheck/README.md) sobre `infra/aws/` (análisis estático de la política, con pruebas de fallas sembradas). Trivy (`misconfig`) también analiza `infra/aws/` en [ci.yml](../.github/workflows/ci.yml). La cuenta real de AWS la comprueba una persona. AWS Emulator no evalúa IAM (015 FR-028) |
| D-13 | Servidores de prueba endurecidos según CIS | Sí, solo pruebas | Pendiente | 015 T012 a T016 |

## Mapeo a OWASP ASVS 5.0, nivel 2

Se agrupa por capítulo, con palabras. Los números de capítulo y de requisito **se completan con el texto oficial**: el repositorio no lo tiene. La tabla por requisito la cierra 001 T057.

| Tema del capítulo | Aplica | Filas |
|---|---|---|
| Codificación y saneamiento | Sí | V-06 a V-10 |
| Validación y lógica de negocio | Sí | V-01, V-02, V-05, A-01, A-03 |
| Seguridad del *frontend* web | Sí, sobre el WebView | F-01 a F-06, F-09, F-10. No aplican cookies ni cabeceras de un servidor propio |
| API y servicios web | No como HTTP: no hay servidor. El IPC local se cubre en validación | V-01 a V-03 |
| Manejo de archivos | Sí | V-06, V-10, S-08 |
| Autenticación | Parcial: no hay cuentas de usuario. Sí la contraseña maestra y las credenciales hacia las bases | S-04, S-05 |
| Sesiones | No: app local de un usuario, sin sesiones de red | Sin filas |
| Autorización | Sí, sobre operaciones (no hay roles de usuario) | A-01, A-02 |
| *Tokens* autocontenidos | No: la app no emite ni valida *tokens* | Sin filas |
| OAuth y OIDC en la app | No: la app no inicia sesión contra un proveedor. El OIDC de CI es de la publicación | D-12 |
| Criptografía | Sí | S-04, C-05 |
| Comunicaciones seguras | Sí | C-01 a C-04 |
| Configuración | Sí | S-01, F-02, D-08, D-09, D-13 |
| Protección de datos | Sí | S-01 a S-09, C-06 |
| Código y arquitectura seguros | Sí | D-01 a D-07. Las capas se controlan con [depcruise][dc] |
| Registro de seguridad y errores | Sí | S-02, A-04, L-01 a L-03 |
| WebRTC | No: la app no usa WebRTC | Sin filas |

## Mapeo a OWASP Top 10:2025

Por tema. El número se cita solo si figura en el repositorio (A03 y A10); el resto se completa con la lista oficial.

| Tema | Filas | Qué falta |
|---|---|---|
| Control de acceso | V-01, A-01, A-02, F-02 | Origen de solo lectura y comandos del shell |
| Configuración de seguridad | F-04, F-05, F-09, S-08, D-13 | Casi todo el endurecimiento del shell |
| A03: cadena de suministro | D-01 a D-10 | SAST, SBOM, manifiesto y firma |
| Fallas criptográficas | S-04, C-01, C-05 | Todo: la bóveda y TLS no existen |
| Inyección | V-07 a V-10, F-04 | `quoteIdent`, HTML y CSV |
| Diseño inseguro | V-03, A-01, A-03 | Confirmación proporcional |
| Fallas de autenticación | S-04, S-05 | Bóveda y entrega de la clave |
| Integridad de software y datos | D-06, D-07, C-05 | Todo |
| Registro y alertas de seguridad | S-02, A-04 | `security_event` |
| A10: condiciones excepcionales | V-03, L-01 a L-03 | Huérfanos con el shell real |

## Mapeo a CWE

Son debilidades relevantes para esta app. Su presencia y su orden en el CWE Top 25 vigente **se confirman con la lista oficial**. La revisión completa es de 001 T057.

| CWE | Debilidad | Filas | Estado |
|---|---|---|---|
| CWE-20 | Validación de entrada insuficiente | V-01, V-02, V-03 | Parcial |
| CWE-22 | Recorrido de rutas | V-06 | Parcial |
| CWE-78 | Inyección de comandos | El único `spawn` pasa los argumentos como lista, sin *shell* ([lanzador][cpl]) | Parcial: no hay prueba con metacaracteres |
| CWE-79 | *Cross-site scripting* | F-04, V-09 | Parcial |
| CWE-89 | Inyección SQL | V-07, V-08 | Parcial |
| CWE-94 | Inyección de código | F-04 (CSP sin `unsafe-eval`) | Parcial |
| CWE-209 | Detalle sensible en mensajes de error | V-01, L-01 | Cubierto en `core` |
| CWE-295 | Validación de certificados | C-01 a C-03 | Pendiente |
| CWE-319 | Envío de datos sin cifrar | C-01 | Pendiente |
| CWE-400 | Consumo de recursos sin tope | V-03, V-05 | Cubierto en TypeScript |
| CWE-502 | Deserialización de datos no confiables | V-01, V-03 | Parcial: faltan los sidecars |
| CWE-532 | Secretos en logs | S-02, S-03 | Parcial |
| CWE-732 | Permisos incorrectos | S-08 | Cubierto en Linux |
| CWE-798 | Credenciales en el código | S-09 | Parcial |
| CWE-862 | Falta de autorización | A-01 | Parcial |
| CWE-1236 | Inyección de fórmulas en CSV | V-10 | Pendiente |

Las debilidades de memoria (desbordes, uso después de liberar) dependen de TypeScript, Go, Java y Rust, que las evitan por el lenguaje. Los módulos nativos, como SQLite, se cubren actualizando dependencias (D-03). CSRF no aplica: no hay servidor web.

## Huecos sin tarea

| Filas | Qué falta |
|---|---|
| V-09, V-10 | La spec 002 no pide el escape del HTML ni neutralizar fórmulas en CSV. Falta aclararlo en la 002 antes de su implementación (Etapa 2) |
| V-07 | Prueba de la App DB con entrada hostil |
| F-04 | Correr las pruebas web (`make test-e2e-web`) en CI |

## Contradicciones encontradas

1. El Art. XVI de la constitución todavía dice que este documento está «pendiente: 015 T017».

[sh]: ../tests/unit/main/ipc/safeHandler.test.ts
[sha]: ../tests/unit/main/ipc/safeHandler.adversarial.test.ts
[rt]: ../tests/unit/main/ipc/router.test.ts
[csp]: ../tests/e2e/csp.spec.ts
[dc]: ../tests/unit/tooling/depcruise.test.ts
[il]: ../tests/unit/infrastructure/app-db/instanceLock.native.test.ts
[inst]: ../tests/unit/main/lifecycle/instance.process.test.ts
[dec]: ../tests/unit/lib/framing/decoder.test.ts
[fra]: ../tests/unit/lib/framing/framing.adversarial.test.ts
[chn]: ../tests/unit/infrastructure/system/FramedJsonChannel.adversarial.test.ts
[sg]: ../tests/unit/infrastructure/system/StdoutGuard.test.ts
[sp]: ../tests/unit/main/sidecars.process.adversarial.test.ts
[eps]: ../tests/unit/tooling/eslint-protocol-stdout.test.ts
[rs]: ../tests/unit/main/request-slots.test.ts
[lw]: ../tests/unit/main/ipc/controllers/log-write.test.ts
[fn]: ../tests/unit/lib/file-name/file-name.test.ts
[cpl]: ../tests/unit/infrastructure/system/ChildProcessLauncher.test.ts
[rdl]: ../tests/unit/lib/redaction/redaction.test.ts
[rd]: ../tests/unit/infrastructure/logging/redact.test.ts
[pla]: ../tests/unit/infrastructure/logging/PinoLogger.adversarial.test.ts
[adb]: ../tests/unit/infrastructure/app-db/openAppDb.native.test.ts
[cpr]: ../tests/unit/infrastructure/logging/createProcessLogging.test.ts
[pri]: ../tests/unit/tooling/check-forbidden.privacy.test.ts
[rla]: ../tests/unit/application/policies/RuleListAuthorizer.test.ts
[opa]: ../tests/unit/tooling/operation-authorization.compile.test.ts
[stu]: ../tests/unit/main/lifecycle/startup.adversarial.native.test.ts
[und]: ../tests/unit/main/lifecycle/undo-stack.test.ts
[dse]: ../src/frontend/app/errors/describe-error.adversarial.spec.ts
[orp]: ../tests/unit/main/orphans.process.test.ts
[npm]: ../scripts/dev/test-npm-run.sh
[vr]: ../scripts/dev/verify-rust.sh
[deny]: ../scripts/rust/deny.toml
[sec]: ../.github/workflows/security.yml
[rel]: ../.github/workflows/release.yml
[den]: ../scripts/dev/test-check-claude-deny.sh
[aws]: ../scripts/ci/test-aws-guard.sh
[ver]: ../scripts/dev/verify.sh
[tss]: ../scripts/dev/test-secrets-scan.sh
[tssa]: ../scripts/dev/test-secrets-scan-adversarial.sh
[tos]: ../scripts/dev/test-osv-scan.sh
[tosa]: ../scripts/dev/test-osv-scan-adversarial.sh
