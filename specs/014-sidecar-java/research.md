# Investigación: Java como lenguaje de drivers (feature 014)

> **Estado**: investigación en la web (2026-12-12). No se ejecutó nada. Licencias y versiones a verificar de nuevo al implementar (evidencia de los gates de la 011).

## Por qué Java

En los motores legacy y empresariales, el driver **de referencia del fabricante** suele ser JDBC tipo 4 (Java puro, sin cliente nativo). Donde Go o Node solo tienen drivers con cgo o cliente nativo, sin mantenimiento o inexistentes, Java tiene el driver oficial y mantenido. Eso elimina la necesidad del binario Go nativo con cgo (NC-013.2).

## Drivers JDBC por motor

| Motor | Driver Java | Puro (tipo 4) | Disponibilidad | Licencia | Comparación con lo decidido antes |
|---|---|---|---|---|---|
| **IBM Db2** (LUW, z/OS, IBM i) | IBM Data Server Driver for JDBC (JCC, `com.ibm.db2:jcc`) | Sí | Maven Central | IBM IPLA | Go y Node necesitaban el *clidriver* nativo (Go con cgo). z/OS e IBM i siguen necesitando el *jar* de licencia Db2 Connect del usuario (en 12.1 cambió el nombre del *jar* según la edición). |
| **Informix** | IBM/HCL Informix JDBC (`com.ibm.informix:jdbc`) | Sí | Maven Central | Licencia de software Informix JDBC | Ya no hace falta pasar por DRDA ni por el CSDK. |
| **SAP ASE** | jConnect (`jconn4`/`jconn42`) | Sí | Solo dentro del SDK de SAP ASE (no en Maven) | SAP | Reemplaza a `cgo-ase` + Open Client. El usuario aporta el *jar* del SDK. jTDS funciona pero está sin mantenimiento y los fabricantes recomiendan jConnect. |
| **Teradata** | Teradata JDBC (`com.teradata.jdbc:terajdbc`) | Sí | Maven Central | Teradata Generic Download License | Reemplaza al driver Node con biblioteca nativa interna. |
| **Oracle** (incluye < 12.1) | Oracle JDBC Thin (`ojdbc8/11/17`) | Sí | Maven Central (versiones desde 11.2.0.4) | Oracle Free Use Terms (FUTC) | Cubre las versiones viejas que el modo Thin de Node no cubre (< 12.1), con el driver del fabricante. |
| **Microsoft Access** | UCanAccess / Jackcess (fork mantenido `io.github.spannm`) | Sí | Maven Central, versiones de 2026 | Apache-2.0 | **Lectura y escritura en todas las plataformas**, sin motor ACE ni Windows. |
| **Excel** | Apache POI (escritura en *streaming* SXSSF, lectura por eventos) | Sí | Maven Central | Apache-2.0 | La librería xlsx más completa; candidata frente a las de TS/Go. |
| **SAP HANA** | `ngdbc` | Sí | Maven Central | SAP | **Sin cambio**: `go-hdb` es Go puro y mantenido; la regla prefiere Go. |
| **Firebird** | Jaybird | Sí | Maven Central | LGPL | **Sin cambio**: `firebirdsql` (Go puro, MIT). |
| **dBase / FoxPro** | Varias | — | — | — | A decidir con los gates entre TS, Go y Java. |

## Runtime

- **Java 25** es la LTS vigente (publicada el 16 de septiembre de 2025; la siguiente, Java 26 de marzo de 2026, no es LTS).
- Se empaqueta un **runtime recortado con `jlink`** (solo los módulos que usan los drivers) por plataforma y arquitectura; JEP 514/515 (Java 25) permiten una caché AOT que acorta el arranque.
- **GraalVM native-image no sirve aquí**: los *jars* que aporta el usuario (jConnect, licencia Db2 Connect) se cargan en tiempo de ejecución, y native-image no carga clases nuevas después de compilar.
- Licencia del runtime OpenJDK: GPLv2 **con Classpath Exception**, que permite distribuirlo junto con software de cualquier licencia. Hay que agregarla como excepción explícita a la lista de NC-001.13 (que prohíbe GPL).

## Costos

- Un cuarto lenguaje en el repositorio (TS, Rust, Go, Java) y un cuarto toolchain en CI.
- Tamaño del instalador: el runtime recortado más los drivers suma decenas de MB (medir en el spike).
- Memoria: la JVM necesita su propio tope de heap, atado al presupuesto del Load Governor.

## No verificado

- Tamaño real del runtime `jlink` con los módulos necesarios.
- Que dos versiones de `ojdbc` convivan en cargadores de clases aislados.
- Términos de redistribución exactos de JCC (IPLA), Informix JDBC y Teradata JDBC.
