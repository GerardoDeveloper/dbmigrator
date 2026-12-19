# Constitución de DBMigrator

> Derivada de *DBMigrator — Especificación de Ejecución para Claude Code v5.1.0* (§0, §4.1–4.4, §9.3, §10, §16.0, §19, §22, §25, §27.1, §28).
> El texto normativo completo de cada regla se conserva sin cambios en `.specify/memory/anexos/` (A–E). Esta constitución resume lo **no negociable** y, con sus enmiendas, **prevalece sobre los anexos**. Orden de precedencia, de mayor a menor (ADR-0019): (1) `.specify/memory/supersede.md`, en lo que marca como reemplazado o ajustado; (2) esta constitución con todas sus enmiendas (Arts. I–XIX): una enmienda siempre prevalece sobre un texto más viejo de un anexo; (3) los anexos A–E; (4) el `spec.md` de la feature; (5) el `plan.md`; (6) el `tasks.md`. `documentation/ESTADO-VIGENTE.md` es un resumen **no normativo**: si difiere de este orden, el resumen está mal y se corrige.

## Principios fundamentales

### I. Jerarquía de valores (NO NEGOCIABLE)
Ante un conflicto entre requisitos, el orden de prioridad es: **integridad de los datos > seguridad > no afectar la producción > trazabilidad > rendimiento > comodidad de la UI**.
- Si dos requisitos parecen contradecirse, prevalece el más específico; si ninguno lo es, el de número de sección mayor del documento fuente (las secciones 22–29 refinan a las anteriores). La contradicción se registra en `documentation/DECISIONS.md`. Esta regla es del documento fuente y **no** sirve para cerrar en silencio los puntos `[NEEDS CLARIFICATION]` ya detectados: esos requieren `/speckit-clarify` y una decisión registrada.
- Si una instrucción es ambigua, se elige la opción **más segura y más simple** y se registra un ADR corto.
- Si un requisito no puede demostrarse con una prueba, se registra como **limitación**, nunca como garantía.

*Fuente: §0 reglas 9, 12, 4, 22.*

### II. Arquitectura limpia, hexagonal y por plugins
- Regla de dependencia (matriz de §4.2): el código solo depende hacia adentro. `domain` no importa nada; `application` solo `domain` y `shared`; `infrastructure` y `plugins` importan `application`/`domain`/`shared` y **no** se importan entre sí; `engine-host` puede importar `plugins` e infraestructura aprobada; `main` compone todo salvo `renderer`; `renderer` solo importa `shared`. Se verifica en CI con dependency-cruiser; una violación rompe el build.
- `domain` es puro (sin Node, drivers, Tauri ni Zod). Los puertos viven en `application/ports`; los adaptadores se inyectan **por constructor** en los *composition roots*. Sin contenedores con decoradores ni singletons globales mutables.
- **Todo lo que pueda ser genérico es genérico.** Lo específico de un motor vive **solo** en `src/backend/plugins/<motor>`. Prohibido `if (engine === …)`, `switch (engine)` o importar un driver fuera de `src/backend/plugins`. Las diferencias se expresan con *capabilities* y puertos opcionales.
- Agregar un motor no modifica `domain`, `application`, `engine-host` ni `renderer` (Open/Closed). Todo plugin pasa la misma suite de *contract tests* (Liskov).
- Si algo «necesita» romper la regla de dependencia, falta un puerto: se crea.

*Fuente: §4.1–4.4, §7.0, §19.2–19.3, §0 regla 10.*

### III. Integridad numérica, temporal y de texto
- `int64`/`uint64` → `bigint`; decimales → *string* normalizado; nunca `Number()`, `parseFloat` ni `toFixed` sobre ellos. `JSON.stringify` con `bigint` se hace con serializador propio.
- Fechas y horas con las representaciones canónicas de §6.5 (nunca `Date` para datos migrados); sesiones de BD en UTC; `NULL` ≠ cadena vacía; sin normalización Unicode.
- Toda conversión con pérdida se declara `LOSSY` y requiere aceptación explícita; un tipo `UNSUPPORTED` bloquea la ejecución.

*Fuente: §6.5, §8.3, §19.8–19.9, §28.3 #9–10.*

