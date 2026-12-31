---
description: "Lista de tareas de la feature 010 — Experiencia de usuario"
---

# Tareas: Experiencia de usuario, accesibilidad e i18n

**Prerrequisitos**: 001. **Origen**: §27 y §11.0–11.1. Pruebas primero.
**Rutas**: según §5; lo que no figura en §5 está marcado «(propuesto)».
**Etapa del ROADMAP**: la 6 (experiencia de usuario), salvo T001–T005, T016 y T019, que van en la **Etapa 1** (junto a la fundación; reauditoría 2026-12-19, hallazgo 35; T019 `dbm-tabs` la necesitan 002, 003 y 006 en las Etapas 2 y 4: tercera auditoría, H-05). También van en la Etapa 1, antes de T019, el catálogo y el servicio de T018 (sin la pantalla de ayuda), con las pruebas de unidad de T017, porque T019 registra `Ctrl+1`…`Ctrl+9`. La Etapa 5 solo suma el atajo de parada de 009 T011 (ajustado 2026-12-29, tercer Analyze, TA-26). Dentro de la Etapa 1, T002 y T004 van antes del resto de las Fases 1–2 (Analyze, AN-30).

## Fase 1: Preparación
- [ ] T001 [P] NC-010.1 (íconos y gráficos), NC-001.6 (lint de literales; 010.3 era duplicada) y NC-010.4 (mecanismo i18n) **ya están incorporadas en `spec.md`; el trabajo es instalarlas**: dependencias y configuración de Material Symbols, ECharts y la regla `dbm/no-literal-text`
- [x] T002 [P] Configurar i18n según NC-010.4: catálogo único `src/backend/shared/i18n/es-AR.json` (ICU), cargado en Angular con Transloco, con `es-AR` por defecto e inglés preparado; sin `@angular/localize`. Los mensajes ICU se formatean con `IcuTranspiler` sobre `intl-messageformat`, sin el complemento de MessageFormat de Transloco, que exige `unsafe-eval` (ADR-0033)

**Salida**: la regla `dbm/no-literal-text` corre en `npm run verify` y el catálogo `es-AR` carga en la app (FR-003).

## Fase 2: Historia 1 — Sistema de diseño (P1)
- [x] T003 [P] [US1] Test de contraste y de tokens en claro/oscuro
- [x] T004 [US1] Implementar tokens y tema Angular Material en `src/frontend/app/theme.ts` y componentes base en `src/frontend/shared-ui/`. **Esta tarea es la dueña de `theme.ts`**: la T014 de la feature 001 difiere a esta. El tema se aplica sobre la pantalla mínima que crea 015 T022 (ajustado 2026-12-29, tercer Analyze, TA-14)
- [x] T005 [US1] Componentes de estado vacío/carga/error
- [x] T016 [US1] Librería de componentes por niveles de Atomic Design (FR-011; 015 FR-041): armar `src/frontend/shared-ui/{atoms,molecules,organisms,templates}/` con los componentes base de la T004 y los de estado de la T005 en su nivel, todos `OnPush`, agnósticos (`input()`/`model()`/`output()`/`ng-content`, sin stores, Facades ni `tauri-bridge`) y cada uno con su prueba aislada (render, entradas, salidas, estados vacío/carga/error, teclado y `axe-core`); las páginas viven en `src/frontend/features/<feature>/pages/` y conectan el store y la Facade. Depende de la T004 y de 015 T032 (reglas de `depcruise` y de lint).

**Salida**: la galería de componentes y el E2E de Inicio muestran el tema en claro y oscuro sin violaciones de contraste (prueba independiente de la US1; FR-001 y FR-004).

## Fase 3: Historia 2 — Accesibilidad (P1)
- [ ] T006 [P] [US2] E2E con axe sobre todas las pantallas en `tests/e2e/a11y.spec.ts`
- [ ] T007 [US2] Gestión de foco, diálogos accesibles, `prefers-reduced-motion`

**Salida**: SC-001 demostrado (0 violaciones serias o críticas de axe y navegación 100% por teclado) y FR-002 cubierto.

## Fase 4: Historia 3 — i18n (P1)
- [ ] T008 [P] [US3] Test de paridad de claves entre los idiomas traducidos y lint de literales
- [ ] T009 [US3] Utilidades de formato `es-AR` (compartidas con el reporte, ver 002/T026)

**Salida**: SC-002 demostrado (ninguna cadena fuera de i18n y paridad de claves) y FR-003 cubierto.

## Fase 5: Historia 4 — Inicio y wizard (P2)
- [ ] T010 [P] [US4] E2E de Inicio (acciones rápidas, recientes, borradores, banner de reanudación)
- [ ] T011 [US4] Implementar layout general, Inicio y navegación del wizard; Inicio muestra los borradores de 006 T021

**Salida**: FR-005 demostrado por el E2E de Inicio.

## Fase 6: Historia 5 — Revisión de UX (P3)
- [ ] T012 [US5] Crear `documentation/UX_REVIEW.md` y `documentation/UX_TESTING.md` con checklists y el protocolo de 5 sesiones de §27.10

**Salida**: FR-007 cubierto: ambos documentos existen y `check:docs` los valida.

