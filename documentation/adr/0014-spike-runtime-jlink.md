# ADR-0014: Spike T002 — runtime `jlink` del sidecar Java: tamaño, arranque y memoria

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29). Medido el 2026-12-13. **Pendiente de persona**: Linux ARM64, Windows x64 y Windows ARM64. La aceptación no decide la revisión legal para redistribuir los *jars* (`ojdbc8`, `jcc`, `terajdbc`): sigue abierta. · **Decisor**: Gerardo · **Relacionado**: ADR-0003, feature 014 (T002, NC-014.1, R-1), `spikes/014-java/`.

## Contexto
La feature 014 mete un runtime de Java dentro del instalador (NC-014.1) y se comprometió a medir su costo antes de seguir (R-1: arranque y memoria de la JVM). Hay que saber cuánto pesa un runtime `jlink` con los módulos que necesitan los drivers, cuánto tarda en arrancar con y sin la caché AOT de Java 25 (JEP 483, 514 y 515) y cuánta memoria ocupa en reposo. Si el tamaño fuera un problema, NC-014.1 prevé un instalador liviano sin JVM.

## Qué se midió
- Entorno: Linux x64, 4 núcleos, 15 GB, dentro de `eclipse-temurin:25-jdk` (Temurin 25.0.5.1). Reproducible con `spikes/014-java/scripts/docker-run.sh scripts/t002-linux.sh linux-x64 11`.
- Drivers (jars de Maven Central, versión fija): `com.ibm.db2:jcc:12.1.5.0`, `com.teradata.jdbc:terajdbc:20.00.00.65`, `ojdbc8:19.28.0.0`, `io.github.spannm:ucanaccess:5.4.0` (con `hsqldb 2.7.4` y `jackcess 5.2.0` que trae como dependencias).
- Programa: `LoadDrivers` carga las cuatro clases `Driver`, las instancia y verifica que cada una acepte su URL, sin conectar.
- Módulos: `jdeps --multi-release 25 --ignore-missing-deps --print-module-deps` sobre los jars da `java.base, java.desktop, java.management, java.rmi, java.scripting, java.sql.rowset, jdk.net, jdk.security.jgss, jdk.unsupported`. Se agregó `jdk.crypto.ec` a mano porque `jdeps` no ve los proveedores que se cargan por servicio (TLS con curvas elípticas). `java.sql`, `java.naming` y `java.xml` entran por dependencia transitiva.
- Tiempos: pared de proceso (de `exec` a salida) de 11 corridas, mediana; RSS (`/proc/self/status`, `VmRSS`) de 5 corridas, mediana, 3 s después de cargar. La caché AOT se creó en un paso con `-XX:AOTCacheOutput`.

## Resultados (Linux x64, `results/t002-linux-x64.txt`)
| Concepto | Valor |
|---|---|
| Runtime `jlink` (`--strip-debug --compress zip-6`) | 65 874 165 B (62,8 MiB); gzip: 40 074 522 B |
| Mismo runtime con el CDS por defecto del JDK generado (`--generate-cds-archive`) | 95 058 165 B (90,7 MiB) |
| JDK completo, para comparar | 263 610 074 B (251 MiB) |
| Jars de los cuatro drivers y sus dependencias | 16 015 818 B (15,3 MiB); gzip: 14 826 528 B |
| Caché AOT de la app (`app.aot`) | 23 154 688 B (22,1 MiB); gzip: 6 064 481 B |

| Variante | Arranque, mediana (ms) | RSS tras cargar / en reposo, mediana (KiB) |
|---|---|---|
| A. JVM vacía, runtime sin CDS | 115 | 44 428 / 45 088 |
| A2. JVM vacía, runtime con CDS por defecto | 50 | 44 160 / 44 540 |
| B. 4 drivers, sin AOT, runtime sin CDS | 243 | 69 768 / 69 992 |
| B2. 4 drivers, sin AOT, runtime con CDS por defecto | 160 | 68 720 / 68 900 |
| C. 4 drivers, con caché AOT | 98 | 57 716 / 60 552 |
| D. 4 drivers, AOT + `-XX:+UseSerialGC -Xmx256m` | 93 | 55 992 / 58 272 |

Una segunda corrida completa de la misma sesión dio B 256, C 92 y D 80 ms: el ruido entre corridas es de unos ±15 ms, así que las conclusiones valen por orden de magnitud, no por el milisegundo.

