# Hardening de Electron y cadena de suministro

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §10.1 (líneas 1139–1151); §10.9 (líneas 1198–1202).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

### 10.1 Hardening de Electron
- `BrowserWindow.webPreferences`: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, `allowRunningInsecureContent: false`, `experimentalFeatures: false`, `webviewTag: false`.
- CSP estricta (en desarrollo, y solo si `!app.isPackaged`, se agrega `ws://localhost:*` y el origen del dev server para el HMR) vía header en `session.defaultSession.webRequest.onHeadersReceived` y `<meta>`:
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`.
- Bloquear navegación: `will-navigate` → `preventDefault` salvo la URL de la app; `setWindowOpenHandler` → `deny` (abrir links externos con `shell.openExternal` solo si son `https:` y están en whitelist).
- `session.setPermissionRequestHandler` → denegar todo (cámara, micrófono, geolocalización, notificaciones salvo que se usen).
- Cargar la app desde protocolo personalizado `app://` (registrar con `protocol.handle`) o `file://` en producción; nunca un servidor HTTP remoto.
- **Electron Fuses** (con `@electron/fuses` en el build): `RunAsNode: false`, `EnableNodeOptionsEnvironmentVariable: false`, `EnableNodeCliInspectArguments: false`, `EnableEmbeddedAsarIntegrityValidation: true`, `OnlyLoadAppFromAsar: true`, `EnableCookieEncryption: true`.
- `app.requestSingleInstanceLock()`.
- Deshabilitar DevTools en producción.
- Preload: exponer solo funciones específicas (`window.api.profiles.list()`), **nunca** `ipcRenderer` crudo.
- IPC: validar `event.senderFrame.url` (origen esperado) y el payload con Zod en cada handler. Rechazar canales no registrados.
- Seguir la checklist oficial de seguridad de Electron (documentarla en `docs/SECURITY.md` con el estado de cada ítem).

### 10.9 Cadena de suministro y distribución
- `npm ci` en CI; `npm audit` + `osv-scanner` o equivalente.
- Firmar instaladores de Windows (Authenticode, preferentemente certificado EV o Azure Trusted Signing). Firmar paquetes Linux con GPG y publicar checksums SHA-256.
- Auto-update (`electron-updater`) solo por HTTPS y con verificación de firma; deshabilitable en Configuración.
- Generar SBOM (CycloneDX) en el release.
