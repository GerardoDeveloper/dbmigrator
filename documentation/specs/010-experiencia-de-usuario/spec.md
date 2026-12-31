# Especificación de Feature: Experiencia de usuario, accesibilidad e i18n

**Rama de feature**: `010-experiencia-de-usuario`
**Creada**: 2026-12-12 (revisada 2026-12-12 contra §27; revisada 2026-12-19: atajos de teclado y pestañas numeradas)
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

---

### Historia de usuario 6 — Atajos de teclado y pestañas numeradas (Prioridad: P2)

*(Pedido de Gerardo, 2026-12-19.)* Como usuario que trabaja con el teclado quiero atajos para las acciones frecuentes y pestañas numeradas con su atajo, para moverme rápido sin el mouse y sin chocar con la escritura de texto.

**Por qué esta prioridad**: acelera el uso diario y refuerza la accesibilidad por teclado (SC-001); no bloquea a las demás historias.

**Prueba independiente**: un E2E recorre el catálogo completo de atajos y los grupos de pestañas de 002, 003 y 006, y verifica que «Ayuda → Atajos» lista todos.

**Escenarios de aceptación**:
1. **Dado** el catálogo de atajos (FR-012), **cuando** uso cada uno (`Ctrl+Enter`, `Alt+←`, `Ctrl+K`, `Ctrl+,`, `F1`, el de parada de emergencia, `Ctrl+1`…`Ctrl+9`, `Ctrl+Tab`, `Ctrl+Shift+Tab`, `Shift+F1`), **entonces** hace lo suyo y nada más.
2. **Dado** un grupo de pestañas, **cuando** lo miro, **entonces** cada una de las primeras 9 muestra su número (1–9) como texto visible junto a la etiqueta, y **cuando** presiono `Ctrl+N`, **entonces** se activa la pestaña N y el foco queda en ella.
3. **Dado** el foco en un campo de texto con distribución de teclado español o latinoamericano, **cuando** presiono `AltGr+2` (que en Windows llega como `Ctrl+Alt`), **entonces** se escribe «@» y la pestaña activa no cambia.
4. **Dado** un diálogo modal abierto, **cuando** presiono un atajo de la página (por ejemplo `Ctrl+2` o `Ctrl+K`), **entonces** no pasa nada fuera del diálogo; solo valen los atajos del propio diálogo, salvo el de parada de emergencia, que es global y abre su confirmación por encima del diálogo (FR-012).
5. **Dado** cualquier atajo, **cuando** lo uso, **entonces** nunca dispara una acción destructiva: como mucho lleva el foco a un botón o abre su confirmación (en Revisión, `Ctrl+Enter` lleva el foco a «Iniciar migración» y no lo activa; la parada de emergencia abre su confirmación de un clic, según 009).
6. **Dado** cualquier pantalla, **cuando** abro «Ayuda → Atajos» o presiono `Shift+F1`, **entonces** veo la lista completa del catálogo con su descripción, y es la misma lista de la que sale el manejo de teclado.
7. **Dado** un grupo de pestañas, **cuando** cambio de pestaña, **entonces** lo que tipeé en los formularios de las otras pestañas se conserva.

### Casos límite

- Pantallas pequeñas y zoom 200%.
- Textos largos en español que rompen el layout.
- Tema de alto contraste del sistema operativo.
- Idiomas con expansión de texto (inglés→español +30%).
- Más de 9 pestañas en un grupo: las 10 en adelante no llevan número ni atajo `Ctrl+N`; se alcanzan con flechas o `Ctrl+Tab`.
- Dos grupos de pestañas en la misma pantalla: ver NC-010.6.
- Foco en un campo de texto: los atajos con modificador siguen valiendo, salvo los que pisarían la edición de texto (`Ctrl+C/V/X/Z/Y/A`), que nunca se capturan.
- Distribución de teclado español o latinoamericano (`AltGr`): ver el escenario 3 de la historia 6 y NC-010.5.
- Diálogo modal abierto: los atajos de la página no actúan (excepción: la parada de emergencia, FR-012).
- Composición IME en curso (`isComposing`): ningún atajo actúa (excepción: la parada de emergencia, FR-012).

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

