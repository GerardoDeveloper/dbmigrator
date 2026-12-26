# Ciclo de vida de la aplicación y compatibilidad de datos

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §26 (líneas 2404–2436).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 26. CICLO DE VIDA DE LA APLICACIÓN Y COMPATIBILIDAD DE DATOS

### 26.1 Arranque (orden obligatorio en main)
1. `app.requestSingleInstanceLock()`; si falla, enfocar la instancia existente y salir.
2. Registrar handlers globales de errores y el logger.
3. `await app.whenReady()`.
4. Abrir App DB y TraceStore, aplicar migraciones de esquema pendientes (cada una en transacción; si una falla, se aborta el arranque con un diálogo claro y la base queda intacta: antes de migrar se copia el archivo a `*.bak-<versión>`).
5. Inicializar `SecretVault` (detectar backend de `safeStorage`; si es débil, pedir contraseña maestra antes de permitir usar perfiles).
6. Registrar protocolo `app://`, CSP, permisos y controladores IPC.
7. Crear la ventana (oculta hasta `ready-to-show` para evitar parpadeo).
8. Buscar Runs no terminales y, si existen, mostrar el banner de reanudación (27.5).
9. Verificar actualizaciones solo si no hay Runs no terminales.

### 26.2 Primer uso
- Onboarding descartable (27.5), creación de la clave HMAC de instalación en el `SecretVault`, y elección de idioma y tema.
- Si el keyring no está disponible (Linux), asistente para crear la contraseña maestra explicando por qué.

### 26.3 Actualizaciones de la app
- Bloqueadas mientras haya Runs no terminales (se informa en Configuración → Actualizaciones).
- Migraciones de App DB y TraceStore versionadas y **solo hacia adelante**; cada versión de la app conoce la versión de esquema mínima y máxima que soporta. Si se abre una base de una versión más nueva (downgrade), la app no la modifica y muestra un mensaje.
- Un Run solo se reanuda con la misma versión mayor de la app y del protocolo del motor; si no, se ofrece cerrar el Run como `failed` (trazado) y crear uno nuevo desde el mismo plan.

### 26.4 Formatos versionados
- `planSchemaVersion` (planes exportados), `reportSchemaVersion` (reportes JSON), `protocolVersion` (main ⇄ engine), versión del esquema de App DB y TraceStore. Cada importador acepta la versión actual y las anteriores soportadas (con conversión probada por tests) y rechaza las desconocidas con un mensaje claro.

### 26.5 Datos del usuario
- Ubicación: `app.getPath('userData')` (perfiles, configuración, `trace.db`, logs, reportes por defecto). Configuración → Avanzado muestra las rutas.
- Backup de los datos de la app: "Exportar datos de la app" genera un archivo cifrado con contraseña (perfiles sin secretos o con secretos cifrados, configuración y trazas).
- Desinstalar no borra los datos del usuario (se informa en el instalador NSIS con opción explícita de borrarlos).

### 26.6 Cierre
- Si hay un Run activo: diálogo de 27.5. Al confirmar el cierre: pausar con checkpoint, esperar el `Ack` final del TraceStore (máx. 15 s), cerrar conexiones, `flush` de logs y salir.
- Al apagar el SO (`powerMonitor` `shutdown`): mismo procedimiento acelerado.
