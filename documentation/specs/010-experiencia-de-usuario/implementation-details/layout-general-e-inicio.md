# Layout general e Inicio

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §11.0 (líneas 1208–1215); §11.1 (líneas 1217–1218); §27.5 «Inicio» (líneas 2510–2514).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 11.0 Layout general
- Barra lateral: Inicio, Nueva migración, Conexiones, Historial, Configuración.
- Nueva migración es un **wizard** (Stepper) con 5 pasos: Conexiones → Objetos → Mapeo → Opciones → Revisión y confirmación. Al iniciar el Run, la app pasa a las vistas **Ejecución** y luego **Resultados**, fuera del stepper (no se puede volver a editar un plan ya iniciado; se clona).
- Cada paso guarda borrador automáticamente (se puede cerrar y retomar).
- No se puede avanzar con errores de validación; las advertencias permiten avanzar.
- Tema claro/oscuro, accesibilidad (navegación por teclado, `aria-*`, contraste AA).
- **Diseño visual, layout, estados, microcopy y accesibilidad: Sección 27** (obligatoria).
- Todos los textos en `i18n/es.json`.

### 11.1 Inicio
- Accesos rápidos: "Nueva migración", "Reanudar migración interrumpida" (si existe), últimas 5 migraciones con estado.

#### Inicio
- Si hay Runs interrumpidos: **banner destacado** arriba "Hay una migración interrumpida: ventas → dwh (63%). [Reanudar] [Ver detalle]".
- Tarjetas: "Nueva migración" (primaria), "Repetir una migración anterior", "Gestionar conexiones".
- Lista de las últimas 5 migraciones con estado (ícono + texto + color), fecha relativa ("hace 2 h") y acceso al reporte.
- Primer uso (sin perfiles): onboarding de 3 pasos descartable ("1. Conectá origen y destino · 2. Elegí qué migrar · 3. Revisá y ejecutá") y enlace a la guía.
