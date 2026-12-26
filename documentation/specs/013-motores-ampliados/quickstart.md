# Quickstart: validar la feature 013

1. **Nube**: crear un perfil «Azure SQL Database» con Entra ID y migrar una tabla a PostgreSQL; verificar que el token no aparece en la traza ni en disco y que el preflight no propone `BACKUP DATABASE`.
2. **Cliente nativo ausente**: sin ningún cliente de IBM instalado (el driver JCC es Java puro y viene en el sidecar, NC-013.2 retirada por NC-014.5), abrir la app y migrar PostgreSQL → MySQL; debe funcionar, y el perfil Db2 debe explicar qué falta (SC-003).
3. **Excel**: usar como origen un `.xlsx` con dos hojas; confirmar los tipos inferidos en Revisión y validar con L2.
4. **Access cifrado**: leer un `.accdb` con contraseña en Linux.
5. **Insignia**: un motor sin su fila en la matriz aparece como «experimental».