- **FR-012** *(pedido de Gerardo, 2026-12-19)* **Atajos de teclado**: DEBE existir un **catálogo único** de atajos (fuente única, propuesto `src/frontend/app/keyboard/shortcuts.ts`, con las descripciones desde i18n) del que salen el manejo del teclado y la pantalla «Ayuda → Atajos». Contenido: los de §27.8 (`Ctrl+Enter` = Siguiente, `Alt+←` = Volver, `Ctrl+K` = buscar tablas y columnas, `Ctrl+,` = Configuración, `F1` = ayuda contextual, y el atajo de parada de emergencia configurable) más `Ctrl+1`…`Ctrl+9` (ir a la pestaña N), `Ctrl+Tab` / `Ctrl+Shift+Tab` (pestaña siguiente / anterior del grupo) y `Shift+F1` (abrir la lista de atajos; no se usa `Ctrl+/` porque en distribuciones es/latam la tecla `Slash` escribe «-» y `Ctrl+-` es zoom del WebView). Reglas:
  - Todos usan un modificador (WCAG 2.2 2.1.4: sin atajos de un solo carácter), salvo `F1`, que es una tecla de función.
  - Se reconocen por `KeyboardEvent.code` (independiente de la distribución del teclado) y con la **combinación exacta** de modificadores: `Ctrl+dígito` exige `Ctrl` sin `Alt`, sin `Shift` y sin `Meta`, así que `AltGr` nunca dispara.
  - No se ejecutan durante la composición IME (`isComposing`), salvo la parada de emergencia (ver la excepción abajo).
  - Nunca pisan los atajos de edición de texto (`Ctrl+C/V/X/Z/Y/A`) ni los del lector de pantalla.
  - Con un modal abierto solo valen los atajos del propio diálogo.
  - **Excepción: el atajo de parada de emergencia tiene ámbito global**; vale con un modal abierto y durante `isComposing`, y abre su confirmación por encima del diálogo (009; ajustado 2026-12-21, tercera auditoría, H-06).
  - Cada atajo capturado hace `preventDefault`; el shell desactiva las aceleradoras del navegador (WebView2 `AreBrowserAcceleratorKeysEnabled=false`) y la recarga (`F5`, `Ctrl+R`), para que `Alt+←` no ejecute `history.back` (012 FR-004; H-27).
  - Ninguno ejecuta una acción destructiva: como mucho lleva el foco o abre la confirmación. La parada de emergencia mantiene la regla de 009: el atajo abre la confirmación de un clic (FR-008). La tecla por defecto de la parada de emergencia es `Ctrl+Shift+F12` (fijada en 009 T011); al configurarla se valida contra el catálogo y contra `Ctrl+C/V/X/Z/Y/A`, y exige un modificador (H-25).
  - Cada control que tiene atajo lo declara en `aria-keyshortcuts` y en su tooltip.
- **FR-013** *(pedido de Gerardo, 2026-12-19)* **Pestañas numeradas**: todo grupo de pestañas de la app DEBE usar un único componente agnóstico de `shared-ui` (organismo `dbm-tabs`, Atomic Design de FR-011) que sigue el patrón *Tabs* de WAI-ARIA: roles `tablist`/`tab`/`tabpanel`, flechas izquierda/derecha e Inicio/Fin dentro de la lista, activación manual con Enter o Espacio, y solo la pestaña activa en el orden de Tab. Las primeras 9 pestañas muestran su número (1–9) junto a la etiqueta, como texto visible y no solo con color; `Ctrl+N` activa la pestaña N; las pestañas 10 en adelante no llevan número y se alcanzan con flechas o `Ctrl+Tab`. Una pestaña deshabilitada no se activa por atajo. Cambiar de pestaña conserva el estado del formulario (no descarta lo tipeado). Lo usan 002 (Resultados), 003 (pantalla de conexión) y 006 (DDL) sin cambiar sus requisitos.

### Entidades clave

- **DesignToken**, **ThemeMode**, **Locale**, **UiState (vacío/carga/error)**

> *Añadido (asignación de lenguajes, 011)*: Angular solo presenta. Los formularios reutilizan los esquemas Zod de `src/backend/shared/` para mostrar errores al instante; la validación que decide es la de `core`. La UI nunca recibe filas de datos, solo *snapshots* agregados.

## Criterios de éxito *(obligatorio)*

- **SC-001**: 0 violaciones serias o críticas de axe en todas las pantallas (E2E) y navegación 100% por teclado. [§27.8, §27.10]
- **SC-002**: Ninguna cadena de usuario fuera de i18n (lint) y paridad de claves entre los idiomas que estén traducidos.
- **SC-003**: Ninguna acción destructiva se ejecuta con un solo clic accidental ni con la tecla Enter (E2E). [§27.10]

