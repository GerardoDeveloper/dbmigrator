# Especificación de Feature: Fundación de la plataforma

**Rama de feature**: `001-fundacion-plataforma`
**Creada**: 2026-12-12
**Estado**: Borrador
**Entrada**: Conversión de *DBMigrator — Especificación de Ejecución v5.1.0* (§2, §3, §3.4, §4, §5, §10.1, §10.9, §12, §13, §14, §16, §17, §26; Fases 0, 1, 13 y 15 de §18)

> Esta feature es habilitadora: sus «usuarios» son el equipo de desarrollo, quien opera la herramienta y el CI. Define el esqueleto sobre el que se montan las demás features (002–010).

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Esqueleto con arquitectura verificada automáticamente (Prioridad: P1)

Como desarrollador quiero un andamiaje de aplicación de escritorio con capas y límites verificados por herramientas, para que ninguna violación de la arquitectura llegue a la rama principal.

**Por qué esta prioridad**: todas las features dependen de que la regla de dependencia y el aislamiento de procesos existan desde el día 0.

**Prueba independiente**: `npm run dev` abre la ventana, el proceso motor envía *heartbeat*, y un `import` prohibido entre capas hace fallar el CI.

**Escenarios de aceptación**:
1. **Dado** un repositorio recién creado, **cuando** ejecuto `npm run dev`, **entonces** se abre la ventana principal y el proceso motor (sidecar `engine` vacío) emite latidos cada 2 s.
2. **Dado** un archivo de `domain` que importa un driver o `@tauri-apps/api`, **cuando** corre `npm run depcruise`, **entonces** el comando falla indicando la regla violada.
3. **Dado** código fuera de `src/backend/plugins` con `if (engine === 'postgres')` o un `import` de driver, **cuando** corre el lint, **entonces** falla.
4. **Dado** el proyecto en Windows y en Linux, **cuando** ejecuto los scripts de distribución, **entonces** se generan los instaladores de cada plataforma.

---

### Historia de usuario 2 — La falla del motor no tumba la aplicación (Prioridad: P1)

Como operador quiero que el procesamiento de datos corra en un proceso aislado, para que un fallo de un driver nativo, un OOM o una recarga de la UI no interrumpan la aplicación ni dejen un estado desconocido.

**Por qué esta prioridad**: sin aislamiento no hay reanudación segura (007) ni robustez (§15).

**Prueba independiente**: matar el proceso motor deja viva la UI; recargar el renderer no afecta al motor.

**Escenarios de aceptación**:
1. **Dado** el proceso motor en ejecución, **cuando** el proceso termina abruptamente, **entonces** main y la UI siguen vivos y el supervisor lo detecta.
2. **Dado** un WebView que se cierra o queda sin respuesta (el equivalente Tauri de `render-process-gone`), **cuando** el shell lo detecta y recrea la ventana, **entonces** la UI se resincroniza con el estado del Run que sigue en `core` (feature 012: el shell supervisa; el Run vive en `core`/`engine`).
3. **Dado** el motor y `core` comunicándose por tubería enmarcada, **cuando** llega un mensaje con forma o versión de protocolo inválida, **entonces** se rechaza y se registra.
4. **Dado** un proceso motor que deja de enviar heartbeat (cada 2 s) durante 30 s, **cuando** el supervisor lo detecta, **entonces** lo considera colgado, lo termina y lo reinicia para reanudar desde el último checkpoint; se admiten como máximo 3 reinicios en 30 minutos (§15.4). Si todos los lotes están en estado final, el supervisor pide `running|throttled|validating → resuming → running`, sin pasar por `recovery_required` (NC-007.22). Si había lotes en `sent_unacked` o sin `CommitState` final, el Run pasa a `commit_uncertain` y no se reanuda automáticamente (NC-007.14, NC-011.7; NC-001.14) (ajustado 2026-12-28, Analyze, AN-10).

---

### Historia de usuario 3 — WebView endurecido por defecto (Tauri; reemplaza el hardening de Electron, feature 012) (Prioridad: P1)

