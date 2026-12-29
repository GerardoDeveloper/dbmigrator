# ADR-0015: Spike T003 — dos versiones de `ojdbc` en cargadores de clases aislados

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29). Probado el 2026-12-13, con y sin base real. **Pendiente de persona**: repetir en las demás plataformas. La aceptación no decide la revisión legal de `ojdbc` (ADR-0014): sigue abierta. · **Decisor**: Gerardo · **Relacionado**: ADR-0003, feature 014 (T003, FR-003, NC-014.3), `spikes/014-java/`.

## Contexto
FR-003 exige un cargador de clases aislado por driver para que dos perfiles Oracle que necesitan versiones distintas de `ojdbc` convivan en el mismo Run. Había que comprobar que dos versiones cargadas en el mismo proceso se registran sin pisarse, conectan, no se filtran clases entre cargadores y no chocan con `DriverManager`.

## Qué se probó
- `ojdbc8 19.28.0.0` y `ojdbc11 23.26.4.0.0` (Maven Central), cada uno en un `URLClassLoader` con padre el cargador de **plataforma** (ve `java.sql`, no el classpath de la aplicación). La aplicación usa el `java.sql.Driver` directamente (`IsolatedDriver.driver().connect(...)`), no `DriverManager`.
- `OjdbcIsolationTest` (7 pruebas, sin base): `results/t003-aislamiento.txt`. `OracleConnectionTest` (1 prueba, con base): `results/t003-oracle-free.txt`, contra `gvenzl/oracle-free:23-slim-faststart` (Oracle Free 23ai, servicio `FREEPDB1`), un solo contenedor, bajado y borrado al terminar.
- Todo corrió con JDK 25.0.5.1 en `eclipse-temurin:25-jdk` (`scripts/docker-run.sh scripts/t003-run.sh [--with-db]`).

## Resultados
| Pregunta | Resultado | Prueba |
|---|---|---|
| ¿Cada cargador define su propio `OracleDriver`, con su versión? | Sí: clases distintas, `getMajorVersion()` 19 y 23 | `eachLoaderHasItsOwnDriverClassAndVersion` |
| ¿Se filtran clases de ojdbc a la aplicación o a la plataforma, o entre cargadores? | No: `ClassNotFoundException` en ambos; `OracleConnection` de cada cargador es otra clase; una instancia no es `isInstance` de la otra | `noOjdbcClassLeaksToApplicationOrOtherLoader` |
| ¿`DriverManager` se pisa? | No: cada driver se registra solo, cada cargador ve únicamente el suyo y la aplicación no ve ninguno. Por eso mismo `DriverManager.getConnection` **no sirve** desde la aplicación: hay que usar el `Driver` | `driverManagerKeepsRegistrationsApartAndAppUsesDriverDirectly` |
| Sin servidor, ¿falla limpio? | Sí: `SQLException` de red en cada driver, sin `LinkageError` ni `ClassCastException` | `connectWithoutServerFailsCleanlyInEachDriver` |
| Con Oracle real, ¿conectan los dos a la vez? | Sí: dos hilos, cada uno con su driver, `SELECT 1 FROM DUAL` correcto; versiones informadas `19.28.0.0.0` y `23.26.4.0.0` | `bothVersionsConnectConcurrentlyThroughDriverDirect` |
| ¿Se puede descargar un cargador de ojdbc? | **No**, ni 19 ni 23 (ver abajo) | `ojdbcPinsItsLoaderEvenAfterCleanClose` |

### Hallazgo: los cargadores de ojdbc no se descargan
Con un driver bien portado (HSQLDB, control) alcanza con anular el registro en `DriverManager` y cerrar el cargador: el recolector lo libera (`wellBehavedDriverLoaderIsGarbageCollectedAfterClose`); sin anular, `DriverManager` lo retiene (`withoutDeregisterDriverManagerPinsTheLoader`). Con ojdbc 19 y 23 el cargador sigue vivo (anulación + MBean + cierre hechos) aunque se anule el registro, se desregistre el MBean y se cierre (`results/t003-diagnostico-anclaje.txt`). Descartado una por una: `DriverManager` vacío, sin hilos nuevos, sin loggers. Hay dos anclajes reales:
1. El MBean `com.oracle.jdbc:type=diagnosability,name=<cargador>` que ojdbc registra en el servidor JMX de la plataforma al cargarse. `IsolatedDriver.close()` lo desregistra (probado que desaparece).
2. Un ejecutor de un solo hilo que ojdbc crea en su inicialización estática (`TxnFailoverManagerImpl`, replay) con una fábrica de hilos que es una clase del propio cargador. En el volcado de heap ese ejecutor es alcanzable desde las raíces a través del envoltorio `AutoShutdownDelegatedExecutorService` de Java 25 y su limpiador, y la fábrica ancla al cargador. La causa exacta (si es ese ciclo) sale de leer el volcado; no se probó apagar el ejecutor por reflexión.

## Decisión propuesta
- **FR-003 se cumple con `URLClassLoader` por (driver, versión de jar)**, padre = cargador de plataforma, uso directo del `Driver` y nunca `DriverManager` desde la aplicación. Así conviven `ojdbc8` 19.x y `ojdbc11` 23.x (y, por extensión, un `ojdbc8` de 11.2.0.4 para NC-014.3, sin probar acá).
- **No se promete descargar cargadores de Oracle**: cada cargador vive lo que viva el proceso del sidecar. Se cachea uno por hash de jar; cambiar o reemplazar un jar (T007, FR-004) o necesitar otro `ojdbc` distinto **reinicia el sidecar Java** (o sale a un proceso nuevo), no recarga en caliente. Esto debe quedar en el diseño de T007 y en `src/backend/drivers/jvm/CLAUDE.md`.
- Antes de cerrar un cargador (caso de otros drivers sí descargables), anular sus drivers desde una clase cargada **por ese mismo cargador** (`DriverManager.deregisterDriver` solo permite anular a quien puede ver el driver); está en `DriverDeregistrar`.
- Costo de memoria de cada cargador Oracle: no se midió por separado (T002 mide los cuatro drivers juntos). Pendiente si el diseño termina con muchos `ojdbc` distintos por sesión.

## Pendiente
- Probar `ojdbc8` 11.2.0.4 contra una Oracle < 12.1: no se buscó ni se probó una imagen de Oracle 11g; queda para T012.
- Otros jars con inicialización estática agresiva (JCC, Teradata) no se probaron en su descarga; la herramienta es `IsolatedDriver` + `wellBehaved...` como plantilla.

## Consecuencias
- T007 (cargador aislado y jars del usuario) hereda estas reglas; la gestión de jars cambiados necesita reinicio del sidecar.
- Código de apoyo en `spikes/014-java/src/main/java/dbm/spike/` (`IsolatedDriver`, `isolated/DriverDeregistrar`, `isolated/VisibleDrivers`): plantilla, no producto.
