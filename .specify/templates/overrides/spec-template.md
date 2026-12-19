# Especificación de Feature: [NOMBRE DE LA FEATURE]

**Rama de feature**: `[###-nombre-de-la-feature]`

**Creada**: [FECHA]

**Estado**: Borrador

**Entrada**: descripción del usuario: "$ARGUMENTS"

## Escenarios de usuario y pruebas *(obligatorio)*

<!--
  IMPORTANTE: las historias de usuario deben PRIORIZARSE como recorridos ordenados por importancia.
  Cada historia o recorrido debe poder PROBARSE DE FORMA INDEPENDIENTE: si implementás solo UNA de ellas,
  igual tenés un MVP (Producto Mínimo Viable) que entrega valor.

  Asigná prioridades (P1, P2, P3, etc.) a cada historia, donde P1 es la más crítica.
  Pensá cada historia como una porción de funcionalidad autónoma que se puede:
  - Desarrollar de forma independiente
  - Probar de forma independiente
  - Desplegar de forma independiente
  - Mostrar a los usuarios de forma independiente
-->

### Historia de usuario 1 - [Título breve] (Prioridad: P1)

[Describí este recorrido de usuario en lenguaje llano]

**Por qué esta prioridad**: [Explicá el valor y por qué tiene este nivel de prioridad]

**Prueba independiente**: [Describí cómo se puede probar por separado, por ejemplo: «Se prueba por completo con [acción concreta] y entrega [valor concreto]»]

**Escenarios de aceptación**:

1. **Dado** [estado inicial], **cuando** [acción], **entonces** [resultado esperado]
2. **Dado** [estado inicial], **cuando** [acción], **entonces** [resultado esperado]

---

### Historia de usuario 2 - [Título breve] (Prioridad: P2)

[Describí este recorrido de usuario en lenguaje llano]

**Por qué esta prioridad**: [Explicá el valor y por qué tiene este nivel de prioridad]

**Prueba independiente**: [Describí cómo se puede probar por separado]

**Escenarios de aceptación**:

1. **Dado** [estado inicial], **cuando** [acción], **entonces** [resultado esperado]

---

### Historia de usuario 3 - [Título breve] (Prioridad: P3)

[Describí este recorrido de usuario en lenguaje llano]

**Por qué esta prioridad**: [Explicá el valor y por qué tiene este nivel de prioridad]

**Prueba independiente**: [Describí cómo se puede probar por separado]

**Escenarios de aceptación**:

1. **Dado** [estado inicial], **cuando** [acción], **entonces** [resultado esperado]

---

[Agregá más historias de usuario según haga falta, cada una con su prioridad]

### Casos límite

<!--
  ACCIÓN REQUERIDA: el contenido de esta sección son marcadores de posición.
  Completalo con los casos límite que correspondan.
-->

- ¿Qué pasa cuando [condición límite]?
- ¿Cómo maneja el sistema [escenario de error]?

## Requisitos *(obligatorio)*

<!--
  ACCIÓN REQUERIDA: el contenido de esta sección son marcadores de posición.
  Completalo con los requisitos funcionales que correspondan.
-->

### Requisitos funcionales

- **FR-001**: El sistema DEBE [capacidad concreta, por ejemplo: «permitir a los usuarios crear cuentas»]
- **FR-002**: El sistema DEBE [capacidad concreta, por ejemplo: «validar direcciones de email»]
- **FR-003**: Los usuarios DEBEN poder [interacción clave, por ejemplo: «restablecer su contraseña»]
- **FR-004**: El sistema DEBE [requisito de datos, por ejemplo: «persistir las preferencias del usuario»]
- **FR-005**: El sistema DEBE [comportamiento, por ejemplo: «registrar todos los eventos de seguridad»]

*Ejemplo de cómo marcar requisitos poco claros (el marcador `NEEDS CLARIFICATION` se deja en inglés porque lo buscan las skills de Spec-kit):*

- **FR-006**: El sistema DEBE autenticar a los usuarios mediante [NEEDS CLARIFICATION: método de autenticación sin especificar: ¿email y contraseña, SSO, OAuth?]
- **FR-007**: El sistema DEBE conservar los datos del usuario durante [NEEDS CLARIFICATION: período de retención sin especificar]

### Entidades clave *(incluir si la feature maneja datos)*

- **[Entidad 1]**: [Qué representa, atributos clave sin detalles de implementación]
- **[Entidad 2]**: [Qué representa, relaciones con otras entidades]

## Criterios de éxito *(obligatorio)*

<!--
  ACCIÓN REQUERIDA: definí criterios de éxito medibles.
  Deben ser independientes de la tecnología y medibles.
-->

### Resultados medibles

- **SC-001**: [Métrica medible, por ejemplo: «Los usuarios completan la creación de una cuenta en menos de 2 minutos»]
- **SC-002**: [Métrica medible, por ejemplo: «El sistema soporta 1000 usuarios concurrentes sin degradarse»]
- **SC-003**: [Métrica de satisfacción, por ejemplo: «El 90 % de los usuarios completa la tarea principal al primer intento»]
- **SC-004**: [Métrica de negocio, por ejemplo: «Reducir en un 50 % los tickets de soporte relacionados con [X]»]

## Supuestos

<!--
  ACCIÓN REQUERIDA: el contenido de esta sección son marcadores de posición.
  Completalo con los supuestos basados en valores razonables por defecto,
  elegidos cuando la descripción de la feature no especificaba ciertos detalles.
-->

- [Supuesto sobre los usuarios destino, por ejemplo: «Los usuarios tienen conexión a internet estable»]
- [Supuesto sobre los límites del alcance, por ejemplo: «El soporte móvil queda fuera de la v1»]
- [Supuesto sobre los datos o el entorno, por ejemplo: «Se reutiliza el sistema de autenticación existente»]
- [Dependencia de un sistema o servicio existente, por ejemplo: «Requiere acceso a la API de perfiles de usuario existente»]
