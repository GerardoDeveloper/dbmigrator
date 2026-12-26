# Estrategia de testing exhaustiva

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §16 (líneas 1730–1854).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 16. ESTRATEGIA DE TESTING (EXHAUSTIVA)

### 16.0 Principios y momento de escribir los tests
- **Durante el desarrollo** (en cada fase): cada función, método y componente nuevo se entrega con sus tests en el mismo commit. Una fase no se cierra sin tests (Sección 18).
- **Al terminar toda la herramienta** (Fase 15, Sección 18): campaña final de testing exhaustivo que recorre el inventario completo de funciones y métodos (16.7), completa los casos faltantes, ejecuta mutation testing y cierra todos los huecos. Esto **no reemplaza** a los tests por fase: los complementa.
- Pirámide: muchos unit tests rápidos → contract tests por plugin → integración con BD reales → caos → E2E de flujos críticos.
- Un test que falla **nunca** se borra, se saltea (`.skip`, `.only`, `.todo`) ni se debilita para que pase. Se corrige el código o, si el test estaba mal, se justifica el cambio en el commit.
- Los tests son deterministas: `Clock`, `IdGenerator`, aleatoriedad (`RandomSource` con semilla) inyectados; sin `sleep` reales (usar `vi.useFakeTimers()`); sin dependencia del orden de ejecución.

