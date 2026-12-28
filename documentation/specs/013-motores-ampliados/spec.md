# Especificación de Feature: Motores ampliados (nube, empresariales y formatos de escritorio)

**Rama de feature**: `013-motores-ampliados`
**Creada**: 2026-12-12
**Estado**: Borrador — **añadida tras la conversión; se entrega por etapas del `documentation/ROADMAP.md` (7 nube, 8 motores empresariales con Java, 9 Firebird/HANA/Teradata, 10 formatos de escritorio y MongoDB)** (amplía §1 del spec original; ver `.specify/memory/supersede.md`)
**Entrada**: el usuario pidió sumar los motores que las herramientas de la industria soportan y la app no: variantes en la nube, IBM Db2, SAP ASE, Informix, Teradata, SAP HANA, Firebird y formatos de escritorio (Access, dBase/FoxPro, Excel). MongoDB ya estaba en v2 (NC-004.6) y se entrega en la Etapa 10.

> Evidencia de drivers y límites: `research.md`. El lenguaje de cada driver se decide con el marco de la feature 011 ([`decision-framework.md`](../011-drivers-nativos-go-rust/decision-framework.md)); las hipótesis de este documento no reemplazan esos gates.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — Bases gestionadas en la nube (P1, v1.1, Etapa 7)
Como operador quiero conectar a RDS, Aurora, Azure SQL, Azure Database for PostgreSQL/MySQL y Cloud SQL eligiendo el servicio por nombre, para que la app aplique sus diferencias sin que yo las conozca.

**Prueba independiente**: tests de contrato que emulan las restricciones de cada servicio y una corrida mensual contra instancias reales (NC-013.6).

**Escenarios**:
1. **Dado** un perfil «Azure SQL Database», **cuando** lo creo, **entonces** ofrece autenticación con Microsoft Entra ID además de usuario y contraseña, y el preflight no propone `BACKUP DATABASE` (no existe en ese servicio).
2. **Dado** un perfil «Amazon RDS for PostgreSQL» con autenticación IAM, **cuando** conecto, **entonces** la app pide un token IAM de vida corta, lo renueva antes de vencer y nunca lo guarda en disco.
3. **Dado** un servicio sin superusuario, **cuando** corre el preflight, **entonces** el sondeo de permisos (`PermissionProbe`) usa los roles del servicio (`rds_superuser`, `azure_pg_admin`, etc.) en lugar de exigir superusuario.

### Historia 2 — IBM Db2 e Informix (P2, v2.0, Etapa 8)
Como operador quiero migrar desde y hacia Db2 (LUW, z/OS, IBM i) e Informix.

**Escenarios**:
1. **Dado** Db2 for z/OS, **cuando** creo el perfil, **entonces** la app pide la licencia Db2 Connect del usuario (NC-013.5) y sin ella no conecta, con un mensaje claro.
2. **Dado** un servidor Informix, **cuando** conecto, **entonces** la app usa el plugin `informix` con Informix JDBC en el sidecar Java (014 T009), sin depender del driver de Db2 (ajustado 2026-12-28, Analyze, AN-27).

### Historia 3 — SAP ASE (Sybase) (P2, v2.0, Etapa 8)
Como operador quiero migrar sistemas sobre SAP ASE 15.7/16.x.

**Escenario**: **Dado** que el usuario no cargó el *jar* de jConnect, **cuando** creo el perfil, **entonces** la app explica de dónde obtenerlo (SDK de SAP ASE) y no rompe el resto de los motores.

### Historia 4 — Firebird, SAP HANA y Teradata (P3, v2.1, Etapa 9)
Como operador quiero migrar estos motores con la misma experiencia que los del núcleo.

### Historia 5 — Formatos de escritorio (P3, v2.2, Etapa 10)
Como operador quiero migrar archivos Access, dBase/FoxPro y Excel a una base (y, donde se pueda, al revés).

**Escenarios**:
1. **Dado** un `.accdb`, **cuando** lo elijo como origen, **entonces** la app lee tablas, tipos y relaciones (también cifrado, si doy la contraseña) en Windows y Linux.
2. **Dado** un Excel como origen, **cuando** reviso el plan, **entonces** cada hoja es una tabla, la primera fila son los nombres de columna, los tipos se infieren por muestreo y yo los confirmo antes de migrar.
3. **Dado** un Excel como destino con más de 1 048 576 filas, **cuando** confirmo, **entonces** la tabla se reparte en varias hojas numeradas y el reporte lo dice.

