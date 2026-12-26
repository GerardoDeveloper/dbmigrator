# ADR-0003: Java como segundo lenguaje de sidecar para drivers

**Estado**: Aceptado (2026-12-13; NC-014.1 a NC-014.5 resueltas) · **Decisor**: el usuario («agregá Java para tener soporte completo») · **Relacionado**: ADR-0002 (Tauri), features 011, 013, 014.

## Contexto
La feature 013 sumó Db2, Informix, SAP ASE, Teradata, Access y otros. En Go y Node, sus drivers oficiales dependen de clientes nativos con cgo (Db2, Informix), están archivados (SAP ASE puro) o tienen limitaciones (Access solo lectura). Eso obligó a proponer un binario Go nativo opcional (constitución 1.4.0).

## Opciones
1. **Binario Go nativo con cgo** (lo decidido en 013): sin runtime extra, pero exige clientes nativos instalados, *runners* nativos por plataforma y no resuelve SAP ASE ni la escritura de Access fuera de Windows.
2. **Sidecar Java** con drivers JDBC tipo 4: drivers oficiales del fabricante, puros, sin clientes nativos; cuesta un runtime (JVM) y un cuarto lenguaje.
3. **ODBC genérico**: depende de drivers ODBC instalados por el usuario; calidad muy variable.

## Decisión
Opción 2. Java es el segundo lenguaje de sidecar junto a Go. Asignación (hipótesis a confirmar con los gates de la 011 por motor): Java para Db2, Informix, SAP ASE, Teradata, Oracle < 12.1, Access y Excel; Go para SQL Server, SAP HANA, Firebird y los que ya tenía; TypeScript para los motores modernos con driver Node maduro.

## Consecuencias
- Se retira el binario Go nativo (NC-014.5) y la constitución vuelve a «un binario por lenguaje de sidecar».
- Un runtime `jlink` por plataforma en el instalador (NC-014.1), con su licencia GPLv2 + Classpath Exception (NC-014.2).
- Tercera implementación de la codificación canónica y del protocolo; la suite de conformidad y los vectores dorados son obligatorios para los dos sidecars.
- Rust deja de ser candidato a sidecar de drivers (se mantiene el límite de dos lenguajes de sidecar); sigue en el shell y el PDF.

## Condición de revisión
Si un motor asignado a Java tuviera un driver Go puro oficial y mantenido, el ADR de ese motor puede devolverlo a Go con los gates de la 011.
