---

description: "Plantilla de lista de tareas para implementar una feature"
---

# Tareas: [NOMBRE DE LA FEATURE]

**Entrada**: documentos de diseño de `documentation/specs/[###-nombre-de-la-feature]/`

**Prerrequisitos**: plan.md (obligatorio), spec.md (obligatorio para las historias de usuario), research.md, data-model.md, contracts/

**Pruebas**: los ejemplos de abajo incluyen tareas de prueba. En este proyecto las pruebas se escriben en el mismo commit que el código (Art. VIII); si la spec de la feature las pide de otro modo, seguí la spec.

**Organización**: las tareas se agrupan por historia de usuario para poder implementar y probar cada una de forma independiente.

## Formato: `[ID] [P?] [Historia] Descripción`

- **[P]**: se puede ejecutar en paralelo (archivos distintos, sin dependencias)
- **[Historia]**: a qué historia de usuario pertenece la tarea (p. ej., US1, US2, US3)
- Incluí las rutas exactas de los archivos en las descripciones
- La casilla `[x]` marca la tarea como hecha y es la fuente de verdad de su estado; `documentation/PROGRESS.md` guarda la evidencia

## Convenciones de rutas

- **Proyecto único**: `src/`, `tests/` en la raíz del repositorio
- **Aplicación web**: `backend/src/`, `frontend/src/`
- **Móvil**: `api/src/`, `ios/src/` o `android/src/`
- Las rutas de abajo asumen un proyecto único: ajustalas según la estructura del plan.md

<!--
  ============================================================================
  IMPORTANTE: las tareas de abajo son TAREAS DE EJEMPLO, solo para ilustrar.

  El comando /speckit-tasks DEBE reemplazarlas por tareas reales según:
  - Las historias de usuario de spec.md (con sus prioridades P1, P2, P3...)
  - Los requisitos de la feature en plan.md
  - Las entidades de data-model.md
  - Los endpoints de contracts/

  Las tareas DEBEN organizarse por historia de usuario para que cada una pueda ser:
  - Implementada de forma independiente
  - Probada de forma independiente
  - Entregada como un incremento del MVP

  NO dejes estas tareas de ejemplo en el tasks.md generado.
  ============================================================================
-->

## Fase 1: Preparación (infraestructura compartida)

**Propósito**: inicialización del proyecto y estructura básica

- [ ] T001 Crear la estructura del proyecto según el plan de implementación
- [ ] T002 Inicializar el proyecto de [lenguaje] con las dependencias de [framework]
- [ ] T003 [P] Configurar las herramientas de lint y formato

---

## Fase 2: Fundacional (prerrequisitos bloqueantes)

**Propósito**: infraestructura central que DEBE estar completa antes de implementar CUALQUIER historia de usuario

**⚠️ CRÍTICO**: no se puede empezar ninguna historia de usuario hasta completar esta fase

Ejemplos de tareas fundacionales (ajustalas según tu proyecto):

- [ ] T004 Configurar el esquema de base de datos y el framework de migraciones
- [ ] T005 [P] Implementar el framework de autenticación/autorización
- [ ] T006 [P] Configurar el enrutamiento de la API y la estructura de middleware
- [ ] T007 Crear los modelos/entidades base de los que dependen todas las historias
- [ ] T008 Configurar el manejo de errores y la infraestructura de logging
- [ ] T009 Configurar la gestión de la configuración del entorno

**Punto de control**: la base está lista; ya se puede empezar a implementar las historias de usuario en paralelo

---

## Fase 3: Historia de usuario 1 - [Título] (Prioridad: P1) 🎯 MVP

**Objetivo**: [Descripción breve de lo que entrega esta historia]

**Prueba independiente**: [Cómo verificar que esta historia funciona por sí sola]

### Pruebas de la historia de usuario 1 (OPCIONALES: solo si la spec las pide) ⚠️

> **NOTA: escribí estas pruebas PRIMERO y asegurate de que FALLEN antes de implementar**