### Historia 6 — MongoDB (P3, Etapa 10)
Como operador quiero migrar colecciones de MongoDB hacia bases relacionales y desde ellas, con un mapeo documental explícito.

**Escenario**: **Dado** una colección con documentos heterogéneos, **cuando** reviso el plan, **entonces** cada campo se mapea al tipo canónico `document` o a columnas según mi elección, y la codificación canónica de 008 distingue `document` de `json`.

### Casos límite
- Archivo abierto por otra aplicación (bloqueo de Access, Excel abierto): error claro, sin corromper el archivo.
- Token de nube que vence a mitad de un Run largo: renovación automática; si falla, pausa (no error) y aviso.
- DBF con página de códigos no declarada: se pide al usuario, con vista previa.

## Requisitos *(obligatorio)*

### Requisitos funcionales
- **FR-001**: Cada motor nuevo es un plugin `DialectPlugin` (004) con su manifest, *capabilities*, mapeo de tipos a la matriz canónica (§8.2, NC-004.3) y suite de contrato. Ninguno se declara «soportado» sin pasar la matriz de pruebas (§28.3 #35, NC-004.5); hasta entonces lleva insignia «experimental».
- **FR-002**: El lenguaje de cada driver se decide con el marco de la feature 011 y queda en `documentation/adr/drivers/<motor>.md` antes de escribir código. Hipótesis de partida (no decisión): HANA y Firebird → Go puro; Db2, Informix, SAP ASE, Teradata, Access y Excel → Java (feature 014); dBase/FoxPro → según gates.
- **FR-003** (nube): las variantes gestionadas se modelan como **perfiles de servicio** sobre el plugin base (no plugins nuevos): `aws-rds`, `aws-aurora`, `azure-sql-database`, `azure-sql-mi`, `azure-postgresql`, `azure-mysql`, `gcp-cloud-sql`, `aws-rds-db2`. Cada perfil declara: métodos de autenticación (contraseña, IAM de AWS, Microsoft Entra ID), CA a usar, roles que sustituyen al superusuario, operaciones no disponibles (p. ej. respaldo nativo por SQL: el `BackupProvider` usa solo la copia `_dbm_bak_*`, NC-007.6) y límites conocidos.
- **FR-004** (tokens): los tokens de IAM/Entra ID viven solo en memoria, se renuevan antes de vencer, nunca se escriben en la traza ni en disco, y viajan como las credenciales (`StartRun`/`ResumeRun`, NC-003.3).
- **FR-004a** (pruebas de AWS): las pruebas de los perfiles `aws-rds` y `aws-aurora` que llaman a APIs de AWS corren contra AWS Emulator (015 FR-026 a FR-028); la cuenta real se usa solo en la corrida mensual de NC-013.6.
- **FR-005** (archivos): los formatos de escritorio usan la *capability* nueva `fileBased`: la «conexión» es una ruta de archivo; no hay red, TLS ni túnel; el bloqueo de destino (007 FR-014) es un bloqueo de archivo; los *snapshots* son una copia de solo lectura del archivo tomada al iniciar.
- **FR-006** (Excel): hoja = tabla; primera fila = nombres; tipos inferidos por muestreo (por defecto 10 000 filas) y **confirmados por el usuario** en Revisión; sin claves: se aplica el tratamiento de tablas sin PK (NC-008.4); como destino, reparto en varias hojas al superar el límite de filas y fórmulas nunca evaluadas (se migran los valores).
- **FR-007** (Access): lectura en todas las plataformas; escritura según NC-013.3.
- **FR-008** (dBase/FoxPro): lectura y escritura de `.dbf` con archivos memo (`.dbt`/`.fpt`) y página de códigos declarada o elegida por el usuario.
- **FR-009**: Los drivers cuya licencia no está en la lista de NC-001.13 **no se redistribuyen**: el usuario aporta el *jar* (jConnect, licencia Db2 Connect) o la app lo descarga a pedido con aceptación de licencia (Teradata), según 014 FR-004.
- **FR-010**: Los vectores dorados (`tests/golden/`) se amplían con los tipos propios de cada motor nuevo antes de declararlo soportado.
- **FR-011** (MongoDB, Etapa 10): MongoDB es **origen y destino**, con el tipo canónico `document` (NC-004.6) codificado en 008, ADR de driver con el marco de la 011 (hipótesis: Go, versión del driver fijada), vectores dorados propios y la misma matriz de conformidad, integridad y `test-hardened` que el resto. Es obligatorio, no «según demanda» (decisión del usuario, 2026-12-13).

### Entidades clave
- **ServiceProfile** (nube): `id`, motor base, métodos de autenticación, CA, roles, operaciones no disponibles, límites.
- **FileSource / FileTarget**: ruta, formato, página de códigos, contraseña (si cifrado), opciones de inferencia.

## Criterios de éxito *(obligatorio)*
- **SC-001**: Cada perfil de servicio en la nube pasa los tests de contrato con sus restricciones emuladas y una corrida real mensual.
- **SC-002**: Ningún motor nuevo se declara soportado sin su ADR de driver, su suite de contrato y su fila en la matriz.
- **SC-003**: La ausencia de un *jar* aportado por el usuario, o una falla de la JVM, no impide usar ningún otro motor.

## Aclaraciones (todas resueltas)
- [RESUELTO 2026-12-12, revisada 2026-12-13 por la feature 014: NC-013.1 — SAP ASE usa **jConnect** (Java puro) en el sidecar Java. El usuario aporta el *jar* del SDK de SAP ASE (no está en Maven); la app muestra su *hash* y versión y lo usa tras confirmación (014 FR-004). Ya no hace falta el Open Client ni cgo.]
- [RESUELTO 2026-12-12, revisada 2026-12-13 por la feature 014: NC-013.2 — *(Retirada por NC-014.5.)* El binario Go nativo con cgo no se crea: Db2, Informix y SAP ASE van en Java puro. La constitución vuelve a «un binario por lenguaje de sidecar» (1.5.0).]
- [RESUELTO 2026-12-12, revisada 2026-12-13 por la feature 014: NC-013.3 — Access como **origen y destino en todas las plataformas** con UCanAccess/Jackcess (Java puro, Apache-2.0) en el sidecar Java. Ya no hace falta Windows ni el motor ACE.]
- [RESUELTO 2026-12-12, revisada 2026-12-13 por la feature 014: NC-013.4 — Teradata usa el **driver JDBC oficial** (Java puro, en Maven Central, «Teradata Generic Download License»), en el sidecar Java. La licencia no está en la lista permitida: no va en el instalador; la app lo descarga a pedido del usuario, que acepta la licencia de Teradata, y lo verifica por *hash*.]
- [RESUELTO 2026-12-12, revisada 2026-12-13 por la feature 014: NC-013.5 — Para Db2 for z/OS e IBM i el usuario aporta el *jar* de licencia Db2 Connect de su edición; la app lo carga en el cargador de clases del driver JCC y, sin él, explica por qué no conecta. Db2 LUW no la necesita.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-013.6 — Tests de contrato con las restricciones de cada servicio emuladas en cada PR, y una corrida real mensual en cuentas de nube que provee y paga **una persona** (no un agente), con instancias creadas y destruidas por script.]
- [RESUELTO 2026-12-12 (opción recomendada): NC-013.7 — Orden: **v1.1** nube → **v2.0** Db2/Informix y SAP ASE → **v2.1** Firebird, SAP HANA y Teradata → **v2.2** formatos de escritorio (Access, dBase/FoxPro, Excel), junto con MongoDB (NC-004.6) según demanda *(MongoDB es obligatorio en la Etapa 10 por decisión del usuario del 2026-12-13; ver `documentation/ROADMAP.md`)*.]
- [RESUELTO 2026-12-19 (opción recomendada, reauditoría, hallazgos 5 y 6): NC-013.8 — **Escritura transaccional de cada motor ampliado.** Cada motor nuevo declara `transactionalWrites` y `supportsLedger` (NC-004.11) según la tabla de NC-007.15: `per_batch` para Db2, Informix con base con log, SAP ASE, SAP HANA, Firebird, Teradata (BT/ET), MongoDB con *replica set* y las variantes en la nube como su motor base; `none` para Informix sin log, Access, dBase/FoxPro, MongoDB *standalone* y Excel. **Excel como destino** escribe un archivo temporal y lo renombra al final (el archivo entero es la unidad; si queda incierto, se rehace). **MongoDB con *replica set*** acota el lote con `MONGO_TXN_MAX_BYTES` y `MONGO_TXN_MAX_MS` (NC-007.15). Un motor no se declara soportado sin el caso de contract test de su capability (004 T021).]
