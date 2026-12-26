# Encabezado y versiones del spec original

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: encabezado (líneas 1–13).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

# DBMigrator — Especificación de Ejecución para Claude Code

> Versión del spec: 5.1.0
> Actualización v5.1: documento consolidado y limpio; reglas obsoletas y contradictorias removidas, con correcciones de auditoría integradas directamente en las secciones normativas.
> Actualización v4.0: migración tecnológica a Angular, Node.js LTS, TypeScript estable y Electron estable; endurecimiento UX/UI para credenciales, builds multiplataforma y arquitectura mantenible.
> Cambios v3.3: barra de progreso global de 0% a 100% en Ejecución (11.8.1): cálculo ponderado por fases y bytes, monótona, 100% solo al terminar, estados visuales, barra de tareas del SO, accesibilidad, trazabilidad y tests.
> Cambios v3.2: centro de configuración previo a la migración (11.12): todas las opciones visibles y modificables desde la UI con interruptores rápidos, perfiles, herencia con valor efectivo, opciones por motor, zona de riesgo y ajustes en vivo.
> Cambios v3.1: compatibilidad completa con SQL Server 2008 en adelante como origen y destino (Sección 29), incluida la preparación de AWS RDS PostgreSQL como destino.
> Cambios v3: estrategia de testing exhaustiva por función/método (16), UX/UI detallada por pantalla (27), errores frecuentes de Claude Code y guardas automáticas (28), modelo de valores canónicos (6.5), esquema único de opciones (11.6), contratos IPC/protocolo completos (12), fases 15–16 de cierre y correcciones de consistencia en todo el documento.
> Cambios v2: arquitectura limpia/hexagonal con plugins por motor (Secc. 4, 5, 7), SOLID y Clean Code (4.3, 25), volúmenes MB→PB con memoria acotada (9.3–9.5), validación de integridad en capas L0–L7 (9.6), robustez y contingencias (15), operación sobre BD productivas (22), trazabilidad normalizada (23) y reporte final detallado (24).
> Formato: Markdown dentro de un archivo `.spec`.
> Audiencia: Claude Code (agente de desarrollo) y el equipo humano que lo supervisa.
> Idioma de la UI: Español (con soporte i18n preparado para inglés).