- **SC-004**: un E2E recorre el 100 % del catálogo de atajos (cada uno hace lo esperado y figura en «Ayuda → Atajos»), y una prueba de unidad falla si dos atajos comparten combinación en el mismo ámbito o si alguno no tiene descripción i18n. [FR-012]
- **SC-005**: un E2E de pestañas verifica `Ctrl+1`…`Ctrl+9` y las flechas en los grupos de 002, 003 y 006; que `AltGr+2` en un campo de texto no cambia de pestaña; y 0 violaciones de axe. [FR-013]

## Supuestos

- Los gráficos y los íconos usan librerías compatibles con Angular (reemplazo de las librerías React del original).

## Aclaraciones (todas resueltas)

- [RESUELTO 2026-12-12 (opción recomendada): NC-010.1 — Íconos: **Material Symbols** con `mat-icon` (licencia Apache-2.0, coherente con Angular Material). Gráficos: **Apache ECharts** con `ngx-echarts` (MIT, con soporte ARIA). ECharts también renderiza SVG en Node, así que el mismo gráfico sirve para el reporte HTML y, como SVG, para el PDF en Rust. (ajustado 2026-12-31: `ngx-echarts` es MIT, no Apache-2.0, según `node_modules/ngx-echarts/package.json`; las dos licencias están permitidas)]
- [RESUELTO 2026-12-12, confirmada por el usuario el 2026-12-13: NC-010.2 — **Español de Argentina (`es-AR`, con voseo)** es el único idioma de v1 en UI, reportes, ayuda y mensajes de error, y también en comentarios y documentación del código (feature 015). Fechas, números y tamaños con formato `es-AR` (coma decimal). Los catálogos quedan preparados para agregar otros idiomas (NC-010.4).]
- [RESUELTO 2026-12-12 (opción recomendada): NC-010.4 — Definitivo: **catálogos JSON con mensajes ICU** en `src/backend/shared/i18n/es-AR.json`, usados por Angular en tiempo de ejecución (Transloco con un traductor propio sobre `intl-messageformat`, sin su complemento de MessageFormat) y por `core` (reportes y ayuda de errores, con `intl-messageformat`). Una sola fuente de textos para UI, reportes y ayuda; `@angular/localize` no se usa. La única excepción es la ayuda larga de errores, en Markdown, en `src/frontend/assets/help/` (FR-010). (ajustado 2026-12-28, Analyze, AN-29) (ajustado 2026-12-29, ADR-0033, por ratificar: el texto anterior decía «Transloco con su complemento de MessageFormat»; el complemento compila con `new Function` y la CSP del WebView, 012 FR-004, no permite `eval`)]
- [RESUELTO 2026-12-12 (duplicada; se decide en NC-001.6): NC-010.3 — misma pregunta que NC-001.6.]
- [RESUELTO 2026-12-19 (opción recomendada; ratificada por Gerardo el 2026-12-26): NC-010.5 — El atajo para ir a la pestaña N es `Ctrl+1`…`Ctrl+9`, no `Alt+1`…`Alt+9`. Motivo: en Windows `AltGr` llega como `Ctrl+Alt`, y `Alt+dígito` escribiría caracteres o chocaría con `AltGr` en las distribuciones latinas (por ejemplo `AltGr+2` = «@»); `Ctrl+dígito` no escribe nada en un campo, y como el reconocimiento exige `Ctrl` sin `Alt` (FR-012), `AltGr` nunca dispara. En Tauri no hay pestañas del navegador que usen `Ctrl+dígito`. En `make dev-web` sobre Chrome el navegador puede capturar `Ctrl+1`…`Ctrl+9`, así que esa verificación se hace con Playwright, que despacha la tecla a la página.]
- [RESUELTO 2026-12-19 (opción recomendada; ratificada por Gerardo el 2026-12-26): NC-010.6 — Con varios grupos de pestañas en una pantalla, `Ctrl+N` y `Ctrl+Tab` actúan sobre el grupo que contiene el foco; si el foco no está en ninguno, sobre el grupo marcado como principal de la página (input `primary` de `dbm-tabs`; a lo sumo uno por página, verificado en una prueba).]
- [RESUELTO 2026-12-19 (opción recomendada; ratificada por Gerardo el 2026-12-26): NC-010.7 — «Tab numeradas» se interpreta como pestañas con número visible y atajo, no como un orden de Tab numerado: el `tabindex` positivo está prohibido y el orden de foco sigue el DOM (§27.8).]
