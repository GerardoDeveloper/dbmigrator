# Plan de implementación: Comparador de esquemas y datos, y estimador

**Feature**: `018-comparador-y-estimador` · **Spec**: `spec.md` · **ADR**: [ADR-0022](../../adr/0022-comparador-y-estimador.md)

## Resumen
Dos capacidades de solo lectura que reutilizan lo que ya existe. El **comparador** es el motor de integridad de 008 (digests, Merkle, `LocateDivergentRows`) aplicado a dos bases que no pasaron por un Run. El **estimador** combina las estadísticas del motor, la parte de lectura de `plan:measureSpeed` de 007, la velocidad de escritura del historial (sin historia, «sin medir»; NC-018.12) y las ventanas de 009, y se corrige con corridas anteriores. No se agrega ningún proceso, almacén ni lenguaje nuevo.

## Contexto técnico
- **Decisiones en TS** (`domain` y `application`): clasificación de diferencias, orquestación por niveles, cálculo del rango, fecha de fin con ventanas, calibración. Es la parte nueva.
- **Plano de datos**: el cálculo de digest por chunk y la relectura por rango usan las mismas operaciones de driver que L2 (008; protocolo de la 011). Esta feature **no agrega un driver ni un lenguaje**. Si el protocolo no expone el digest de un rango sin un Run, se amplía el protocolo con esa operación de solo lectura (T008).
- **Capabilities nuevas** (por motor, declarativas): `tableStatistics` (filas y tamaño promedio de fila desde el catálogo del motor) y, si el motor lo ofrece, la lectura con snapshot (ya existente, 009 FR-006). Sin `if/switch` por motor.
- **Puertos nuevos** (`src/backend/application/ports/`): `SchemaComparator`, `ChunkDiffService`, `StatisticsProvider`. Reutiliza `TraceStore`, `ReportGenerator`, `OperationAuthorizer` y el almacén de calibración en la App DB.
- **Ubicación**: `src/backend/domain/comparison/` y `src/backend/domain/estimation/` (tipos y reglas puras, sin E/S); `src/backend/application/comparison/` y `.../estimation/` (casos de uso); adaptadores en `src/backend/infrastructure/`; pantallas en `src/frontend/`.
- **Patrones** (Art. XVIII): *Strategy* para el algoritmo de comparación según capacidad (por rango ordenado, por cubos para tablas sin clave) y para el modelo de estimación (con y sin calibración); *Pipeline* para los niveles L0 → L1/L2 → diff por fila. Se nombran en el doc de cada clase con su porqué.

## Arquitectura

```mermaid
flowchart LR
  UI[UI Angular / CLI de 016] -->|ComparisonSpec| Core[core: caso de uso Compare]
  Core --> SC[SchemaComparator]
  Core --> CD[ChunkDiffService]
  Core --> EST[Estimator]
  SC -->|introspección normalizada| Plug[Plugins de dialecto]
  CD -->|digest y rango, solo lectura| Eng[engine → drivers]
  EST --> SP[StatisticsProvider]
  EST --> MS[plan:measureSpeed 007]
  EST --> WIN[Ventanas 009]
  EST --> CAL[(App DB: calibración)]
  Core --> TR[(TraceStore: operación compare)]
  Core --> REP[Generador de reportes 002]
  U17[Feature 017] -.->|borrados por chunk| CD
```

Flujo del comparador de datos:

```mermaid
flowchart TD
  A[L0: conteos] --> B[L1/L2: digest por chunk + Merkle]
  B -->|raíz igual| OK[verified]
  B -->|raíz distinta| C[LocateDivergentRows]
  C --> D[Diff por fila: faltantes, sobrantes, distintas]
  D --> E{Recomparar chunks distintos?}
  E -->|sí, una vez| B2[Relectura solo de esos chunks]
  E -->|no| R[Reporte]
  B2 --> R
```

## Verificación de la constitución
Versión de referencia: constitución **1.12.2** (Arts. I a XX). Se detallan los Arts. II (módulos genéricos en `lib`), XIII (eficiencia), XVIII (patrones) y XX (equipo).

| Artículo / regla | Estado | Nota |
|---|---|---|
| II (1.10.x). Módulos genéricos y capas | ✅ | Las reglas del comparador y del estimador (clasificación, rangos, calibración) conocen el dominio y van en `domain`/`application`. Si algo se puede escribir sin conocerlo (una mediana o un percentil sobre una serie, por ejemplo), va en `lib` sin importar capas |
| Origen siempre solo lectura | ✅ | Además el destino se abre de solo lectura en este modo (FR-001); prueba con usuarios sin permiso de escritura |
| Seguridad: secretos solo en `core` | ✅ | La clave HMAC por comparación y las credenciales viajan como en 008 y 003 |
| Privacidad de datos | ✅ | Valores ocultos por defecto, opt-in solo en reporte cifrado, nunca columnas sensibles (FR-008) |
| Memoria O(1) | ✅ | Diff acotado al chunk; nunca todas las claves (FR-006) |
| Números y fechas | ✅ | `bigint`/*string*; fin estimado en UTC y convertido para mostrar (FR-022) |
| Fallas ambiguas | ✅ | No hay escritura: no existe `commit_uncertain`; la lectura que falla se informa, sin reintento automático (FR-024) |
| Trazabilidad | ✅ | Operación `compare` con intención antes del efecto y HMAC (FR-011); requiere enmienda de 002 (NC-018.1) |
| Hexagonal (§4.2) | ✅ | Reglas en `domain`/`application`; E/S por puertos; sin imports cruzados entre `infrastructure` y `plugins` |
| XVIII. Patrones | ✅ | Strategy + Pipeline, sin `switch` por motor |
| XIX. SDD/ODD | ✅ | Funcionalidad nueva: SDD |
| XIII. Eficiencia algorítmica | ✅ | Dependen de N: diff de esquema, O(objetos + columnas) con `Map`; digests y diff de datos, O(filas) con memoria de un chunk o de un cubo (NC-008.9); estimación, O(tablas); calibración, tamaño fijo (últimas 20 corridas) |
| XX. Equipo (015 FR-044) | ✅ | `expert-migration` (comparador y estimador); `expert-plugins-ts` (`StatisticsProvider`); `expert-drivers-go` y `expert-drivers-java` (digest de rango); `expert-frontend-angular` (pantallas) |
| Todo gratis y en local (015 FR-036) | ✅ | Sin servicios externos |
| Pruebas | ✅ | `test-hardened` para las pruebas de migración y comparación; propiedades y canarios (tasks.md) |

## Riesgos
- **R-1**: La comparación en sistemas vivos puede dar falsos positivos. Mitigación: aviso «no atómico», una relectura y la clase `changed_during_compare` (NC-018.4).
- **R-2**: Estimaciones engañosas con estadísticas viejas. Mitigación: confianza explícita, rango ensanchado, conteo exacto opcional (NC-018.8), calibración.
- **R-3**: Fuga de valores de datos por el reporte o la traza. Mitigación: canarios en las pruebas (SC-004) y valores ocultos por defecto.
- **R-4**: 002 está centrado en el Run; registrar una operación sin Run exige una enmienda (NC-018.1). Hasta que exista, T021 queda bloqueada (la enmienda es T003).
- **R-5**: Costo de comparar tablas enormes en producción. Mitigación: Load Governor, ventanas, comparación por niveles y cancelación.
- **R-6**: Las constantes provisorias (p90 = 1,5 × p50, 7 días de estadísticas, mínimo de 5 muestras) pueden estar mal elegidas. Se miden con SC-006 y se ajustan por `documentation/DECISIONS.md`.
