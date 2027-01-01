# Lista de revisión de código

> Para el agente `code-reviewer` y cualquier persona que revise. Al implementarse la feature 015 se copia a `documentation/code-review-checklist.md`. Complementa el Anexo D del texto fuente (§25.4).

## 1. Diseño y simplicidad
- ¿Resuelve el problema con el diseño más simple que funciona? ¿Hay abstracciones, capas o patrones sin un problema concreto detrás?
- ¿Respeta la arquitectura hexagonal y la matriz de imports (§4.2)?
- **Patrones de diseño** (Art. XVIII, FR-037, `patrones-de-diseno.md`): ¿el patrón elegido es el más acorde al problema, que está dicho en una oración? ¿Está nombrado con su porqué en la documentación de la clase o módulo y en el PR? ¿Hay algún patrón sin problema detrás (sobrediseño) o un problema que pedía uno y quedó resuelto con `if` acumulados? ¿Un algoritmo o política con dos o más variantes intercambiables usa **Strategy** por composición (no `if`/`switch` por modo ni herencia), con las variantes bajo la misma suite de *contract tests* (1.7.1)? ¿Alguna forma prohibida: Singleton global (`getInstance()`, estático mutable, variable global de paquete; en Rust, `static mut`, `lazy_static!` o un `static` con `Mutex`, `RefCell` o `Atomic*`; la instancia única se crea en el composition root, o en `main` en Rust, y se inyecta; `check:forbidden` y `check-rust.py` lo marcan, y en Go y Java la regla aún no existe), Service Locator, E/S en `domain`, reintento escondido en un Decorator o Proxy, Factory con `switch` por motor, herencia profunda? ¿Tiene ADR si agrega capa, almacén o infraestructura (CQRS con base de lectura, Event Sourcing, bus, Mediator global)?
- **Atomic Design en la UI** (Art. XVIII, FR-041, 1.9.0): ¿cada componente reutilizable está en el nivel correcto de `shared-ui/` (`atoms/`, `molecules/`, `organisms/`, `templates/`) y compone solo niveles inferiores? ¿Es agnóstico: datos por `input()`/`model()`, avisos por `output()`, sin inyectar stores, Facades, servicios de dominio ni `tauri-bridge`? ¿Usa `OnPush`? ¿Tiene su prueba aislada (entradas, salidas, estados, teclado, `axe-core`)? ¿Lo que conoce el dominio vive en `features/<feature>/pages/` o en su feature y no en `shared-ui/`?
  - **Lo que ningún control ve y revisás vos**: el control solo comprueba que la prueba renderice la pieza y tenga un caso. Leé la prueba y confirmá que compruebe entradas, salidas, estados (vacío, carga y error, si aplican), teclado y `axe-core`. Un componente que conoce el dominio (motores, planes, corridas, tablas) va en su feature, aunque no importe nada prohibido: pasar `depcruise` no lo hace agnóstico.
- **Repository y Adapter cuando es pertinente** (Art. XVIII, 1.9.0): ¿el acceso a datos persistentes propios (App DB, TraceStore, plantillas, configuración) pasa por un puerto Repository con lecturas por iterador o página, sin un Repository que solo reexpone el cliente SQL? ¿Toda tecnología externa entra por un Adapter que implementa un puerto propio, sin envolver lo que ya coincide con el puerto?
- **Módulos genéricos** (Art. II, FR-042, 1.10.0): ¿lo que podía escribirse sin conocer el dominio está en `lib` de su lenguaje (`src/backend/lib/`, `drivers/go/internal/lib/`, `drivers/jvm/lib/`, `shell/crates/`) y es agnóstico (no importa capas de la app ni nombra motores)? ¿Su API es chica y documentada, sin estado global, y se extiende por composición sin modificarse? ¿Tiene pruebas propias y `README.md`? ¿Hay generalización especulativa (opciones, parámetros o abstracciones que ninguna spec pide)? ¿Lo que necesita conocer el dominio se quedó en su capa, detrás de un puerto?
- ¿Cada clase o módulo tiene una sola responsabilidad (S)? ¿Se extiende sin modificar lo existente (O)? ¿Las implementaciones son intercambiables (L)? ¿Las interfaces son chicas (I)? ¿Depende de abstracciones, inyectadas por constructor (D)?

