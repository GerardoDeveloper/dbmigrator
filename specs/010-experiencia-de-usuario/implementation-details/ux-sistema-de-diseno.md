# UX/UI: principios, sistema de diseño, layout, estados, microcopy, accesibilidad y criterios

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §27 (encabezado) (líneas 2440–2442); §27.1 (líneas 2444–2454); §27.2 (líneas 2456–2473); §27.3 (líneas 2475–2495); §27.4 (líneas 2497–2506); §27.6 (líneas 2605–2610); §27.7 (líneas 2612–2618); §27.8 (líneas 2620–2626); §27.9 (líneas 2628–2631); §27.10 (líneas 2633–2638).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 27. UX/UI: DISEÑO DE PANTALLAS INTUITIVAS

> Objetivo: que una persona técnica que **nunca usó la herramienta** pueda completar una migración segura sin leer el manual, y que nunca pueda ejecutar una acción destructiva por error.

### 27.1 Principios (aplican a todas las pantallas)
1. **Un objetivo por pantalla**: cada paso del wizard responde una sola pregunta ("¿De dónde a dónde?", "¿Qué migro?", "¿Cómo se transforma?", "¿Con qué opciones?", "¿Está todo bien?").
2. **Valores por defecto seguros y recomendados**: el usuario puede avanzar con "Siguiente" sin tocar nada avanzado y obtener una migración segura.
3. **Revelación progresiva**: lo básico visible; lo avanzado en secciones colapsadas "Opciones avanzadas", con un indicador si algo avanzado difiere del valor por defecto.
4. **Visibilidad del estado del sistema** (heurística de Nielsen): siempre se sabe qué está pasando, en qué paso se está, qué falta y cuánto queda.
5. **Prevención de errores antes que mensajes de error**: deshabilitar lo imposible explicando por qué (tooltip), validar en línea, pedir confirmación solo cuando algo es destructivo.
6. **Reconocer antes que recordar**: selects con búsqueda, autocompletado, valores sugeridos, resumen persistente del origen → destino en el encabezado del wizard.
7. **Consistencia**: mismos componentes, mismos colores y mismas palabras para lo mismo en toda la app (ver 27.6).
8. **Lenguaje del usuario**: español claro, sin jerga innecesaria; los términos técnicos inevitables llevan un ícono "?" con explicación.
9. **Recuperación**: todo lo no destructivo se puede deshacer o volver atrás sin perder datos (borrador automático).
10. **Accesible por defecto**: WCAG 2.2 nivel AA (27.8).

### 27.2 Sistema de diseño
- **Librería**: Angular Material/CDK (última versión estable) con un tema propio en `renderer/app/theme.ts`; íconos `@tabler/icons-react`; gráficos `@mantine/charts`. Prohibido mezclar otras librerías de componentes.
- **Tokens** (únicos permitidos; prohibidos colores o tamaños sueltos en componentes):
  - Espaciado en escala de 4 px (4, 8, 12, 16, 24, 32, 48).
  - Tipografía: Inter empaquetada localmente con `@fontsource` (sin CDN por la CSP); tamaños 12 / 14 (cuerpo) / 16 / 20 / 24 / 32; números tabulares (`font-variant-numeric: tabular-nums`) en tablas y contadores.
  - Bordes 6 px; sombras solo para elementos flotantes (modales, menús).
- **Colores semánticos** (con variante clara y oscura, contraste ≥ 4,5:1 en texto):
  | Rol | Uso exclusivo |
  |---|---|
  | `primary` (azul) | Acción principal de la pantalla, enlaces, foco |
  | `success` (verde) | Verificado, conexión OK, completado |
  | `warning` (ámbar) | LOSSY, throttling, advertencias que no bloquean |
  | `danger` (rojo) | Destructivo, error, mismatch, entorno **producción** |
  | `info` (cian) | Información neutra, réplica |
  | `neutral` (grises) | Texto, fondos, bordes, deshabilitado |
- **Insignias de entorno** siempre visibles junto a cada conexión: `PRODUCCIÓN` (rojo, sólido), `STAGING` (ámbar), `TESTING` (cian), `DESARROLLO` (gris). Si el destino es producción, el encabezado del wizard muestra una franja roja fina permanente.
- **Botones**: un solo botón primario por vista; acciones destructivas con estilo `danger` y nunca como acción por defecto de la tecla Enter; texto del botón = verbo + objeto ("Probar conexión", "Iniciar migración", "Eliminar perfil").
- **Densidad**: modo "cómodo" por defecto y "compacto" opcional (Configuración) para tablas grandes.

