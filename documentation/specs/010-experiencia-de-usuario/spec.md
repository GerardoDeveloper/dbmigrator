# Especificación de Feature: Experiencia de usuario, accesibilidad e i18n

**Rama de feature**: `010-experiencia-de-usuario`
**Creada**: 2026-12-12 (revisada 2026-12-12 contra §27)
**Estado**: Borrador
**Entrada**: *DBMigrator — Especificación de Ejecución v5.1.0* (§11.0, §11.1, §27.1–27.10; Fase 16 de §18)

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia de usuario 1 — Interfaz consistente con sistema de diseño (Prioridad: P1)

Como usuario quiero una interfaz coherente, con tema claro/oscuro y componentes reutilizables, para aprender una sola vez cómo funciona la herramienta.

**Por qué esta prioridad**: todas las pantallas dependen de los tokens y componentes base.

**Prueba independiente**: la galería de componentes y un E2E de inicio muestran el tema y los componentes base en claro y oscuro sin violaciones de contraste.

**Escenarios de aceptación**:
1. **Dado** el tema claro u oscuro, **cuando** navego, **entonces** todos los componentes usan los tokens de §27.2 (escala de 4 px, Inter local, bordes de 6 px, colores semánticos) y cumplen contraste ≥ 4,5:1 en texto y ≥ 3:1 en componentes.
2. **Dado** una pantalla, **cuando** la reviso, **entonces** implementa y testea los estados vacío, de carga y de error (§27.4).
3. **Dado** un destino `production`, **cuando** navego el wizard, **entonces** hay una franja roja permanente y las insignias de entorno (`PRODUCCIÓN`, `STAGING`, `TESTING`, `DESARROLLO`) siempre visibles; el estado nunca se comunica solo con color.
4. **Dado** cualquier vista, **cuando** la reviso, **entonces** tiene un solo botón primario, las acciones destructivas usan estilo `danger` y no son la acción por defecto de Enter, y el texto del botón es verbo + objeto.

---

### Historia de usuario 2 — Accesibilidad completa (Prioridad: P1)

Como usuario con lector de pantalla o solo teclado quiero operar toda la aplicación, para poder migrar sin barreras.

**Escenarios de aceptación**:
1. **Dado** cualquier pantalla, **cuando** la audito con axe en E2E, **entonces** no hay violaciones serias ni críticas.
2. **Dado** el teclado, **cuando** recorro el wizard, **entonces** el foco es visible (anillo de 2 px de `primary`) y el orden lógico; los diálogos atrapan el foco.
3. **Dado** `prefers-reduced-motion`, **cuando** está activo, **entonces** no hay animaciones de progreso decorativas; el zoom del sistema hasta 200% no pierde contenido y los objetivos clicables miden al menos 24×24 px (WCAG 2.2 AA, §27.8).
4. **Dado** progreso y errores, **cuando** se anuncian, **entonces** se usa `aria-live="polite"` para progreso y `assertive` solo para errores críticos.

---

### Historia de usuario 3 — Interfaz en español con formato regional (Prioridad: P1)

Como usuario hispanohablante quiero la interfaz en español de Argentina (`es-AR`, con voseo) con fechas, números y tamaños formateados en `es-AR`. El inglés está **preparado** pero no es un entregable completo de v1 (§0, §2).

**Escenarios de aceptación**:
1. **Dado** el idioma por defecto, **cuando** veo la interfaz, **entonces** ningún texto de usuario es literal en componentes (regla de lint, ver NC-010.3) y los formatos usan `Intl.NumberFormat`/`Intl.DateTimeFormat` con `es-AR` y utilidades únicas `formatBytes`/`formatDuration`.
2. **Dado** los textos de confirmación escritos en primera persona («Verifiqué que…»), **cuando** se localizan, **entonces** se mantienen así (§27.6).
3. **Dado** el glosario de UI, **cuando** se redactan textos, **entonces** Run = «migración», chunk = «bloque», staging-swap = «carga en tablas temporales», throttling = «velocidad reducida».
4. **Dado** el soporte de inglés, **cuando** se agrega, **entonces** existe la estructura (`en`) y se prueba la paridad de claves de lo que esté traducido; la completitud del inglés no es requisito de v1.

---

### Historia de usuario 4 — Pantalla de inicio y navegación del wizard (Prioridad: P2)

Como usuario quiero una pantalla de inicio con acciones rápidas y migraciones recientes, y un wizard guiado de pasos, para empezar y retomar rápido.

**Escenarios de aceptación**:
1. **Dado** la pantalla de inicio, **cuando** abro la app, **entonces** veo «Nueva migración», migraciones recientes y borradores, y el banner de reanudación si corresponde (§11.0, §27.5 «Inicio»).
2. **Dado** el wizard, **cuando** navego entre pasos, **entonces** el estado se conserva y los pasos con errores se indican.

---

### Historia de usuario 5 — Revisión de UX documentada (Prioridad: P3)

Como equipo quiero checklists de UX y pruebas con usuarios documentadas, para sostener la calidad de la experiencia.

**Escenarios de aceptación**:
1. **Dado** una fase de UI, **cuando** se cierra, **entonces** `documentation/UX_REVIEW.md` (revisión heurística de Nielsen por pantalla) y `documentation/UX_TESTING.md` (protocolo de sesiones) están actualizados.
2. **Dado** el protocolo de §27.10, **cuando** se prueba con usuarios, **entonces** una persona sin experiencia completa una migración PG→MySQL de prueba en menos de 10 minutos y sin ayuda en 4 de 5 sesiones.

