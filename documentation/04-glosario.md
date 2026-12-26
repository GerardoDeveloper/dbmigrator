# Glosario

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §30 (líneas 2858–2880).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 30. GLOSARIO

- **Keyset pagination**: paginación usando el último valor de PK leído en vez de OFFSET.
- **Checkpoint**: registro persistente del progreso que permite reanudar.
- **Dry-run**: ejecución simulada que calcula y valida todo sin escribir en el destino.
- **LOSSY**: conversión de tipo con posible pérdida de información.
- **Canónico**: tipo intermedio independiente del motor usado para mapear tipos.
- **Fuses**: flags de Electron grabados en el binario que deshabilitan capacidades peligrosas.
- **Chunk**: rango de clave de una tabla que se migra, valida y reanuda como unidad.
- **Puerto / Adaptador**: interfaz definida por la aplicación / implementación concreta (driver, archivo, motor).
- **Plugin de dialecto**: módulo que contiene todo lo específico de un motor de base de datos.
- **Capabilities**: declaración de lo que un motor soporta, usada para evitar código condicional por motor.
- **Load Governor**: componente que regula la velocidad para no afectar a la base productiva.
- **Staging-swap**: carga en tablas temporales y renombrado atómico al final.
- **Árbol de Merkle**: estructura de hashes que permite comparar grandes volúmenes y localizar diferencias rápidamente.
- **Drift**: cambios ocurridos en el origen durante la migración.
- **TraceStore**: almacén normalizado de toda la trazabilidad de las migraciones.
- **Run**: una ejecución de un plan de migración (en la UI: "migración").
- **Digest multiset**: hash de un conjunto de filas que no depende de su orden.
- **Mutation testing**: técnica que introduce cambios en el código para comprobar que los tests los detectan.
- **Property-based testing**: tests que verifican propiedades sobre miles de entradas generadas automáticamente.
- **Revelación progresiva**: mostrar primero lo esencial y dejar lo avanzado a demanda.
- **Colación**: reglas de comparación y orden de texto de un motor (mayúsculas, acentos).
