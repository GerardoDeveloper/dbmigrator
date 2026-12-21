# Marco de decisión: ¿TypeScript, Go o Java para el driver de un motor?

> *Actualizado 2026-12-13 (feature 014, ADR-0003)*: los lenguajes de sidecar son Go y Java. Donde este documento dice «Rust» como sidecar de drivers, ya no aplica: Rust queda en el shell.

El agente aplica este marco **una vez por motor** y registra el resultado en `documentation/adr/drivers/<motor>.md` (plantilla al final). No se decide «por gusto»: sin ADR completo no se escribe código de driver.

## Opciones

| Opción | Qué es |
|---|---|
| **TS** | Driver Node dentro del sidecar `engine` (feature 012) |
| **Go** | Driver en el binario *sidecar* `dbm-driver-go`, hablando el protocolo de `contracts/driver-protocol.md` |
| **Java** | Ídem en `dbm-driver-jvm` (Java 25, runtime `jlink`, feature 014) |

**Regla de partida**: un motor que ya funciona con TS y no falla ningún *gate* **no se migra** (Art. X: alcance exacto). El marco se aplica a motores nuevos y a los que fallan un gate.

## Paso 1 — Gates (eliminatorios; cada uno con evidencia, no con opinión)

| Gate | Pregunta | Evidencia aceptable |
|---|---|---|
| G1 Versiones | ¿El driver cubre la versión **más antigua** del motor que la spec promete (p. ej. SQL Server 2008)? | Soporte declarado por el mantenedor **y** una prueba de integración real contra esa versión |
| G2 TLS legacy | ¿Conecta con TLS 1.0/1.1 y suites heredadas, solo cuando el perfil lo permite (feature 005), igual en Windows y Linux (x64 y ARM64), sin modificar el SO del cliente? | Test de integración con servidor heredado en cada plataforma |
| G3 Dependencias nativas | ¿Exige una biblioteca del fabricante o cgo? Si sí: ¿se puede redistribuir con la licencia del fabricante y compilar en los 4 objetivos? | Texto de la licencia + build en CI |
| G4 Fidelidad | ¿Preserva `bigint`, decimales, fechas sin zona, `bytea`/BLOB y texto con su codificación, sin pasar por flotante (Art. III)? | Vectores dorados de la suite de conformidad |
| G5 Flujo | ¿Hace *streaming* con contrapresión y cancelación, con memoria O(1) (Art. IV)? | Test con tabla ≥ 10× la memoria asignada al sidecar |

Si **todas** las opciones fallan un gate: no se implementa; se registra la limitación (la spec ya exige «limitación, nunca garantía») y se escala al usuario.

## Paso 2 — Puntaje ponderado (solo entre opciones que pasan todos los gates)

| Criterio | Peso | 0 | 5 |
|---|---|---|---|
| Madurez y respaldo del driver | 25 | un solo mantenedor, < 1 año | del fabricante, años de uso, CI público |
| Cobertura de versiones **con CI del driver** | 25 | «debería funcionar» | CI contra la versión legacy |
| Menor superficie nativa y de empaquetado | 15 | cgo + cliente del fabricante | binario estático sin dependencias |
| Rendimiento medido en el spike (filas/s y memoria) | 10 | peor del grupo | mejor del grupo |
| Mantenibilidad: tamaño del código propio y claridad | 15 | adaptador grande, lógica por motor | adaptador delgado |
| Costo de un tercer lenguaje (ver regla de complejidad) | 10 | añade toolchain nuevo | sin toolchain nuevo |

Puntaje = Σ (peso × nota / 5). Se registra la tabla completa en el ADR.

## Paso 3 — Desempate y reglas de complejidad

1. **Go es la opción por defecto** entre sidecars cuando existe un driver Go **puro, oficial o mantenido** (SQL Server, SAP HANA, Firebird, MongoDB). **Java** es la opción cuando el driver de referencia del fabricante es JDBC tipo 4 y el de Go requiere cgo, cliente nativo, está archivado o no existe (Db2, Informix, SAP ASE, Teradata, Oracle < 12.1), y para Access y Excel.
2. **TS** se conserva si pasa los gates y su puntaje queda a **≤ 10 puntos** del mejor sidecar (el costo de un proceso y un protocolo extra es real).
3. **Dos lenguajes de sidecar, Go y Java**, un binario por lenguaje (no uno por motor), cada uno con su guía para agentes y sus gates de CI (NC-011.6). No se agrega un tercero.
4. Cgo o un cliente nativo del fabricante (Oracle OCI) no se usan si existe un driver Java puro del fabricante; en otro caso, solo con ADR de excepción, G3 aprobado y un runner de CI nativo por plataforma.

## Paso 4 — Regla de bombeo (motores de destino)

Un motor que pasa todos los gates en TS puede pasarse entero a Go (lector y escritor, FR-010) **solo** si el spike de bombeo con su origen habitual (T024) mide ≥ 1,5× filas/s o ≤ 0,5× CPU frente a la ruta mixta. La medición va en su ADR. La asignación general está en `asignacion-de-lenguajes.md`.

## Pre-asignación (NC-011.1, decidida el 2026-12-12)

SQL Server (todas las versiones) va a Go. El resto de la tabla sigue siendo hipótesis a validar con los gates:

| Motor | Hipótesis | Motivo |
|---|---|---|
| SQL Server (todas las versiones) | **Go (`go-mssqldb`), decidido** | Fabricante, sin cgo, `tlsmin`; TLS propio |
| Oracle | Cerrado (NC-014.3): 12.1+ en TS con `oracledb` modo Thin; anteriores a 12.1 en el sidecar Java con `ojdbc8` | Go descartado para Oracle |
| MongoDB legacy (≤ 4.0) | Go, versión del driver fijada | ADR-0012: `mongo-driver/v2` v2.3.1 cubre 4.0 (wire 7); ≥ 2.4.0 exige 4.2 (L-005) |
| MySQL/MariaDB legacy 5.x | Go, tras spike TLS | Ídem SQL Server |
| PostgreSQL, SQLite, MySQL moderno | **TS (sin cambios)** salvo gate fallido o regla de bombeo (Paso 4) | Alcance exacto |
| Java | Db2, Informix, SAP ASE, Teradata, Oracle < 12.1, Access, Excel (feature 014) | Drivers JDBC puros del fabricante |

## Plantilla `documentation/adr/drivers/<motor>.md`

```markdown
# ADR-D-<motor>: lenguaje del driver
Fecha · Estado (propuesto/aceptado/reemplazado) · Autor (agente/humano)
## Versiones objetivo del motor
## Candidatos evaluados (TS / Go / Java, con versión exacta del driver y fecha de consulta)
## Gates G1–G5 (resultado + enlace a la evidencia: test, log, build)
## Puntaje (tabla completa)
## Decisión y desempate aplicado
## Riesgos y cómo se detectan (tests, alertas)
## Condición de revisión (qué hecho obliga a reabrir este ADR)
```
