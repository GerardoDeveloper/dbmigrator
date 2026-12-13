---
description: "Lista de tareas de la feature 010 — Experiencia de usuario"
---

# Tareas: Experiencia de usuario, accesibilidad e i18n

**Prerrequisitos**: 001. **Origen**: §27 y §11.0–11.1. Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».

## Fase 1: Preparación
- [ ] T001 [P] Aplicar NC-010.1 (íconos y gráficos), NC-001.6 (lint de literales; 010.3 era duplicada) y NC-010.4 (mecanismo i18n)
- [ ] T002 [P] Configurar i18n (mecanismo según NC-010.4) con `es-AR` por defecto e inglés preparado en `src/renderer/i18n/`

## Fase 2: Historia 1 — Sistema de diseño (P1) 🎯 MVP
- [ ] T003 [P] [US1] Test de contraste y de tokens en claro/oscuro
- [ ] T004 [US1] Implementar tokens y tema Angular Material en `src/renderer/app/theme.ts` y componentes base en `src/renderer/shared-ui/`
- [ ] T005 [US1] Componentes de estado vacío/carga/error

## Fase 3: Historia 2 — Accesibilidad (P1)
- [ ] T006 [P] [US2] E2E con axe sobre todas las pantallas en `tests/e2e/a11y.spec.ts`
- [ ] T007 [US2] Gestión de foco, diálogos accesibles, `prefers-reduced-motion`

## Fase 4: Historia 3 — i18n (P1)
- [ ] T008 [P] [US3] Test de paridad de claves entre los idiomas traducidos y lint de literales
- [ ] T009 [US3] Utilidades de formato `es-AR` (compartidas con el reporte, ver 002/T026)

## Fase 5: Historia 4 — Inicio y wizard (P2)
- [ ] T010 [P] [US4] E2E de Inicio (acciones rápidas, recientes, banner de reanudación)
- [ ] T011 [US4] Implementar layout general, Inicio y navegación del wizard

## Fase 6: Historia 5 — Revisión de UX (P3)
- [ ] T012 [US5] Crear `docs/UX_REVIEW.md` y `docs/UX_TESTING.md` con checklists y el protocolo de 5 sesiones de §27.10

## Fase 7: Confirmaciones y rendimiento percibido
- [ ] T012b [P] E2E: acción destructiva no se ejecuta con Enter ni con un clic; parada de emergencia con un clic (§27.7)
- [ ] T012c Verificar interacciones < 100 ms, listas virtualizadas y progreso ≤ 4/s (§27.9)

## Pulido
- [ ] T013 Validar `quickstart.md`; registrar la salida de `make verify` en `docs/PROGRESS.md`

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T014 [P] Panel de ayuda contextual por pantalla (FR-010), con axe y navegación por teclado.
- [ ] T015 [P] Catálogo de ayuda por código de error y test de CI de cobertura (FR-010).

## Dependencias
US1 → US2/US3 → US4 → US5. Las pantallas concretas se implementan en las features 002, 003, 006 y 007 sobre estos componentes.
