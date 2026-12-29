# Plan de implementación: Mapeo a un destino existente

**Feature**: `019-mapeo-a-destino-existente` · **Spec**: `spec.md` · **ADR**: [ADR-0024](../../adr/0024-mapeo-a-destino-existente.md)

## Resumen
Un modo opcional del plan de 006: en vez de **calcular** el destino a partir del origen, la persona **elige** entre lo que ya existe en el destino. Todo lo que ya existe se reutiliza: la introspección y la matriz de fidelidad de 004, la Revisión y el hash de 006, el preflight y la huella de esquema de 007, la integridad de 008, el reporte de 002 y el tipo `ObjectPair` de 018. Lo nuevo es chico: el emparejamiento 1:1, la regla de compatibilidad de tipos, el recorte de estrategias y la revalidación del destino. No se agrega ningún proceso, almacén, lenguaje ni dependencia.

## Contexto técnico
- **Decisiones en TS** (`domain` y `application`): sugerencia por nombre, evaluación de compatibilidad de cada par, reglas de columnas sin pareja, estrategias permitidas, revalidación. Todo es lógica de plan, no de plano de datos.
- **Plano de datos**: sin cambios de protocolo salvo lo que ya hace 007 al cargar. La escritura usa los mismos `BulkWriter`/`Upserter` con la lista de columnas **destino** de cada par. T017 verifica que el escritor acepte un nombre de columna destino distinto del de origen sin recalcularlo.
- **Relación con `ObjectPair` (018 FR-002)**: 018 lo define para el comparador (objeto de origen, objeto de destino, renombrados de objeto y de columna). Es el mismo concepto que necesita el mapeo: un par de tablas con sus pares de columnas. **No se inventa otro tipo.** Se reutiliza con una única adición, `pairOrigin` (`suggested`/`confirmed`), que el comparador ignora. Como 018 va primero, 018 T004 ya lo crea en un lugar neutral (`src/backend/domain/pairing/`) y `domain/comparison/` lo importa de ahí; T005 solo le agrega `pairOrigin`. Así 018 puede comparar «desde un plan» usando los pares del plan sin conversiones.
- **Capabilities** (declarativas, sin `if/switch` por motor): `writableGeneratedColumns` (el motor permite insertar explícitamente en columnas *identity* o calculadas, por tipo de columna), y se reutilizan las de 004 para `RowCounter` y para la introspección.
- **Puertos**: se reutiliza la introspección del plugin (004). Nuevo en `src/backend/application/ports/`: `ColumnCompatibility` (evalúa un par de columnas ya llevadas a canónico). Su implementación es de `domain` (función pura) y no necesita Adapter; el puerto existe para inyectarla en la aplicación y en los dobles de prueba.
- **Módulo genérico** (`lib`, ADR-0023): `src/backend/lib/name-pairing/` empareja dos listas de nombres con una función de normalización recibida por parámetro. No importa capas ni `shared` y no conoce tablas, columnas ni motores. Se justifica porque se usa en tres lugares (esquemas, tablas, columnas) y es lógica pura. Trae pruebas y `README.md`.
- **Contratos IPC** (Zod, nombres provisorios a fijar en T006): `mapping:loadTarget` (introspección paginada del destino), `mapping:suggest`, `mapping:setPair`, `mapping:clearPair`, `mapping:evaluatePair`. Cambia el esquema del plan: `targetMode`, `target` y `pairOrigin` en `TableMapping`/`ColumnMapping`, `planSchemaVersion` + 1.
- **Ubicación**: `src/backend/domain/pairing/` (tipos), `src/backend/domain/mapping/compatibility/` (Strategy por familia canónica), `src/backend/application/mapping/` (casos de uso), `src/backend/lib/name-pairing/`; UI en `src/frontend/shared-ui/molecules/pair-row/`, `src/frontend/shared-ui/organisms/pairing-board/` y la página en `src/frontend/features/plan/pages/`.
- **Patrones** (Art. XVIII): *Strategy* por composición para la compatibilidad (una variante por familia: texto, entero, decimal, fecha/hora, binario), todas con la misma suite de *contract tests*; *Adapter* para la introspección del destino (ya existe en el plugin); *Pipeline* ya existente de 007 para la carga. Se nombran en el doc de cada clase con su porqué. Sin Singleton ni Factory con `switch` por motor.
- **UI** (Atomic Design, 015 FR-041): la molécula `pair-row` (elemento de origen, selector del destino, estado y motivo) y el organismo `pairing-board` (dos listas) son agnósticos: solo `input()`/`model()`/`output()` y `ng-content`, sin store, Facade ni `tauri-bridge`. La página de la feature conecta el store NgRx Signals y la Facade. Todo `OnPush`, prueba aislada con `axe-core`, sin arrastrar como única vía.

