# ADR-0029: Eficiencia algorítmica en todos los lenguajes (enmienda 1.12.0)

> Para quién: quien escriba, pruebe o revise código de DBMigrator, de junior a senior. Hace falta haber leído `.specify/memory/constitution.md` (Arts. I, IV, VIII y XIII).

**Estado**: Aceptado (2026-12-26) · **Decisor**: Gerardo pidió la regla. Los detalles los eligió el agente; NC-015.6 y NC-015.7 esperan su ratificación.

## Contexto
Gerardo pidió (2026-12-26) que los agentes escriban código eficiente, con la menor complejidad algorítmica posible. Pidió foco en Node.js, por el uso de heap, y también en los otros lenguajes.

Ya había reglas parciales: memoria O(1) respecto del volumen (Art. IV), el camino caliente de §9.5 y los *benchmarks* de 007 (FR-008 y FR-016). Ninguna pedía elegir el algoritmo por su complejidad sobre tablas, columnas o claves, ni declararla.

Sobre Node.js: V8 compila a código máquina lo que se ejecuta mucho (JIT), así que el costo más frecuente no es «interpretar» sino crear objetos, que agranda el heap y alarga las pausas del recolector; además, hay un solo hilo de eventos y un algoritmo lento lo bloquea.

## Opciones
1. **Dejar solo §9.5, el Art. IV y los *benchmarks*.** Descartada: no cubre el trabajo sobre el esquema, y un *benchmark* detecta la regresión pero no la elección inicial.
2. **Exigir la menor complejidad siempre y optimizar todo lo posible.** Descartada: choca con el Art. XIII (simplicidad) y con el orden del Art. I.
3. **Regla de complejidad con orden de prioridad, declaración en la doc y comprobación por pruebas, lint y revisión.** Elegida.

## Decisión
Opción 3. Es una aclaración del **Art. XIII**, sin artículo nuevo. La constitución pasa a **1.12.0** (menor: agrega una obligación). El contrato completo está en **015 FR-045**, con **SC-015** y **T036**.

- Orden: correcto y seguro (Art. I), después menor complejidad asintótica, y entre dos iguales, el más simple.
- Una microoptimización que complica el código necesita una medición. Una mejor complejidad asintótica no, y tampoco lo que §9.5 ya exige (*buffers* reutilizados en los codificadores).
- Sobre filas, bytes y *chunks*: tiempo O(n), u O(n log n) si hace falta ordenar, y memoria O(1).
- Sobre tablas, columnas y claves: O(n) u O(n log n). O(n²) o peor solo con una justificación que `code-reviewer` acepta (NC-015.6).
- Cada función que depende de N declara su complejidad.
- Se comprueba con pruebas de escala (N ≥ 1.000: con N = 1.000, un O(n log n) correcto crece 13,3×, por debajo del tope de 15×), prueba de heap en Node (filas en `engine`, eventos de traza en `core`), *benchmarks* de 007, lint y revisión (NC-015.7).

```mermaid
flowchart LR
    F["Función que depende de N"] --> D["Declara complejidad en su doc"]
    D --> P["Prueba de escala: N ≥ 1.000 y 10·N<br/>cuenta operaciones"]
    D --> L["Lint: lo detectable"]
    P --> R["code-reviewer: ¿declarada = real?<br/>¿se podía mejor?"]
    L --> R
    R -->|"peor sin justificación"| B["Bloqueante"]
    R -->|"cumple"| OK["Aprobado"]
```

Ejemplo. Cruzar las claves foráneas con sus tablas:

```ts
// O(tablas × claves): recorre todas las tablas por cada clave.
for (const fk of foreignKeys) {
  const table = tables.find((t) => t.name === fk.table);
}

// O(tablas + claves): un índice y una búsqueda por clave.
const byName = new Map(tables.map((t) => [t.name, t]));
for (const fk of foreignKeys) {
  const table = byName.get(fk.table);
}
```

## Consecuencias
- La constitución queda en **1.12.0**.
- Los `plan.md` de las otras features la re-verifican en su próximo `/speckit-plan`.
- Cuesta más: hay que escribir pruebas de escala y dobles que cuenten operaciones.
- No cambia valores de producto, contratos ni los objetivos de rendimiento de 007.
- **Limitación declarada**: ningún control automático prueba que la complejidad sea la mínima. Eso es juicio de revisión.
- **Limitación declarada**: un doble solo cuenta lo que pasa por él. Un recorrido sobre una estructura interna puede no verse. Lo cubren la revisión y `test-breaker`.

## Verificación
- Pruebas de escala y prueba de heap de T036 dentro de `make verify` o del *target* que defina la tarea.
- Reglas de lint de T036 por lenguaje.
- Punto de eficiencia de `code-review-checklist.md` (sección 7).

## Condición de revisión
Revisar este ADR si las pruebas de escala resultan inestables o no detectan regresiones reales, si la justificación de O(n²) se usa seguido, si el costo de las pruebas frena las tareas o si Gerardo cambia NC-015.6 o NC-015.7.