### IV. Memoria acotada: O(1) respecto del volumen
Ningún código carga una tabla o un resultado completo en memoria. Prohibidos `SELECT *` sin chunk, `.all()`, `fetchAll`, `toArray()`, `rows.push()` acumulativo, `Buffer.concat` de tablas y `JSON.stringify` de resultados completos. La memoria está acotada por `workers × (buffer de lectura + escritura)` y por un presupuesto global; hay *backpressure* de punta a punta.

*Fuente: §9.3, §0 regla 11, §19.10.*

### V. Seguridad por defecto
- WebView endurecido (Tauri; feature 012): lista cerrada de comandos y capacidades mínimas, sin acceso a Node ni al sistema de archivos desde el WebView, CSP estricta, navegación y ventanas nuevas bloqueadas, instancia única, sin DevTools en producción, IPC validado con Zod en cada handler.
- Los secretos se descifran **solo en `core`** (sidecar Node; antes «main»), viajan al motor por tubería enmarcada y **nunca** llegan al renderer, a `argv`, variables de entorno, logs, trazas, reportes ni paquetes de diagnóstico. El shell Rust toca únicamente la clave maestra del vault (la lee del almacén del SO, se la pasa a `core` una vez y la pone en cero) y, como bytes opacos de paso, lo que el usuario tipea; nunca los guarda ni los registra (NC-012.9, ADR-0010).
- TLS `verify-full` por defecto; degradarlo exige confirmación explícita, insignia roja y registro de auditoría. Prohibido `NODE_TLS_REJECT_UNAUTHORIZED=0`.
- El origen se abre **siempre** en sesión de solo lectura (`SourceWriteForbiddenError`); única excepción documentada: *database snapshot* de SQL Server (§29.5).
- Valores siempre parametrizados; identificadores solo vía `quoteIdent` sobre la lista blanca introspectada. Toda acción que escriba, borre, trunque, renombre o altere una BD pasa por un servicio central de autorización operativa (§0 regla 18; **no está definido en ninguna sección del original**, ver NC-001.9). `process.env` no es configuración de migración ni de seguridad.
- **Privacidad del usuario** *(aclaración 1.6.2, feature 015 FR-035)*: nunca se envía el email ni otro dato personal del usuario en el `User-Agent`, en ninguna cabecera, URL o cuerpo de una petición a un servicio externo. Rige para los agentes y para la app (updater y cualquier cliente HTTP); se usa un nombre genérico de cliente, `DBMigrator/<versión>`.
- Nunca se desactivan reglas de seguridad «para que funcione».

*Fuente: §10, §0 reglas 5, 18, 19, §19.5–19.6.*

### VI. Trazabilidad e intención previa
Antes de cada acción con efectos se registra la **intención** (`intent → done`) en el TraceStore, correlacionada con `runId`, `planVersionId`, `tablePlanId`, `chunkId`, `idempotencyKey` y `application_name`. Nunca hay un crash silencioso: todo error se clasifica, se traza y, si afecta al usuario, se muestra con *qué pasó / impacto / qué hacer*. Solo el proceso main escribe en `trace.db` (escritor único). Los reportes se construyen exclusivamente desde el TraceStore.

*Fuente: §15.1, §23.1, §0 regla 20, §19.11.*

### VII. Operación segura sobre producción
- Se asume que la herramienta corre contra bases productivas: los valores por defecto minimizan el impacto (Load Governor, `lock_timeout` corto, consistencia `per_chunk`, estrategia `staging_swap`); leer desde una réplica es una práctica **recomendada**, no un valor por defecto (§22.3).
- **Una falla ambigua jamás se resuelve con reintento automático**: primero se clasifica como `commit_uncertain` o `recovery_required`; sin evidencia suficiente → `manual_intervention_required`.
- La UI nunca promete un rollback automático sin evidencia suficiente para reconstruir el estado anterior.
- Las acciones destructivas exigen confirmación proporcional (nunca un clic accidental ni la tecla Enter).

*Fuente: §22, §9.10–9.11, §0 regla 21, §27.7.*

