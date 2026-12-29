# Asignación de lenguajes por fortaleza

> **Estado**: decisión de diseño (2026-12-12), derivada de ADR-0002 (feature 012) y de la feature 011. Rige junto con el Art. XII de la constitución (v1.12.2). No sustituye a los ADR por motor: los complementa.

## Principios

1. **Cada lenguaje hace lo que mejor hace**, y solo eso. Java: drivers JDBC puros de los fabricantes legacy (Db2, Informix, SAP ASE, Teradata, Oracle viejo) y formatos Access y Excel. Rust: integración con el sistema operativo, seguridad de memoria, procesos y binarios autocontenidos. Go: E/S de red concurrente, drivers de bases legacy, binario estático y compilación cruzada simple. Node/TypeScript: lógica de dominio que cambia seguido, orquestación, contratos con Zod como fuente única. Angular: interfaz.
2. **Las decisiones viven en TypeScript.** Estrategia, mapeo de tipos, DDL, reintentos y clasificación se deciden en un solo lenguaje, bajo la suite de contrato. Go y Java **ejecutan** lo que TypeScript decide; no deciden (Rust, en el shell, tampoco).
3. **Los datos se quedan donde se leen.** Cruzar un límite de proceso cuesta serializar cada fila. Las filas nunca llegan al shell ni al WebView; si los dos extremos los atiende la misma instancia de sidecar (Go o Java) y se cumple NC-007.24, tampoco pasan por Node (bombeo directo) (ajustado 2026-12-28, Analyze, AN-14).
4. **Un lenguaje más solo con ganancia medida.** Mover algo de TypeScript a Go o Java exige un número del spike (filas/s, CPU, memoria) o un gate que TypeScript no pasa, registrado en un ADR.

## Matriz

| Responsabilidad | Lenguaje / proceso | Por qué ahí | Lo que NO hace |
|---|---|---|---|
| Pantallas, formularios, estado de UI (Signals), accesibilidad, i18n | **Angular** (WebView) | Componentes, formularios reactivos y Material | Sin lógica de negocio; valida formularios con los esquemas Zod de `src/backend/shared/` solo para dar mensajes (la validación que manda es la de `core`); solo recibe *snapshots*, nunca filas |
| Composition root, controladores IPC, plan y opciones, App DB, TraceStore (único escritor), vault (scrypt + AES-GCM), modelo del reporte, ajustes, supervisor de `engine` | **Node/TS** (`core`) | Es la lógica que más cambia; `better-sqlite3` síncrono y rápido; OpenSSL de Node | No toca filas de datos |
| Orquestación del Run, chunks *keyset*, Load Governor, checkpoints, clasificación de errores, supervisor de drivers | **Node/TS** (`engine`) | Concurrencia de E/S asíncrona; mismo lenguaje que el dominio | No implementa protocolos de bases legacy |
| Drivers de motores con driver Node maduro (PostgreSQL, MySQL/MariaDB, SQLite, Oracle 12.1+ en modo Thin) | **Node/TS** (`engine`, `worker_threads` para conversión y *digest*) | Pasan los gates G1–G5; un solo proceso | Se migran a Go solo con ADR (fallo de gate o ganancia de bombeo medida) |
| DDL, mapeo de tipos, *capabilities*, **plan de conversión declarativo**, especificación de la codificación canónica | **TS** (`src/backend/plugins/`, `src/backend/domain/`) | Lógica por motor, probada con la suite de contrato | — |
| SQL Server en todas sus versiones (2008 a 2025, NC-011.1), SAP HANA (`go-hdb`) y Firebird (feature 013, FR-002 y Etapa 9 del ROADMAP), incluida la autenticación integrada de Windows | **Go** (`dbm-driver-go`) | Drivers del fabricante o de referencia, TLS configurable, binario estático; `go-mssqldb` trae SSPI en Windows y Kerberos/NTLM en Linux | No decide estrategia ni reintenta |
| MongoDB | **Go** (`dbm-driver-go`) | Go, a confirmar con el ADR de driver de 013 T019; los mínimos medidos están en ADR-0012 y la versión exacta la fija ese ADR (L-005). Etapa 10 (ajustado 2026-12-29, tercer Analyze, TA-36) | No decide estrategia ni reintenta |
| dBase/FoxPro | **Por decidir** con `decision-framework.md` y su ADR en `documentation/adr/drivers/`; Etapa 10 | Sin driver de referencia evaluado todavía | — |
| **Bombeo directo** de un chunk (lectura → conversión declarativa → escritura) cuando origen y destino los atiende la misma instancia de sidecar | **Go** o **Java**, el del sidecar | Las filas no cruzan a Node; contrapresión en el mismo proceso | `engine` lo elige por tabla en el preflight con las condiciones de NC-007.24; si falta una, ruta normal |
| *Digest* L1 del chunk dentro del bombeo | **Go** y **Java** (misma codificación canónica que TS) | Se calcula donde están los datos | Tres implementaciones (TS de referencia, Go y Java), atadas por vectores dorados comunes (`tests/golden/`) |
| Sondeo de conexión paso a paso (DNS, TCP, TLS, autenticación) para motores en Go o Java | **Go** o **Java**, el del motor | Prueba la **misma** pila TLS que usará la migración; la CA del almacén del SO entra a la JVM en el sidecar Java (014 T023) | — |
| Túnel SSH de las conexiones que abre el sidecar | **Go** (`x/crypto/ssh`) o **Java** | Evita un puerto local abierto y un salto extra por Node | La política de *host keys* y `known_hosts` se decide y guarda en `core` (TS) y viaja en `Connect` |
| Ventana, WebView, comandos y eventos generados, instancia única, diálogos de archivos | **Rust** (shell) | Lo exige Tauri | Sin lógica de negocio |
| Supervisión de `core`, *job objects*, `PR_SET_PDEATHSIG`, verificación del manifiesto de *hashes* | **Rust** (shell) | API del SO, sin *runtime* | — |
| Almacén de claves del SO, updater firmado | **Rust** (shell) | Crates nativas (Credential Manager, Secret Service), `zeroize` | No descifra perfiles: entrega la clave a `core` |
| Maquetación PDF | **Rust** (proceso hijo del binario del shell) | Control tipográfico, sin WebView | Recibe el modelo ya redactado; no consulta datos |
| Drivers cuyo driver de referencia del fabricante es JDBC tipo 4 (Db2, Informix, SAP ASE, Teradata, Oracle < 12.1), Access (lectura y escritura) y Excel | **Java** (`dbm-driver-jvm`, feature 014) | Drivers oficiales en Java puro, sin cliente nativo | No decide; mismo protocolo y vectores dorados que Go |

