# Visión y alcance

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §1 (líneas 47–90).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 1. VISIÓN Y ALCANCE

### 1.1 Objetivo
Aplicación de escritorio multiplataforma (Windows y Linux) que permite migrar esquemas y datos entre distintos motores de bases de datos de forma **segura, verificable, reanudable y auditable**.

### 1.2 Motores soportados

| Motor | Origen | Destino | Driver Node | Notas |
|---|---|---|---|---|
| PostgreSQL 12+ | Sí | Sí | `pg` + `pg-query-stream` + `pg-copy-streams` | COPY para carga masiva |
| MySQL 5.7+ / MariaDB 10.4+ | Sí | Sí | `mysql2` | INSERT multi-fila; `LOAD DATA LOCAL` solo vía stream controlado por la app (7.5) |
| SQL Server 2008+ (2008, 2008 R2, 2012, 2014, 2016, 2017, 2019, 2022 y posteriores) | Sí | Sí | `mssql` (tedious) | Bulk insert con `Table` de mssql; versiones antiguas según Sección 29 |
| Oracle 12c+ | Sí | Sí | `oracledb` (modo **Thin**, sin Instant Client) | `executeMany` para lotes |
| SQLite 3 | Sí | Sí | `better-sqlite3` | Módulo nativo: requiere rebuild para Electron |
| MongoDB 5+ (MVP+1) | Sí | Sí | `mongodb` | Mapeo documento↔relacional opcional en fase posterior |

MVP = PostgreSQL, MySQL/MariaDB, SQL Server, SQLite. Oracle y MongoDB en fases posteriores (ver Sección 18).

### 1.3 Funcionalidades principales
- Gestión de perfiles de conexión (origen/destino) con credenciales cifradas.
- Test de conexión con diagnóstico (DNS, TCP, TLS, auth, permisos).
- Introspección de esquema origen (tablas, columnas, PK, FK, índices, unique, check, vistas, secuencias, triggers, funciones y procedimientos almacenados).
- Selección de objetos a migrar y filtros estructurados por tabla.
- Detección, clasificación, selección, exportación de DDL y trazabilidad de vistas, triggers, funciones y procedimientos almacenados.
- Mapeo de tipos automático entre motores, editable por el usuario.
- Mapeo/renombrado de tablas y columnas.
- Modos: solo esquema, solo datos, esquema + datos.
- Estrategias de destino: crear, carga en tablas temporales con renombrado atómico (staging-swap, por defecto), borrar y crear, truncar y cargar, append, upsert (por PK).
- Dry-run (simulación sin escribir).
- Pantalla de **Revisión y Confirmación** obligatoria antes de ejecutar.
- Ejecución con progreso en tiempo real, pausa, reanudación y cancelación.
- Checkpoints para reanudar tras fallo/cierre.
- Validación de integridad en 8 niveles (L0–L7) con codificación canónica y árboles de Merkle.
- Control de impacto en bases productivas (Load Governor, ventanas de mantenimiento, parada de emergencia).
- Trazabilidad completa en un modelo normalizado y reporte final detallado y firmado.
- Rollback según la estrategia utilizada.
- Reportes exportables (pantalla, HTML, PDF, JSON, CSV) y log de auditoría.
- Pantalla de **Configuración** global de la app.
- Historial de migraciones.

### 1.4 Fuera de alcance (v1)
- La traducción automática universal entre dialectos de procedimientos almacenados, triggers y funciones no está garantizada en el MVP. Estos objetos **no están fuera de alcance**: se detectan, se clasifican, se pueden seleccionar, se exporta su DDL y se migran automáticamente solo cuando el plugin declara soporte y el usuario lo confirma. Los restantes se marcan como `requires_review` o `unsupported_destination`; nunca se omiten silenciosamente.
- CDC / replicación continua en tiempo real (se deja preparada la interfaz para v2).
- Ejecución en servidor/headless (se deja un CLI en v2 reutilizando `application`).