### VIII. Pruebas primero y verificación con evidencia (NO NEGOCIABLE)
- Cada función, método y componente se entrega con sus tests **en el mismo commit**, aplicando las 10 técnicas de §16.2 (no solo el camino feliz).
- Un test que falla nunca se borra, saltea (`.skip`/`.only`/`.todo`) ni debilita: se corrige el código.
- Los tests son deterministas (reloj, IDs y aleatoriedad inyectados; sin `sleep` reales; sin orden implícito).
- Una fase o tarea no está completa si `make verify` (dentro de Docker, Art. XV) no pasa; la **salida real** se registra en `documentation/PROGRESS.md`. Nunca se declara «hecho» algo que no se ejecutó.
- Umbrales de cobertura y *mutation score* por capa (§16.8) bloquean el CI.

*Fuente: §16.0, §28.1, §28.5, §0 reglas 3 y 15, §19.13.*

### IX. Clean Code y TypeScript estricto
Nombres que revelan intención; funciones ≤ 40 líneas, ≤ 3 parámetros; archivos ≤ 300 líneas; complejidad acotada; `Result<T,E>` para errores esperados; sin `any`, sin `@ts-ignore`, sin `catch {}` vacío; sin `TODO`/`FIXME`/stubs ni funciones vacías en una fase marcada como completa. Toda prohibición automatizable se convierte en regla de lint, script `check:forbidden` o test.

**Documentación obligatoria en cada función** *(enmienda 1.1.0, feature 011; idioma: español de Argentina (`es-AR`, con voseo) desde 1.6.0)*: toda función, método y *closure* con nombre —pública o privada— en TypeScript, Go, Java o Rust lleva documentación en el mismo commit (TSDoc, GoDoc, Javadoc o rustdoc) con resumen, contrato (parámetros y retorno), errores, efectos (E/S, memoria, idempotencia) e invariantes con su porqué. Se documenta el contrato y la razón, no una paráfrasis del cuerpo. `check:docs` forma parte de `npm run verify`. Detalle y herramientas: `documentation/specs/011-drivers-nativos-go-rust/documentation-standard.md`.

*Fuente: §25, §19, §0 reglas 6 y 15, §28.5.*

### X. Alcance exacto y decisiones tomadas
- Se implementa exactamente lo especificado; las ideas extra van a `documentation/IDEAS.md`. No se simplifica un requisito difícil sin avisar: se documenta en `DECISIONS.md` y se deja como pendiente bloqueante.
- No se inventan APIs de librerías: se verifican en los tipos de `node_modules` o en la documentación oficial.
- Una opción no puede existir solo en la UI: requiere contrato Zod, tipo de dominio, persistencia, validación, trazabilidad, comportamiento de ejecución y test.
- Las decisiones de §28.4 no se reabren sin un ADR.

*Fuente: §28.2, §28.4, §0 reglas 7, 14, 17.*

### XI. UX segura, accesible e internacionalizable
Valores por defecto seguros, revelación progresiva, prevención de errores antes que mensajes de error, accesibilidad WCAG 2.2 AA y navegación completa por teclado, estados vacío/carga/error en toda vista, ningún color/tamaño/texto fuera de los tokens y de i18n.

*Fuente: §27.1, §27.7, §27.8, §19.12 y 19.19.*

### XII. Lenguajes por fortaleza y drivers políglotas con decisión registrada *(enmiendas 1.1.0, 1.3.0 y 1.5.0)*
Cada lenguaje se usa donde rinde más, según la matriz de `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`: **Angular** solo interfaz; **Node/TypeScript** dominio, decisiones, orquestación, contratos (Zod como fuente única) y persistencia local; **Go** drivers con driver Go puro y mantenido, bombeo directo de chunks, sondeo de conexión y túnel SSH de sus conexiones; **Java** drivers cuyo driver de referencia del fabricante es JDBC tipo 4 (Db2, Informix, SAP ASE, Teradata, Oracle < 12.1) y formatos Access y Excel; **Rust** shell, integración con el SO, almacén de claves, updater y maquetación PDF. Las decisiones viven en TypeScript; Go, Java y Rust ejecutan. Las filas se quedan en el proceso que las lee. Mover una responsabilidad de lenguaje exige una medición o un gate fallido registrados en un ADR.