### 27.3 Layout y navegación
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ DBMigrator            [Origen: PG prod-ventas ●PRODUCCIÓN] → [Destino: ...]  │ ← barra superior (resumen del Run)
├────────────┬─────────────────────────────────────────────────────────────────┤
│ Inicio     │  ① Conexiones ─ ② Objetos ─ ③ Mapeo ─ ④ Opciones ─ ⑤ Revisión   │ ← stepper con estado por paso
│ Nueva      │ ─────────────────────────────────────────────────────────────── │
│ migración  │                                                                 │
│ Conexiones │                 CONTENIDO DEL PASO                              │
│ Historial  │                                                                 │
│ Config.    │                                                                 │
│            │ ─────────────────────────────────────────────────────────────── │
│ ● Run en   │ [Volver]                     Guardado hace 3 s   [Siguiente →]  │ ← barra de acciones fija
│   curso 42%│                                                                 │
└────────────┴─────────────────────────────────────────────────────────────────┘
```
- Ventana: tamaño mínimo **1024×700**, por defecto 1280×800, recuerda tamaño y posición; sin scroll horizontal en ninguna pantalla en el tamaño mínimo.
- Barra lateral colapsable; si hay un Run activo muestra su progreso y lleva a Ejecución con un clic.
- El stepper muestra por paso: pendiente, actual, completo (✓), con advertencias (⚠), con errores (✕). Se puede volver a cualquier paso completado; avanzar solo si el actual es válido.
- La barra de acciones inferior es fija: "Volver" a la izquierda, primaria a la derecha, indicador de guardado automático en el centro.
- Atajos: `Ctrl+Enter` = Siguiente, `Alt+←` = Volver, `Ctrl+K` = buscar (tablas/columnas), `Ctrl+,` = Configuración, `F1` = ayuda contextual, atajo de parada de emergencia configurable. Lista visible en "Ayuda → Atajos". Ningún atajo ejecuta acciones destructivas sin confirmación; en Revisión, `Ctrl+Enter` lleva el foco al botón "Iniciar migración" pero **no** lo activa.

### 27.4 Estados obligatorios de cada vista
Toda vista y todo componente que carga datos implementa explícitamente estos estados (y se testean, 16.2):
| Estado | Patrón |
|---|---|
| Vacío | Ilustración simple + explicación + acción ("Todavía no tenés conexiones. Creá la primera para empezar." [Nueva conexión]) |
| Cargando | Skeleton con la forma del contenido (no spinners de pantalla completa); si dura > 2 s, texto de qué se está haciendo ("Leyendo el esquema: 120 de 450 tablas") y opción de cancelar |
| Éxito | Contenido + confirmación discreta (toast de 4 s para acciones; nunca modales para éxitos) |
| Error | Mensaje en línea en el lugar del problema con **Qué pasó / Por qué puede ser / Qué hacer** + botón "Reintentar" + "Ver detalle técnico" (colapsado, copiable) |
| Parcial | Lo que sí cargó + aviso de lo que falló |
| Deshabilitado | Control gris + tooltip con el motivo y cómo habilitarlo |

### 27.6 Microcopy (guía de redacción)
- Tono: español rioplatense profesional con voseo ("Elegí", "Probá", "Revisá"), por el público objetivo en Argentina, de forma consistente en toda la app (todo en `i18n/es.json`; el inglés en `en.json`). Cambiar a español neutro solo requiere editar `es.json`. Los textos de confirmación del spec escritos en primera persona ("Verifiqué que...") se mantienen así.
- Frases cortas, voz activa, sin culpar al usuario ("No pudimos conectar" en lugar de "Ingresaste mal los datos").
- Botones con verbos concretos; nunca "OK" o "Aceptar" solos en confirmaciones destructivas ("Sí, vaciar 12 tablas").
- Números y fechas con `Intl.NumberFormat('es-AR')` / `Intl.DateTimeFormat('es-AR')`; bytes y duraciones con utilidades únicas compartidas (`formatBytes`, `formatDuration`).
- Glosario único de términos de UI (Run = "migración", chunk = "bloque", staging-swap = "carga en tablas temporales", throttling = "velocidad reducida").

### 27.7 Confirmaciones y prevención de errores destructivos
| Acción | Patrón |
|---|---|
| No destructiva (guardar, probar) | Sin confirmación |
| Reversible con costo (cancelar migración) | Modal simple con consecuencia explicada |
| Destructiva (vaciar/borrar tablas, rollback, eliminar perfil con historial) | Modal con lista de lo afectado + frase tipada |
| Urgente (parada de emergencia) | Un clic de confirmación, nunca frase tipada |

### 27.8 Accesibilidad (WCAG 2.2 AA)
- Navegación completa por teclado con orden de foco lógico y foco visible (anillo de 2 px de `primary`).
- Roles y etiquetas ARIA correctos (Angular Material/CDK los provee; verificar en componentes propios); `aria-live="polite"` para progreso y `assertive` solo para errores críticos.
- Contraste ≥ 4,5:1 (texto) y ≥ 3:1 (componentes); el estado nunca se comunica solo con color.
- Respetar `prefers-reduced-motion` (sin animaciones de progreso decorativas) y el zoom del sistema hasta 200% sin pérdida de contenido.
- Objetivos clicables de al menos 24×24 px.
- Auditoría axe automática en E2E sin violaciones serias o críticas.

### 27.9 Rendimiento percibido de la UI
- Interacciones < 100 ms; listas grandes siempre virtualizadas; el progreso se actualiza como máximo 4 veces por segundo.
- Las operaciones largas (introspección, conteos, pruebas) son cancelables y muestran progreso real.
- Nada de bloqueos de la UI por operaciones en main: todo IPC es asíncrono.

### 27.10 Criterios de aceptación UX (se verifican en la Fase 16)
- Una persona sin experiencia previa con la herramienta completa una migración PG→MySQL en un entorno de prueba en menos de 10 minutos, sin ayuda, en 4 de 5 sesiones de prueba (protocolo en `docs/UX_TESTING.md`).
- Ninguna acción destructiva puede ejecutarse con un solo clic accidental ni con la tecla Enter.
- Toda pantalla tiene sus estados vacíos, de carga y de error implementados y testeados.
- Cero violaciones axe serias/críticas; navegación 100% por teclado.
- Revisión heurística (10 heurísticas de Nielsen) documentada por pantalla, con los hallazgos corregidos.
