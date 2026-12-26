# UX detallada de los pasos 2 a 5 del wizard

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §27.5 «Paso 2 — Objetos» (líneas 2540–2546); §27.5 «Paso 3 — Mapeo» (líneas 2548–2555); §27.5 «Paso 4 — Opciones» (líneas 2557–2561); §27.5 «Paso 5 — Revisión y confirmación» (líneas 2563–2573).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

#### Paso 2 — Objetos
- Árbol con casillas (esquema → tablas/vistas) a la izquierda; panel de detalle de la tabla seleccionada a la derecha (columnas, PK, FK, filas estimadas, tamaño).
- Barra superior: buscador (`Ctrl+K`), filtros rápidos ("Sin PK", "Grandes > 1 GB", "Con FK"), "Seleccionar todo", "Seleccionar por patrón".
- Resumen fijo: "Seleccionadas 152 tablas · ~1.240 M filas · ~3,2 TB".
- Dependencias: al seleccionar una tabla con FK a tablas no seleccionadas → aviso en línea con botón "Incluir 3 tablas relacionadas".
- Filtro WHERE: editor con resaltado de sintaxis, validación en vivo y botón "Contar filas"; las tablas filtradas muestran un ícono de embudo.
- Tablas sin PK: ícono ⚠ con tooltip "No se puede reanudar a mitad de tabla; si se interrumpe, se recarga completa".

#### Paso 3 — Mapeo
- Lista de tablas a la izquierda con un indicador por tabla (✓ / ⚠ n / ✕ n); al elegir una, grilla de columnas a la derecha:
  `Origen (nombre · tipo) → Destino (nombre editable · tipo editable) · Fidelidad · Transformación · Incluir`.
- Fidelidad con ícono + color + texto ("Exacta", "Con pérdida", "No soportado"), nunca solo color. Tooltip de "Con pérdida" explica exactamente qué se pierde ("SQL Server datetime redondea a 1/300 de segundo").
- Botón "Ir al siguiente problema" que recorre advertencias y errores.
- Acciones masivas con vista previa ("Se aplicará máscara a 14 columnas que coinciden con *email*").
- Estrategia por tabla con descripción breve de cada opción y la recomendada marcada ("Recomendada para producción").
- Pestaña "DDL" con vista previa de solo lectura, botón copiar.

#### Paso 4 — Opciones
- Usa el centro de configuración de **11.12** (interruptores rápidos, perfiles, grupos, búsqueda, valor efectivo y origen, zona de riesgo).
- Arriba, **perfiles predefinidos** en tarjetas: "Seguro para producción" (por defecto), "Equilibrado", "Máxima velocidad (solo entornos no productivos)". Elegir uno completa las opciones; editar algo cambia el perfil a "Personalizado".
- Secciones colapsables: Rendimiento, Consistencia, Destino, Integridad, Control de carga y ventanas, Protección de datos, Trazabilidad. Cada opción con etiqueta clara, ayuda de una línea y el valor por defecto indicado ("Por defecto: 2").
- Si una combinación es riesgosa (por ejemplo `global_snapshot` sobre producción primaria), aviso ámbar en línea explicando el impacto.

#### Paso 5 — Revisión y confirmación
- Diseño de **lista de verificación** de arriba hacia abajo:
  1. Resumen en una frase: "Vas a migrar 152 tablas (~3,2 TB) de **PostgreSQL ventas (PRODUCCIÓN)** a **SQL Server dwh (PRODUCCIÓN)** usando carga en tablas temporales con renombrado al final."
  2. Tarjetas origen y destino con insignias de entorno, TLS y réplica.
  3. Bloque rojo "Acciones destructivas" (si existen) con la lista de tablas afectadas y filas actuales.
  4. Bloque ámbar "Advertencias" agrupadas, cada una con enlace "Ir a corregir" al paso correspondiente.
  5. Impacto en producción, modo de consistencia explicado, duración estimada con botón "Medir velocidad".
  6. Plan de rollback en lenguaje simple.
  7. Checklist obligatoria y, si corresponde, campo de frase tipada ("Escribí **dwh** para confirmar").
- "Iniciar migración" deshabilitado hasta cumplir todo; al hacer clic estando deshabilitado, el foco y el scroll van al primer requisito pendiente.
- "Simular (dry-run)" como acción secundaria visible; "Exportar plan" y "Exportar DDL" como acciones terciarias.