## 2. Clean Code
- Nombres en inglés que revelan intención; sin abreviaturas crípticas.
- Límites: funciones ≤ 40 líneas y ≤ 3 parámetros, complejidad ≤ 10, archivos ≤ 300 líneas, anidamiento ≤ 3.
- Complejidad cognitiva: mirala a ojo (anidamiento, condiciones encadenadas); ya no hay herramienta que la mida (`supersede.md`, §25.2).
- Sin código muerto, duplicado ni comentado; sin `TODO` en una tarea cerrada.

## 3. Comentarios y documentación
- Español de Argentina (`es-AR`, con voseo), simple y claro; explican el porqué, no repiten el código.
- Cada función documentada (contrato, errores, efectos, invariantes).
- ¿Solo con su documentación se puede usar esta función, sin leer el cuerpo?
- Escrita solo por los agentes `doc-writer` (Haiku) o `doc-writer-arquitectura` (Sonnet), nunca Opus ni Fable (declarado en el PR). Los registros de trabajo (`documentation/handoff.md`, lecciones, `PROGRESS.md`) están fuera de esta regla (Art. XVII, 1.6.1).

- Si el cambio altera el estado, los requisitos, los comandos, la estructura o los enlaces que describe el `README.md` de la raíz (o el de un módulo), el README se actualiza en la misma fusión y sigue FR-039; si no, se rechaza.
- **Momento y alcance** (Arts. IX y XVII, 1.12.1, NC-015.9): los comentarios de documentación y los `.md` llegan en la misma fusión que el código. Los comentarios de línea y los de las pruebas los escribe quien escribe el código. `SKIP_DOCS=1` nunca aparece en la evidencia del árbol integrado ni en CI.

## 4. Errores
- Errores esperados como `Result`/valores; nada de `catch` vacío; mensajes útiles sin secretos.
- Condiciones excepcionales manejadas (OWASP Top 10:2025 A10).

## 5. Seguridad
- Entradas validadas en el borde (Zod/Protobuf); consultas parametrizadas; rutas normalizadas.
- Secretos nunca en logs, trazas ni errores; credenciales solo donde la arquitectura lo permite.
- Dependencias nuevas justificadas, con licencia permitida (NC-001.13) y sin vulnerabilidades conocidas.
- **AWS solo por el emulador** (FR-026): ninguna prueba ni script llama a una cuenta real; los scripts de `scripts/ci/` se niegan a correr fuera del emulador o del environment `production`.
- **Sin email ni datos personales** del usuario en el `User-Agent`, en cabeceras, URL o cuerpo de peticiones a servicios externos (FR-035); el cliente se identifica como `DBMigrator/<versión>`. `check:forbidden` (`user-data-in-request`) lo marca en literales y en líneas de texto que arman una petición. Un email armado en ejecución o que pasa por otra función no lo ve: eso lo revisás vos (ver «Privacidad del usuario» en `scripts/README.md`).

