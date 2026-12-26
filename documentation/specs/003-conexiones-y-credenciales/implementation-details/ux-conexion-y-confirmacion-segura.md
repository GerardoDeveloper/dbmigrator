# UX/UI segura para conexión y confirmación; pantalla de Conexiones

> **Fuente**: *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0*: §9.9 (líneas 1051–1065); §11.2 (líneas 1220–1240); §27.5 «Paso 1 — Conexiones» (líneas 2516–2538).
> **Texto sin modificar** (las referencias «Sección N» apuntan a la numeración del documento original; ver `README.md` → mapa de trazabilidad).

## 9.9 UX/UI segura para conexión y confirmación

La pantalla de conexión y la pantalla de Revisión y Confirmación deben aplicar estas reglas obligatorias:

- Contraseñas, tokens, passphrases y claves privadas se muestran como `type=password`, con botón mostrar/ocultar que vuelve a ocultar al perder foco; nunca se precargan ni se muestran como valor guardado.
- El campo de contraseña no se persiste en drafts, historial, telemetría, URL, clipboard, logs, errores ni snapshots de Angular; al abandonar la pantalla se limpia el valor en memoria cuando sea posible.
- Mostrar claramente el entorno (`development`, `staging`, `production`) y una banda de riesgo codificada por color y texto; producción exige una confirmación adicional.
- Mostrar origen y destino como tarjetas separadas, con host, puerto, base, usuario, TLS y servidor identificado; enmascarar secretos y permitir revelar solo datos no sensibles.
- Prohibir confirmar si origen y destino tienen la misma identidad de servidor/base, si TLS requerido no está verificado, si hay credenciales faltantes o si existen tipos `UNSUPPORTED`.
- La confirmación debe ser explícita: checkbox “Entiendo el impacto y autorizo la ejecución”, resumen del modo/estrategia, tablas afectadas, volumen, estimación, riesgos y acciones destructivas; para producción, exigir escribir `MIGRAR` y una segunda acción de confirmación.
- No usar colores como único indicador: cada alerta incluye icono, texto, severidad y acción correctiva. Soportar teclado, lector de pantalla, foco visible y navegación lineal.
- El botón primario debe indicar la acción real (“Ejecutar migración en PRODUCCIÓN”), permanecer deshabilitado hasta completar preflight y no permitir doble envío.
- Antes de guardar un perfil, mostrar qué datos se guardarán y si la contraseña quedará en el almacén seguro; ofrecer “No guardar contraseña” como opción visible y predeterminada para perfiles productivos.
- Proteger contra shoulder surfing: ocultar secretos por defecto, reducir su tiempo visible y no mostrar secretos en notificaciones.
- Tests obligatorios: axe automatizado, teclado completo, contraste, no filtración de secretos en logs/DOM/trazas, doble confirmación de producción, origen=destino, TLS inválido, timeout y cancelación.

### 11.2 Pantalla de Conexiones (origen y destino)
Disposición en dos columnas: **Origen** (izquierda) y **Destino** (derecha), con flecha central.

Por cada lado:
- Selector de perfil existente o "Nuevo perfil".
- Formulario dinámico según el motor:
  - Motor (select con ícono).
  - Host, Puerto (autocompleta el puerto por defecto: PG 5432, MySQL 3306, MSSQL 1433, Oracle 1521, Mongo 27017).
  - Base de datos / Service name / SID (Oracle) / ruta de archivo (SQLite, con diálogo de archivo nativo).
  - Usuario, Contraseña (campo enmascarado), checkbox "Guardar contraseña".
  - Autenticación (SQL con usuario/contraseña, NTLM de Windows para SQL Server, etc., según el manifest; ver 29.3).
  - Pestaña **SSL/TLS**: modo, CA, cert, key.
  - Pestaña **Túnel SSH**: host, puerto, usuario, password/clave privada, fingerprint.
  - Pestaña **Avanzado**: timeout de conexión, tamaño de pool, parámetros extra (clave/valor validados).
  - Opción "Pegar cadena de conexión" que parsea y rellena campos (la cadena nunca se guarda tal cual).
- El formulario se **genera dinámicamente** desde `manifest.connectionForm` del plugin: la pantalla no contiene código específico de ningún motor.
- Selector de **entorno** (desarrollo / testing / staging / producción) con color, y marca "es réplica".
- Botón **Probar conexión** → muestra diagnóstico paso a paso (DNS ✓, TCP ✓, TLS ✓ con detalle del certificado, Autenticación ✓, Versión del servidor, Permisos detectados) con mensajes de error accionables (ej.: "El puerto 5432 no responde: verifique firewall").
- Badges: "Solo lectura recomendado" en origen; "Conexión no segura" si TLS deshabilitado.
- Validación: no permitir origen = destino (misma instancia y misma base).
- Botón "Siguiente" habilitado solo si ambas conexiones probaron OK.

#### Paso 1 — Conexiones
```
┌──────── ORIGEN ─────────────┐        ┌──────── DESTINO ────────────┐
│ Perfil: [prod-ventas    ▾]  │   →    │ Perfil: [+ Nueva conexión ▾] │
│ ●PRODUCCIÓN  ○Réplica       │        │                              │
│ Motor [PostgreSQL ▾]        │        │ Motor [SQL Server ▾]         │
│ Host [db1.local] Puerto[5432]│       │ ...                          │
│ Base [ventas]               │        │                              │
│ Usuario [mig_ro] Clave [•••]│        │                              │
│ ▸ Seguridad (TLS) verify-full│       │                              │
│ ▸ Túnel SSH                 │        │                              │
│ ▸ Avanzado                  │        │                              │
│ [Probar conexión]           │        │ [Probar conexión]            │
│ ✓ DNS ✓ TCP ✓ TLS 1.3 ✓ Auth│        │                              │
│ ✓ PostgreSQL 16.4 ✓ Solo lectura│    │                              │
└─────────────────────────────┘        └──────────────────────────────┘
```
- Formulario generado desde el manifest; el campo Puerto se completa con el valor por defecto del motor al elegirlo (editable).
- Validación en línea al salir de cada campo (no mientras se escribe); mensajes debajo del campo.
- "Probar conexión" muestra una **lista de pasos** con estado en vivo; el primer paso fallido se expande con su explicación y acción sugerida (por ejemplo: "El servidor no responde en db1.local:5432. Verificá que el host y el puerto sean correctos y que el firewall permita la conexión.").
- "Pegar cadena de conexión" abre un modal que parsea y previsualiza los campos antes de aplicarlos.
- Si origen y destino apuntan a la misma base: error bloqueante en el centro con ícono.
- "Siguiente" se habilita cuando ambas pruebas son exitosas; si se edita un campo después de probar, la prueba se invalida visualmente ("Probá de nuevo: cambiaste la configuración").
