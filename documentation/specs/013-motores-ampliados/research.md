# Investigación: motores ampliados (feature 013)

> **Estado**: investigación en la web (2026-12-12). No se ejecutó ningún driver. Las versiones y licencias deben volver a verificarse al implementar (el marco de decisión de la feature 011 lo exige como evidencia de los gates).

## Por qué esta feature

Comparación con herramientas de la industria (AWS DMS, SSMA, Qlik Replicate, DBConvert, Full Convert): el núcleo Oracle / SQL Server / MySQL-MariaDB / PostgreSQL ya está cubierto. Las ausencias más frecuentes en herramientas de migración legacy son **IBM Db2** y **SAP ASE (Sybase)**; en el segmento empresarial aparecen **Informix, Teradata y SAP HANA**; las herramientas de escritorio suman **Firebird** y formatos de archivo (**Access, dBase/FoxPro, Excel**). Las **variantes en la nube** (RDS, Aurora, Azure SQL, Cloud SQL) se buscan por nombre aunque hablen el mismo protocolo. Decisión del usuario: agregarlas todas como alcance posterior a v1.

## Drivers por motor

| Motor | TS / Node | Go | Rust | Notas clave |
|---|---|---|---|---|
| **IBM Db2** (LUW, z/OS, IBM i) | `ibm_db` (oficial IBM, addon nativo sobre el *clidriver*) | `go_ibm_db` (oficial IBM, **cgo** sobre el *clidriver*) | — (solo ODBC) | Ambos oficiales dependen del *clidriver* de IBM, que se descarga al instalar. `go_ibm_db` **no compila sin cgo**. Existe un driver Go puro por DRDA (`go-db2`), sin madurez verificada. z/OS e IBM i requieren licencia **Db2 Connect** del usuario. |
| **Informix** | `informixdb`/`ifxnjs` (addon nativo, CSDK de HCL; probado hasta Node 14) | Solo vía ODBC (cgo) | — | Informix acepta **DRDA**: puede alcanzarse con el driver de Db2 (`ibm_db` declara soporte para Db2 e Informix) si el servidor tiene el listener DRDA activo. |
| **SAP ASE (Sybase)** | Sin driver mantenido conocido | `SAP/go-ase` (Go puro, TDS) **archivado: sin mantenimiento desde 2025-04-14**; `SAP/cgo-ase` (cgo, requiere Client-Library / Open Client de SAP) | — | Ningún driver puro mantenido. Alternativa genérica: FreeTDS (TDS 5.0, LGPL) vía cgo/ODBC. **Riesgo alto.** |
| **SAP HANA** | `@sap/hana-client` (binario nativo de SAP) | `SAP/go-hdb` (**Go puro**, Apache-2.0, sin cgo, mantenido) | — | Go es el candidato natural (binario estático, mismo sidecar). |
| **Teradata** | `teradatasql` (oficial de Teradata; Windows x64, macOS, Linux x64/ARM64; Node ≥ 18.20.7; licencia propia de Teradata) | Solo un *plugin* Go no oficial, sin Windows | — | El driver Node carga internamente una biblioteca nativa. La licencia no está en la lista permitida (NC-001.13). |
| **Firebird** | `node-firebird` (JS puro; **sin verificar**) | `nakagami/firebirdsql` (**Go puro**, MIT, Firebird 2.5+, cifrado de cable en 3.0+) | — | Go puro y activo. |
| **Microsoft Access** (.mdb/.accdb) | `mdb-reader` (JS puro, MIT, **solo lectura**, Jet 3 a ACE 17, con cifrado) | — | — | Escribir Access sin Windows no tiene opción madura fuera de Java (Jackcess/UCanAccess, que sumaría un cuarto *runtime*). En Windows: motor ACE (ODBC/OLEDB) que instala el usuario. |
| **dBase / FoxPro** (.dbf + memo) | A evaluar | A evaluar | A evaluar | Formato simple y documentado; candidatos en los tres lenguajes, se elige con los gates de la 011. |
| **Excel** (.xlsx) | A evaluar (p. ej. `exceljs`) | A evaluar (p. ej. `excelize`) | A evaluar (lectura y escritura por separado) | No es una base: sin tipos ni claves. Límite de 1 048 576 filas por hoja. |
| **Variantes en la nube** | Mismos drivers que el motor base | Ídem | — | Diferencias: autenticación por token (IAM de AWS, Microsoft Entra ID), cadenas de CA propias, privilegios restringidos (sin superusuario), sin respaldo nativo por SQL. `go-mssqldb` trae un paquete `azuread` para Entra ID. |

> **Actualización 2026-12-13**: con la feature 014 (sidecar Java), Db2, Informix, SAP ASE, Teradata, Access y Excel usan drivers Java puros y la sección siguiente queda como antecedente.

## Consecuencia de arquitectura: drivers que necesitan cliente nativo

Db2, Informix (vía Db2), SAP ASE (`cgo-ase`) y, opcionalmente, Access en Windows necesitan una biblioteca nativa del fabricante. Si se compilan dentro del sidecar Go puro (feature 011), **todo** el sidecar pasa a depender de cgo y no arranca si la biblioteca falta. Ver NC-013.2.

## No verificado

- Madurez real de `go-db2` (DRDA puro), `node-firebird` y de las librerías de DBF y Excel en los tres lenguajes.
- Términos de redistribución del *clidriver* de IBM y de `teradatasql`.
- Compatibilidad de los drivers con Windows ARM64.