- [ ] T010 [P] [US1] Prueba de contrato de [endpoint] en tests/contract/test_[nombre].py
- [ ] T011 [P] [US1] Prueba de integración de [recorrido de usuario] en tests/integration/test_[nombre].py

### Implementación de la historia de usuario 1

- [ ] T012 [P] [US1] Crear el modelo [Entidad1] en src/models/[entidad1].py
- [ ] T013 [P] [US1] Crear el modelo [Entidad2] en src/models/[entidad2].py
- [ ] T014 [US1] Implementar [Servicio] en src/services/[servicio].py (depende de T012, T013)
- [ ] T015 [US1] Implementar [endpoint/funcionalidad] en src/[ubicación]/[archivo].py
- [ ] T016 [US1] Agregar validación y manejo de errores
- [ ] T017 [US1] Agregar logging a las operaciones de la historia de usuario 1

**Punto de control**: en este punto, la historia de usuario 1 debería funcionar por completo y poder probarse de forma independiente

---

## Fase 4: Historia de usuario 2 - [Título] (Prioridad: P2)

**Objetivo**: [Descripción breve de lo que entrega esta historia]

**Prueba independiente**: [Cómo verificar que esta historia funciona por sí sola]

### Pruebas de la historia de usuario 2 (OPCIONALES: solo si la spec las pide) ⚠️

- [ ] T018 [P] [US2] Prueba de contrato de [endpoint] en tests/contract/test_[nombre].py
- [ ] T019 [P] [US2] Prueba de integración de [recorrido de usuario] en tests/integration/test_[nombre].py

### Implementación de la historia de usuario 2

- [ ] T020 [P] [US2] Crear el modelo [Entidad] en src/models/[entidad].py
- [ ] T021 [US2] Implementar [Servicio] en src/services/[servicio].py
- [ ] T022 [US2] Implementar [endpoint/funcionalidad] en src/[ubicación]/[archivo].py
- [ ] T023 [US2] Integrar con los componentes de la historia de usuario 1 (si hace falta)

**Punto de control**: en este punto, las historias de usuario 1 Y 2 deberían funcionar de forma independiente

---

## Fase 5: Historia de usuario 3 - [Título] (Prioridad: P3)

**Objetivo**: [Descripción breve de lo que entrega esta historia]

**Prueba independiente**: [Cómo verificar que esta historia funciona por sí sola]

### Pruebas de la historia de usuario 3 (OPCIONALES: solo si la spec las pide) ⚠️

- [ ] T024 [P] [US3] Prueba de contrato de [endpoint] en tests/contract/test_[nombre].py
- [ ] T025 [P] [US3] Prueba de integración de [recorrido de usuario] en tests/integration/test_[nombre].py

### Implementación de la historia de usuario 3

- [ ] T026 [P] [US3] Crear el modelo [Entidad] en src/models/[entidad].py
- [ ] T027 [US3] Implementar [Servicio] en src/services/[servicio].py
- [ ] T028 [US3] Implementar [endpoint/funcionalidad] en src/[ubicación]/[archivo].py

**Punto de control**: todas las historias de usuario deberían funcionar ahora de forma independiente

---

[Agregá más fases de historias de usuario según haga falta, con el mismo patrón]

---

## Fase N: Pulido y temas transversales

**Propósito**: mejoras que afectan a varias historias de usuario

- [ ] TXXX [P] Actualizar la documentación en documentation/
- [ ] TXXX Limpieza y refactorización del código
- [ ] TXXX Optimización de rendimiento en todas las historias
- [ ] TXXX [P] Pruebas unitarias adicionales (si se piden) en tests/unit/
- [ ] TXXX Endurecimiento de seguridad
- [ ] TXXX Ejecutar la validación de quickstart.md

---

## Dependencias y orden de ejecución

### Dependencias entre fases

- **Preparación (Fase 1)**: sin dependencias; se puede empezar de inmediato
- **Fundacional (Fase 2)**: depende de que termine la Preparación y BLOQUEA todas las historias de usuario
- **Historias de usuario (Fase 3+)**: todas dependen de que termine la fase Fundacional
  - Las historias pueden avanzar en paralelo (si hay personal)
  - O en orden secuencial de prioridad (P1 → P2 → P3)
