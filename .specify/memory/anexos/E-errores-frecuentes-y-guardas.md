# Anexo E — Errores frecuentes de Claude Code y guardas automáticas

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §28 (líneas 2642–2726).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 28. ERRORES FRECUENTES DE CLAUDE CODE Y CÓMO EVITARLOS (LECTURA OBLIGATORIA)

> Esta sección resume los errores que suele cometer un agente de código al implementar o interpretar pedidos, y la regla concreta que lo previene en este proyecto. Copiar un resumen en `CLAUDE.md`. Ante la duda, esta sección prevalece sobre la intuición.

### 28.1 Protocolo de trabajo por tarea (obligatorio)
1. **Leer** la sección del spec correspondiente y las secciones que referencia antes de tocar código.
2. **Planificar** por escrito en `docs/PROGRESS.md`: archivos a crear/modificar, puertos involucrados, tests a escribir, criterios de aceptación (IDs).
3. **Implementar en pasos chicos** (un concepto por commit), empezando por tipos y tests.
4. **Verificar con evidencia**: ejecutar `npm run verify` (lint + typecheck + depcruise + knip + unit + inventory) y pegar en `PROGRESS.md` el resumen real de la salida. Nunca declarar algo "hecho" o "funcionando" sin haberlo ejecutado.
5. **Revisar** con la checklist 25.4 y la tabla 28.3.
6. **Documentar** decisiones en `DECISIONS.md` y desvíos del spec (si los hubo, con motivo).

### 28.2 Errores de interpretación del pedido
| Error típico | Regla |
|---|---|
| Asumir requisitos no escritos o "mejorar" el alcance por cuenta propia | Implementar exactamente lo especificado. Las ideas extra van a `docs/IDEAS.md`, no al código |
| Simplificar un requisito difícil sin avisar (por ejemplo, saltear L2 o el governor) | Prohibido. Si algo no es viable, documentarlo en `DECISIONS.md` con alternativas y dejarlo marcado como pendiente bloqueante |
| Elegir entre opciones del spec al azar | El spec ya decide (2.1, 28.4). Si aparece una ambigüedad nueva: opción más segura y simple + ADR |
| Ignorar restricciones negativas ("nunca", "prohibido") | Las prohibiciones del spec se convierten en reglas de lint o tests cuando es posible (28.5) |
| Interpretar "genérico" como "con un `switch` por motor en el núcleo" | Genérico = puertos + capabilities + datos del manifest (Sección 7.0) |
| Interpretar "tests de cada caso" como "un test por función" | Aplicar todas las técnicas de 16.2 a cada función/método |
| Responder con resúmenes optimistas | Informar lo que falló, lo que quedó pendiente y lo que no se probó |