Como responsable de seguridad quiero que la aplicación aplique el hardening completo del WebView desde el inicio (feature 012), para que el renderer no pueda acceder a Node, a secretos ni a recursos del sistema.

**Prueba independiente**: tests E2E de la tabla FR-004 de la feature 012; en el WebView no existen `window.require`, `process` ni acceso a Node.

**Escenarios de aceptación**:
1. **Dado** la app construida, **cuando** se ejecutan los tests de la tabla FR-004 de la feature 012, **entonces** todos pasan (reemplaza §10.1).
2. **Dado** un canal IPC no registrado o un payload inválido, **cuando** el renderer lo invoca, **entonces** se rechaza con `{ ok:false, error }` sin *stack trace*.
3. **Dado** un intento de navegación externa o de abrir una ventana, **cuando** ocurre, **entonces** se deniega salvo URLs `https:` en la lista blanca.

---

### Historia de usuario 4 — Puertas de calidad automáticas (Prioridad: P2)

Como equipo quiero que lint, tipos, dependencias, código muerto, prohibiciones, tests, inventario de tests, cobertura y *mutation score* corran automáticamente, para que «hecho» signifique «verificado con evidencia».

**Prueba independiente**: `make verify` y el pipeline de PR fallan ante `TODO`, `.only`, `console.log`, `@ts-ignore`, símbolos sin test o cobertura bajo umbral.

**Escenarios de aceptación**:
1. **Dado** un símbolo exportado sin ningún test que lo referencie, **cuando** corre `npm run test:inventory`, **entonces** falla y `documentation/TEST_MATRIX.md` lo lista.
2. **Dado** un PR, **cuando** corre el CI, **entonces** ejecuta lint, typecheck, depcruise, knip, unit, contract (PG y SQLite), inventario, build y E2E de humo.
3. **Dado** una capa bajo su umbral de cobertura o *mutation score* (§16.8), **cuando** corre el CI, **entonces** falla.

---

### Historia de usuario 5 — Instaladores firmados y verificables (Prioridad: P2)

Como usuario final quiero instalar la herramienta en Windows o Linux (x64/ARM64) con paquetes firmados, *checksums* y SBOM, para confiar en lo que instalo.

**Prueba independiente**: el *release* falla si no pasan la firma, el `npm audit --omit=dev`, el *smoke test* de instalación, arranque y desinstalación.

**Escenarios de aceptación**:
1. **Dado** un tag `v*`, **cuando** corre `release.yml`, **entonces** se construyen los artefactos por SO/arquitectura, se firman, se publican con SHA-256 y SBOM CycloneDX como borrador.
2. **Dado** el AppImage, **cuando** se prueba en Ubuntu 22.04/24.04, Debian 12/13 y la Fedora vigente (Linux con WebKitGTK 4.1, NC-012.1), **entonces** arranca y muestra la ventana.
3. **Dado** la app empaquetada, **cuando** se ejecuta un Run de prueba, **entonces** los *entrypoints* del motor y de los workers se resuelven desde `out/`.

---

### Historia de usuario 6 — Arranque, actualización y cierre seguros (Prioridad: P3)

Como usuario quiero que la app arranque en un orden seguro, migre sus bases internas hacia adelante sin riesgo, ofrezca reanudar una migración interrumpida y cierre sin perder checkpoints.

**Prueba independiente**: arrancar con una migración de esquema fallida deja la base intacta; abrir una base más nueva no la modifica.

**Escenarios de aceptación**:
1. **Dado** una segunda instancia de la app, **cuando** se lanza, **entonces** enfoca la primera y sale.
2. **Dado** una migración de esquema de App DB/TraceStore que falla, **cuando** arranca la app, **entonces** muestra un diálogo claro y la base queda intacta (existe copia `*.bak-<versión>`).
3. **Dado** una base de una versión más nueva (*downgrade*), **cuando** se abre, **entonces** la app no la modifica y lo informa.
4. **Dado** un Run activo, **cuando** el usuario cierra la ventana, **entonces** se pausa con checkpoint, se espera el `Ack` final (máx. 15 s), se cierran conexiones y se hace *flush* de logs.
5. **Dado** Runs no terminales, **cuando** hay una actualización disponible, **entonces** se bloquea la actualización y se informa en Configuración.