- **Pulido (fase final)**: depende de que estén completas todas las historias deseadas

### Dependencias entre historias de usuario

- **Historia de usuario 1 (P1)**: puede empezar después de la Fase 2 (Fundacional); no depende de otras historias
- **Historia de usuario 2 (P2)**: puede empezar después de la Fase 2 (Fundacional); puede integrarse con la US1, pero debe poder probarse de forma independiente
- **Historia de usuario 3 (P3)**: puede empezar después de la Fase 2 (Fundacional); puede integrarse con la US1 y la US2, pero debe poder probarse de forma independiente

### Dentro de cada historia de usuario

- Las pruebas (si se incluyen) DEBEN escribirse y FALLAR antes de implementar
- Modelos antes que servicios
- Servicios antes que endpoints
- Implementación central antes que integración
- Terminar la historia antes de pasar a la siguiente prioridad

### Oportunidades de paralelismo

- Todas las tareas de Preparación marcadas [P] pueden correr en paralelo
- Todas las tareas Fundacionales marcadas [P] pueden correr en paralelo (dentro de la Fase 2)
- Una vez completa la fase Fundacional, todas las historias pueden empezar en paralelo (si el equipo lo permite)
- Todas las pruebas de una historia marcadas [P] pueden correr en paralelo
- Los modelos de una historia marcados [P] pueden correr en paralelo
- Distintas historias pueden ser trabajadas en paralelo por distintas personas

---

## Ejemplo de paralelismo: historia de usuario 1

```bash
# Lanzar juntas todas las pruebas de la historia de usuario 1 (si se piden pruebas):
Tarea: "Prueba de contrato de [endpoint] en tests/contract/test_[nombre].py"
Tarea: "Prueba de integración de [recorrido de usuario] en tests/integration/test_[nombre].py"

# Lanzar juntos todos los modelos de la historia de usuario 1:
Tarea: "Crear el modelo [Entidad1] en src/models/[entidad1].py"
Tarea: "Crear el modelo [Entidad2] en src/models/[entidad2].py"
```

---

## Estrategia de implementación

### Primero el MVP (solo la historia de usuario 1)

1. Completar la Fase 1: Preparación
2. Completar la Fase 2: Fundacional (CRÍTICA: bloquea todas las historias)
3. Completar la Fase 3: historia de usuario 1
4. **PARAR y VALIDAR**: probar la historia de usuario 1 de forma independiente
5. Desplegar o mostrar si está lista

### Entrega incremental

1. Completar Preparación + Fundacional → la base está lista
2. Agregar la historia de usuario 1 → probar de forma independiente → desplegar o mostrar (¡MVP!)
3. Agregar la historia de usuario 2 → probar de forma independiente → desplegar o mostrar
4. Agregar la historia de usuario 3 → probar de forma independiente → desplegar o mostrar
5. Cada historia agrega valor sin romper las anteriores

### Estrategia con equipo en paralelo

Con varios desarrolladores:

1. El equipo completa junto la Preparación y la fase Fundacional
2. Una vez terminada la fase Fundacional:
   - Desarrollador A: historia de usuario 1
   - Desarrollador B: historia de usuario 2
   - Desarrollador C: historia de usuario 3
3. Las historias se completan e integran de forma independiente

---

## Notas

- Tareas [P] = archivos distintos, sin dependencias
- La etiqueta [Historia] asocia la tarea con una historia de usuario concreta para la trazabilidad
- Cada historia de usuario debería poder completarse y probarse de forma independiente
- Verificá que las pruebas fallen antes de implementar
- Hacé un commit después de cada tarea o grupo lógico (los hace una persona o el flujo de ramas de `CLAUDE.md`)
- Parate en cualquier punto de control para validar la historia de forma independiente
- Evitá: tareas vagas, conflictos en un mismo archivo, dependencias entre historias que rompan la independencia