El driver de un motor puede ejecutarse en TypeScript (en proceso), Go o Java (sidecar). El lenguaje se elige **por motor** con el marco de `documentation/specs/011-drivers-nativos-go-rust/decision-framework.md` (gates eliminatorios, puntaje, desempate a favor de Go) y se registra en `documentation/adr/drivers/<motor>.md` **antes** de escribir código. Un motor que funciona sin fallar un gate no se migra. Los lenguajes de sidecar son exactamente dos, **Go y Java** (ADR-0003), con un binario por lenguaje; no se usa cgo ni clientes nativos del fabricante salvo ADR de excepción. Rust no es lenguaje de sidecar de drivers: queda en el shell de Tauri y la maquetación de PDF (ADR-0002). El código de cada lenguaje lo mantienen agentes de IA; en lugar de un responsable humano se exigen guía para agentes por lenguaje, toolchain fijado y gates de CI obligatorios (NC-011.6). Una persona custodia las claves de firma y aprueba cada release. Los sidecars no contienen lógica de negocio ni reintentan; las credenciales viajan solo en el mensaje de conexión.

*Estado: sujeto a las aclaraciones NC-011.1 a NC-011.6.*

### XIII. Calidad de código, simplicidad e idioma *(enmienda 1.6.0, feature 015)*
En **todos** los lenguajes: POO donde el lenguaje la usa (TypeScript, Angular, Java) y sus equivalentes idiomáticos en Go y Rust; **SOLID**, **Clean Code**, KISS, YAGNI y DRY; composición antes que herencia; dependencias inyectadas por constructor; sin estado global mutable. Límites que bloquean el CI en los cuatro lenguajes: funciones ≤ 40 líneas, ≤ 3 parámetros, complejidad ciclomática ≤ 10, archivos ≤ 300 líneas, anidamiento ≤ 3. La arquitectura es la hexagonal de §4 y ninguna otra: ante dos diseños que cumplen, se elige el más simple de entender; una capa o abstracción nueva necesita un problema concreto y un ADR; los patrones de diseño del catálogo se eligen y justifican según el Art. XVIII *(enmienda 1.7.0)*, dentro de la arquitectura hexagonal y sin reemplazarla. **Código en inglés** (identificadores, archivos, *commits*, logs técnicos); **comentarios y documentación en español de Argentina (`es-AR`, con voseo)**, simples, claros, descriptivos y cortos, que explican el porqué. **Revisión de código obligatoria** por un agente distinto del autor (`.claude/agents/code-reviewer.md`; lista en `documentation/code-review-checklist.md`, que copia 015 T007; hasta entonces, `documentation/specs/015-calidad-pruebas-docker/code-review-checklist.md`).

### XIV. Pruebas que intentan romper el código y emulación de producción (NO NEGOCIABLE) *(enmienda 1.6.0)*
Cada lenguaje tiene pruebas unitarias, de integración y E2E. Las pruebas adversariales las escribe un agente **distinto** del que escribió el código (`.claude/agents/test-breaker.md`) con el objetivo de **romperlo**: caja negra desde la especificación y después caja blanca; categorías mínimas de la feature 015 (FR-011); pruebas basadas en propiedades, *fuzzing* de parsers y *mutation testing* con umbral que no puede bajar. Los fallos vuelven al agente desarrollador, que corrige el código hasta una ronda completa sin fallos nuevos. Las pruebas de migración corren contra servidores **endurecidos como en producción** (TLS obligatorio con CA privada, permisos mínimos, CIS Benchmark, auditoría, límites y *timeouts*, redes internas, bastión, fallas de red, Kerberos, datos adversariales); un perfil relajado nunca cuenta como prueba aprobada.

### XV. Todo en Docker *(enmienda 1.6.0)*
El proyecto se desarrolla, compila, prueba y documenta con Docker como único requisito del equipo (contenedor de desarrollo con toolchains fijados y `docker compose` por perfiles). La app corre en Docker para desarrollo y pruebas en Linux. Lo que no puede correr en Docker (p. ej. SQL Server 2008–2016, funciones exclusivas de Windows, Db2 for z/OS, IBM i, Teradata) figura en `documentation/docker-excepciones.md` con su alternativa; nada se excluye sin esa entrada.