## Lectura
1. **Tamaño**: el runtime recortado pesa 63 MiB (40 MB comprimido), un cuarto del JDK completo. Sumando jars (15 MiB) y caché AOT (22 MiB, 6 MB comprimida) el aporte total al instalador ronda 61 MB comprimido en Linux x64. Es aceptable para NC-014.1: **no hace falta el instalador liviano sin JVM** por tamaño.
2. **Arranque**: cargar los cuatro drivers cuesta unos 130 ms sobre la JVM vacía (243 contra 115). La caché AOT lo baja a unos 95 ms en total (un 60 % menos que B; un 39 % menos que B2, que ya usa el CDS del JDK). Para un sidecar que arranca una vez por sesión, ambos números son chicos frente a abrir una conexión de red.
3. **Memoria**: en reposo con los cuatro drivers cargados, 58–70 MiB de RSS; la caché AOT y el recolector serial con tope de heap bajan unos 10 MiB. Esos números son con los drivers recién cargados y sin conexiones ni filas: el tope de heap real lo fija T016 contra el Load Governor.
4. **Módulos** (`jdeps` por jar, `spikes/014-java`): `java.desktop` lo piden HSQLDB y JCC (no UCanAccess ni Jackcess directamente), `java.rmi`, `java.management`, `jdk.net` y `jdk.unsupported` salen de JCC, `java.sql.rowset` y `jdk.security.jgss` de `ojdbc8`, `java.scripting` de Jackcess, y Kerberos (`java.security.jgss`) de JCC y Teradata. `java.desktop` es el módulo más pesado del conjunto; no se probó sacarlo (HSQLDB lo usa para su AWT de consola, probablemente sin necesidad en el sidecar) y es la primera palanca si hiciera falta bajar el tamaño.

## Decisión propuesta
- Adoptar el runtime `jlink` con los módulos de arriba y **sin instalador liviano** por ahora (NC-014.1 se mantiene).
- Generar el CDS del runtime en el build (`--generate-cds-archive`, +29 MiB sin comprimir) **o** la caché AOT de la app; la AOT es la que más ayuda (98 ms contra 160 ms) y cubre las clases del JDK. Se propone la AOT.
- La caché AOT depende del JDK exacto y del classpath (jars con su tamaño y fecha): se genera **en la primera ejecución en la máquina del usuario** y se regenera si cambia el runtime o la lista de jars, con arranque normal mientras tanto. Cuando el usuario carga un jar propio (jConnect), la caché se invalida. Pendiente de probar: que la caché creada en el build siga siendo válida tras mover la carpeta de instalación (si lo es, se podría entregar ya hecha).
- Mantener `-XX:+UseSerialGC` y un `-Xmx` derivado del Load Governor como punto de partida (T016); aporta ~2 MiB y arranque similar.

## Pendiente (no medido)
- **Linux ARM64, Windows x64, Windows ARM64**: script listo (`scripts/t002-linux.sh linux-arm64`, `scripts/t002-windows.ps1`), con instrucciones en `spikes/014-java/README.md`. `t002-windows.ps1` no se ejecutó (no hay Windows acá). Hay que devolver `results/t002-<plataforma>.txt`, y en Windows ARM64 el mensaje exacto si la caché AOT no se puede crear.
- Tamaño real del instalador firmado (aquí solo se estimó con gzip) y efecto del antivirus de Windows en el arranque.
- Términos de redistribución: en Maven Central, `jcc` declara IPLA de IBM (la POM aclara su uso para Db2 LUW), `terajdbc` la Teradata Generic Download License y `ojdbc8` la Oracle FUTC. No se leyeron los textos completos ni se decidió si se pueden empaquetar; los jars **no** se versionan en el repo (están en `.gitignore`) y esa revisión legal sigue abierta en la feature 014 (research, «Pendiente de verificar»).
- Informix JDBC, jConnect y Apache POI no entraron en el conjunto de módulos: Informix y POI no se midieron y jConnect lo aporta el usuario.

## Consecuencias
- El bundle de Tauri suma unos 61 MB comprimidos en Linux x64 por la parte Java; se registra en el manifiesto de integridad (012 FR-014).
- Se necesita un paso «primer arranque» que cree la caché AOT sin bloquear la app.