### 16.1 Herramientas
| Tipo | Herramienta |
|---|---|
| Unit / integración | Vitest (proyectos `unit` [sin módulos nativos], `native` [infraestructura con `better-sqlite3`, corre con el Node de Electron, ver 28.3 #20], `contract`, `integration`, `chaos`, `bench`) con `@vitest/coverage-v8` |
| Property-based | `fast-check` |
| Mutation testing | Stryker (`@stryker-mutator/core` + runner de Vitest) |
| Componentes React | `@testing-library/react` + `@testing-library/user-event` + `jsdom` |
| Accesibilidad | `@axe-core/playwright` (E2E) y `vitest-axe` (componentes) |
| E2E Electron | Playwright `_electron.launch()` sobre la app **construida** |
| BD reales | `docker compose` (o Testcontainers) con healthchecks |
| Fallos de red | Toxiproxy |
| Regresión visual | capturas de Playwright (`toHaveScreenshot`) con umbral, en Linux CI |

### 16.2 Unit tests: cada caso posible de cada función y método
Para **cada** función exportada y **cada** método público (y los privados con lógica no trivial, a través de la API pública) se aplican sistemáticamente estas técnicas y se documenta qué casos cubre:

1. **Camino feliz**: entrada típica → salida esperada.
2. **Particiones de equivalencia**: un caso por cada clase de entrada válida e inválida.
3. **Valores límite**: mínimo, mínimo−1, máximo, máximo+1, cero, vacío, un elemento, muchos elementos.
4. **Tipos especiales**: `null`, `undefined` (si el tipo lo permite), cadena vacía, espacios, Unicode (emoji, NFC/NFD, RTL), `NaN`, `±Infinity`, `-0`, `bigint` extremos, fechas límite (0001-01-01, 9999-12-31, 29/02, cambios de horario).
5. **Errores**: cada rama que devuelve `err(...)` o lanza; se verifica el **código** y la **categoría** del error, no solo que "falla".
6. **Efectos**: llamadas a puertos (con fakes) — qué se persiste, qué eventos de trazabilidad se emiten y en qué orden.
7. **Estados**: para clases con estado, cada transición válida e inválida.
8. **Concurrencia y cancelación**: `AbortSignal` abortado antes, durante y después; promesas que rechazan; reentrada.
9. **Idempotencia**: ejecutar dos veces produce el mismo resultado cuando el contrato lo exige.
10. **Propiedades** (fast-check) donde aplique: *round-trip* (`decode(encode(x)) === x`), invariantes (el orden topológico respeta todas las FK), monotonía (el tamaño de lote nunca supera los límites), conmutatividad (digest multiset).

Ejemplos de inventario mínimo por módulo (no exhaustivo; el inventario completo se genera, ver 16.7):
| Módulo | Casos obligatorios |
|---|---|
| `RunStateMachine` | Todas las transiciones de la tabla (válidas) + producto cartesiano de estados × eventos inválidos |
| `DependencyOrdering` | Sin FK, cadena, diamante, ciclo simple, ciclo múltiple, auto-referencia, FK a tabla no seleccionada, 10.000 tablas (rendimiento) |
| `TypeMappingPolicy` | Cada par (motor origen, tipo nativo) → canónico → cada motor destino; LOSSY y UNSUPPORTED con su motivo |
| `CanonicalEncoder` | Vectores conocidos documentados en `CANONICAL_ENCODING.md`; NULL ≠ `''`; CHAR con relleno; JSON con claves en distinto orden; floats especiales |
| `ChunkSizingPolicy` / batcher | Límites de parámetros por motor, filas anchas, LOB, presión de memoria, adaptación al alza y a la baja |
| `RetryPolicy` | Transitorio reintenta hasta `maxAttempts`; no transitorio no reintenta; backoff dentro de rangos con jitter; cancelación durante la espera |
| `CircuitBreaker` | closed → open → half-open → closed / open |
| `LoadGovernor` | Bajo umbral, sobre umbral, persistente → pausa, histéresis (no oscila), métrica faltante (Null Object) |
| `MaintenanceWindow` | Dentro/fuera, cruza medianoche, cambio de horario, varias ventanas superpuestas, zona horaria inválida |
| `WhereFilterValidator` | Expresiones válidas; `;`, comentarios, subconsultas, DDL/DML, funciones peligrosas, cadenas con comillas escapadas |
| `quoteIdent` (por dialecto) | Comillas embebidas, palabras reservadas, Unicode, longitud máxima, nombres vacíos (rechazo) |
| `MerkleTree` | 0, 1, 2, potencia de 2, impar de hojas; una hoja distinta se localiza |
| `SecretVault` | Cifrar/descifrar, backend débil → exige contraseña maestra, contraseña errónea, datos manipulados (GCM falla) |
| `TraceWriter` | Lotes por tiempo y por tamaño, eventos críticos síncronos con Ack, TraceStore caído → journal → reimportación |
| Componentes React | Render de cada estado (vacío, cargando, error, éxito, deshabilitado), interacción por teclado, textos i18n, accesibilidad (axe) |
| Stores NgRx Signals | Cada acción y selector |
| Contratos Zod | Cada esquema: valores por defecto, cada regla de rechazo con su mensaje, `superRefine` cruzados |

### 16.3 Contract tests por plugin (`tests/contract`)
Suite parametrizada que corre contra **cada** plugin registrado con su BD en Docker:
- Introspección del dataset de fixtures = snapshot esperado.
- *Round-trip* de cada tipo canónico soportado (escribir → leer → comparar valor canónico).
- `ChunkBoundaryProvider`: los chunks cubren la tabla completa, sin solapamientos ni huecos, con PK simple, compuesta, texto (colación) y UUID.
- `BulkWriter`: filas confirmadas = filas enviadas; respeta límites de parámetros.
- `Upserter` (si se declara): idempotente.
- `ErrorClassifier`: cada código de la tabla del plugin → categoría esperada.
- `LoadProbe` (si se declara): devuelve métricas con unidades correctas.
- Capabilities declaradas = comportamiento real (un test por capability).

### 16.4 Integración (BD reales, `tests/integration`)
`docker/docker-compose.test.yml`: `postgres:16`, `mysql:8.4`, `mariadb:11`, `mcr.microsoft.com/mssql/server:2017-latest`, `2019-latest` y `2022-latest` (solo x64; requiere ≥ 2 GB de RAM; las versiones 2008–2016 se prueban en VMs Windows, 29.9), `gvenzl/oracle-free` (fase Oracle), `mongo:7` (fase Mongo), `toxiproxy`. Healthchecks obligatorios y `--wait`.

Dataset de fixtures (`tests/fixtures/seed/<motor>.sql`, generado desde una definición única `tests/fixtures/dataset.ts`):
- Todas las categorías canónicas; valores límite (`BIGINT` máx/mín, `DECIMAL(38,10)`, `UNSIGNED BIGINT` máx, fechas extremas, timestamps con zona y microsegundos), NULL en todas las columnas nullable, cadenas vacías, emojis, NFC y NFD, espacios finales, BLOB de 10 MB, JSON con claves desordenadas.
- Casos de motor: fechas cero de MySQL, `DATE` de Oracle con hora, `datetime` de SQL Server (precisión 1/300 s), `infinity`/`NaN` de PostgreSQL, PK de texto que difieren solo en mayúsculas, PK `uniqueidentifier`.
- Tablas sin PK, PK compuesta, FK circular, auto-referenciada, nombres reservados (`order`, `user`, `select`), con espacios y mayúsculas, columnas calculadas, triggers.
- Una tabla de 1M filas (reanudación) y generador sintético para 100M filas (bench).

Casos: matriz completa de pares origen×destino del MVP; validación L0–L7 OK en todos; reanudación tras `SIGKILL` sin duplicados; cancelación sin transacciones abiertas; upsert idempotente; escritura en origen prohibida; TLS `verify-full` con CA de prueba y rechazo de certificado inválido; staging-swap y rollback; sesiones de la herramienta cerradas al final.

### 16.5 Caos, volumen, integridad y arquitectura
- **Caos** (`tests/chaos`): un test por cada fila de la matriz 15.5 (Toxiproxy para red; `SIGKILL` al proceso motor; disco lleno con un volumen tmpfs pequeño; deadlocks provocados; cambio de esquema durante el Run; escrituras de terceros; credenciales revocadas).
- **Volumen** (`tests/bench`, nightly): 100M filas y 500 GB sintéticos; memoria pico, throughput y L2.
- **Integridad**: alteración de 1 byte, NULL vs. `''`, NFC vs. NFD, espacios finales, precisión de timestamps, orden de claves JSON — todos detectados.
- **Arquitectura**: dependency-cruiser; regla que falla si aparecen nombres de motores o imports de drivers fuera de `src/plugins`.
- **Seguridad**: `webPreferences` y fuses del binario; `window.require`/`process`/`ipcRenderer` inexistentes en el renderer; ningún secreto ni valor de fila en logs, trazas, reportes ni paquete de diagnóstico (búsqueda de "canarios" sembrados en los datos de prueba).

### 16.6 E2E (Playwright + Electron, `tests/e2e`)
Se ejecutan sobre la app construida, con BD de Docker, en Linux (xvfb) y Windows. Escenarios mínimos:
1. Primer uso: onboarding, creación de perfiles origen/destino, prueba de conexión con diagnóstico.
2. Errores de conexión: host inexistente, puerto cerrado, contraseña errónea, TLS inválido → mensajes accionables.
3. Wizard completo PG→MySQL con staging-swap, Revisión con checklist de producción y frase tipada → Ejecución → Resultados con reporte verde.
4. "Iniciar migración" deshabilitado hasta completar confirmaciones; el foco va al primer requisito faltante.
5. Conversiones LOSSY y UNSUPPORTED visibles en Mapeo y bloqueantes en Revisión.
6. Pausa, reanudación, cancelación y parada de emergencia.
7. Cerrar la app durante un Run → reabrir → banner "Reanudar" → reanudación correcta.
8. Throttling visible en Ejecución con carga sintética en el origen.
9. Mismatch provocado → reporte rojo con "Qué pasó / Impacto / Qué hacer".
10. Rollback desde Resultados.
11. Configuración: guardar, persistir tras reinicio, descartar cambios, restablecer.
12. Historial: filtros, detalle, clonar plan.
13. Navegación completa solo con teclado y auditoría axe sin violaciones serias/críticas en cada pantalla.
14. Tema claro y oscuro, idioma español, ventana en tamaño mínimo (1024×700) sin cortes ni scroll horizontal.
15. Centro de configuración (11.12): recorrer **todos** los descriptores del catálogo, cambiar cada opción, verificar el valor efectivo y su origen en Revisión y en el plan congelado; aplicar y guardar perfiles; opciones deshabilitadas con motivo; zona de riesgo con confirmación; ajustes en vivo durante la ejecución.
16. Barra de progreso (11.8.1): empieza en 0%, crece de forma monótona, llega a 100% solo al terminar, coincide con el título de la ventana y continúa desde su valor al reanudar.

### 16.7 Inventario y trazabilidad de tests
- Script `npm run test:inventory` (con `ts-morph`) que lista **todas** las funciones exportadas y métodos públicos de `src/` y verifica que cada uno tenga al menos un test que lo referencie; genera `docs/TEST_MATRIX.md` (símbolo → archivo de test → técnicas cubiertas de 16.2). Falla el CI si hay símbolos sin test (lista de excepciones explícita y justificada, por ejemplo tipos puros).
- Cada criterio de aceptación de la Sección 18 se vincula con el test que lo demuestra (ID del criterio en el nombre del test, por ejemplo `AC-F6-02`).

### 16.8 Umbrales (CI falla si no se cumplen)
| Capa | Líneas | Ramas | Mutation score (Stryker) |
|---|---|---|---|
| `domain` | ≥ 98% | ≥ 95% | ≥ 85% |
| `application` | ≥ 95% | ≥ 90% | ≥ 80% |
| `infrastructure` | ≥ 85% | ≥ 80% | ≥ 70% |
| `plugins` (unit + contract) | ≥ 85% | ≥ 80% | ≥ 70% |
| `renderer` | ≥ 80% | ≥ 75% | — |

La cobertura alta sin aserciones significativas no cuenta: el mutation testing lo detecta.

### 16.9 Ejecución en CI
- PR: lint, typecheck, depcruise, knip, unit, contract (PG y SQLite), test:inventory, build, E2E de humo.
- Rama principal: + integración completa, caos, E2E completos en Linux y Windows.
- Nightly: bench de volumen y Stryker completo.
- Tests inestables (*flaky*): prohibido reintentarlos silenciosamente; se registran, se corrige la causa y se documenta.