---

### Historia de usuario 7 — Logs técnicos por proceso sin secretos (Prioridad: P3)

Como operador quiero logs JSON por proceso y por Run con redacción obligatoria de secretos, para diagnosticar sin exponer credenciales ni datos de filas.

**Escenarios de aceptación**:
1. **Dado** un log que contiene `password`, `secret`, `token` o `connectionString`, **cuando** se escribe, **entonces** el valor aparece redactado.
2. **Dado** un Run, **cuando** se consulta `logs/runs/<runId>.log`, **entonces** contiene los campos estándar (`ts, level, process, runId, phase, table, chunkId, msg, durationMs, rows, correlationId`).

### Casos límite

- ¿Qué pasa en Linux sin *keyring* (almacén de claves del SO ausente o débil; NC-012.2)? → se exige contraseña maestra (feature 003).
- ¿Qué pasa en Wayland (sin `globalShortcut`) o en escritorios sin bandeja del sistema? → degradación documentada: atajo dentro de la ventana y «minimizar» en lugar de «bandeja».
- ¿Qué pasa si el módulo nativo `better-sqlite3` se compiló con un Node distinto al empaquetado como sidecar (`NODE_MODULE_VERSION`)? → se reconstruye con el Node fijado; los tests nativos corren con ese mismo Node (feature 012).
- ¿Qué pasa si `main` muere durante un Run? → el motor pierde los `Ack`, se detiene en el próximo límite de lote con rollback del lote en curso y termina; al reabrir se ofrece reanudar.
- ¿Qué pasa si un `Ack` de persistencia no llega en 10 s? → el motor pausa en el próximo límite de lote.
- (Retirado por la feature 012: con Tauri no existe *preload*.)
- ¿Qué pasa con rutas Windows/Linux, nombres reservados de Windows (`CON`, `NUL`) y finales de línea? → reglas de §3.3.

## Requisitos *(obligatorio)*

### Requisitos funcionales

