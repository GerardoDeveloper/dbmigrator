# Seguridad: credenciales, contraseña maestra, tránsito, mínimo privilegio, protección de datos y auditoría

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §10.2 (líneas 1153–1159); §10.3 (líneas 1161–1164); §10.4 (líneas 1166–1172); §10.5 (líneas 1174–1176); §10.7 (líneas 1186–1192); §10.8 (líneas 1194–1196).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 10.2 Gestión de credenciales
- Contraseñas, passphrases de claves privadas y tokens se cifran con `safeStorage.encryptString` y se guardan en la base interna como BLOB; el perfil guarda solo `secretRef`.
- Las credenciales se descifran **solo en main** justo antes de iniciar el Run y se pasan al **proceso motor** por `MessagePort` (nunca por argv, variables de entorno ni archivos).
- Nunca enviar contraseñas al renderer. El formulario permite "reemplazar contraseña", no "ver contraseña guardada".
- Opción "No guardar contraseña" (se pide en cada ejecución).
- Limpiar referencias a secretos tras usarlos (sobrescribir buffers cuando sea posible).
- Exportar/importar perfiles: **sin secretos** por defecto; opción de incluirlos solo en un archivo cifrado con contraseña (AES-256-GCM, clave derivada con `crypto.scrypt` con los parámetros de 10.3, salt e IV aleatorios).

### 10.3 Contraseña maestra (opcional / obligatoria en Linux sin keyring)
- Si `safeStorage.getSelectedStorageBackend()` devuelve `basic_text` o `safeStorage.isEncryptionAvailable()` es `false`: exigir contraseña maestra.
- Derivar clave con `crypto.scrypt` (N = 2^17, r = 8, p = 1, `maxmem` = 256 MB explícito; salt aleatoria de 16 bytes) → cifrar secretos con AES-256-GCM (IV aleatorio de 12 bytes por secreto, tag de 16 bytes). Guardar parámetros, salt, IV y tag junto al texto cifrado. Verificador de contraseña: HMAC de una constante con la clave derivada.
- Bloqueo automático tras inactividad (configurable, por defecto 15 min).

### 10.4 Seguridad en tránsito
- TLS habilitado por defecto con modo `verify-full` (validación de certificado y hostname). Degradar a `require`/`disable` solo con confirmación explícita y badge rojo "Conexión no segura" en Conexiones y Revisión.
- Permitir cargar CA propia (archivo PEM).
- SQL Server: `encrypt: true`, `trustServerCertificate: false` por defecto.
- MySQL: `ssl: { rejectUnauthorized: true }`.
- Túnel SSH (librería `ssh2`): verificación obligatoria de host key (TOFU: mostrar fingerprint SHA256 la primera vez y guardarlo; bloquear si cambia).
- Prohibido `NODE_TLS_REJECT_UNAUTHORIZED=0`.

### 10.5 Principio de mínimo privilegio
- Recomendar en la UI y en la guía: usuario de origen con solo `SELECT`; usuario de destino con solo los permisos necesarios.
- El conector de origen abre sesiones `READ ONLY` siempre (Sección 7.2). Cualquier intento de escritura en el origen lanza `SourceWriteForbiddenError`. Única excepción: la creación y eliminación de un *database snapshot* de SQL Server (29.5), que se hace por una conexión administrativa separada, solo con la opción explícita y la confirmación en Revisión; nunca se escriben datos en la base de origen.

### 10.7 Protección de datos
- Logs: **nunca** registrar valores de filas, contraseñas ni cadenas de conexión completas. Usar `pino` `redact` para `password`, `secret`, `token`, `connectionString`, `*.password`.
- Archivos de rechazos y backups: cifrados (AES-256-GCM) cuando la opción "Datos sensibles" esté activa (por defecto activa).
- Transformaciones de enmascaramiento (mask, HMAC-SHA256 con sal por Run) para migrar a entornos no productivos (cumplimiento GDPR / Ley 25.326 de Protección de Datos Personales de Argentina).
- Archivos temporales en `app.getPath('temp')/dbmigrator/<runId>` con permisos `0o600` (Linux) y borrado seguro al finalizar.
- Reportes: no incluyen datos de filas salvo en el muestreo de diferencias, y solo si el usuario lo habilita.
- Crash reports: deshabilitados por defecto; si se habilitan, sin datos sensibles.

### 10.8 Auditoría
- La auditoría se registra en la tabla `security_event` del TraceStore (Sección 23), append-only, con cadena HMAC (cada entrada incluye el HMAC de la anterior) para detectar manipulación.
- Acciones auditadas: crear/editar/borrar perfil, test de conexión, preview, confirmación, inicio/pausa/reanudación/cancelación/fin de Run, rollback, parada de emergencia, cambios de configuración, desbloqueo del vault, exportaciones.