## Arquitectura

```mermaid
flowchart LR
  UI[Página del wizard: paso de mapeo] -->|check + pares| App[core: casos de uso de mapeo]
  App --> INT[Introspección del plugin destino - solo lectura]
  App --> NP[lib/name-pairing: sugerencia]
  App --> CC[ColumnCompatibility: Strategy por familia]
  CC --> MAT[Matriz de fidelidad 004]
  App --> PLAN[Plan 006: TableMapping/ColumnMapping + pairOrigin]
  PLAN --> HASH[previewHash con huella del destino]
  PLAN --> TPL[Plantillas 016: pares por nombre]
  PLAN --> RUN[Preflight 007: reintrospección del destino]
  RUN -->|difiere| PC[PLAN_CHANGED target_schema_changed]
  RUN --> ENG[Motor 007: append / upsert / truncate_and_load]
  ENG --> INTEG[Integridad 008 por pares]
  PLAN --> REP[Reporte 002: sección de pares]
  PLAN -.->|ObjectPair| CMP[Comparador 018]
```

Flujo de una persona en el paso de mapeo:

```mermaid
flowchart TD
  A[Check apagado] -->|sigue igual que hoy| Z[Opciones y Revisión de 006]
  A -->|enciende el check| B[Introspección del destino, solo lectura]
  B --> C[Sugerencia por nombre: pares suggested]
  C --> D[La persona confirma, cambia o deja sin pareja]
  D --> E{Evalúa cada par}
  E -->|tipo contenido y nulabilidad ok| F[accepted]
  E -->|LOSSY, UNSUPPORTED, no verificable| G[blocked con motivo]
  G --> D
  F --> H{Columnas sin pareja ok?}
  H -->|destino NOT NULL sin default| G2[Plan bloqueado]
  H -->|sí| I[Estrategia: append, upsert o truncate_and_load]
  I --> Z
```

## Verificación de la constitución
Versión de referencia: constitución **1.12.2** (Arts. I a XX). Se detallan los Arts. II (módulos genéricos en `lib`), XIII (eficiencia), XVIII (patrones) y XX (equipo).

