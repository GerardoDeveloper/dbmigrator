# Especificación de Feature: Sidecar Java para drivers JDBC

**Rama de feature**: `014-sidecar-java`
**Creada**: 2026-12-12
**Estado**: Aprobada (aclaraciones resueltas el 2026-12-13) — **añadida tras la conversión**; modifica la asignación de lenguajes (Art. XII), la feature 011 y las decisiones de drivers de la 013 (ver `adr-0003-sidecar-java.md`)
**Entrada**: el usuario pidió agregar Java como lenguaje para tener soporte completo de motores.

> Evidencia: `research.md`. Decisión: `adr-0003-sidecar-java.md`.

## Escenarios de usuario y pruebas *(obligatorio)*

### Historia 1 — Motores legacy sin cliente nativo (P1)
Como operador quiero migrar Db2, Informix, SAP ASE y Teradata sin instalar el cliente nativo de cada fabricante.

**Escenarios**:
1. **Dado** un equipo sin ningún cliente de IBM, **cuando** conecto a Db2 LUW, **entonces** funciona con el driver JDBC incluido.
2. **Dado** Db2 for z/OS sin el *jar* de licencia Db2 Connect, **cuando** conecto, **entonces** la app explica que falta la licencia y cómo cargarla.
3. **Dado** SAP ASE, **cuando** creo el perfil, **entonces** la app pide el *jar* de jConnect del SDK de SAP, muestra su *hash* y versión, y lo usa tras mi confirmación.

### Historia 2 — Access en cualquier plataforma (P2)
Como operador quiero usar Access como origen **y como destino** en Linux y en Windows.

### Historia 3 — Oracle viejo (P2)
Como operador quiero migrar Oracle anterior a 12.1 (por ejemplo 11.2) con el driver del fabricante.

### Casos límite
- La JVM no arranca (memoria insuficiente, runtime dañado): el resto de los motores sigue funcionando y el error es claro.
- Un *jar* aportado por el usuario cambia en disco: se detecta por *hash* y se pide confirmación de nuevo.
- Dos perfiles Oracle que necesitan versiones distintas de `ojdbc` en el mismo Run.

## Requisitos *(obligatorio)*

### Requisitos funcionales
- **FR-001**: Existe un sidecar `dbm-driver-jvm` (Java 25 LTS) que implementa el protocolo de la feature 011 (Protobuf) completo: conexión, lectura, escritura, `CopyChunk` (bombeo directo cuando la misma instancia del sidecar Java atiende los dos extremos y se cumple NC-007.24; ajustado 2026-12-28, Analyze, AN-14), `Probe`, túnel SSH y *digest* L1 con la codificación canónica.
- **FR-002**: El sidecar Java **ejecuta**; no decide (como el de Go): las decisiones siguen en TypeScript.
- **FR-003**: Cada driver JDBC se carga en un **cargador de clases aislado**, para que versiones distintas de un mismo driver (p. ej. dos `ojdbc`) convivan.
- **FR-004**: Los *jars* que aporta el usuario (jConnect, licencia Db2 Connect) se guardan en el directorio de datos de la app, se muestran con su *hash* SHA-256 y versión, se usan solo tras confirmación y se vuelven a confirmar si cambian. Quedan registrados en la traza. Un *jar* nuevo o cambiado se aplica reiniciando el sidecar Java, nunca en caliente ni con un Run activo que lo use (se bloquea hasta que termine; ADR-0015, L-006).
- **FR-005**: El runtime se genera con `jlink` (solo los módulos necesarios) por plataforma y arquitectura y entra al manifiesto de integridad de la 012 (FR-014). Se usa caché AOT para el arranque.
- **FR-006**: La JVM tiene un tope de heap derivado del presupuesto de memoria del Load Governor; si se acerca al tope, el governor reduce el lote.
- **FR-007**: El sidecar Java lo lanza y supervisa `engine`, con las mismas reglas que el de Go: termina al cerrarse su `stdin`, `stdout` solo para el protocolo, entorno mínimo, sin puertos (012 FR-005, FR-008).
- **FR-008**: La codificación canónica tiene una tercera implementación (Java) atada a los mismos vectores dorados de `tests/golden/` (001 FR-028); la suite de conformidad de la 011 corre igual contra Go y contra Java.
- **FR-009**: Documentación por función con Javadoc, verificada por `check:docs` (constitución, Art. IX).
- **FR-010**: Mantenimiento por agentes (NC-011.6): `src/backend/drivers/jvm/CLAUDE.md`, toolchain fijado (Java 25, versión de Gradle), y gates de CI obligatorios (compilación con advertencias como error, análisis estático, verificación de vulnerabilidades de dependencias, Javadoc).

### Entidades clave
- **UserProvidedArtifact**: ruta, nombre, versión, SHA-256, confirmado por, fecha.

## Criterios de éxito *(obligatorio)*
- **SC-001**: Db2 LUW, Informix y Teradata conectan en un equipo sin clientes nativos instalados (Db2 LUW e Informix se demuestran en la Etapa 8; Teradata en la Etapa 9, con su prueba en el entorno propio documentado).
- **SC-002**: La suite de conformidad pasa idéntica contra Go y Java (mismos vectores dorados).
- **SC-003**: Si la JVM falla, ningún motor que no la use se ve afectado.

## Aclaraciones
- [RESUELTO 2026-12-13 (opción recomendada): NC-014.1 — La JVM (runtime `jlink`) va **dentro del instalador**, para que funcione sin internet. Si el tamaño resulta un problema (spike T002), se agrega después un instalador liviano sin JVM.]
- [RESUELTO 2026-12-13 (opción recomendada): NC-014.2 — Se agrega a la lista de NC-001.13 una excepción **solo** para `GPL-2.0-with-classpath-exception` del runtime Java (OpenJDK). El resto de la regla no cambia: GPL y AGPL siguen prohibidas para cualquier otra dependencia.]
- [RESUELTO 2026-12-13 (opción recomendada): NC-014.3 — Oracle anterior a 12.1 va en **Java con el driver del fabricante** (`ojdbc8`, desde 11.2.0.4) en un cargador de clases aislado. Oracle 12.1+ sigue en TypeScript (modo Thin). `go-ora` deja de ser candidato.]
- [RESUELTO 2026-12-13 (opción recomendada): NC-014.4 — Excel con **Apache POI** en el sidecar Java (escritura en *streaming* SXSSF, lectura por eventos). dBase/FoxPro se decide con los gates de la 011.]
- [RESUELTO 2026-12-13 (opción recomendada): NC-014.5 — Se **retira** el binario Go nativo (`dbm-driver-go-native`) y la regla de la constitución 1.4.0. Los lenguajes de sidecar quedan fijados en **Go y Java**, un binario por lenguaje; Rust queda solo en el shell y el PDF. Constitución **1.5.0**.]
