# Quickstart: validación de Conexiones y credenciales

1. **Perfil y prueba**: crear un perfil PostgreSQL de prueba (Docker) y pulsar «Probar conexión»; revisar el diagnóstico paso a paso.
2. **Canarios**: guardar una contraseña `CANARIO-123` y buscarla en App DB, logs, trazas, reporte, DOM y mensajes IPC → no debe aparecer.
3. **No guardar contraseña**: activar la opción; verificar que se pide en cada ejecución.
4. **Linux sin keyring**: simular `basic_text` → la app exige contraseña maestra; esperar el bloqueo por inactividad y desbloquear.
5. **TLS**: conectar a un servidor con certificado no confiable → falla con `verify-full`; cargar la CA en PEM → funciona; degradar a `require` → badge rojo «Conexión no segura» y evento en `security_event`.
6. **Origen = destino**: elegir el mismo servidor y base → se bloquea.
7. **Confirmación**: marcar el destino como producción y verificar casilla, frase tipada y segunda acción (frase según NC-003.1).
8. **Túnel SSH**: levantar un servidor SSH de prueba (Docker); primera conexión muestra el fingerprint; cambiar la clave del servidor → se bloquea.
9. **Exportar perfiles**: sin secretos por defecto; con secretos, archivo cifrado con contraseña.