## Qué NO se mueve y por qué

| Candidato | Decisión | Motivo |
|---|---|---|
| Criptografía del vault a Rust | No | El secreto descifrado tiene que llegar igual a Node, Go o Java para conectar; `zeroize` no se puede garantizar de punta a punta |
| TraceStore a Rust | No | `better-sqlite3` ya es rápido y síncrono; moverlo agrega un protocolo por cada evento de traza |
| Dominio y mapeo a Go, Java o Rust | No | Es la lógica que más cambia; dos lenguajes duplicarían la suite de contrato |
| Escritor PostgreSQL a Go | **Solo con ADR** | Si el bombeo SQL Server 2008 → PostgreSQL medido en T024 da ≥ 1,5× filas/s o ≤ 0,5× CPU frente a la ruta normal, PostgreSQL pasa entero a Go (lector y escritor, FR-010). Si no, queda en TS |
| Biblioteca única de *digest* en Rust compilada a WASM para Node y Go | No por ahora | Evitaría dos implementaciones, pero suma WASM en dos *runtimes*; los vectores dorados alcanzan. Se reconsidera si aparece una divergencia |

## Rutas de datos resultantes

- **Ruta TS**: driver TS lee → `engine` convierte y calcula *digest* (`worker_threads`) → driver TS escribe.
- **Ruta mixta**: sidecar Go lee → filas a `engine` por el protocolo (créditos) → `engine` convierte → escribe un driver TS (o el inverso). Las filas cruzan **una** vez.
- **Bombeo directo**: `engine` envía `CopyChunk` con el plan de conversión; el sidecar (Go o Java, cuando una misma instancia atiende ambos extremos y se cumple NC-007.24) lee, convierte, escribe y calcula el *digest*; devuelve conteos y *digests*. `engine` registra el checkpoint y la traza. Las filas **no** cruzan.