### XVI. Seguridad según OWASP *(enmienda 1.6.0)*
Se cumple OWASP ASVS 5.0 nivel 2 en los capítulos aplicables, OWASP Top 10:2025, CWE Top 25 y CIS Benchmarks para los servidores de prueba. `documentation/SECURITY.md` (pendiente: 015 T017) asocia cada control a su prueba. CI con SAST, análisis de dependencias por lenguaje, búsqueda de secretos, escaneo de imágenes y SBOM CycloneDX.

### XVII. Documentación para cualquier nivel, escrita por modelos económicos *(enmienda 1.6.0)*
Documentación clara, detallada donde hace falta, concisa, con ejemplos ejecutables, entendible por desarrolladores junior, semi senior y senior; cada documento declara su lector. La escribe **siempre** un modelo económico: **Claude Haiku** (`.claude/agents/doc-writer.md`) o **Claude Sonnet** para arquitectura y ADR (`.claude/agents/doc-writer-arquitectura.md`); **nunca Opus ni Fable**. El PR declara qué agente la escribió. *(Aclaración 1.6.1)*: los registros de trabajo de los agentes (`documentation/handoff.md`, las lecciones de `CLAUDE.md` y las entradas de `documentation/PROGRESS.md` y del índice `documentation/DECISIONS.md`) no son documentación en el sentido de este artículo; los escribe el agente principal, sea cual sea su modelo. Los ADR siguen siendo documentación. *(Aclaración 1.8.1)*: también son documentación, y por eso las escribe un agente de documentación, los `spec.md`, `plan.md` y `tasks.md` (salvo marcar casillas hechas), las aclaraciones de `/speckit-clarify` y las enmiendas de esta constitución. Son registros de trabajo, que puede escribir el agente principal, `handoff.md`, las lecciones, las entradas de `PROGRESS.md` y las filas del índice de `DECISIONS.md`. La documentación dentro del código (TSDoc, GoDoc, Javadoc, rustdoc) la escribe `doc-writer` **antes** de `make verify`, porque `check:docs` la exige.

### XVIII. Patrones de diseño elegidos por el problema *(enmienda 1.7.0)*
Los agentes diseñan con patrones de diseño en las tres categorías clásicas —**creacionales** (p. ej. Factory, Builder, Singleton), **estructurales** (p. ej. Adapter, Facade, Proxy, Decorator) y **de comportamiento** (p. ej. Strategy, State, Command, Observer, Iterator)— y con los de arquitectura y datos (p. ej. Repository, CQRS, Unit of Work, Pipeline). No hay una lista fija por componente: antes de diseñar, el agente escribe en una oración el problema (qué varía y qué tiene que quedar estable) y elige **el patrón más acorde a esa solución e implementación**, o ninguno si el código simple alcanza (KISS y YAGNI del Art. XIII mandan). El patrón elegido se nombra con su porqué en la documentación de la clase o módulo y en el PR, y `code-reviewer` verifica que encaje con el problema.
- **Strategy cuando es pertinente** *(aclaración 1.7.1)*: si un algoritmo o una política tiene dos o más variantes intercambiables que se eligen por configuración, *capabilities* o en ejecución (p. ej. estrategia de carga, modo de consistencia, conversión de tipos, política del Load Governor), se usa **Strategy** por composición —interfaz común, una implementación por variante inyectada y elegida en el *composition root*, por registro o por *capabilities*— en lugar de `if`/`switch` acumulados o de herencia. Todas las variantes pasan la misma suite de *contract tests* (Liskov, Art. II). Con una sola variante y ninguna prevista no se usa.
- **Formas prohibidas**: Singleton como estado global (`getInstance()`, instancia estática mutable, variable global de paquete): una instancia única se crea una vez en el *composition root* y se inyecta por constructor (Art. II); Service Locator; Active Record o cualquier patrón que meta E/S en `domain`; Decorator o Proxy que reintente ante una falla ambigua (Art. VII); Factory con `if`/`switch` por motor (se usa el registro de plugins); herencia profunda o Template Method donde Strategy por composición alcanza.
- Los patrones del catálogo no requieren ADR. Sí lo requieren los que agregan una capa, un almacén o un mecanismo de infraestructura: CQRS con modelo o base de lectura separada, Event Sourcing, bus de mensajes o Mediator global.
- En Go y Rust se aplican en forma idiomática (interfaces chicas, funciones como estrategia, opciones funcionales, *traits*). Guía orientativa con el catálogo, dónde suele encajar cada patrón en DBMigrator y cuándo evitarlo: `documentation/specs/015-calidad-pruebas-docker/patrones-de-diseno.md` (feature 015, FR-037; ADR-0017).

