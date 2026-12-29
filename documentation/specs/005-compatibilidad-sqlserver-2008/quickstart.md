# Quickstart: validación de compatibilidad SQL Server 2008+

1. Levantar una instancia 2008 R2 (VM en el PC propio con Hyper-V, creada con `make test-legacy-sqlserver`) y crear un perfil; primero probar TLS 1.2 `verify-ca`, y solo si falla usar el modo heredado (no producción o con túnel SSH/VPN, confirmación en «Zona de riesgo»).
2. Probar la conexión: el diagnóstico paso a paso debe explicar la causa del fallo de TLS; con la opción activa debe mostrar la insignia «Cifrado obsoleto» y registrar `security_event`.
3. Ejecutar introspección y una lectura *keyset* de una tabla con >1 M filas.
4. Ejecutar el test estático: ningún SQL usa `OFFSET/FETCH`, `STRING_AGG`, `CONCAT`, `JSON_*` ni `TRY_CONVERT` en servidores anteriores a 2012.
5. Leer una tabla `text`/`ntext` con valores de 10 MB y columnas `varchar` con `ñ`: sin truncamiento ni mojibake.
6. Verificar la insignia de soporte para 2008, 2016, 2022 y 2025.
7. Con un certificado SHA-1: confirmar la huella la primera vez (insignia «certificado heredado fijado» y `security_event`), cambiar el certificado del servidor y ver que la conexión se rechaza.
8. Probar la autenticación integrada/Kerberos contra el dominio de pruebas.