**Plataforma y compatibilidad**
- **FR-001**: El sistema DEBE ser una aplicación de escritorio multiplataforma para Windows 10 (1809+), Windows 11 y Windows Server 2016/2019/2022/2025 (x64 y ARM64) y Linux con WebKitGTK 4.1: Ubuntu 22.04/24.04, Debian 12/13 y Fedora vigente (NC-012.1) (x64 y ARM64), con soporte de Wayland y X11. [§3.1–3.2]
- **FR-002**: El sistema NO DEBE declarar soporte para Windows 7/8/8.1 ni para distribuciones con musl; solo se declara soportado lo que pasa la matriz de CI. [§3.1–3.2, §28.3 #35]
- **FR-003**: El código DEBE cumplir las reglas multiplataforma de §3.3 (rutas con `path`, directorios de la app vía la API de rutas de Tauri, `eol=lf`, nombres de archivo sanitizados, sin *shell*, módulos nativos reconstruidos por plataforma). El saneamiento de nombres de archivo lo implementa y prueba 001 T060. [§3.3]

**Stack y versionado**
- **FR-004**: El proyecto DEBE fijar versiones exactas (sin `^`) de Node.js, Tauri (y su CLI), la toolchain de Rust, TypeScript, Angular y dependencias, con `package-lock.json` versionado, y fijar en la Fase 0 el binario Node oficial que se empaqueta como sidecar. [§2.1, §2.3]
- **FR-005**: La UI DEBE implementarse con Angular, Angular Material/CDK, NgRx Signals y Reactive Forms tipados. Los textos salen de `src/backend/shared/i18n/es-AR.json` con Transloco (NC-010.4); `@angular/localize` no se usa. React y sus dependencias están prohibidos. [§2.1] (ajustado 2026-12-28, Analyze, AN-29)
- **FR-006**: El dominio, la aplicación y los plugins DEBEN permanecer desacoplados del shell (Tauri) detrás de la interfaz `MigrationEngine`, de modo que el plano de datos pueda reemplazarse por un *sidecar* Go o Java (Rust solo en el shell y el PDF, Art. XII). [§2.2] (desarrollado en la feature 011)

**Arquitectura**
- **FR-007**: El sistema DEBE organizarse en `domain`, `application`, `infrastructure`, `plugins`, `engine-host`, `main` (entrypoint de `core`), `renderer` y `shared` (más `src/backend/shell/`, el shell Rust; sin `preload`, reemplazado por la feature 012), con la matriz de imports de §4.2 verificada en CI. [§4.1–4.2]
- **FR-007a**: Todo el código de la aplicación vive en `src/`, en solo dos carpetas (pedido de Gerardo, 2026-12-19): `src/frontend/` contiene la UI Angular (la capa `renderer`) y `src/backend/` contiene todo lo demás: `shared`, `domain`, `application`, `infrastructure`, `plugins`, `engine-host` y `main` en TypeScript, los drivers en `src/backend/drivers/{proto,go,jvm}/` y el shell Tauri 2 con el PDF en Rust en `src/backend/shell/`. La matriz de imports no cambia: `src/frontend/` solo importa `src/backend/shared/`. La documentación vive en `documentation/` y nunca dentro de `src/` (salvo los `CLAUDE.md` y `README.md` de cada sidecar o del shell). Las rutas del texto fuente congelado se traducen con el índice `.specify/memory/supersede.md`.
- **FR-008**: La inyección de dependencias DEBE ser manual por constructor en los *composition roots* de `main` y `engine-host`; PROHIBIDOS los singletons globales mutables y los contenedores con decoradores. [§4.4]
- **FR-009**: El sistema DEBE elegir patrones por problema según el Art. XVIII (no hay lista fija); §4.5 (Abstract Factory, Registry, Strategy, Pipes & Filters, State Machine, Specification, Command, Observer, Unit of Work, Circuit Breaker, Builder, Adapter, Null Object, Result, Read Model) es un catálogo orientativo. [§4.5, Art. XVIII]
- **FR-010**: El sistema DEBE separar plano de control (UI + shell + `core`) de plano de datos (sidecar `engine` con `worker_threads`), con mensajes enmarcados validados por Zod y versionados (`protocolVersion`). [§4.6, §12.2]
- **FR-011**: El renderer DEBE correr sin Node (sandbox) y solo comunicarse con `core` mediante `tauri-bridge` (el único módulo con `@tauri-apps/api`). [§4.6, §10.1]

**Contratos**
- **FR-012**: Los canales IPC DEBEN definirse una sola vez en `src/backend/shared/contracts/ipc.ts`; el relay del shell, los controladores y el cliente se derivan de ese mapa; todo handler valida request y response con Zod, verifica el origen en el relay y devuelve `{ok:true,data}|{ok:false,error}` sin *stack traces*. [§12.1]
- **FR-013**: El protocolo main⇄engine DEBE incluir los comandos y mensajes de §12.2, con escritor único del TraceStore en main y `Ack` de persistencia para eventos críticos (timeout de 10 s → pausa). [§12.2]
- **FR-014**: `bigint` NO DEBE cruzar IPC como `bigint`: se envía como `string`. [§12.1]

**Seguridad de la plataforma**
- **FR-015**: El shell DEBE aplicar los controles de la tabla FR-004 de la feature 012 (reemplaza §10.1). [§10.1, ADR-0002]
- **FR-016**: La cadena de suministro DEBE incluir `npm ci`, `npm audit`/`osv-scanner`, firma de instaladores, *checksums* SHA-256, SBOM CycloneDX y auto-actualización solo por HTTPS con verificación de firma (deshabilitable). [§10.9]

**Persistencia local y logging**
- **FR-017**: La App DB DEBE guardar solo perfiles, secretos cifrados, configuración y borradores, con migraciones versionadas hacia adelante y validación Zod al leer (un registro dañado se marca, nunca se descarta en silencio). [§14, §26.3]
- **FR-018**: El logging DEBE usar `pino` con salida JSON, rotación diaria y por tamaño, un archivo por proceso y por Run, `redact` de secretos y prohibición de `console.log` en producción. [§13]

**Ciclo de vida**
- **FR-019**: El arranque DEBE seguir el orden de §26.1 (instancia única → handlers globales → arranque del shell → App DB y TraceStore con migraciones y copia `.bak` → `SecretVault` → IPC; la ventana y la CSP siguen el orden del shell, 012 FR-004 → banner de reanudación → búsqueda de actualizaciones). [§26.1]
- **FR-020**: Los formatos versionados (`planSchemaVersion`, `reportSchemaVersion`, `protocolVersion`, esquemas de App DB y TraceStore) DEBEN aceptar la versión actual y las anteriores soportadas, y rechazar las desconocidas con un mensaje claro. [§26.4]
- **FR-021**: Un Run DEBE reanudarse solo con la misma versión mayor de la app y del protocolo del motor; las actualizaciones se bloquean mientras existan Runs no terminales. [§26.3, §9.2]
- **FR-022**: El cierre con un Run activo DEBE pausar con checkpoint, esperar el `Ack` final (máx. 15 s), cerrar conexiones y vaciar logs; el apagado del SO usa el mismo procedimiento acelerado. [§26.6]

**Build, CI y calidad**
- **FR-023**: El build DEBE producir entradas separadas para `core` (`main`), `engine-host`, workers y renderer (Angular), más el shell Rust, resolviendo rutas de ejecución desde `out/`. [§5.2, §28.3 #18–19]
- **FR-024**: `npm run verify` (parte TS/Angular de `make verify`, que corre dentro de Docker y suma Go, Java y Rust; feature 015) DEBE ejecutar lint (`--max-warnings=0`), typecheck, depcruise, knip, check:forbidden, unit, native e inventario; el pipeline de PR, rama principal y *nightly* DEBE ejecutar lo definido en §16.9. [§5.1, §16.9, §28.5]
- **FR-025**: La estrategia de testing DEBE cumplir §16: proyectos Vitest (`unit`, `native`, `contract`, `integration`, `chaos`, `bench`), property-based, mutation testing, E2E con Playwright, Toxiproxy, inventario `test:inventory` y umbrales por capa de §16.8. [§16]
- **FR-026**: La documentación de proyecto DEBE incluir `CLAUDE.md`, `PROGRESS.md`, `DECISIONS.md` (ADR), `SECURITY.md`, `arquitectura.md` (C4; nombre fijado por la feature 015 FR-023, reemplaza a `ARCHITECTURE.md`, ver `.specify/memory/supersede.md`), `PLUGIN_GUIDE.md`, `CONTINGENCY.md`, `TEST_MATRIX.md`, `SPEC_COVERAGE.md`, `UX_REVIEW.md`, `UX_TESTING.md`, `PERFORMANCE.md`, `CANONICAL_ENCODING.md`, `IDEAS.md` y `USER_GUIDE.md`. `CONTINGENCY.md` lo crea 007 T046 (Etapa 4) y `SPEC_COVERAGE.md` lo completa 001 T052. [§5, §20] (ajustado 2026-12-28, Analyze, AN-48)
- **FR-027** *(añadido: ANALISIS-DE-BRECHAS 1.4)*: Cada build DEBE generar `THIRD-PARTY-NOTICES` desde el SBOM (npm, *crates*, módulos Go, binario Node, tipografías del PDF y el runtime Java empaquetado con `jlink` más los *jars* que aporta el usuario, según la feature 014; no hay Oracle Instant Client porque `oracledb` Thin es TypeScript puro) e incluirlo en el instalador y en «Acerca de». El build falla si aparece una dependencia con licencia fuera de la lista permitida (NC-001.13) o sin licencia identificada.
- **FR-028** *(añadido: ANALISIS-DE-BRECHAS 2.5)*: Los vectores dorados compartidos entre lenguajes (codificación canónica de 008, plan de conversión y protocolo de 011, modelo del reporte de 002 para el PDF de 012) viven en `tests/golden/`, versionados y con *schema* propio. Las suites de TS, Go y Java (y el PDF en Rust para el modelo del reporte) los consumen desde ahí; ningún lenguaje guarda copias propias. Un cambio en un vector exige cambiar su versión.

### Entidades clave

- **Run (migración)**: ejecución de un plan; su ciclo de vida lo define la máquina de estados (feature 007) con los estados de §6.3.
- **Identificadores tipados (`RunId`, `ChunkId`, `ProfileId`, …)**: UUID v7 con *branded types*. [§6.1]
- **Contrato IPC**: mapa único `canal → {request, response}`.
- **Mensaje de protocolo**: `{protocolVersion, messageId, type, payload}`.
- **App DB**: archivo SQLite con `profiles`, `secrets`, `vault_meta`, `settings`, `drafts`, `preset` (NC-006.5).

## Criterios de éxito *(obligatorio)*

### Resultados medibles

- **SC-001**: `npm run dev` abre la ventana y el motor emite *heartbeat* en la Fase 0; un import prohibido entre capas rompe el CI (test del propio linter). [AC Fase 0]
- **SC-002**: El 100% de los símbolos exportados y métodos públicos tiene al menos un test; `TEST_MATRIX.md` sin huecos; 0 tests saltados. [§16.7, Fase 15]
- **SC-003**: Se cumplen los umbrales de §16.8 (p. ej. `domain` ≥ 98% líneas, ≥ 85% mutation score).
- **SC-004**: Se generan instaladores firmados con *checksums* para Windows x64/arm64 y Linux x64/arm64. [§20]
- **SC-005**: La salida de `make verify` queda registrada en `documentation/PROGRESS.md` al cierre de cada fase. [§0 regla 3]
- **SC-006**: Matar el proceso motor o recargar el renderer no interrumpe la aplicación (verificado en E2E/caos).

## Supuestos

- La herramienta se instala en equipos de escritorio con acceso de red a los servidores de bases de datos (idealmente cerca de los datos).
- El equipo de infraestructura provee certificados de firma y runners nativos (incluidos ARM64 si están disponibles).
- Las fases 0, 1, 13 y 15 del plan original se reparten aquí; el resto se reparte en 002–010 (ver `README.md`).

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12: NC-001.1 — La matriz de CI usa **Node 24.21.0** exacto (el mismo binario que se empaqueta como sidecar, feature 012) en Ubuntu y Windows; Node 20 y 22 salen, como exige §2.3. Opcional: un job no bloqueante con la siguiente LTS (Node 26), para detectar rupturas antes de actualizar.]
- [RESUELTO 2026-12-12: NC-001.2 — Todas las referencias a React del original se leen como su equivalente Angular: `hooks/` → servicios y *signals*; `ErrorBoundary` → `ErrorHandler` de Angular; `@testing-library/react` → `@testing-library/angular`; «Componentes React» → componentes Angular; `React.lazy` → `loadComponent`/`@defer`; la excepción de 80 líneas para `.tsx` → plantillas `.html` de componentes; `eslint-plugin-react-hooks` → `angular-eslint`; §28.4 → «Angular + Angular Material/CDK». La elección de librerías de íconos y gráficos queda en NC-010.1. Registrado en `documentation/specs/012-shell-tauri-y-sidecar-node/supersede.md`.]
- [RESUELTO 2026-12-12: NC-001.3 — Se confirma la propuesta de la feature 012: el renderer se compila con `@angular/build` (`angular.json`); `core`, `engine-host` y los workers se empaquetan con esbuild (el mismo motor que usa `@angular/build`) desde un script del repositorio. `electron-vite` desaparece.]
- [RESUELTO 2026-12-12: NC-001.4 — **No es compatible.** Angular 22 exige TypeScript `>=6.0.0 <6.1.0` (angular.dev/reference/versions) y TypeScript 7.0 se publicó sin API programática (prevista para 7.1), que usan el compilador de Angular, `typescript-eslint`, `ts-morph` y otras herramientas. Decisión: se fija **TypeScript 6.0.x** como `typescript`. Opcional: TypeScript 7 en paralelo con un alias (`@typescript/native`) solo para un `typecheck:fast` de `core`/`engine`/`domain`, sin reemplazar al 6.0. Se revisa cuando Angular y `typescript-eslint` soporten TypeScript 7.1.]
- [RESUELTO 2026-12-12: NC-001.5 — La definición única es la de §5.1 (incluye `test:native`, que con la feature 012 corre con el Node normal), más `check:docs` (lo crea 015 T008; 011 T010 solo aporta los verificadores por lenguaje). §28.1 y §28.5 se leen con esa lista. (ajustado 2026-12-28, Analyze, AN-40)]
- [RESUELTO 2026-12-12 (opción recomendada): NC-001.6 — Por NC-010.4 los textos viven en catálogos JSON, no en `@angular/localize`, así que `@angular-eslint/template/i18n` no aplica. Se usa una regla ESLint propia (`dbm/no-literal-text`) que falla si una plantilla o un componente tiene texto visible sin pasar por el catálogo, con lista blanca de símbolos y números. Vale también para 010.3.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-001.7 — Objetivo: **sin `unsafe-inline`**. Angular aplica un *nonce* a los estilos que inserta (`CSP_NONCE` o atributo `ngCspNonce` en el elemento raíz) y se desactiva `inlineCritical`. El spike S4 (012) verifica que Angular Material/CDK y Tauri funcionen así. Si algún estilo dinámico no admite *nonce*, se acepta `style-src 'unsafe-inline'` **solo para estilos** (nunca para scripts), se documenta en `documentation/SECURITY.md` y se revisa en cada actualización de Angular.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-001.8 — `engine-host` puede importar de `infrastructure`: `canonical-encoding`, `crypto` (solo *hash*/HMAC), `logging` (pino con redacción), `system` (memoria, energía, CPU), `driver-ipc` (011) y `temp-files` (solo el directorio temporal del Run, para derrame de LOB). **No** puede importar `trace-store` (único escritor: `core`), `vault`, `settings`, `app-db` ni `report`. dependency-cruiser lo hace cumplir.]
- [RESUELTO 2026-12-12: NC-001.9 — Se agregan en `src/backend/application/ports/`: `Hasher` y `CanonicalEncoder` (la criptografía queda en `infrastructure`), `PowerMonitor`, `Notifier`, `ProfileRepository`, `DraftRepository`, `SettingsRepository`, `PresetRepository` y `ReportRenderer` (HTML en TS; PDF vía el shell, 012 FR-015). El «servicio central de autorización operativa» (§0 regla 18) es el puerto `OperationAuthorizer`: `authorize(acción, destino, entorno, confirmaciones) → Result<Permiso, Rechazo>`, que revisa reglas de entorno (§9.9), confirmación tipada, ventana de mantenimiento, bloqueo de destino (007 FR-014) y backup si la estrategia es destructiva. Todo caso de uso que escribe, borra, trunca, renombra o altera una base lo llama; un test de arquitectura falla si alguno no lo hace; cada decisión se registra en `security_event`.]
- [RESUELTO 2026-12-12: NC-001.10 — No se renumera. Las referencias «§» siguen la numeración del original (que se conserva sin modificar en `documentation/` y anexos), para que todas las citas sigan resolviendo; el índice del README mapea secciones a features.]
- [RESUELTO 2026-12-12 por NC-012.1: NC-001.11 — el mínimo de Linux ya no lo fija Electron (reemplazado, feature 012) sino WebKitGTK 4.1 y el Node empaquetado (NC-012.1).]
- [RESUELTO 2026-12-12 (opción recomendada): NC-001.12 — Vitest es el *runner* de todo, incluidos los componentes Angular, mediante el builder `@angular/build:unit-test` (Vitest es el *runner* por defecto desde Angular 21) con Angular Testing Library. Los proyectos `unit`, `native`, `contract`, etc. usan Vitest directo.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-001.13 — Licencia de la app: **propietaria (uso interno) por defecto** hasta que se decida publicarla; es la opción reversible (abrirla después es posible, cerrarla no). Lista de licencias permitidas en dependencias, válida para cualquier licencia futura: MIT, BSD-2/3, Apache-2.0, ISC, Zlib, 0BSD, MPL-2.0 (archivo a archivo); LGPL revisión caso por caso; GPL y AGPL prohibidas, con una única excepción: `GPL-2.0-with-classpath-exception` del runtime Java (NC-014.2). El build falla fuera de la lista (FR-027). Se suman a la lista OFL-1.1, para las fuentes tipográficas (Inter se distribuye con la app), y Python-2.0, por `argparse`, dependencia transitiva de Transloco que es solo de desarrollo (ajustado 2026-12-31, Gerardo).]
- [RESUELTO 2026-12-21 (opción recomendada, tercera auditoría, hallazgo H-03; pendiente de ratificar por Gerardo): NC-001.14 — Tras un cuelgue del motor, el supervisor reinicia `engine` y reanuda desde el checkpoint solo si no quedó ningún lote con `COMMIT` en vuelo. Con la app viva y todos los lotes en estado final, usa la transición `running|throttled|validating → resuming → running` (máximo 3 en 30 minutos) y no pasa por `recovery_required` (NC-007.22). Si había lotes en `sent_unacked` o sin `CommitState` final, el Run pasa a `commit_uncertain` y no se reanuda automáticamente: evita una escritura doble (NC-007.14, NC-011.7). Cubre US2 AC4 y la tarea T025. (ajustado 2026-12-28, Analyze, AN-10)]
- [RESUELTO 2026-12-31 (elegida por Gerardo en una tarjeta): NC-001.15 — **Dónde se pueden nombrar los motores de bases de datos en el código.** Solo en la lista y en el registro: se permiten en un archivo con la lista de motores y en el que registra sus plugins. En el resto siguen prohibidos. El registro es `src/backend/plugins/registry.ts` (004 T002), que ya está en una carpeta donde la regla los permite. Los *composition roots* de `main` y `engine-host` importan ese registro y no nombran motores. Como `EngineId` no es un *enum* cerrado (§6.2, `contracts/contratos-zod-principales.md`), hoy no hace falta ningún archivo con la lista y no se crea la excepción en `check:forbidden`. Si una tarea llega a necesitarlo, está autorizada para un solo archivo en `src/backend/shared/contracts/`. La regla actual no cambia. Las carpetas `src/backend/plugins/` y `src/backend/drivers/`, y SQLite en el almacén propio de la app, siguen permitidas como hasta ahora: «solo en la lista y en el registro» habla del código común.]
- [RESUELTO 2026-12-31 (elegida por Gerardo en una tarjeta): NC-001.16 — **Mínimos de §16.8 para las capas sin número.** `lib` y `shared`: 95 % de líneas, 90 % de ramas y 80 % de *mutation score*. `main` y `engine-host`: 85 % de líneas, 80 % de ramas y 70 % de *mutation score*. Vale solo para TypeScript; Go, Java y Rust siguen con NC-015.8. La fuente única es `scripts/quality-thresholds.ts`.]
- [RESUELTO 2027-01-01 (opción recomendada, elegida por el agente; pendiente de ratificar por Gerardo): NC-001.17 — **Qué significa «la base queda intacta» (§26.1, paso 4) con varias migraciones pendientes.** Cada migración va en su propia transacción. Si falla una, esa no deja nada y las anteriores quedan aplicadas. La base queda en la última versión confirmada, sana, y la copia `.bak-<versión>` guarda el estado de antes de empezar. La app no arranca y avisa. Alternativa descartada: volver sola a la versión inicial restaurando la copia, porque reemplazar el archivo de datos sin que lo pida una persona suma otro punto de falla. Ninguna migración puede usar PRAGMA ni controlar la transacción. Las claves foráneas se comprueban antes de confirmar cada una.]
> Las versiones concretas (Node 24.21.0, TypeScript 6.0.x según NC-001.4, Tauri 2.x, Angular 22) están fijadas (Node 24.21.0 es el binario oficial que se empaqueta). Solo se re-verifican ante una actualización deliberada (§2.1, política de actualización); no hay re-verificación pendiente en la Fase 0.