### XIX. Metodología por tipo de cambio: SDD para construir, ODD para corregir *(enmienda 1.8.0)*
- **SDD** (*Spec-Driven Development*): toda funcionalidad nueva, todo cambio del comportamiento esperado y todo cambio de contrato pasa por el ciclo Spec-kit completo (paso 2 del flujo de desarrollo: `spec.md` → `plan.md` → `tasks.md` → implementación) y por el flujo por tarea del paso 3.
- **ODD** (flujo de corrección; el nombre es del proyecto y **no** es un estándar externo, así que rige esta definición y no otra): se usa para un **defecto**, es decir, cuando el código no cumple lo que la especificación ya dice. Pasos, en orden: (1) **reproducir** con una prueba que falla por la causa del defecto, antes de tocar código de producción; (2) escribir la causa raíz en una línea; (3) **fix mínimo** en el código, nunca en la prueba ni en la especificación; (4) la prueba pasa y se cumplen las mismas puertas del paso 3 (ciclo de autocorrección, `test-breaker` acotado a lo que tocó el fix, `make verify` en Docker, `code-reviewer`, documentación de las funciones tocadas); (5) **registro breve**: entrada en `documentation/PROGRESS.md` (síntoma, causa, prueba que lo reproduce, commit), commit `fix(<ámbito>): …`, fila en «Qué falló y por qué» de `documentation/handoff.md` y lección en `CLAUDE.md` si la causa puede repetirse. ODD solo ahorra `spec.md`, `plan.md` y `tasks.md`: no saltea ninguna puerta de calidad ni prueba (Arts. VIII y XIV).
- **La especificación es la fuente de verdad**: si el defecto muestra que la especificación está mal, incompleta o ambigua, o que el comportamiento esperado tiene que cambiar, no es ODD: se para, se resuelve con `/speckit-clarify`, se registra en `documentation/DECISIONS.md`, se actualiza la especificación y se sigue por SDD. Nunca se cambia la especificación para que coincida con el código.
- **Criterio de corte** (pasa a SDD): el fix toca **más de un módulo** (una carpeta de primer nivel dentro de una capa, `src/backend/<capa>/<módulo>`; un plugin, `src/backend/plugins/<motor>`; un sidecar o el shell; las pruebas no cuentan), **cambia un contrato** (puerto de `application/ports`, esquema IPC o Zod, protocolo de sidecar, esquema de App DB o TraceStore, formato de reporte, API de plugins o *capabilities*), cambia el comportamiento esperado o necesita una dependencia nueva. Si el corte se cruza a mitad del fix, se pasa a SDD y se conserva la prueba de reproducción. **Ante la duda, SDD** (opción más segura, Art. I).
- Un fallo encontrado mientras se implementa una tarea de SDD es parte del ciclo de autocorrección de esa tarea, no un ODD. Detalle: feature 015, FR-038; decisión: `documentation/adr/0018-metodologia-sdd-y-odd.md`.

## Restricciones tecnológicas (decisiones ya tomadas)

