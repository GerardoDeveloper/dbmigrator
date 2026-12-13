# Anexo D — Clean Code (estándar obligatorio)

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §25 (líneas 2357–2400).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 25. CLEAN CODE (ESTÁNDAR OBLIGATORIO)

### 25.1 Reglas
- **Nombres** que revelan intención, en inglés para el código; sin abreviaturas crípticas; booleanos con prefijo `is/has/can/should`.
- **Funciones** pequeñas (≤ 40 líneas), un solo nivel de abstracción, ≤ 3 parámetros (si hay más, un objeto de parámetros tipado), sin parámetros booleanos que cambien el comportamiento (separar en dos funciones).
- **Constructores con inyección de dependencias** reciben un único objeto `deps` tipado (`constructor(private readonly deps: StartRunDeps)`), lo que respeta `max-params` y documenta las dependencias.
- **Sin números ni strings mágicos**: constantes con nombre en el lugar del dominio que corresponde.
- **Inmutabilidad por defecto**: `readonly`, `as const`, `ReadonlyArray`; mutación solo en el hot path documentado (buffers).
- **Early return** y guard clauses; profundidad de anidamiento ≤ 3.
- **Composición sobre herencia**; herencia solo para jerarquías de errores.
- **Ley de Deméter**: no encadenar navegación de objetos ajenos.
- **DRY sin abstracción prematura**; aplicar **KISS** y **YAGNI**.
- **Comentarios** solo para explicar el *por qué* (decisiones, workarounds de un motor); el *qué* lo explica el código. TSDoc en todos los puertos públicos.
- **Manejo de errores** explícito con `Result`; nunca `catch {}` vacío; nunca devolver `null` para indicar error.
- **Archivos** ≤ 300 líneas, un concepto principal por archivo, exportaciones nombradas (sin `export default` salvo el `index.ts` de cada plugin y las páginas cargadas con `React.lazy`).
- **Funciones puras** en `domain`; efectos secundarios solo en adaptadores.
- **Regla del boy scout**: dejar el código mejor de lo que se encontró.

### 25.2 Herramientas que lo hacen cumplir (en CI, con `--max-warnings=0`)
- `typescript-eslint` (strict-type-checked), `eslint-plugin-sonarjs` (complejidad cognitiva ≤ 15), reglas `complexity: 10`, `max-depth: 3`, `max-params: 3`, `max-lines-per-function: 40`, `max-lines: 300`.
- `dependency-cruiser` para la regla de dependencias entre capas y prohibición de ciclos.
- `knip` para código, exports y dependencias muertas.
- Prettier, `lint-staged` y Husky (pre-commit: lint + typecheck de archivos tocados; pre-push: `npm run verify`).
- Cobertura con umbrales por capa (Sección 16.8).
- Excepciones de configuración (documentadas en `eslint.config.js`): en archivos de test se permiten funciones largas (`max-lines-per-function` desactivado) y en componentes React `.tsx` el límite es 80 líneas; ninguna otra excepción sin ADR.

### 25.3 Tests limpios
- Patrón **Arrange / Act / Assert**, un comportamiento por test, nombres descriptivos (`should_retry_chunk_when_deadlock_occurs`).
- Fakes en memoria en lugar de mocks profundos; *test builders* para entidades (`aRun().withTables(3).build()`).
- Tests deterministas: `Clock` e `IdGenerator` inyectados, sin `sleep` reales.

### 25.4 Checklist de code review (Claude Code la aplica a cada cambio)
- [ ] ¿Respeta la regla de dependencias? ¿Hay `if (engine === ...)` fuera de plugins?
- [ ] ¿Cumple SOLID? ¿La interfaz es mínima?
- [ ] ¿Hay acumulación de filas en memoria?
- [ ] ¿Toda entrada externa está validada?
- [ ] ¿Los errores están clasificados y trazados?
- [ ] ¿Se emiten los eventos de trazabilidad correspondientes?
- [ ] ¿Hay tests (unitarios y de contrato si toca un plugin)?
- [ ] ¿Se filtra algún secreto o dato de fila a logs, trazas o renderer?
- [ ] ¿Los tests aplican las técnicas de 16.2 (límites, errores, nulos, cancelación) y no solo el camino feliz?
- [ ] ¿Se revisó la tabla 28.3 (errores frecuentes) para el tipo de cambio realizado?
- [ ] Si toca UI: ¿cumple 27 (tokens, estados vacío/carga/error, teclado, i18n, accesibilidad)?
- [ ] ¿Se ejecutó `npm run verify` y se registró la salida real?
