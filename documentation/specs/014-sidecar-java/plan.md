# Plan de implementación: Sidecar Java

**Feature**: `014-sidecar-java` · **Spec**: `spec.md` · **ADR**: `adr-0003-sidecar-java.md`

## Contexto técnico
- **Lenguaje/runtime**: Java 25 LTS; runtime recortado con `jlink` por plataforma (Windows x64/ARM64, Linux x64/ARM64); caché AOT.
- **Build**: Gradle con toolchain fijado; un solo artefacto `dbm-driver-jvm` (más el runtime).
- **Protocolo**: Protobuf de `src/backend/drivers/proto` (011), con código generado para Java.
- **Drivers**: JCC (Db2), Informix JDBC, Teradata JDBC, `ojdbc8` (Oracle < 12.1), UCanAccess/Jackcess (Access), Apache POI (Excel); jConnect y licencia Db2 Connect aportados por el usuario.
- **Estructura**: `src/backend/drivers/jvm/` (código, `CLAUDE.md`, `build.gradle.kts`, y `lib/<módulo>/` para los módulos genéricos y agnósticos: un subproyecto Gradle por módulo con `module-info.java` que exporta solo su API; ADR-0023), `src/backend/drivers/proto/` compartido.

## Modelo de procesos

```
engine (Node) ─┬─ drivers TS en proceso
               ├─ dbm-driver-go   (Go, estático): SQL Server, HANA, Firebird…
               └─ dbm-driver-jvm  (Java 25, runtime jlink): Db2, Informix, SAP ASE,
                                   Teradata, Oracle < 12.1, Access, Excel
                   └─ un cargador de clases aislado por driver
```

## Módulos y cargadores (reauditoría 2026-12-19, hallazgo 49)
El sidecar Java corre en el **module path** (imagen `jlink` modular, no en el classpath). Los módulos de `lib/<módulo>/` van como **módulos con nombre** (con `module-info.java`), de modo que `module-info.java` se aplica en ejecución y no solo al compilar: un módulo no puede leer paquetes que no exporta el otro. **Solo los JAR de los drivers JDBC** van en cargadores propios, uno por jar, como **módulos sin nombre** (L-006: un cargador por jar con vida de proceso). Así se combinan el aislamiento de versiones de `ojdbc` y el control de módulos de la app.

## Verificación de la constitución
Se verifica contra la versión 1.12.2, Arts. I a XX (ajustado 2026-12-29, segundo Analyze).

| Artículo | Estado | Nota |
|---|---|---|
| IX. Documentación por función | ✅ | Javadoc + `check:docs` |
| II. Módulos genéricos y agnósticos (1.10.0, ADR-0023) | ✅ | Lo que el sidecar puede escribir sin conocer el dominio va en `lib/<módulo>/` (subproyecto Gradle con `module-info.java`), sin depender de los paquetes de la app; lo controla ArchUnit (015 T033) |
| XII. Lenguajes por fortaleza | ✅ (enmienda 1.5.0, vigente) | Sidecars: Go y Java; se retira el binario nativo (NC-014.5) |
| XIII. Eficiencia algorítmica (015 FR-045) | ✅ | Dependen de N la lectura, la escritura, `CopyChunk` y el *digest* (O(n) tiempo, memoria O(1) con `setFetchSize`, lotes y el tope de heap de FR-006) y la introspección (O(n) u O(n log n) en tablas y columnas) |
| XX. Equipo de agentes (015 FR-044) | ✅ | Implementa `expert-drivers-java`; `expert-platform-ops`, el runtime `jlink` y los gates de CI |
| Licencias (001 FR-027) | ✅ | Excepción GPLv2 + Classpath Exception solo para el runtime (NC-014.2) |
| XVIII. Patrones de diseño | ✅ | Un cargador de clases aislado por driver (Registry de drivers por hash de jar, inyectado, sin `getInstance()` ni estático mutable); Adapter entre JDBC y el protocolo del sidecar; Strategy por driver para conversión de tipos y carga, con la suite de conformidad de la 011 |
| XIX. SDD/ODD | ✅ | Se construye por SDD; el protocolo Protobuf y el contrato de carga de drivers son contratos. Un defecto del runtime `jlink` o de un jar va por ODD con una prueba que lo reproduce |

## Riesgos
- **R-1**: Arranque y memoria de la JVM: caché AOT y tope de heap atado al governor; medir en el spike.
- **R-2**: Tamaño del instalador (runtime + drivers): medir; instalador liviano si hace falta (NC-014.1).
- **R-3**: Tres implementaciones de la codificación canónica (TS, Go, Java): vectores dorados obligatorios.
- **R-4**: *Jars* del usuario = código ajeno que se ejecuta: confirmación explícita, *hash* y registro (FR-004).
