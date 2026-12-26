# Plan de implementación: [FEATURE]

**Rama**: `[###-nombre-de-la-feature]` | **Fecha**: [FECHA] | **Spec**: [spec.md](./spec.md)

**Nota**: esta plantilla la completa el comando `/speckit-plan`; su definición describe el flujo de ejecución.

## Resumen

[Extraé de la spec de la feature: requisito principal + enfoque técnico según la investigación]

## Contexto técnico

<!--
  ACCIÓN REQUERIDA: reemplazá el contenido de esta sección con los detalles técnicos
  del proyecto. La estructura se presenta a modo orientativo para guiar
  la iteración.
-->

**Lenguaje/Versión**: [p. ej., Python 3.11, Swift 5.9, Rust 1.75 o NEEDS CLARIFICATION]

**Dependencias principales**: [p. ej., FastAPI, UIKit, LLVM o NEEDS CLARIFICATION]

**Almacenamiento**: [si aplica, p. ej., PostgreSQL, CoreData, archivos o N/A]

**Pruebas**: [p. ej., pytest, XCTest, cargo test o NEEDS CLARIFICATION]

**Plataforma de destino**: [p. ej., servidor Linux, iOS 15+, WASM o NEEDS CLARIFICATION]

**Tipo de proyecto**: [p. ej., biblioteca/cli/servicio web/app móvil/compilador/app de escritorio o NEEDS CLARIFICATION]

**Metas de rendimiento**: [específicas del dominio, p. ej., 1000 req/s, 10k líneas/s, 60 fps o NEEDS CLARIFICATION]

**Restricciones**: [específicas del dominio, p. ej., <200 ms p95, <100 MB de memoria, funciona sin conexión o NEEDS CLARIFICATION]

**Escala/Alcance**: [específicos del dominio, p. ej., 10k usuarios, 1M de líneas, 50 pantallas o NEEDS CLARIFICATION]

## Verificación de la constitución

*PUERTA: debe pasar antes de la investigación de la Fase 0. Re-verificar después del diseño de la Fase 1.*

[Puertas determinadas según `.specify/memory/constitution.md`. Verificá la feature contra **todos los artículos I a XIX** de la versión vigente (citá la versión, hoy 1.10.1), con una fila por artículo que aplique y una nota honesta. En particular: Art. II (módulos genéricos de `lib`: qué va a la librería de su lenguaje y qué se queda en su capa), Art. XVIII (patrones de diseño: nombrá el problema y el patrón elegido, por ejemplo Strategy cuando hay dos o más variantes intercambiables, o «ninguno» si el código simple alcanza) y Art. XIX (metodología: esta feature es SDD; un defecto contra la spec va por ODD, y si cambia un contrato corta a SDD). Anotá la versión de la constitución contra la que se verificó.]

## Estructura del proyecto

### Documentación (esta feature)

```text
documentation/specs/[###-feature]/
├── plan.md              # Este archivo (salida del comando /speckit-plan)
├── research.md          # Salida de la Fase 0 (comando /speckit-plan)
├── data-model.md        # Salida de la Fase 1 (comando /speckit-plan)
├── quickstart.md        # Salida de la Fase 1 (comando /speckit-plan)
├── contracts/           # Salida de la Fase 1 (comando /speckit-plan)
└── tasks.md             # Salida de la Fase 2 (comando /speckit-tasks; NO lo crea /speckit-plan)
```

### Código fuente (raíz del repositorio)
<!--
  ACCIÓN REQUERIDA: reemplazá el árbol de ejemplo de abajo por la estructura
  concreta de esta feature. Borrá las opciones que no uses y expandí la estructura
  elegida con rutas reales (p. ej., apps/admin, packages/algo). El plan entregado
  no debe incluir las etiquetas de «Opción».
-->

```text
# [QUITAR SI NO SE USA] Opción 1: Proyecto único (POR DEFECTO)
src/
├── models/
├── services/
├── cli/
└── lib/

tests/
├── contract/
├── integration/
└── unit/

# [QUITAR SI NO SE USA] Opción 2: Aplicación web (cuando se detectan «frontend» + «backend»)
backend/
├── src/
│   ├── models/
│   ├── services/
│   └── api/
└── tests/

frontend/
├── src/
│   ├── components/
│   ├── pages/
│   └── services/
└── tests/

# [QUITAR SI NO SE USA] Opción 3: Móvil + API (cuando se detecta «iOS/Android»)
api/
└── [igual que backend arriba]

ios/ o android/
└── [estructura propia de la plataforma: módulos de la feature, flujos de UI, pruebas de la plataforma]
```

**Decisión de estructura**: [Documentá la estructura elegida y referenciá los
directorios reales capturados arriba]

## Seguimiento de complejidad

> **Completar SOLO si la verificación de la constitución tiene violaciones que hay que justificar**

| Violación | Por qué hace falta | Alternativa más simple descartada porque |
|-----------|--------------------|------------------------------------------|
| [p. ej., un 4.º proyecto] | [necesidad actual] | [por qué 3 proyectos no alcanzan] |
| [p. ej., patrón Repository] | [problema concreto] | [por qué el acceso directo a la base no alcanza] |