## 6. Pruebas
- **Metodología** (Art. XIX, FR-038, ADR-0018): ¿el cambio entró por el flujo correcto? Un PR `fix` (ODD) trae una prueba que reproduce el defecto y falla sin el fix, la causa en una línea y el registro en `documentation/PROGRESS.md`; toca un solo módulo, no cambia contratos, comportamiento esperado ni dependencias, y no edita la especificación. Si cruza el corte, se devuelve para hacerlo por SDD.
- Informe de `test-breaker` sin fallos abiertos; categorías de FR-011 cubiertas.
- Pruebas deterministas; ninguna debilitada o borrada sin justificación.
- Pruebas de migración en `test-hardened`.
- **Verificación formal con `tla-ts`** (FR-043, ADR-0026): ¿el diseño tiene concurrencia, intercalado, fallas parciales o reanudación, y una invariante o propiedad que la spec exige que ninguna otra técnica recorre entera? Si el modelo no está en la lista de partida, ¿trae su justificación de una oración? ¿Vive en `src/backend/tla-tsTest/`, es autocontenido y cita FR/NC en la cabecera y en cada invariante? ¿Se corrigió el diseño o el código (y después el modelo) ante un contraejemplo, sin borrar ni debilitar propiedades, achicar dominios para esconderlo, agregar `@fair`/`@strongFair` sin respaldo real, usar `-continue`/`-deadlock` ni etiquetas eliminadas? ¿`make test-tla` quedó en verde con su código de salida y extracto en `PROGRESS.md`? ¿Sigue corriendo con `-checkDeadlock -strictThrows` (NC-015.11)? ¿Cada `process.exit()` marca un estado que la spec da por terminado, y no tapa un *deadlock*? Una acción que llama a `process.exit()` sin guarda apaga en los hechos la búsqueda de *deadlock* y es **bloqueante**: ningún control automático la ve. Si sube la versión de `tla-ts`, ¿se revisaron juntos `scripts/dev/tla-evidence.awk` y `scripts/check-tla-shape/export-kind.ts`? Las convenciones están en `src/backend/tla-tsTest/README.md`.
- **Evidencia del ciclo de autocorrección** (SC-007): la entrada de `documentation/PROGRESS.md` trae el comando, el código de salida, la ruta `reports/verify/<fecha-hora>.log` y los intentos usados; si el cambio toca la UI, la consola de Chrome quedó sin errores ni advertencias nuevas (captura y `axe-core` incluidos). Sin esa evidencia, no se aprueba.

## 8. Veredicto «rehacer» (FR-034)
- Corresponde **rehacer** (no una lista de arreglos) si el problema es de diseño: parche para una entrada puntual, `catch` que traga el error, espera o reintento que esconde una carrera, `as`/`any`/`unwrap` para callar al compilador, regla apagada, código duplicado, el mismo componente con 3 correcciones o más, `test-breaker` con fallas en 3 categorías de FR-011 o más en una ronda, o un autor que no puede explicar en dos oraciones por qué funciona.
- No corresponde si es un nombre, un comentario, el formato, un caso de prueba que faltaba o una falla puntual con causa clara.
- Se rehace una sola vez por tarea; si la segunda versión también sale mediocre, se pide ayuda a una persona. Las pruebas y la especificación no se descartan.

## 7. Rendimiento y memoria
- Memoria acotada respecto del volumen (Art. IV); sin cargar tablas completas en memoria.
- **Eficiencia algorítmica** (Art. XIII, FR-045, ADR-0029). Una complejidad peor que la posible sin justificación es **bloqueante**.
  - ¿Cada función que depende de N declara su complejidad temporal y espacial y qué es N? ¿Coincide con el código?
  - ¿Hay un algoritmo o una estructura de menor complejidad que cumpla la spec? Buscá recorridos anidados, `includes`/`find`/`indexOf` en bucle, *spread* o `concat` acumulativo, `shift()` como cola, N+1 y `OFFSET`.
  - Un O(n²) o peor: ¿ningún algoritmo mejor sirve, o el tope de N es una constante con nombre? ¿Está justificado en una oración? Lo aceptás o lo rechazás (NC-015.6).
  - En el camino caliente: ¿sin objetos, *closures* ni arrays intermedios por fila o por valor? ¿Las cachés y los `Map` de larga vida tienen tope?
  - ¿Las funciones que lo exigen tienen su prueba de escala (N y 10·N, sin reloj)?
  - ¿Una microoptimización que complica el código trae su medición?

## 9. Equipo (Art. XX, FR-044)
- ¿Cada commit propio de un experto toca solo los archivos de su encargo? (La fusión de la rama de integración no cuenta.)
- ¿La entrada de `documentation/PROGRESS.md` (y el PR) lista los encargos, el modelo con el que corrió cada agente y las rondas de devolución? Si un modelo fijado no estaba disponible, ¿está dicho?
- ¿El orquestador aprobó solo código que **no** escribió él?
- ¿La documentación la escribió `doc-writer` o `doc-writer-arquitectura`, y no el orquestador ni un experto (Art. XVII)?
