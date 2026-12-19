# ADR-0018: Metodología SDD para construir y ODD para corregir (enmienda 1.8.0)

> Para quién: quien necesite saber cuándo un cambio entra por el ciclo completo de Spec-kit (SDD) y cuándo por el flujo de corrección (ODD), y por qué ODD está definido explícitamente en el proyecto. Hace falta haber leído `.specify/memory/constitution.md` (Arts. I, VIII, X y XIX) y el «Flujo por tarea» de `CLAUDE.md`.

**Estado**: Aceptado (2026-12-19) · **Decisor**: Gerardo pidió la regla y aprobó la propuesta.

## Contexto
Gerardo pidió usar **SDD** (Spec-Driven Development) para construir la app desde cero y **ODD** (él lo llamó *Organic Driven Development*) para correcciones y bugs.

SDD es el ciclo que el proyecto ya usa con Spec-kit: spec, plan, tasks, implement. ODD **no es un estándar reconocido**: hay poca bibliografía y las interpretaciones difieren. Si no se define, cada agente lo entiende a su manera. Por eso el proyecto lo define de forma explícita.

Hay dos riesgos opuestos:
- Pasar un fix chico por spec, plan y tasks es demasiada ceremonia. Incentiva saltear el proceso.
- Un «arreglo orgánico» sin reglas puede dejar fixes sin prueba, o mover la spec en silencio para que coincida con el código. Eso viola el Art. X y la regla de CLAUDE.md de nunca cambiar la especificación para que coincida con el código.

La regla de enmienda (Gobernanza) exige ADR, actualización de la constitución con incremento de versión y revisión de los `plan.md` afectados.

## Opciones
1. **SDD para todo.** Descartada: ceremonia excesiva en los fixes, e incentiva saltear el proceso.
2. **ODD sin definir («orgánico» libre).** Descartada: cada agente lo interpreta distinto. Riesgo de fixes sin prueba o que mueven la spec sin avisar.
3. **SDD para construir y cambiar comportamiento; ODD definido y acotado para defectos.** Elegida.

## Decisión
Opción 3. Se agrega el **Art. XIX** a la constitución (versión **1.8.0**, menor: agrega un principio sin cambiar los existentes) y el **FR-038** a la feature 015.

### SDD: cuándo
Ciclo completo de Spec-kit (spec → plan → tasks → implement), más el flujo por tarea del paso 3 de la constitución. Se usa para:
- funcionalidad nueva;
- cambio del comportamiento esperado;
- cambio de contrato.

### ODD: cuándo
Flujo de corrección para **un defecto donde el código no cumple lo que la spec ya dice**. Pasos:
1. **Reproducir** con una prueba que falla por la causa del defecto, antes de tocar código de producción.
2. **Escribir la causa raíz** en una línea.
3. **Fix mínimo en el código**, nunca en la prueba ni en la spec.
4. **La prueba pasa y se cumplen las mismas puertas de calidad** del flujo por tarea: ciclo de autocorrección, `test-breaker` acotado a lo que tocó el fix, `make verify` en Docker, `code-reviewer` y documentación de las funciones tocadas.
5. **Registro breve**: entrada en `Documentacion/PROGRESS.md` (síntoma, causa, prueba que lo reproduce, commit), commit `fix(<ámbito>): …`, fila en «Qué falló y por qué» de `Documentacion/handoff.md` y lección en `CLAUDE.md` si la causa puede repetirse.

**ODD solo ahorra spec, plan y tasks.** No saltea ninguna puerta de calidad ni ninguna prueba.

### La spec es la fuente de verdad
Si el defecto muestra que la spec está mal, incompleta o ambigua, o que el comportamiento esperado tiene que cambiar, **no es ODD**. Se para, se resuelve con `/speckit-clarify`, se registra en `Documentacion/DECISIONS.md`, se actualiza la spec y se sigue por SDD. Nunca se cambia la spec para que coincida con el código.

### Criterio de corte: cuándo ODD pasa a SDD
El fix pasa a SDD si ocurre **cualquiera** de estas condiciones:
- **Toca más de un módulo.** Módulo es la carpeta de primer nivel dentro de una capa (`src/backend/<capa>/<módulo>`), un plugin `src/backend/plugins/<motor>`, un sidecar o el shell. Las pruebas no cuentan.
- **Cambia un contrato**: un puerto de `application/ports`, un esquema IPC o Zod, el protocolo de un sidecar, el esquema de App DB o TraceStore, el formato de un reporte, o la API de plugins o sus *capabilities*.
- **Cambia el comportamiento esperado.**
- **Necesita una dependencia nueva.**

Si el corte se cruza a mitad del fix, se pasa a SDD **conservando la prueba de reproducción**. Ante la duda, SDD: es la opción más segura (Art. I).

### Fallo dentro de una tarea de SDD
Un fallo encontrado mientras se implementa una tarea de SDD es parte del ciclo de autocorrección de esa tarea. No es un ODD.

```mermaid
flowchart TD
    A[Pedido] --> B{¿Defecto donde el código<br/>no cumple lo que la spec dice?}
    B -- No --> S[SDD: spec, plan, tasks, implement]
    B -- Sí --> C{¿Cruza el criterio de corte?<br/>más de un módulo, contrato,<br/>comportamiento, dependencia nueva}
    C -- Sí o duda --> S
    C -- No --> D[ODD: prueba que falla,<br/>causa raíz, fix mínimo,<br/>puertas de calidad, registro]
    D -. se cruza el corte a mitad del fix .-> S
    D -. la spec está mal o ambigua .-> E[/speckit-clarify + DECISIONS.md/]
    E --> S
```

## Consecuencias
- La constitución queda en **1.8.0**. `spec.md` y `plan.md` de la 015 y `Documentacion/handoff.md` deben citar esa versión.
- La 015 suma **FR-038** (elegir SDD u ODD según este criterio y cumplir los pasos de ODD cuando corresponda).
- Todo defecto que cumple la spec deja una **prueba de reproducción** que falla sin el fix. Esa prueba se conserva si el trabajo pasa a SDD.
- `Documentacion/code-review-checklist.md` incorpora un punto: un PR `fix` tiene prueba de reproducción que falla sin el fix, cumple el criterio de corte y no cambia spec ni contratos. `code-reviewer` lo aplica.
- Los `plan.md` verificados contra 1.7.x re-verifican el Art. XIX en su próximo `/speckit-plan`.
- **Limitación declarada**: ningún control automático decide si un cambio «toca un contrato» o «cambia el comportamiento». Lo juzga la revisión. El criterio de módulo sí es mecánico (carpetas), pero el resto depende del criterio de quien revisa.

## Verificación
- Checklist de revisión (punto indicado arriba), aplicado por `code-reviewer` en cada PR `fix`.
- `Documentacion/PROGRESS.md` y `Documentacion/handoff.md` muestran, por cada ODD, síntoma, causa, prueba y commit.

## Condición de revisión
Revisar este ADR si `code-reviewer` detecta fixes que debieron ir por SDD y entraron por ODD de forma recurrente, si el criterio de corte resulta demasiado estricto y frena correcciones triviales, o si una enmienda posterior cambia el Art. I, el Art. VIII o el flujo por tarea.