### Casos límite

- Pantallas pequeñas y zoom 200%.
- Textos largos en español que rompen el layout.
- Tema de alto contraste del sistema operativo.
- Idiomas con expansión de texto (inglés→español +30%).

## Requisitos *(obligatorio)*

### Requisitos funcionales

- **FR-001**: La UI DEBE implementarse con el sistema de diseño de §27 (tokens, tipografía, espaciado, componentes, íconos, gráficos). [§27.1–27.4]
- **FR-002**: Todas las pantallas DEBEN cumplir WCAG 2.2 AA, navegación por teclado y reducción de movimiento. [§27.8]
- **FR-003**: Todo texto de usuario DEBE salir de recursos de i18n (nunca literales en componentes), con español de Argentina `es-AR` por defecto e inglés preparado. [§2.1, §27.6, §28.3 #27]
- **FR-004**: Todas las pantallas DEBEN implementar y testear los estados obligatorios de §27.4 (vacío, carga, error). [§27.4, §27.10]
- **FR-008**: Las confirmaciones DEBEN seguir la tabla de §27.7: sin confirmación para guardar/probar; modal simple para cancelar migración; modal con lista de lo afectado y frase tipada para acciones destructivas; **un clic** para la parada de emergencia, nunca frase tipada. [§27.7]
- **FR-009**: La UI DEBE cumplir el rendimiento percibido de §27.9 (interacciones < 100 ms, listas virtualizadas, progreso ≤ 4/s, operaciones largas cancelables, IPC asíncrono). [§27.9]
- **FR-005**: La pantalla de Inicio y el layout general DEBEN seguir §11.0–11.1 y §27.5 «Inicio». [§11.0, §11.1]
- **FR-006**: Las pantallas de Resultados, Historial y Configuración DEBEN seguir §27.5. [§27.5]
- **FR-007**: Debe mantenerse documentación de revisión y pruebas de UX. [§20, §27]
- **FR-010** *(añadido: ANALISIS-DE-BRECHAS 2.1)*: Cada pantalla DEBE tener ayuda contextual (panel lateral accesible por teclado, `F1`) y cada código de error del contrato IPC (§12.1) y cada categoría de §15.1 DEBE tener una entrada en `src/frontend/assets/help/es/errores/<código>.md` con «qué pasó», «por qué puede pasar» y «qué hacer». Los mensajes de error enlazan a su entrada. Un test de CI falla si un código no tiene entrada o si una entrada no corresponde a ningún código. La ayuda funciona sin conexión.

- **FR-011** *(pedido de Gerardo, 2026-12-19)*: Toda pantalla DEBE construirse con **Atomic Design**: componentes reutilizables agnósticos en `src/frontend/shared-ui/{atoms,molecules,organisms,templates}/` y páginas en `src/frontend/features/<feature>/pages/` que son las únicas que conectan el store y la Facade. La regla, la verificación (`depcruise`, `OnPush`, prueba aislada por componente) y el criterio SC-011 están en 015 FR-041.

### Entidades clave

- **DesignToken**, **ThemeMode**, **Locale**, **UiState (vacío/carga/error)**

> *Añadido (asignación de lenguajes, 011)*: Angular solo presenta. Los formularios reutilizan los esquemas Zod de `src/backend/shared/` para mostrar errores al instante; la validación que decide es la de `core`. La UI nunca recibe filas de datos, solo *snapshots* agregados.

## Criterios de éxito *(obligatorio)*

- **SC-001**: 0 violaciones serias o críticas de axe en todas las pantallas (E2E) y navegación 100% por teclado. [§27.8, §27.10]
- **SC-002**: Ninguna cadena de usuario fuera de i18n (lint) y paridad de claves entre los idiomas que estén traducidos.
- **SC-003**: Ninguna acción destructiva se ejecuta con un solo clic accidental ni con la tecla Enter (E2E). [§27.10]

## Supuestos

- Los gráficos y los íconos usan librerías compatibles con Angular (reemplazo de las librerías React del original).

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12 (opción recomendada): NC-010.1 — Íconos: **Material Symbols** con `mat-icon` (licencia Apache-2.0, coherente con Angular Material). Gráficos: **Apache ECharts** con `ngx-echarts` (Apache-2.0, con soporte ARIA). ECharts también renderiza SVG en Node, así que el mismo gráfico sirve para el reporte HTML y, como SVG, para el PDF en Rust.]
- [RESUELTO 2026-12-12, confirmada por el usuario el 2026-12-13: NC-010.2 — **Español de Argentina (`es-AR`, con voseo)** es el único idioma de v1 en UI, reportes, ayuda y mensajes de error, y también en comentarios y documentación del código (feature 015). Fechas, números y tamaños con formato `es-AR` (coma decimal). Los catálogos quedan preparados para agregar otros idiomas (NC-010.4).]
- [RESUELTO 2026-12-12 (opción recomendada): NC-010.4 — Definitivo: **catálogos JSON con mensajes ICU** en `src/backend/shared/i18n/es-AR.json`, usados por Angular en tiempo de ejecución (Transloco con su complemento de MessageFormat) y por `core` (reportes y ayuda de errores, con `intl-messageformat`). Una sola fuente de textos para UI, reportes y ayuda; `@angular/localize` no se usa.]
- [RESUELTO 2026-12-12 (duplicada; se decide en NC-001.6): NC-010.3 — misma pregunta que NC-001.6.]