### 28.3 Errores de implementación y su prevención
| # | Error típico | Prevención concreta |
|---|---|---|
| 1 | Inventar APIs, opciones o firmas de librerías | Verificar en los `.d.ts` de `node_modules` o en la documentación oficial antes de usar; si no existe, no usarla |
| 2 | Usar APIs de versiones viejas (Zod 3 en Zod 4, React 17, Electron `remote`) | Versiones fijadas (2.1); revisar el changelog de la versión instalada; `@electron/remote` prohibido |
| 3 | Dejar `TODO`, `FIXME`, stubs, `throw new Error('not implemented')`, datos simulados | Regla de lint + script de CI que falla si existen en `src/` (excepciones justificadas en `DECISIONS.md` con fase de resolución) |
| 4 | Borrar, saltear (`.skip`/`.only`) o debilitar tests que fallan | Prohibido; CI falla si hay `.only`/`.skip` (`vitest --allowOnly=false` + regla de lint `no-focused-tests`/`no-disabled-tests`) |
| 5 | Mocks que reimplementan la lógica y hacen que el test no pruebe nada | Fakes en memoria simples; mutation testing (16.8) detecta tests vacíos |
| 6 | Promesas sin `await` / `forEach(async ...)` | `@typescript-eslint/no-floating-promises`, `no-misused-promises`; usar `for...of` o `Promise.all` con límite de concurrencia |
| 7 | `catch` vacío o que solo hace `console.log` | Lint `no-empty`; todo error se clasifica, se traza y se propaga como `Result` |
| 8 | `any`, `as unknown as T`, aserciones no nulas (`!`) | `no-explicit-any`, `no-unsafe-*`, `no-non-null-assertion`; validar con Zod o con guards |
| 9 | Pérdida de precisión: `Number(bigint)`, `parseFloat(decimal)`, `JSON.stringify` con bigint (lanza error) | Tabla 6.5; serializador JSON propio que convierte bigint a string; tests con valores límite |
| 10 | Fechas con `new Date()` y zona horaria local; `Date` pierde microsegundos | Tipos de 6.5; `Clock` inyectado; conversiones solo en `canonical-encoding` |
| 11 | Off-by-one en rangos de chunk (`>` vs `>=`, `<` vs `<=`) | Convención única: `(start, end]`; primer chunk `start = null`; tests de cobertura sin huecos ni solapamientos (16.3) |
| 12 | Keyset con PK compuesta usando `(a,b) > (?,?)` en motores que no lo soportan (SQL Server) | El plugin genera la forma expandida `a > ? OR (a = ? AND b > ?)`; contract test con PK compuesta |
| 13 | Ordenamiento distinto entre motores (colaciones, mayúsculas, `uniqueidentifier` de SQL Server) que rompe la comparación de chunks | Sección 9.6 (orden y digest multiset); preflight de colisiones por colación (9.2) |
| 14 | Acumular filas en arrays o cargar resultados completos | Prohibiciones de 9.3 como reglas de lint (`no-restricted-syntax` para `.all()`, `fetchAll`, `toArray`) + test de memoria con 100M filas |
| 15 | Concatenar SQL con valores o nombres | Builder/AST + parámetros + `quoteIdent` sobre whitelist; regla de lint contra *template literals* con `SELECT/INSERT/UPDATE/DELETE` fuera de `plugins/*/sql` |
| 16 | Conexiones, cursores o listeners que no se cierran (fugas) | `try/finally` o `await using` (`Symbol.asyncDispose`) en todo recurso; test que verifica que no quedan sesiones abiertas y que `process.getActiveResourcesInfo()` vuelve al estado inicial |
| 17 | Import de Node/Electron en el renderer o de `electron` en `engine-host` | dependency-cruiser + tsconfig separados (`tsconfig.web.json` sin tipos de Node) |
| 18 | Preload con `import` ESM estando `sandbox: true` | El preload sandboxed debe empaquetarse como **un único archivo CommonJS** (configurar electron-vite: `preload.build.rollupOptions.output.format = 'cjs'`); solo puede usar `contextBridge` e `ipcRenderer` |
| 19 | Olvidar los entrypoints de `utilityProcess` y `worker_threads` en el build | Declararlos como entradas adicionales de `main` en `electron.vite.config.ts` y resolver sus rutas con `path.join(__dirname, ...)` en tiempo de ejecución (no rutas de `src/`); test E2E de humo que inicia un Run |
| 20 | Módulos nativos compilados para Node y no para Electron (`NODE_MODULE_VERSION` mismatch) | `postinstall` con `electron-builder install-app-deps` (binario para Electron). Los tests que cargan `better-sqlite3` se ejecutan con el Node de Electron: `ELECTRON_RUN_AS_NODE=1 electron ./node_modules/vitest/vitest.mjs run --project <p>` (el fuse `RunAsNode` solo se desactiva en el binario empaquetado). Los tests de `domain`/`application` no cargan módulos nativos. Documentarlo en `CLAUDE.md` |
| 21 | Confundir la versión de Node: el runtime de la app es el **Node embebido en Electron**, no el del sistema | `.nvmrc`/`engines` aplican a herramientas de build y tests; documentar la versión de Node que trae la versión de Electron fijada |
| 22 | CSP que rompe el modo desarrollo (HMR de Vite) o se relaja "para que funcione" | CSP de producción estricta; en desarrollo se agrega solo `ws://localhost:*` y el origen del dev server, condicionado a `!app.isPackaged` |
| 23 | Rutas Windows/Linux (`/` hardcodeado, mayúsculas en nombres de archivo, `\` en globs) | Sección 3.3; tests de rutas en CI Windows y Linux |
| 24 | Nombres de canales IPC duplicados o desincronizados entre preload, main y renderer | Mapa único de contratos (12.1) del que se derivan los tres |
| 25 | Duplicar esquemas Zod, constantes o estados en varios lugares | Fuente única (6.3, 11.6, 12.1); `knip` y revisión detectan duplicados |
| 26 | Efectos de React con dependencias incorrectas, *stale closures*, re-render por cada evento de progreso | `eslint-plugin-react-hooks` en error; selectores de NgRx Signals por campo; progreso con throttle (12.1) |
| 27 | Textos hardcodeados en componentes | Regla `@angular/localize/no-literal-string` en `renderer` |
| 28 | Cambios masivos no pedidos (renombrar, reformatear o "refactorizar" todo) | Diffs mínimos y enfocados en la tarea; refactors en commits separados y justificados |
| 29 | Perder contexto entre sesiones y contradecir decisiones anteriores | Leer `CLAUDE.md`, `PROGRESS.md` y `DECISIONS.md` al inicio de cada sesión |
| 30 | Parámetros de scrypt que fallan por memoria (`maxmem` por defecto de Node es 32 MB) | Usar `N = 2^17, r = 8, p = 1` con `maxmem: 256 * 1024 * 1024` explícito; test unitario |
| 31 | Tests que dependen del reloj, del orden o de la red externa | 16.0: dependencias inyectadas, semillas fijas, solo servicios de Docker |
| 32 | Asumir que `safeStorage` está disponible antes de `app.whenReady()` | Inicializar el `SecretVault` después de `ready`; test |
| 33 | `globalShortcut` no funciona en Wayland / bandeja del sistema ausente en GNOME | Degradación documentada: atajo dentro de la ventana siempre disponible; detectar bandeja y ofrecer alternativa (27.5) |
| 34 | Usar `structuredClone`/IPC con objetos de clase o funciones | Solo objetos planos validados por Zod cruzan procesos |
| 35 | Declarar compatibilidad sin probarla (Windows, distros, ARM) | Solo se declara soportado lo que pasa en la matriz de CI (17.2) |
| 36 | Usar sintaxis o vistas de sistema de versiones nuevas de SQL Server (`TRY_CONVERT`, `DROP IF EXISTS`, `STRING_AGG`, `sys.dm_hadr_*`) que fallan en 2008 | Consultar siempre `MssqlFeatures` (29.2); test que ejecuta todo el SQL generado contra cada versión |
| 37 | Olvidar `SET TEXTSIZE` y recibir `text`/`ntext`/`image` truncados sin error | Opciones de sesión fijas de 29.4 + test con valores de 10 MB |
| 38 | Decodificar `varchar` con la colación del servidor en lugar de la de la columna | Codec por columna (29.4) + tests con caracteres del español |
| 39 | Dejar opciones fijas en el código o duplicar formularios de opciones en varias pantallas | Catálogo único `settings-catalog.ts` + test que compara el catálogo con `MigrationOptions`/`AppSettings` (11.12.2) |

### 28.4 Decisiones ya tomadas (no reabrir)
| Tema | Decisión |
|---|---|
| UI | React + Angular Material/CDK + Angular Material/CDK (no shadcn/Tailwind) |
| Estado | NgRx Signals |
| Validación | Zod 4 |
| IDs | UUID v7 |
| Persistencia local | `better-sqlite3` (App DB y TraceStore en archivos separados) |
| Motor | `utilityProcess` + `worker_threads` |
| Derivación de clave | `crypto.scrypt` (sin dependencias nativas) con los parámetros de 28.3 #30 |
| Tests | Vitest, fast-check, Stryker, Testing Library, Playwright, Toxiproxy |
| Logging | pino, un archivo por proceso |
| Empaquetado | electron-builder |
| Estrategia por defecto | `staging_swap`; consistencia `per_chunk`; perfil "Seguro para producción" |

### 28.5 Guardas automáticas (convertir prohibiciones en verificaciones)
- `npm run verify` = lint + typecheck + depcruise + knip + unit + `test:inventory` + script `check:forbidden` (busca `TODO`, `FIXME`, `.only`, `.skip`, `console.log`, `@ts-ignore`, `eslint-disable` sin justificación, nombres de motores fuera de `src/plugins`).
- Husky pre-push ejecuta `verify`. El CI lo ejecuta en cada PR.
- Claude Code no puede marcar una fase como completa si `verify` no pasa.