| Artículo / regla | Estado | Nota |
|---|---|---|
| Estrategias destructivas | ✅ | `truncate_and_load` y `upsert` sobre tablas emparejadas exigen backup verificado, confirmación tipada de que el otro sistema está detenido (la app no puede impedir escrituras ajenas) y, en producción, lo de 009 (NC-019.12, NC-019.15); `append` no. El rollback restaura el backup y pide siempre confirmación tipada (007 NC-007.25) (RI-2) |
| Origen siempre solo lectura | ✅ | Sin cambios; el destino se lee solo en catálogo hasta el Run |
| Seguridad: secretos solo en `core` | ✅ | La introspección del destino usa las credenciales de 003 como cualquier otra lectura; ningún secreto va a la UI |
| SQL: identificadores por `quoteIdent` sobre lista blanca | ✅ | La lista blanca suma el destino introspectado; la persona elige de una lista, no escribe nombres (FR-003) |
| Integridad > comodidad | ✅ | Par `LOSSY`, `UNSUPPORTED` o no verificable bloquea; nada se acepta solo (NC-019.2, NC-019.3) |
| No afectar producción | ✅ | Sin DDL de estructura en las tablas emparejadas (salvo desactivar y reactivar lo que ya tenían, FR-014); `truncate_and_load` con confirmación reforzada (FR-013, FR-014) |
| Memoria O(1) | ✅ | Introspección paginada; sin cargar todo el catálogo en un mensaje (FR-024) |
| Números y fechas | ✅ | Conteos `bigint`/*string*; precisión y escala como enteros pequeños, nunca `Number()` sobre conteos |
| Fallas ambiguas | ✅ | Sin reintento automático; el destino que cambia detiene el plan o la tabla, no se reintenta |
| Trazabilidad | ✅ | Cada par confirmado queda en el plan con quién y cuándo; la intención del Run se registra como siempre (007) |
| Hexagonal (§4.2) | ✅ | Reglas en `domain`/`application`; `lib` sin imports de capas; `renderer` solo importa `shared` |
| Art. II 1.10.0 (módulos genéricos) | ✅ | `lib/name-pairing/` sin estado global, sin motores, con pruebas y README; no es especulativo (tres usos) |
| XVIII. Patrones | ✅ | Strategy por familia de tipo; Atomic Design en la UI; sin `switch` por motor |
| XIX. SDD/ODD | ✅ | Funcionalidad nueva y cambio de contrato del plan: SDD |
| XIII. Eficiencia algorítmica | ✅ | Dependen de N: sugerencia por nombre, O(tablas + columnas) con `Map` por nombre normalizado; regla 1:1, `Set`; evaluación de pares, O(columnas); validación por pares, por trozos de claves |
| XX. Equipo (015 FR-044) | ✅ | `expert-migration` (mapeo, compatibilidad, revalidación e integridad); `expert-plugins-ts` (*capability* y tipos introspeccionados); `expert-frontend-angular` (molécula, organismo y página) |
| Todo gratis y en local (015 FR-036) | ✅ | Sin servicios externos ni dependencias nuevas |
| Pruebas | ✅ | Tabla de pares, propiedades y pruebas de no-DDL en `test-hardened` (tasks.md) |

## Riesgos
- **R-1**: Un emparejamiento por nombre parecido pero de significado distinto (`estado` contra `estado`) carga datos en la columna equivocada. Mitigación: la sugerencia nunca se acepta sola, el plan con pares `suggested` no se confirma y la Revisión muestra cada par (NC-019.2).
- **R-2**: La compatibilidad de tipos entre motores distintos tiene casos finos (largo en bytes contra caracteres, `timestamp` con y sin zona, `decimal` con distinta precisión máxima). Mitigación: ante la duda se bloquea con el motivo «no verificable» y la matriz de pruebas cruza todos los pares de motores (SC-002).
- **R-3**: El destino cambia entre la Revisión y la ejecución. Mitigación: huella del destino en el hash y revalidación en el preflight y por tabla (NC-019.7).
- **R-4**: 008 y 007 NC-007.12 asumen un destino creado por el Run. Mitigación: NC-019.11, NC-006.8 y NC-007.19 (enmiendas de T003, ya escritas).
- **R-5**: Cargar en una tabla con *triggers*, FK o datos previos puede fallar o dar resultados inesperados. Mitigación: se respetan las restricciones del destino, la Revisión muestra el conteo previo y los errores de lote se clasifican como siempre (007).
- **R-6**: La regla de tipos (NC-019.3) está ratificada por Gerardo (2026-12-19): `LOSSY` y `UNSUPPORTED` bloquean. Si alguna vez se cambia, la regla vive en una sola función de dominio (T009), así el cambio es local.
- **R-7**: Pedir `ObjectPair` a 018 acopla el orden de entrega. Mitigación: 018 va primero en la Etapa 12, 018 T004 ya crea el tipo en el lugar neutral y T005 solo le agrega `pairOrigin`, sin cambiar su contrato.