## Fase 6b: Historia 6 — Atajos y pestañas numeradas (P2)
*(Pedido de Gerardo, 2026-12-19. Etapa 6 del ROADMAP, salvo T019, las pruebas de unidad de T017 y el catálogo y servicio de T018, que van en la Etapa 1; ajustado 2026-12-29, tercer Analyze, TA-26.)*
- [ ] T017 [P] [US6] *(parcial: hecha (a))* Pruebas primero, en dos partes (segundo Analyze, ER-42): **(a)** *Etapa 1*, las de unidad, antes del catálogo de T018 (ajustado 2026-12-29, tercer Analyze, TA-26); **(b)** *Etapa 6*, los E2E. La casilla se marca al cerrar (b). (a) de unidad del catálogo (sin combinaciones duplicadas en el mismo ámbito, descripción i18n en cada atajo, `AltGr` no dispara `Ctrl+dígito`, ningún atajo actúa con `isComposing`, salvo la parada de emergencia); (b) E2E de SC-004 y SC-005 en `tests/e2e/keyboard.spec.ts` (propuesto): recorrido del catálogo, `Ctrl+1`…`Ctrl+9` y flechas en los grupos de 002, 003 y 006, `AltGr+2` en un campo, modal abierto y axe; y el caso de la parada de emergencia (H-06): con un modal abierto y con `isComposing` el atajo global sigue disparando y abre su confirmación por encima del diálogo; y que cada atajo capturado hace `preventDefault`
- [ ] T018 [US6] *(parcial: hechos el catálogo y el servicio de la Etapa 1)* Catálogo y servicio de atajos en `src/frontend/app/keyboard/` (propuesto), pantalla «Ayuda → Atajos» y `Shift+F1` (FR-012), con `aria-keyshortcuts` y tooltip en cada control. Depende de la T002 (i18n); solo la pantalla de ayuda depende además de la T014 (panel de ayuda). El catálogo y el servicio mínimos (registro, ámbitos y despacho), sin la pantalla de ayuda, van en la Etapa 1, antes de T019; en la Etapa 5, 009 T011 solo registra ahí su atajo de parada (H-29); la pantalla de ayuda va en la Etapa 6 (ajustado 2026-12-29, tercer Analyze, TA-26)
- [x] T019 [US6] Organismo `dbm-tabs` numerado en `src/frontend/shared-ui/organisms/tabs/` (propuesto), con su prueba aislada (teclado, estados, `axe-core`) (FR-013). Depende de la T016 y del catálogo y servicio de T018, donde registra `Ctrl+1`…`Ctrl+9` (ajustado 2026-12-29, tercer Analyze, TA-26). Lo adoptan las pantallas de 002, 003 y 006 en sus propias tareas de UI

**Salida**: SC-004 y SC-005 demostrados, y FR-012 y FR-013 cubiertos: el E2E recorre el 100 % del catálogo y los grupos de pestañas sin violaciones de axe.

## Fase 7: Confirmaciones y rendimiento percibido
- [ ] T012b [P] E2E: acción destructiva no se ejecuta con Enter ni con un clic; parada de emergencia con un clic (§27.7)
- [ ] T012c Verificar el rendimiento percibido (§27.9) con un E2E de Playwright (perfil `test-e2e`) que lo **mide** así: (a) interacciones < 100 ms: `PerformanceObserver` de tipo `event` sobre clic, tecla y cambio de ruta (INP); falla si alguna supera 100 ms con el IPC simulado; (b) listas virtualizadas: con 10 000 elementos simulados, el DOM contiene como máximo el número de filas visibles más el margen del *viewport* configurado (se cuentan los nodos, sin números mágicos: constante nombrada en el test); (c) progreso ≤ 4/s: el IPC simulado emite 100 eventos de progreso por segundo y el test cuenta cuántas actualizaciones de pantalla se producen en 5 s (falla si el promedio supera 4/s)

**Salida**: SC-003 demostrado (ninguna acción destructiva con un clic accidental ni con Enter) y FR-008 y FR-009 cubiertos con la medición de T012c.

## Pulido
- [ ] T013 Validar `quickstart.md`; registrar la salida de `make verify` en `documentation/PROGRESS.md`

**Salida**: `make verify` en verde con su salida real en `documentation/PROGRESS.md`; E2E en Windows y Linux (criterio de la Etapa 6 del ROADMAP).

## Brechas N2 (ANALISIS-DE-BRECHAS)

- [ ] T014 [P] Panel de ayuda contextual por pantalla (FR-010), con axe y navegación por teclado.
- [ ] T015 [P] Catálogo de ayuda por código de error y test de CI de cobertura (FR-010).

**Salida**: FR-010 demostrado: el test de CI falla si un código de error no tiene entrada de ayuda o viceversa.

## Dependencias
US1 → US2/US3 → US4 → US5. US6 depende de US1 (T016 → T019), y en la Etapa 1 el orden es T017 (a) → catálogo y servicio de T018 → T019 (ajustado 2026-12-29, tercer Analyze, TA-26). Solo la pantalla de ayuda de T018 (Etapa 6) depende de la ayuda contextual (T014 → T018); el catálogo y el servicio no. US6 no bloquea a US4 ni a US5. Las pantallas concretas se implementan en las features 002, 003, 006 y 007 sobre estos componentes.
