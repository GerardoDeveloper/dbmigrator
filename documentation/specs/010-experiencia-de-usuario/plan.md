# Plan de implementación: Experiencia de usuario, accesibilidad e i18n

**Rama**: `010-experiencia-de-usuario` | **Fecha**: 2026-12-12 | **Spec**: [spec.md](spec.md)
**Depende de**: 001 (tema y layout base); las pantallas concretas viven en 002, 003, 006 y 007.

## Resumen

Consolidar el sistema de diseño, la accesibilidad, la i18n y las pantallas transversales (Inicio, layout general, Resultados/Historial/Configuración) y asegurar la coherencia entre todas las pantallas de las demás features. Desde 2026-12-19 suma un catálogo único de atajos de teclado y un organismo de pestañas numeradas (`dbm-tabs`) que usan 002, 003 y 006 (FR-012 y FR-013).

## Contexto técnico

**Dependencias**: Angular Material/CDK, `@angular/localize`, `axe-core`, Playwright
**Pruebas**: E2E de accesibilidad con axe, paridad de claves i18n, regresión visual (opcional)

## Verificación de la constitución

*Verificada contra la constitución 1.10.1 (Arts. I–XIX).*

| Principio | Estado |
|---|---|
| II. Arquitectura limpia y módulos genéricos (`lib`, 1.10.1) | ✅ El `renderer` solo importa `shared` y `tauri-bridge`; no importa `lib` (que es del backend). Los componentes agnósticos van en `shared-ui/`, no en `lib` |
| XI. UX segura/accesible/i18n | ✅ NC-010.1 (resuelta) |
| XVIII. Patrones de diseño (1.9.0) | ✅ Facade en `tauri-bridge.ts` (única entrada a `@tauri-apps/api`), Atomic Design en la UI (`shared-ui/` por niveles, agnóstico y `OnPush`; páginas en `features/<feature>/pages/` que conectan los stores; FR-011 y 015 FR-041) y estado reactivo propio de Angular; el catálogo de atajos (FR-012) es una tabla de datos con un servicio que la consulta, no un Strategy (no hay variantes de un algoritmo); `dbm-tabs` (FR-013) es agnóstico (solo inputs y outputs; recibe el número por posición y no conoce el dominio); sin Strategy ni otro patrón agregado: la UI no tiene variantes de un algoritmo; Repository y Adapter no aplican a esta feature (no persiste ni integra tecnología externa fuera de `tauri-bridge.ts`) |
| XIX. SDD/ODD (1.8.1) | ✅ Se construye por SDD; un defecto visual o de accesibilidad contra la spec va por ODD con una prueba que lo reproduce, y cambiar un canal IPC corta a SDD |

## Estructura de la documentación

```text
documentation/specs/010-experiencia-de-usuario/
├── spec.md · plan.md · quickstart.md · tasks.md
└── implementation-details/
    ├── ux-sistema-de-diseno.md                       # §27 y subsecciones
    ├── layout-general-e-inicio.md                    # §11.0, 11.1, 27.5 Inicio
    └── ux-resultados-historial-configuracion.md      # §27.5
```

## Estructura del código fuente

```text
src/frontend/app/theme.ts        # tokens y tema (§27.2, §5)
src/frontend/app/                # layout y shell (§5)
src/frontend/app/keyboard/       # (propuesto) catálogo único de atajos (shortcuts.ts) y servicio que los maneja; FR-012
src/frontend/i18n/               # es / en (§5)
src/frontend/shared-ui/          # componentes reutilizables y agnósticos, Atomic Design (§5; FR-011)
  atoms/                         # botón, ícono, campo
  molecules/                     # campo con etiqueta y error
  organisms/                     # tabla, formulario, diálogo
    tabs/                        # (propuesto) dbm-tabs: pestañas numeradas; FR-013
  templates/                     # esqueletos de pantalla
src/frontend/features/<feature>/pages/   # páginas: únicas que conocen el dominio y conectan store y Facade
src/frontend/features/home/      # (§5)
documentation/{UX_REVIEW,UX_TESTING}.md
```