| Tema | Decisión |
|---|---|
| Plataformas | Windows 10 1809+/11 y Server 2016+ (x64; ARM64 en Windows 10+/11) y Linux con WebKitGTK 4.1 al día (Ubuntu 22.04/24.04, Debian 12/13, Fedora vigente; x64 y ARM64; NC-012.1); Windows 7/8 y musl fuera de soporte |
| Runtime / lenguaje | Tauri 2.x (shell Rust mínimo y renderizado de PDF; toolchain fijada en `rust-toolchain.toml`), Node.js 24.21.0 oficial como sidecar (runtime de `core` y `engine`) y para herramientas, TypeScript 6.0.x estricto, Go (sidecar `dbm-driver-go`, binario estático) y Java 25 LTS (sidecar `dbm-driver-jvm`, runtime armado con `jlink`) |
| UI | Angular 22.x + Angular Material/CDK + NgRx Signals; React prohibido |
| Validación | Zod 4 en los bordes |
| IDs | UUID v7 |
| Persistencia local | `better-sqlite3` (App DB y TraceStore en archivos separados) |
| Motor | sidecar Node `engine` + `worker_threads`; drivers en TS, Go o Java según la matriz de lenguajes (Art. XII, features 011 y 014), con bombeo directo cuando ambos extremos están en el mismo sidecar |
| Entorno de trabajo | Todo se compila y prueba en Docker (Art. XV); `make verify` es el comando paraguas; excepciones en `documentation/docker-excepciones.md` |
| CI/CD | GitHub Actions con acciones fijadas por SHA, OIDC a la nube y aprobación humana para publicar (`documentation/ci-cd.md`) |
| Estrategia por defecto | `staging_swap`; consistencia `per_chunk`; perfil «Seguro para producción» |

*Las versiones exactas de las herramientas están en `docker/dev/tools.lock` (fijadas con *hashes*), en `.specify/memory/supersede.md` y en los ADR aceptados. `documentation/specs/001-fundacion-plataforma/research.md` es **histórico** (todavía dice Electron y TypeScript 7.0.2) y no se usa para fijar versiones. Todas las aclaraciones están resueltas; las 35 cerradas por «opción recomendada» esperan ratificación de Gerardo (lista en `documentation/DECISIONS.md`). La precedencia entre documentos está en la nota inicial y en la Gobernanza.*

## Flujo de desarrollo y puertas de calidad

1. Al inicio de cada sesión: `git fetch origin gerardo` y trabajar desde `origin/gerardo` (una rama nueva puede salir de una base vieja con reglas viejas); leer `CLAUDE.md`, `documentation/handoff.md` y `documentation/ESTADO-VIGENTE.md`, y de `PROGRESS.md` y `DECISIONS.md` solo lo último y lo que se busque con `grep`.
2. Ciclo Spec-kit por feature (los `spec.md` ya existen): `/speckit-clarify` (resolver todo `[NEEDS CLARIFICATION]` de la feature) → `/speckit-plan` (revisar el `plan.md` existente) → `/speckit-tasks` → `/speckit-analyze` → `/speckit-implement`. Los comandos de versiones anteriores de Spec-kit usan `/speckit.*`. Antes de usar `research.md` o cualquier texto congelado, los comandos de Spec-kit aplican `.specify/memory/supersede.md`: un dato de un archivo congelado que ese índice reemplaza no se usa. **Fuente única del estado de una tarea** *(1.8.1)*: la casilla de `tasks.md` dice si está hecha; `documentation/PROGRESS.md` es el registro de evidencia.
3. Por tarea *(enmienda 1.6.1; orden ajustado en 1.8.1)*: leer la sección fuente → planificar en `PROGRESS.md` → implementar en pasos chicos (tipos y tests primero) → **ciclo de autocorrección** (pruebas, logs y navegador si toca la UI, hasta cero errores; máximo 5 intentos por falla; una solución mediocre se descarta y se rehace desde la especificación, una vez por tarea) → pruebas adversariales de `test-breaker` hasta una ronda sin fallos, con el ciclo de autocorrección sobre sus hallazgos → documentación por `doc-writer` (Haiku) o `doc-writer-arquitectura` (Sonnet), que va **antes** de `make verify` porque `check:docs` exige la documentación de cada función → `make verify` dentro de Docker con evidencia en línea (comando, código de salida y extracto real de hasta 30 líneas; el log de `reports/verify/` es local y no se versiona) → revisión de `code-reviewer` (Anexo D, §25.4, y la lista de `code-review-checklist.md`) → entrada en `PROGRESS.md`, casilla de `tasks.md` y decisiones registradas → registrar fallas en `documentation/handoff.md` y lecciones en `CLAUDE.md` (memoria viva). El agente principal delega las tareas aisladas en subagentes y se queda con las conclusiones. Detalle: `CLAUDE.md` y feature 015, FR-029 a FR-034.
4. *(Enmienda 1.8.0)* Cada cambio se clasifica antes de empezar (Art. XIX): funcionalidad nueva, cambio de comportamiento o de contrato → SDD (pasos 2 y 3); defecto contra la especificación vigente, dentro de un módulo y sin cambiar contratos → ODD (reproducir con una prueba, fix mínimo, mismas puertas del paso 3, registro breve). Ante la duda, SDD.
5. Una fase solo se cierra con sus criterios de aceptación (`AC-F<fase>-<n>`) demostrados por tests.
6. Commits atómicos con Conventional Commits (`feat(fase-N): …`; `fix(<ámbito>): …` para ODD).

## Gobernanza

- **Precedencia lineal** (1.8.1, ADR-0019), de mayor a menor: (1) `.specify/memory/supersede.md`, en lo que marca como reemplazado o ajustado; (2) esta constitución con todas sus enmiendas (Arts. I–XIX): una enmienda siempre prevalece sobre un texto más viejo de un anexo; (3) los anexos A–E; (4) el `spec.md` de la feature; (5) el `plan.md`; (6) el `tasks.md`. `documentation/ESTADO-VIGENTE.md` es un resumen **no normativo**: si difiere, el resumen está mal y se corrige. Los Arts. XIII–XIX no están en ningún anexo y valen igual.
- El texto fuente conservado no se edita; cuando una decisión posterior lo reemplaza, se registra en `.specify/memory/supersede.md` y ese índice manda sobre el texto fuente y sobre los anexos en lo que reemplaza.
- Una enmienda requiere: ADR en `documentation/DECISIONS.md`, actualización de esta constitución con incremento de versión (SemVer: mayor = cambia o elimina un principio; menor = agrega uno; parche = redacción) y revisión de los `plan.md` afectados (sección «Verificación de la constitución»).
- Todo `plan.md` debe pasar la verificación de la constitución antes de generar `tasks.md`; las desviaciones se justifican en «Seguimiento de complejidad».
- El cumplimiento se verifica automáticamente con `make verify` (que incluye `npm run verify` y `check:forbidden`) (§28.5).

**Versión**: 1.8.1 | **Ratificada**: 2026-12-12 | **Última enmienda**: 2026-12-19 (precedencia lineal entre documentos, fuente de las versiones de herramientas, fuente única del estado de las tareas, quién escribe cada tipo de documento, orden del flujo por tarea y custodia de la clave maestra por el shell, 1.8.1 (parche, aclaración; `documentation/adr/0019-precedencia-y-fuente-de-estado.md`); Art. XIX, metodología por tipo de cambio: SDD para funcionalidad nueva, cambios de comportamiento y de contrato; ODD, flujo de corrección definido por el proyecto, para defectos, con criterio de corte hacia SDD, 1.8.0 (menor; feature 015, FR-038; `documentation/adr/0018-metodologia-sdd-y-odd.md`); Strategy cuando es pertinente, aclaración del Art. XVIII, 1.7.1 (parche; ADR-0017, addendum); Art. XVIII, patrones de diseño elegidos por el problema, y ajuste del Art. XIII: los patrones del catálogo no requieren ADR, 1.7.0 (menor; feature 015, FR-037; `documentation/adr/0017-patrones-de-diseno.md`); redacción, 1.6.2: la documentación por función nombra también Java y Javadoc en el Art. IX, el Art. V recoge la regla de privacidad del usuario y la Gobernanza aclara la precedencia; ver `documentation/adr/0016-enmiendas-constitucion-1-6.md`; flujo por tarea con ciclo de autocorrección, rigor, delegación y memoria viva, y aclaración del alcance del Art. XVII, 1.6.1 (feature 015, FR-029 a FR-034); Art. IX documentación por función; Art. XII drivers políglotas; reemplazo de Electron por Tauri + sidecar Node, ADR-0002; asignación de lenguajes por fortaleza, 1.3.0; binario nativo opcional, 1.4.0 (feature 013), retirado en 1.5.0; Java como segundo lenguaje de sidecar, 1.5.0 (ADR-0003, feature 014); artículos XIII a XVII (calidad, pruebas adversariales, Docker, OWASP, documentación), 1.6.0 (feature 015); registradas en `documentation/DECISIONS.md`) | **Origen**: Especificación de Ejecución v5.1.0
