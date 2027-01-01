# scripts/

**Para quién**: quien corre o cambia los controles de calidad, el entorno Docker o la CI del repositorio.
**Qué supone**: usar `npm run` y `make` desde la raíz, y leer la salida de consola. No hace falta saber TypeScript para correr los scripts.

Cada script trae en su encabezado el uso, la salida y los efectos. Acá está el resumen y cómo se corre cada uno. Los comandos salen de `package.json` y del `Makefile`.

## Scripts de TypeScript

Corren con Node 24.21.0 directamente, sin paso de compilación: `node scripts/<archivo>.ts`.

| Archivo | Qué hace | Cómo se corre |
|---|---|---|
| `check-forbidden.ts` | Busca marcadores de pendiente, pruebas enfocadas o salteadas, salida a stdout, directivas que apagan el compilador o ESLint sin motivo, nombres de motores fuera de `plugins/` y `drivers/`, enlaces que salen del repositorio, drivers sin ADR, piezas de `shared-ui` sin prueba, emails del usuario en una petición (`user-data-in-request`, ver «Privacidad del usuario») y singletons globales en `src/` (`global-singleton`, ver «Singletons globales»). Su lógica está en `check-forbidden/`. | `npm run check:forbidden` |
| `check-forbidden/test-apis.ts` | Piezas de `check-forbidden.ts`. Decide qué nombres de un archivo son APIs de prueba de Vitest: los importados de `'vitest'`, los armados con `.extend(...)` sobre ellos, el contexto que recibe el callback de una prueba y, en un archivo de prueba, los de siempre. `code-rules.ts` (la misma carpeta) usa esa lista para las reglas de consola y de modificadores de prueba. No es un comando. | — |
| `check-forbidden/member-chain.ts` | Piezas de `check-forbidden.ts`. Lee cadenas de accesos y llamadas («describe.skip.each», «test.extend({})»): el nombre de un miembro, el identificador inicial y los paréntesis que envuelven una expresión. `code-rules.ts` y `test-apis.ts` (la misma carpeta) lo usan. No es un comando. | — |
| `check-forbidden/lib-modules.ts` | Piezas de `check-forbidden.ts`. Revisa `src/backend/lib/`: cada subcarpeta es un módulo, con su `README.md` con texto y una prueba propia con un caso, y no hay archivos sueltos. Ver «Módulos genéricos de `lib`». No es un comando. | — |
| `check-forbidden/shared-ui-components.ts` | Piezas de `check-forbidden.ts`. Control `shared-ui-component-without-test`. Ver «Componentes de `shared-ui`». No es un comando. | — |
| `check-forbidden/shared-ui-specs.ts` | Piezas de `shared-ui-components.ts`: qué clases renderiza o instancia una prueba. No es un comando. | — |
| `check-forbidden/test-cases.ts` | Piezas comunes de `lib-modules.ts` y del control de `shared-ui`: qué es un caso de prueba y qué import carga un módulo de verdad. No es un comando. | — |
| `check-forbidden/emails.ts` | Piezas de `line-rules.ts` y de `privacy-rules.ts`: reconoce un email del usuario (también como `%40`) dentro de un User-Agent, una cabecera o una URL, y no cuenta las cuentas de un servidor. Ver «Privacidad del usuario». No es un comando. | — |
| `check-forbidden/privacy-rules.ts` | Piezas de `script-scan.ts`: la regla `user-data-in-request` para TS y JS, sobre el árbol sintáctico. Ver «Privacidad del usuario». No es un comando. | — |
| `check-forbidden/singleton-rules.ts` | Piezas de `script-scan.ts`: la regla `global-singleton` para TS y JS. Ver «Singletons globales». No es un comando. | — |
| `check-forbidden/singleton-accessors.ts` | Piezas de `singleton-rules.ts`: qué `getInstance` es un acceso de Singleton. No es un comando. | — |
| `check-forbidden/singleton-holders.ts` | Piezas de `singleton-rules.ts`: qué objetos de módulo se escriben en el mismo archivo. No es un comando. | — |
| `check-forbidden/golden-manifest.ts` | Piezas de `check-forbidden.ts`: revisa `tests/golden/`. Cada juego tiene en `golden.versions.json` la huella de su versión, y el manifiesto no nombra juegos que no existen. Ver «Vectores dorados (`golden-*`)». No es un comando. | — |
| `check-forbidden/golden-vectors.ts` | Piezas de `scan.ts`: la regla `golden-vector-outside-golden`, un JSON con la clave `goldenSet` fuera de `tests/golden/`. Ver «Vectores dorados (`golden-*`)». No es un comando. | — |
| `check-forbidden/engine-names.ts` | Piezas de `check-forbidden.ts`: `ENGINE_NAMES`, la lista de motores que no pueden nombrarse fuera de `plugins/` y `drivers/` (y de las carpetas lib), y la búsqueda con límites de palabra. Es la lista fuente en TypeScript; su copia en Python (`dev/rust_layout.py`) la compara una prueba (`tests/unit/tooling/check-rust.hidden.test.ts`). No es un comando. |
| `check-forbidden/operation-authorization.ts` | Piezas de `check-forbidden.ts`: control de NC-001.9 (ADR-0034). Revisa `src/backend` y `tests` con el compilador de TypeScript y marca: `mutation-member-without-permit` (miembro de una interfaz que extiende `DatabaseMutationPort` y no toma `permit: Permit<'acción'>` como último parámetro obligatorio; también lo marca un dato, no solo un método); `mutation-marker-outside-interface` (la marca usada fuera del `extends` de una interfaz: alias, intersección, clase o restricción); `application-type-assertion` (aserción de tipo en `src/backend/application/`, salvo `as const` y `policies/`); `permit-forged` (aserción que fabrica un `Permit` fuera de `policies/` y `tests/support/`; `never` o `any` solo en `src/backend`); `mutation-port-widened` (un puerto marcado que se asigna, se pasa o se devuelve como tipo sin la marca, donde hay un tipo esperado). Límites: no ve un puerto que escribe sin extender la marca; un `Pick` de un puerto pierde la marca; un `x as T` con `T` genérico fuera de `application/`; un `declare` que promete un `Permit`; dentro de `policies/` y `tests/support/` no mira las aserciones; un adaptador que ignora el permiso. Sin archivos en `src/backend/application/ports/` no arma ningún programa. Lo corre `npm run check:forbidden`. | — |
| `check-forbidden/operation-authorization-types.ts` | Piezas de `operation-authorization.ts`: preguntas sobre tipos (si un tipo lleva la marca, si un miembro toma el permiso de una acción, si un tipo contiene un `Permit`). Usa el verificador de TypeScript, no el texto. No es un comando. | — |
| `check-tla-shape.ts` | Revisa la forma de cada modelo de `tla-ts` que recibe (015 T034). Imprime una línea `<modelo>\t<problema>` por falla. Sale con 0, con 1 si hay problemas o con 2 sin argumentos o con un archivo ilegible. Su lógica está en `check-tla-shape/`. | `node scripts/check-tla-shape.ts <modelo>...` (lo corre `dev/test-tla.sh`) |
| `check-tla-shape/model-shape.ts` | Piezas de `check-tla-shape.ts`. Revisa las sentencias de un modelo: sin imports ni otras vías de exportación, y con al menos una acción y un invariante o propiedad. No es un comando. | — |
| `check-tla-shape/export-kind.ts` | Piezas de `check-tla-shape.ts`. Decide si una función exportada es acción, comprobación o restricción. Refleja cómo lee las exportaciones `tla-ts` 0.0.22: al subir de versión se revisa junto con `dev/tla-evidence.awk`. No es un comando. | — |
| `test-inventory.ts` | Lista los símbolos exportados y los métodos públicos de `src/`, busca las pruebas que los nombran y reescribe la tabla entre las marcas de `documentation/TEST_MATRIX.md`. Su lógica está en `test-inventory/`. | `npm run test:inventory` |
| `mutation-score.ts` | Lee el reporte JSON de Stryker y compara el score de cada capa con su umbral y con su base. Con `--write-baseline`, una corrida aprobada actualiza la base. Ver «Mutación». | `npm run test:mutation` (corre Stryker y después este control) |
| `typecheck.ts` | Corre `tsc --noEmit` por cada configuración. Una configuración sin archivos todavía se avisa y se omite. | `npm run typecheck` |
| `build-sidecars.ts` | Empaqueta `core`, `engine` y cada `*.worker.ts` de `src/backend/` con esbuild, en una carpeta plana: `core.js`, `engine.js`, `<nombre>.worker.js` y un `package.json` con `"type": "module"`, para que Node los cargue aunque la carpeta se copie fuera del repo. Sin opciones, la salida es `dist/backend/` de la raíz. Con `--out-dir=<ruta absoluta>`, va a esa carpeta, que solo se reemplaza si no existe, está vacía o tiene únicamente salida propia (ver `sidecar-bundle/out-dir.ts`); si hay algo ajeno, falla sin tocar la salida. Sale con 0 y lista en stdout las rutas escritas; con 1 y `build-sidecars: <código>: <detalle>` en stderr si el empaquetado o la escritura fallan; con 2 si un argumento no sirve o la ruta no es absoluta. Lo llama `dev/build.sh`. | `npm run build:sidecars [-- --out-dir=<ruta absoluta>]` |
| `sidecar-bundle/names.ts` | Piezas de `build-sidecars.ts`: la regla única de nombres de salida (`core.js`, `engine.js`, `<nombre>.worker.js`, `package.json`). La usan `entries.ts` y `out-dir.ts`: solo se toca lo que esta regla reconoce. No es un comando. | — |
| `sidecar-bundle/entries.ts` | Piezas de `build-sidecars.ts`: la lista de entradas (los dos procesos y cada `*.worker.ts` de `src/backend/`). Rechaza un nombre repetido (`SIDECAR_DUPLICATE_ENTRY`) y un hilo cuyo nombre no cumple `names.ts` (`SIDECAR_BAD_ENTRY_NAME`). No es un comando. | — |
| `sidecar-bundle/build.ts` | Piezas de `build-sidecars.ts`: llama a esbuild, deja `better-sqlite3` afuera y reemplaza `thread-stream` para que un transporte de pino falle con código fijo. Después recupera una corrida cortada y reemplaza la salida (ver `out-dir.ts`). No es un comando. | — |
| `sidecar-bundle/out-dir.ts` | Piezas de `build-sidecars.ts`: decide si una carpeta de salida es propia (sin seguir enlaces simbólicos ni borrar carpetas enteras). Escribe el conjunto nuevo en la carpeta hermana `.<carpeta>.dbm-new` y lo cambia por la salida con dos `rename`; la anterior pasa a `.<carpeta>.dbm-old` y se vacía archivo por archivo. `recoverOutDir` termina o deshace un cambio cortado en la corrida siguiente. Nunca borra algo ajeno. No es un comando. | — |
| `vitest-project.ts` | Corre un proyecto de Vitest. Un proyecto sin pruebas avisa y sale con 0. | `npm run test`, `test:native`, `test:integration`, `test:contract`, `test:chaos`, `test:bench`, `test:coverage` |
| `component-tests.ts` | Corre `ng test` con cobertura (umbrales en `angular.json`) para las pruebas de componentes de `src/frontend/`. Hoy corre las de la primera pantalla (`app.spec.ts` y `main.spec.ts`). Sin ningún `.spec.ts` ahí, avisa y sale con 0. | `npm run test:components` |
| `quality-thresholds.ts` | Umbrales de cobertura y de mutación por capa (§16.8). No es un comando: lo importan `mutation-score.ts` y la configuración de cobertura. | — |
| `vitest-projects.ts` | Lista de proyectos de Vitest, fuente única. No es un comando. | — |
| `mutation-score/` | Piezas de `mutation-score.ts`: `baseline.ts` lee, sube y escribe la base, `score.ts` calcula el score por capa, `runtime.ts` decide si un archivo tiene código de ejecución, `scope.ts` lee qué archivos tuvo Stryker en su entrada y `completeness.ts` decide si el reporte vale como corrida de la capa entera: trae todos sus archivos con código (o los tuvo en sus globs `mutate`) y ningún archivo de la capa cambió después de escribirse el reporte. Un hueco de esos hace fallar la capa. No es un comando. | — |
| `mutation-score/layers.ts` | Capas que se pueden mutar de a una (`MUTATION_LAYERS`, las de `quality-thresholds.ts` con mínimo de mutación). Acá viven también `MUTATE` (los globs `mutate` de Stryker), `mutatedFiles` (los archivos que casan con unos globs) y `unownedFiles` (los que la corrida completa muta y ninguna capa cubre), para que todos vean la misma lista. `mutationLayer` valida el nombre y lanza si no existe; `layerMutate` reubica los globs `mutate` de `stryker.config.mjs` en la carpeta de la capa; `hasMutableFiles` dice si la carpeta tiene algo que Stryker mutaría. Solo usa módulos de Node, porque lo carga `stryker.config.mjs` y el trabajo `detect` de `nightly.yml`, que no corre `npm ci`. No es un comando. | — |
| `mutation-layers.ts` | Imprime, una por línea, las capas que acepta `make test-mutation LAYER=<capa>`. Sin opciones, todas las de `mutation-score/layers.ts`; con `--with-code`, solo las que tienen algún archivo mutable. `test-mutation.sh` valida la capa con la primera forma y `nightly.yml` arma su matriz con la segunda. Si un archivo mutable de `src/` no está en ninguna capa, nombra el archivo en stderr, no imprime capas y sale con `1`. Cualquier otra opción sale con `2`. | `node scripts/mutation-layers.ts [--with-code]` |
| `vitest-reporters/skipped-tests.ts` | Reporter de Vitest. Una prueba salteada o pendiente por su propio código hace fallar la corrida (código 1) y se lista en stderr. Lo carga `vitest.config.ts`. | Cada corrida de Vitest |
| `tooling/files.ts` | Recorrido de archivos, rutas con `/` y extensiones, compartidos por los controles. No es un comando. | — |
| `eslint/throws-type-processor.ts` | Procesador de `check:docs`. Descarta solo los avisos de `tsdoc/syntax` sobre las llaves de `@throws {Tipo}`; el resto de la sintaxis TSDoc se sigue revisando. No es un comando. | — |
| `eslint/restricted-syntax.ts` | Selectores de `no-restricted-syntax` que arma `eslint.config.js`: identificadores fuera de ASCII, copias acumulativas (spread, `concat`, `Object.assign`, `new Set` o `new Map` de un spread, `toSorted` y similares) en bucles, callbacks y métodos por trozo de un stream, y `shift()`, `unshift()` o `splice(0, n)` en bucles. Ver «Reglas de sintaxis». No es un comando. | — |
| `eslint/on-push.ts` | Selectores de `no-restricted-syntax` que exigen `OnPush` en cada `@Component`. Ver «Componentes de `shared-ui`». No es un comando. | — |
| `eslint/async-throws.ts` | Decora la regla `jsdoc/require-throws` de `eslint-plugin-jsdoc` para que también mire las funciones async: una que lanza sin `@throws` falla `check:docs`. No es un comando. | — |
| `eslint/no-literal-text.ts` | Regla `dbm/no-literal-text` (`DBM_PLUGIN`, que `eslint.config.js` registra). Revisa las plantillas, los metadatos `host` y los campos de texto de `src/frontend/`. Ver «Textos visibles». No es un comando. | — |
| `eslint/template-text.ts` | Piezas de `no-literal-text.ts`: lee plantillas y expresiones con el parser de `@angular/compiler` y decide qué texto se ve. Tiene la lista blanca (sin letras pasa) y los nombres que muestran texto. No es un comando. | — |
| `eslint/template-parser.ts` | Parser de ESLint para los `.html` (`TEMPLATE_PARSER`): devuelve un programa vacío para que ESLint acepte el archivo y la regla lea el texto con `@angular/compiler`. No es un comando. | — |
| `eslint/css-content.ts` | Piezas de `no-literal-text.ts`: el texto que dibuja `content` en los `styles` en línea. Lee CSS con expresiones regulares, porque es texto plano (L-010). No es un comando. | — |

`npm run verify` encadena lint, typecheck, `depcruise`, `knip`, `check:forbidden`, `test:coverage` (las pruebas unitarias y las nativas juntas, con los umbrales de §16.8; sin las nativas, el código que carga `better-sqlite3` contaría como 0 %), `test:components` y `test:inventory`. Ya no llama a `test` ni a `test:native` por separado. La cobertura excluye `src/frontend/**` (la mide `test:components`) y `src/backend/tla-tsTest/**` (lo comprueba `make test-tla`); el inventario y Stryker también excluyen `tla-tsTest/`. `depcruise` usa `.dependency-cruiser.cjs` y el lint usa `eslint.config.js`. `check:docs` no está en esa cadena: `make verify` lo corre aparte (ver «Control de documentación»).

## Mutación

| Archivo | Qué hace | Cómo se corre |
|---|---|---|
| `dev/test-mutation.sh` | Mutación por lenguaje (001 T034, 015 T010). Sin argumento toma `ts`, que corre `npm ci` y `npm run test:mutation`. `go`, `java` y `rust` fallan con `pending.sh` y la tarea que los habilita. `--ready` imprime, uno por línea, un par `ts <capa>` por cada capa de TypeScript con archivos mutables, y el nombre de los lenguajes sin capas que ya tienen mutación (hoy ninguno); lo lee `nightly.yml`. Con un archivo mutable fuera de toda capa, falla con `1` y lo nombra. | `make test-mutation [LANG_TARGET=<lenguaje>] [LAYER=<capa>]` |
| `../vitest.mutation.config.ts` | Configuración de Vitest que usa Stryker (`stryker.config.mjs`): la del repositorio sin `tests/unit/tooling/`. | No se corre sola: la carga Stryker |
| `mutation-baseline.json` | Base versionada: por capa, el último puntaje aprobado. Hoy está vacía (`{}`), así que solo rigen los mínimos. | No se corre: lo lee `mutation-score.ts` |

**Por qué sin `tests/unit/tooling/`.** Esas pruebas revisan `scripts/` y el repositorio entero, no el código que se muta. Dentro del sandbox de Stryker ven una copia incompleta e instrumentada. Ninguna importa código que se mute, y `tests/unit/tooling/mutation-config.test.ts` lo comprueba.

**Por capa.** La corrida completa de TypeScript tarda casi 3 horas con 4 núcleos (medido en 001 T034). Los mutantes estáticos, los valores que se calculan al cargar el módulo, corren toda la suite. Para no esperar la corrida entera, se puede mutar una capa:

```bash
make test-mutation LANG_TARGET=ts LAYER=lib
scripts/dev/test-mutation.sh ts lib
```

- `test-mutation.sh` pasa la capa en la variable `DBM_MUTATION_LAYER`. `stryker.config.mjs` la lee y reubica sus globs en la carpeta de la capa, con las mismas exclusiones y la misma suite. `mutation-score.ts` la lee y evalúa solo esa capa. El script borra `DBM_MUTATION_LAYER` del entorno al empezar: una variable exportada por otra herramienta no vuelve parcial una corrida completa.
- `LAYER`, `LANG_TARGET` y `ENGINE` cuentan solo si se pasan en la línea de comandos de `make`. Una variable de entorno con ese nombre no cambia la corrida.
- Las capas válidas son las que lista `node scripts/mutation-layers.ts`. Una capa desconocida falla: `test-mutation.sh` y el Makefile la rechazan con `2`, y si `DBM_MUTATION_LAYER` llega sin pasar por ellos, `stryker.config.mjs` y `mutation-score.ts` lanzan error.
- `LAYER` solo vale con `ts`. Con `go`, `java` o `rust` sale con `2`, porque esos lenguajes no se parten por capa.
- Una capa válida sin archivos mutables avisa con `AVISO` y sale con `0`, sin lanzar Stryker.
- Un archivo mutable de `src/` que no está en ninguna capa hace fallar toda corrida (completa, por capa y `--ready`) antes de lanzar Stryker, y el mensaje lo nombra. Sigue fallando hasta que se lo ponga en una capa de `scripts/quality-thresholds.ts` o se lo excluya de `MUTATE`.
- Con `LAYER`, `mutation-score.ts` avisa `AVISO: corrida parcial` en su salida y evalúa solo esa capa: su «ok» no vale como corrida completa.
- Para subir la base de esa capa, corré primero la mutación de la capa y después, dentro del contenedor `dev`, `DBM_MUTATION_LAYER=<capa> node scripts/mutation-score.ts --write-baseline`. Solo reescribe la clave de esa capa, y solo si la capa aprueba. Versioná `scripts/mutation-baseline.json`.

**Regla de «no bajar» (015 FR-012).** Cada capa medida tiene que llegar a su mínimo y a su base. El mínimo se compara sin redondear: 79,996 % no llega a 80 %. La base se compara con el puntaje redondeado a dos decimales, igual que se guarda, para que la corrida que la escribió vuelva a pasar. El archivo de la base tiene que existir: una prueba lo exige.

**Corrida completa.** Un reporte vale como corrida de una capa solo si trae todos los archivos de la capa que tienen código y si el código no cambió después de escribirse el reporte. Si no, la capa falla aunque su score llegue al mínimo. Una capa sin mutantes válidos, pero con mutantes `Ignored` o con error de compilación o de ejecución, falla: la corrida no midió nada. Una capa sin mutantes de ningún tipo solo avisa.

Para subir la base, corré la mutación con la bandera y versioná el archivo:

```bash
docker compose -f docker/compose.yaml run --rm dev bash scripts/dev/npm-run.sh test:mutation -- --write-baseline
```

- Solo escribe si todas las capas aprueban.
- Nunca baja un valor. Una capa sin puntaje conserva el suyo.
- Sin la bandera, avisa qué capas superan su base.
- No edites la base a mano para que pase una corrida: agregá pruebas.

## Control de documentación (`check:docs`)

**Qué exige.** Toda función, método, constructor, clase y función flecha o expresión con nombre de `src/`, `scripts/` y de los `.ts` y `.js` de la raíz lleva TSDoc: resumen, `@param` y `@returns` con descripción, `@throws` si la función lanza, y sintaxis TSDoc válida. Cuentan también los privados y los anidados. Quedan fuera las pruebas (`tests/` y `src/**/*.spec.ts`) y los modelos de `src/backend/tla-tsTest/`; la lista está en `eslint.docs.config.js`.

**Por qué aparte.** `check:docs` corre `eslint --config eslint.docs.config.js --no-inline-config`, no `npm run lint`. Así el código puede pasar `lint` antes de que `doc-writer` escriba su documentación. `npm run verify` no lo incluye: `make verify` lo corre como paso propio, después de `npm run verify`, y si uno de los dos falla el otro igual se informa.

**No se apaga con comentarios.** `--no-inline-config` ignora las directivas `eslint-disable` del código. Una excepción va en `eslint.docs.config.js`, con su motivo escrito junto a la regla o al alcance, y pasa por revisión antes de fusionar. No se pide con un comentario en el código.

**Omitirlo con `SKIP_DOCS=1`.** `make verify SKIP_DOCS=1` salta `check:docs` con un aviso que dice que la verificación no es completa. Solo sirve en el árbol de un experto del equipo: el resultado integrado se verifica con `make verify` completo, sin la variable. En CI la variable es falla. `scripts/dev/check-docs.sh` también falla si un archivo de `.github/` que no es `.md` nombra `SKIP_DOCS`, asigna `CI` o `GITHUB_ACTIONS`, o los borra, porque así no se puede evadir desde la CI.

**Herencia.** Una etiqueta suelta como `@override` no reemplaza la documentación: el método sobrescrito sigue sin contrato. La herencia se escribe con `{@inheritDoc Clase.método}`, que copia el contrato entero, así que ese bloque no repite parámetros, retorno ni errores. Las reglas están en `eslint.docs.config.js`.

**Generadores.** Un generador documenta lo que produce con `@yields`, con descripción. `tsdoc.json`, en la raíz, define esa etiqueta para `tsdoc/syntax`, porque TSDoc no la trae.

**Parámetros de tipo.** Se documentan con `@typeParam`. `@template` es de JSDoc y `tsdoc/syntax` lo rechaza.

## Workspace de Rust

**Cuándo corre.** `verify.sh` busca las raíces de workspace: cada `Cargo.toml` del producto que no tiene otro `Cargo.toml` en una carpeta padre (hoy, `src/backend/shell/`). Por cada una corre `verify-rust.sh` y `check-docs.sh --rust-root`. Sin ningún `Cargo.toml`, avisa que omite Rust. Con `src/` ya creado, si existe `src/backend/shell/` y falta su `Cargo.toml`, `make verify` falla.

**Qué corre sin `--docs`** (`make verify`): `cargo fmt --check` y `cargo deny` (en paralelo), `check-rust.py check`, `cargo clippy` con advertencias como error (los lints de documentación van en `allow`, así que no bloquean acá), `cargo test --tests` y `check-rust.py tests`.

**Qué corre con `--docs`** (dentro de `check:docs`): `cargo clippy` con los lints de documentación en `forbid` y `cargo test --doc`. Un `#[allow]` en el código no los apaga.

**`SKIP_DOCS=1`** omite solo la parte `--docs`, porque `check-docs.sh` sale antes de llegar a las raíces de Rust. El resto de los controles de Rust corre igual.

**Configuración permitida (`check`).** Es una lista de lo permitido, no de lo prohibido. En el workspace y en sus carpetas padre dentro del repo, todo archivo que cargo, clippy, rustfmt o rustup leen está prohibido, salvo `rust-toolchain.toml`. Ese archivo solo puede tener `[toolchain]` con `channel` igual al `RUST_VERSION` de `docker/dev/tools.lock`, y además `components` y `profile`. Un `.cargo/config` o `config.toml`, `clippy.toml` o `rustfmt.toml` hace fallar el control: puede cambiar banderas o apagar un lint. `[workspace] exclude` también falla.

**Miembros y grafo (`check`).** Todo `Cargo.toml` del shell es miembro del workspace, sin `exclude` ni workspaces anidados, y cada paquete propio lleva `publish = false`. Las dependencias salen del grafo de `cargo metadata --locked` (así que hace falta el `Cargo.lock` al día), más las declaradas por `path`. Un crate de `crates/` no puede alcanzar Tauri, `wry` ni `tao`, un crate de la app ni un driver de motor, ni directo ni transitivo.

**Licencias (`licenses`).** Las licencias de `scripts/rust/deny.toml` tienen que ser iguales a `allow-licenses` de `.github/workflows/ci.yml`. Una excepción por crate tampoco puede permitir una licencia que CI no permite. `verify.sh` lo corre siempre.

**Compilación de la UI.** `verify.sh` compila la UI de Angular una vez (`ng build`) antes de los controles de Rust, si existe `src/backend/shell/Cargo.toml`. `tauri::generate_context!` lee `dist/frontend/browser`, y sin esa carpeta clippy y `cargo test` no compilan. `npm run build` (`scripts/dev/build.sh`) hace ese paso y después el `cargo build --release` del shell.

**Un crate nuevo** cumple esto:

1. Si es genérico (un módulo de `lib`, FR-042), va en `src/backend/shell/crates/<nombre>/` y es miembro del workspace. Los crates de la app van fuera de `crates/` (por ejemplo, `app-crates/`).
2. Tiene su `Cargo.toml` con `publish = false`. `check-rust.py check` lo exige.
3. Su `[lints]` trae solo `workspace = true`. `check-rust.py` exige esa tabla exacta.
4. No tiene `deny.toml` propio: `verify-rust.sh` usa `scripts/rust/deny.toml`.
5. El `Cargo.lock` del workspace va commiteado. Los comandos corren con `--locked`, así que sin lock al día fallan.
6. Tiene `README.md` con texto y al menos una prueba que corra (`#[test]` en el crate o en su `tests/`), sin `#[ignore]`.
7. No depende de `tauri`, `wry` ni `tao`, ni de un crate de la app, ni directa ni renombrada ni heredada del workspace.

**`#[doc(hidden)]` (`check`).** Se rechaza en todo `.rs` del workspace (regla `doc-hidden`). El atributo saca el ítem de la documentación, y así `missing_docs` no lo pide. También cuenta dentro de `cfg_attr(…, doc(hidden))`. El control es léxico (`dev/rust_hidden.py`) y ante la duda rechaza: documentá el ítem en lugar de ocultarlo.

**Tabla de lints.** Copiá `scripts/rust/workspace-lints.toml` tal cual en el `Cargo.toml` del workspace: las tablas `[workspace.lints.rust]` y `[workspace.lints.clippy]`. `check-rust.py check` falla si falta una clave o si su nivel difiere. El workspace puede sumar lints, pero solo en `deny` o `forbid`. Si cambia la fuente, cambiá también el `Cargo.toml` en el mismo cambio, o el control falla.

## Go

| Archivo | Qué hace | Cómo se corre |
|---|---|---|
| `iamcheck/` | Análisis estático de las políticas IAM de `infra/aws/` (015 T037): rol de publicación, confianza, bucket y clave KMS. Sin plan ni credenciales. Su alcance, sus códigos de salida y cómo sumar una acción están en [`iamcheck/README.md`](iamcheck/README.md). | `make verify` (lo corre `dev/verify.sh`, con su `go test ./...`); suelto: `cd scripts/iamcheck && go run . ../../infra/aws` |

## Shell y Python

| Archivo | Qué hace | Cómo se corre |
|---|---|---|
| `dev/verify.sh` | Controles de la etapa: actionlint, terraform, shellcheck, lecciones, instalación de npm, guarda de AWS, Spec-kit, archivos congelados y, si hay `package.json`, `npm run verify`. Si existe el shell de Tauri, compila la UI una vez antes de Rust. Por cada raíz de Rust corre `verify-rust.sh` (ver «Workspace de Rust»). Seguridad (015 T027): gitleaks sobre la historia y el árbol de trabajo (obligatorio), y OSV-Scanner sobre cada `package-lock.json` del producto; cada uno con sus pruebas (`test-secrets-scan.sh` y `test-osv-scan.sh`, más sus versiones adversariales). | `make verify` |
| `dev/osv-scan.sh` | Vulnerabilidades conocidas de los `package-lock.json` con OSV-Scanner (015 T027, FR-018). Usa la base sin conexión de OSV en `/cache/osv-scanner` (o en `DBM_OSV_DB_DIR`) y la actualiza en cada corrida: baja unos 220 MB la primera vez y después solo si cambió. Falla ante cualquier vulnerabilidad sin excepción, sin red, sin base o con un lock ilegible. No agrega ninguna excepción. Ver «Excepciones de OSV-Scanner». | `bash scripts/dev/osv-scan.sh [--cached-db] <lock>...` (lo corre `make verify`; `--cached-db` solo lo usan las pruebas) |
| `dev/osv-config.py` | Valida el `osv-scanner.toml` junto a cada lock con el contrato de «Excepciones de OSV-Scanner»: `id`, `ignoreUntil` y `reason` obligatorios, sin claves extra y sin `ignore` ni `vulnerability` en `PackageOverrides`. Si un archivo no cumple, `osv-scan.sh` analiza sin ninguna excepción. | — (lo llama `osv-scan.sh`) |
| `dev/test-osv-scan.sh` | Prueba de `osv-scan.sh` con una base de ejemplo que trae un aviso inventado (`DBM-TEST-0001` sobre `dbm-fixture-vulnerable`). Comprueba que falle ante la versión vulnerable, que pase con la corregida, que una excepción vigente pase y una vencida falle, y que falle sin base, sin red, sin lock o sin `osv-scanner`. No depende de la red ni de las vulnerabilidades reales de hoy. | Lo corre `make verify` |
| `dev/test-osv-scan-adversarial.sh` | Prueba adversarial de `osv-scan.sh` (015 T027): excepciones fuera del contrato (`id`, `ignoreUntil` y `reason`), bases y locks dañados o de otro ecosistema, códigos de salida de OSV-Scanner distintos de 0 y 1 (siempre son falla), variables de entorno que no cambian la base ni la configuración, y que el override de `minimatch` de `package.json` sea el que aplica el lock. Usa una base local y un `osv-scanner` de mentira; no depende de la red. | Lo corre `make verify` |
| `dev/secrets-scan.sh` | Búsqueda de secretos con gitleaks (015 T027, FR-018) sobre la historia de Git y sobre el árbol de trabajo (archivos versionados con sus cambios y archivos nuevos que Git no ignora). El árbol se copia a una carpeta temporal y se analiza como un repo de un solo commit. El valor hallado sale tapado (`--redact`). Configuración: `.gitleaks.toml`. | `bash scripts/dev/secrets-scan.sh [raíz]` (lo corre `make verify` con la raíz `.`) |
| `dev/check-gitleaksignore.sh` | Revisa `.gitleaksignore` antes de gitleaks. Acepta líneas vacías, comentarios (`#`) y huellas con commit (`commit:archivo:regla:línea`, con el commit en 40 o 64 caracteres hexadecimales). Cualquier otra línea falla y el mensaje dice cuál: una huella sin commit tapa ese valor en el presente y en commits futuros, así que la excepción va en `.gitleaks.toml`, acotada por ruta y valor. El comentario `gitleaks:allow` no cuenta (gitleaks corre con `--ignore-gitleaks-allow`). No tiene prueba propia: la cubren `test-secrets-scan.sh` y `test-secrets-scan-adversarial.sh`. | `bash scripts/dev/check-gitleaksignore.sh <archivo>` (lo corren `secrets-scan.sh` y el job `secrets-scan` de `ci.yml`) |
| `dev/test-secrets-scan.sh` | Prueba de `secrets-scan.sh` con repos temporales y el `.gitleaks.toml` real. Un secreto falso sembrado falla en un archivo nuevo, en uno commiteado, en uno borrado pero presente en la historia y en un cambio sin commitear; un repo limpio, un archivo ignorado y la excepción acotada pasan. Las claves se arman por partes para que el propio archivo no dispare gitleaks. | Lo corre `make verify` |
| `dev/test-secrets-scan-adversarial.sh` | Prueba adversarial de `secrets-scan.sh` (015 T027): formas en que un secreto pasaría en verde sin que gitleaks lo mire (comentario `gitleaks:allow`, huellas de `.gitleaksignore` sin commit, atributos de Git que ocultan el contenido, binarios, variables `GIT_*` que git exporta a los hooks), que el control no escriba en el repo que analiza, y casos que tienen que pasar (nombres difíciles, repo sin commits, *worktree*, archivo ignorado agregado con `-f`). Usa repos temporales con el `.gitleaks.toml` real; las claves se arman al correr. | Lo corre `make verify` |
| `dev/build.sh` | Compila la UI de Angular (`ng build`) y, después, el shell Tauri en release (`cargo build --release --locked`). Sin `src/backend/shell/Cargo.toml` falla con el aviso de tarea pendiente (`pending.sh`). | `npm run build` |
| `dev/npm-run.sh` | Instala con `npm ci --ignore-scripts` y, si se le pasa un nombre, corre ese script de npm. | `make test-unit` (usa `npm-run.sh test`) |
| `dev/npm-install-scripts.allow` | Lista de paquetes que sí pueden correr sus scripts de instalación. Lo lee `npm-run.sh`. | No se corre: lo consume `npm-run.sh` |
| `dev/check-lessons.py` | Valida la sección «Lecciones aprendidas» de `CLAUDE.md`. | `python3 scripts/dev/check-lessons.py CLAUDE.md` |
| `dev/check-progress.py` | Valida el campo «Reescritura» de `documentation/PROGRESS.md` (015 FR-034). Reconoce encabezados y bloques de código según CommonMark. Ver «Campo «Reescritura»». | `python3 -I scripts/dev/check-progress.py documentation/PROGRESS.md` (lo corre `make verify`) |
| `dev/test-check-progress.sh` | Prueba de `check-progress.py`: copia el `PROGRESS.md` real, le suma o cambia entradas y compara el código de salida. | Lo corre `make verify` |
| `dev/test-check-progress-adversarial.sh` | Prueba adversarial de `check-progress.py` (015 T025 (d)): formas con las que una entrada nueva podría escapar del control (encabezado con otro nivel o con sangría, BOM, CRLF, bloque `~~~` o sin cerrar, rangos y tareas escritos de otra forma) y entradas correctas que el control no tiene que rechazar. Sale con 1 si algún caso no se comporta como se espera. | Lo corre `make verify` |
| `dev/check-speckit.sh` | Revisa la instalación versionada de Spec-kit. | Lo corre `make verify` |
| `dev/check-frozen.sh` | Verifica los hashes de los archivos congelados de la especificación. | Lo corre `make verify` |
| `dev/check-docs.sh` | Control de documentación de `make verify`: corre `npm run check:docs`, rechaza `SKIP_DOCS` en CI y, con `SKIP_DOCS=1` fuera de CI, se omite con un aviso. Con `--rust-root <carpeta>` (una por workspace de Rust) corre además `verify-rust.sh --docs` ahí, y `SKIP_DOCS=1` omite esa parte también. Su guarda lee todo `.github/` salvo los `.md`. | Lo corre `make verify`; `make verify SKIP_DOCS=1` lo omite |
| `dev/verify-rust.sh` | Controles de un workspace de Rust, en la carpeta de su `Cargo.toml`. Sin `--docs`: `cargo fmt --check`, `cargo deny`, `check-rust.py check`, `cargo clippy` con advertencias como error (los lints de documentación apagados), `cargo test` y `check-rust.py tests`. Con `--docs`: `cargo clippy` con los lints de documentación en `forbid` y `cargo test --doc` (solo en los miembros con biblioteca; sin ninguno, imprime un AVISO). El entorno pasa por una lista de variables permitidas (CARGO_HOME, CARGO_TARGET_DIR, CARGO_NET_OFFLINE, CARGO_HTTP_CAINFO, CARGO_HTTP_PROXY, RUSTUP_HOME); las demás de cargo, rustc, rustup y clippy se borran. | Lo corre `verify.sh` por cada raíz de Rust; `check-docs.sh --rust-root` lo corre con `--docs`. Uso: `bash scripts/dev/verify-rust.sh <carpeta con Cargo.toml>` |
| `dev/check-rust.py` | Controles del workspace. `check <workspace> <lints.toml>`: `[workspace.lints]` trae la tabla de `scripts/rust/workspace-lints.toml` entera e igual y solo suma lints en `deny` o `forbid`; cada miembro tiene `[lints] workspace = true`; la configuración de cargo, clippy, rustfmt y rustup sigue la lista permitida; el grafo y `crates/` siguen las reglas de «Workspace de Rust». `tests <workspace>`: compila las pruebas y falla si un crate de `crates/` no tiene ninguna prueba que corra o si hay una `#[ignore]`. `doc-flags <lints.toml> allow` o `forbid`: imprime las banderas de los lints de documentación. `licenses <ci.yml> <deny.toml>`: las licencias de `deny.toml` son las de `allow-licenses` de `ci.yml`. Sale con 2 si un tope se agota o una forma no sirve. Rechaza `#[doc(hidden)]` (regla `doc-hidden`, ver «Workspace de Rust»). | Lo llama `verify-rust.sh` (`check`, `tests`, `doc-flags`) y `verify.sh` (`licenses`). Uso: `python3 scripts/dev/check-rust.py check <workspace> scripts/rust/workspace-lints.toml` |
| `dev/rust_hidden.py` | Piezas de `check-rust.py check`: busca `#[doc(hidden)]` en los `.rs` del workspace con un analizador léxico, no con el parser de rustc (L-010). Reconoce comentarios anidados, cadenas, bytes, crudas, caracteres, lifetimes e identificadores crudos. Rechaza todo atributo que nombre `doc` y después `hidden`, también dentro de `cfg_attr`. No es un comando. |
| `dev/rust_manifests.py` | Lectura de los manifiestos para `check-rust.py`: `cargo metadata --locked` (el grafo que cargo resuelve, con las dependencias), un lector de TOML para las tablas de lints y de las configuraciones, y el informe de violaciones. No es un comando. |
| `dev/rust_config.py` | Piezas de `check-rust.py check`: la lista permitida de configuración de cargo, clippy, rustfmt y rustup (`rust-toolchain.toml` con el canal de `tools.lock`), `[workspace] exclude` y que todo `Cargo.toml` del workspace sea miembro. No es un comando. |
| `dev/rust_layout.py` | Piezas de `check-rust.py`: revisa `crates/` (cada subcarpeta es un crate miembro con `README.md` con texto; no hay archivos sueltos; ningún crate depende de Tauri, `wry`, `tao` ni de un crate de la app ni de un driver), el grafo (`publish = false`, paquetes locales que son miembros) y las pruebas (`tests`). No es un comando. |
| `dev/rust_licenses.py` | Piezas de `check-rust.py licenses`: lee `allow-licenses` de `ci.yml` sin parser de YAML y compara con `deny.toml`. No es un comando. |
| `dev/rust_singletons.py` | Piezas de `check-rust.py check`: rechaza en los `.rs` del workspace `static mut`, `lazy_static!` y un `static` con mutabilidad interior, con el analizador léxico de `rust_hidden.py`. No tiene excepciones: la instancia única se crea en `main` y se inyecta. Ver «Singletons globales». No es un comando. |
| `rust/workspace-lints.toml` | Fuente única de `[workspace.lints]`, con las tablas `rust` y `clippy`. `forbid` rige siempre; `warn` son los lints de documentación, que `check:docs` sube a `forbid`. Se copia tal cual en el `Cargo.toml` del workspace. No es un comando. |
| `rust/deny.toml` | Configuración de `cargo-deny`: una vulnerabilidad de RustSec, un crate retirado (`yanked`) o sin mantenimiento hace fallar; las licencias son las de `allow-licenses` de `ci.yml`; sin comodines de versión; solo crates.io. `verify-rust.sh` la pasa con `--config`, así el workspace no lleva copia propia. No es un comando. |
| `dev/e2e-web.sh` | Prueba web en Chromium (015 T022, FR-030). Antes de levantar nada, falla si el puerto de `DBM_WEB_BASE_URL` ya está ocupado: un servidor ajeno no puede pasar por el suyo, y también falla si el host no se resuelve (la dirección está mal). Pasa al servidor el puerto de `DBM_WEB_BASE_URL` (`--port`), así `ng serve` escucha donde la prueba lo busca. Después levanta `npm run dev:web` en su propio grupo de procesos, espera a que responda, corre `npm run test:e2e:web` y siempre baja el servidor (SIGTERM y, si hace falta, SIGKILL). El log del servidor queda en `reports/dev-web/server.log`. Exige `DBM_CHROMIUM`, así que solo corre en la imagen `e2e`. | `make test-e2e-web`. `npm run test:e2e:web` solo corre Playwright: no levanta el servidor. |
| `dev/test-e2e-web-oracle-adversarial.sh` | Prueba del oráculo de `tests/e2e/web-shell.spec.ts`. Sirve cuatro páginas, cada una con una falla sembrada (`console.assert` fallido, error de consola a 1,5 s de la carga, rechazo sin atrapar, worker que escribe un error, lanza y pide un recurso inexistente), y exige que la prueba del renderer falle en cada una. Si una pasa, el oráculo no detecta esa falla. Exige `DBM_CHROMIUM` (sale con 2 si falta). | Lo corre `make test-e2e-web` después de `dev/e2e-web.sh`. `make verify` no lo corre. |
| `dev/test-e2e-web.sh` | Prueba de `e2e-web.sh` con proyectos npm falsos: servidor que responde, falta de Chromium y log del servidor. | Lo corre `make verify` |
| `dev/check-claude-deny.py` | Control de permisos de Claude Code (015 FR-031, T022). Verifica que `.claude/settings.json` bloquee los comandos de publicación y firma de `claude-deny.required`, y que los del ciclo de autocorrección sigan permitidos. La lista tiene que traer al menos una línea `deny` de publicación, una `deny` de firma y un control positivo `allow`: una lista vacía o incompleta no aprueba. Imprime una línea por falla. | `python3 scripts/dev/check-claude-deny.py .claude/settings.json scripts/dev/claude-deny.required` (lo corre `make verify`) |
| `dev/claude-deny.required` | Lista de comandos que compara el control de arriba. Cada línea tiene el tipo (`deny` o `allow`), la categoría y el comando de ejemplo, separados por barras verticales. Para sumar un comando de publicación o firma, agregalo acá y su regla en `.claude/settings.json` en la misma fusión. | No se corre: lo lee `check-claude-deny.py` |
| `dev/test-check-claude-deny.sh` | Prueba de `check-claude-deny.py`: un `settings.json` completo pasa y cada falla sembrada tiene que fallar. | Lo corre `make verify` |
| `dev/check-chromium-pin.py` | Compara `CHROMIUM_VERSION` de `docker/dev/tools.lock` con la versión de Chromium que espera `@playwright/test` (`browserVersion` en `node_modules/playwright-core/browsers.json`). Falla si difieren, porque Playwright solo garantiza el protocolo con la versión que trae. Acepta el valor entre comillas simples o dobles. Falla si un nombre se asigna dos veces en `tools.lock`: el shell se queda con la última asignación y quien lee el archivo ve la primera. | Lo corre `make verify` si existe `node_modules/playwright-core/browsers.json`; si no, avisa que lo omite |
| `dev/test-check-chromium-pin.sh` | Prueba de `check-chromium-pin.py`: la versión igual pasa, y la distinta o la ausente fallan. | Lo corre `make verify` |
| `dev/test-tla.sh` | Modelos de `tla-ts` de `src/backend/tla-tsTest/` (015 T034, FR-043). Controla la ubicación, los nombres y la cabecera de cada `*.tla.ts`, y corre cada uno con `-noGenerateSpecTE -workers 1 -checkDeadlock -strictThrows`, en paralelo. Los fixtures tienen que dar su código esperado y los modelos reales, 0. Además exige la forma permitida (`check-tla-shape.ts`) y, con código 0, la evidencia de `tla-evidence.awk`. Presupuesto por modelo: `DBM_TLA_BUDGET_SECONDS`, de 1 a 60 (por defecto 60). Sin modelos reales imprime un AVISO. Convenciones y códigos de `tla-ts`: [`tla-tsTest/README.md`](../src/backend/tla-tsTest/README.md). | `make test-tla` o `npm run test:tla`; `make verify` también lo corre |
| `dev/tla-evidence.awk` | Lee la salida de una corrida de `tla-ts` que devolvió 0. Exige que la búsqueda haya terminado sin errores, con más de 0 estados y sin exportaciones salteadas. Sale con 1 y el motivo si no. | `awk -f scripts/dev/tla-evidence.awk <salida>` (lo corre `dev/test-tla.sh`) |
| `dev/check-tla-pin.py` | Compara `TLA_TS_VERSION` y `TLA_TS_INTEGRITY` de `docker/dev/tools.lock` con `package.json` (solo `devDependencies`, versión exacta) y `package-lock.json`. Por qué: `tla-ts` es 0.0.x y subirlo es un cambio revisado. | `python3 scripts/dev/check-tla-pin.py docker/dev/tools.lock package.json package-lock.json` (lo corre `make verify` si hay `package.json`) |
| `dev/tools_lock.py` | Lee las asignaciones de `tools.lock` como lo hace el shell y falla si un nombre se asigna dos veces. Lo usan `check-chromium-pin.py` y `check-tla-pin.py`. No es un comando. | — |
| `dev/speckit-init.sh` | Instala o actualiza Spec-kit. | `make speckit-init` |
| `dev/aws-emulator.sh` | `up` levanta AWS Emulator; `test` corre la prueba de humo y lo baja. Corre en el anfitrión. | `make aws-emulator-up`, `make test-aws` |
| `dev/aws-smoke.sh` | Prueba de humo contra el emulador. Corre dentro del contenedor `aws-cli`. | Lo llama `aws-emulator.sh test` |
| `dev/pending.sh` | Falla a propósito un target que todavía no tiene código, con la tarea que lo habilita. | Lo llama el `Makefile` |
| `dev/test-npm-run.sh`, `dev/test-check-lessons.sh`, `dev/test-check-docs.sh` | Pruebas de `npm-run.sh`, de `check-lessons.py` y de `check-docs.sh`. | Lo corre `make verify` |
| `ci/aws-guard.sh` | Guarda que termina con código 3 si el destino no es AWS Emulator. Se carga con `source`. | Lo cargan los demás scripts de `ci/` |
| `ci/test-aws-guard.sh` | Prueba la guarda con cada caso de entorno. | Lo corre `make verify` |
| `ci/publish-aws.sh` | Publica un release en S3 y CloudFront sin pisar objetos. Con `--rollback` reapunta el updater a una versión anterior. | `release.yml` y `rollback.yml` |
| `ci/smoke-release.sh` | Prueba de humo después de publicar: manifiesto, versión y checksums. | `release.yml` |

## Campo «Reescritura»

**Por qué.** Una solución mediocre se rehace desde cero, y se permite **una** reescritura por tarea (FR-034). Sin un campo obligatorio, ese tope no se puede controlar.

**Qué es una entrada.** Cada encabezado `##` o `###` después de `## Entradas`, fuera de los bloques de código. Se reconoce según CommonMark: hasta 3 espacios de sangría, BOM y fin de línea CRLF no cambian nada. Por eso no uses subtítulos `###` dentro de una entrada.

**Bloques de código.** Una cerca con «```» o «~~~» abre un bloque que tiene que cerrarse. Uno sin cerrar es error, porque escondería las entradas que siguen.

**Qué exige** desde el 2027-01-01:

- Encabezado `### <fecha> · <ámbito> · <título>`, con una fecha real.
- Un campo `Reescritura: no` o `Reescritura: sí: <motivo>`, como punto de la lista o después de «·». Dentro de un bloque de código no cuenta.
- Como máximo un «sí» por tarea entre todas las entradas. Las tareas salen del ámbito: `001 T007`, `001 T101 a T103` o `015/T200 y 011/T300`. Un rango al revés (`001 T103 a T101`) es error. Un «sí» vale para todas las tareas de la entrada, así que si rehiciste dos, hacé dos entradas. Un «sí» cuyo ámbito no nombra ninguna tarea también es error.

**Entradas anteriores.** No se les pide la plantilla y no se reescriben. Sus encabezados quedan fijados por un SHA-256 (`LEGACY_SHA256`): así una entrada nueva no escapa de la regla con una fecha vieja. Toda entrada, vieja o nueva, necesita una fecha.

**Si falla**, leé la línea que informa:

| Mensaje | Qué hacer |
|---|---|
| Falta la fecha, la plantilla o el campo | Corregí tu entrada. |
| «las entradas anteriores a 2027-01-01 cambiaron…» | Usá la fecha del día en la entrada nueva. Si corregiste a propósito un encabezado viejo, actualizá `LEGACY_SHA256`. |
| «ya declaró una reescritura» | No la ocultes: la segunda reescritura se le pide a una persona. |

Sale con `0` si cumple, `1` con incumplimientos y `2` si falta el archivo o la sección `## Entradas`.

## Variables de la prueba web

`e2e-web.sh` y la prueba de `tests/e2e/` leen estas variables. `DBM_CHROMIUM` la fija la imagen `e2e`; `DBM_WEB_BASE_URL` la pone `e2e-web.sh` por defecto, pero se puede definir a mano para apuntar a otro servidor.

- `DBM_WEB_BASE_URL`: dirección del servidor que responde `make dev-web`. `e2e-web.sh` la pone por defecto en `http://127.0.0.1:4200/`. La prueba no la adivina: sin ella, falla con un mensaje que pide definirla.
- `DBM_CHROMIUM`: ruta del Chromium fijado en `docker/dev/tools.lock`. Playwright lo usa como `executablePath`. Sin ella, Playwright usa el navegador que instaló él. La imagen `e2e` la define como `/opt/chromium/chrome`.
- `DBM_DEV_WEB_TIMEOUT` (180 s por defecto) y `DBM_DEV_WEB_GRACE` (10 s): espera máxima a que responda el servidor (la primera compilación de Angular tarda) y tiempo entre SIGTERM y SIGKILL al bajarlo.

`npm run dev:web` es `ng serve` y escucha en localhost, fuera de Docker. `make dev-web` lo corre con `--host 0.0.0.0` dentro del contenedor, para que el puerto publicado llegue desde el anfitrión.

## Códigos de salida

- Regla general: `0` cumple; `1` falla, con el detalle en stderr.
- `check-lessons.py`: `1` si hay incumplimientos y `2` si falta el archivo o su sección.
- `test-mutation.sh`: con `ts`, el código de la instalación y la corrida (`1` si falla `npm ci`, o si el puntaje no llega); `1` con un lenguaje pendiente o con un archivo mutable fuera de toda capa; `2` con un valor que no es `ts`, `go`, `java` ni `rust`, con una capa que no es de `mutation-layers.ts` o con una capa y un lenguaje que no es `ts`; `0` con `--ready`, y `0` con una capa válida sin archivos mutables (avisa y no lanza Stryker).
- `mutation-score.ts`: `0` si todas las capas cumplen; `1` si alguna no llega a su mínimo o a su base, si la corrida está rota o incompleta (ver «Corrida completa»), si un archivo mutable de `src/` no está en ninguna capa, si el reporte o la base son inválidos o si `DBM_MUTATION_LAYER` nombra una capa que no existe.
- `mutation-layers.ts`: `0`; `1` si hay un archivo mutable fuera de toda capa (lo nombra en stderr y no imprime capas); `2` ante una opción distinta de `--with-code`.
- `check-progress.py`: `0`, `1` o `2`. Ver «Campo «Reescritura»».
- `check-claude-deny.py` y `check-chromium-pin.py`: `2` si los argumentos están mal; `1` si hay una falla o no se puede leer un archivo.
- `e2e-web.sh`: el código de `npm run test:e2e:web`. Sale con `1` si falta `DBM_CHROMIUM`, si `DBM_WEB_BASE_URL` no es `http(s)://host[:puerto]/`, si su host no se resuelve, si el puerto de `DBM_WEB_BASE_URL` ya está ocupado, si falla `npm ci` o si el servidor muere o no responde a tiempo; en esos casos las pruebas no corren.
- `test-e2e-web-oracle-adversarial.sh`: `0` si la prueba del renderer falla en los cuatro casos sembrados; `1` si alguno pasa; `2` si falta `DBM_CHROMIUM`.
- `verify-rust.sh`: `0` si todo pasa; `1` si falla un paso (los corre todos y los lista al final); `2` si la carpeta no tiene `Cargo.toml`.
- `check-rust.py`: `0` sin violaciones; `1` con violaciones en stderr; `2` si un argumento o archivo no sirve, cargo falla o se agota un tope (`cargo metadata` o un `--list` de prueba). En ese caso muestra las violaciones halladas hasta ahí y un mensaje, sin traceback.
- `test-tla.sh`: `0` si la ubicación vale y cada modelo dio lo esperado, con su forma y su evidencia; `1` si no, con el código de `tla-ts` de cada modelo que falla; `2` si `DBM_TLA_BUDGET_SECONDS` no es un entero de 1 a 60; `129`, `130` o `143` si lo interrumpen `HUP`, `INT` o `TERM`.
- `check-tla-pin.py`: `0` si todo coincide; `1` si algo difiere, falta o no se puede leer; `2` si los argumentos no son tres.
- `aws-guard.sh`: `3` si rechaza el destino.
- `pending.sh`: siempre `1`, a propósito.
- `vitest-project.ts`: `1` si el proyecto no existe; si existe, el código que devuelve Vitest.
- `component-tests.ts`: `0` si todavía no hay ningún `.spec.ts` en `src/frontend/` (con aviso); si hay, el código que devuelve `ng test`.
- `verify.sh`: corre todos sus controles aunque falle uno, y sale con `1` al final si alguno falló.
- `osv-scan.sh`: `0` si no hay vulnerabilidades sin exceptuar; `1` si las hay, si no se pudo consultar la base (sin red, sin base o base dañada, o un lock ilegible), si falta `osv-scanner` o si no existe un lock; `2` por error de uso (sin argumentos). Con red caída, la salida es `1`, no `0`.
- `secrets-scan.sh`: `0` sin hallazgos; `1` si gitleaks encuentra algo, si falta gitleaks o si no se pudo preparar el análisis del árbol.
- `test-osv-scan.sh` y `test-secrets-scan.sh`: `0` si todos sus casos se comportan como se espera; `1` si alguno no.

## Pruebas que cargan módulos nativos

Las pruebas que cargan `better-sqlite3` (o cualquier módulo nativo) se nombran `*.native.test.ts`, dentro de `tests/unit/`. El proyecto `unit` las excluye, así que no carga binarios; el proyecto `native` las corre con el mismo Node que se empaqueta como sidecar. Una prueba que carga un módulo nativo sin ese sufijo corre en `unit`, que no está pensado para eso.

Toda prueba que arranque `core` completo abre la App DB (`dbmigrator.db`) y toma el bloqueo de la carpeta de datos. Por eso va en `*.native.test.ts` y usa su propia carpeta de datos temporal: dos pruebas que compartan carpeta se bloquean entre sí, y una que use la carpeta del usuario podría tocar datos reales.

## Sumar una excepción al inventario

El inventario (`npm run test:inventory`) pide una prueba por símbolo exportado de `src/`. Para una excepción justificada:

1. Abrí `scripts/test-inventory/exceptions.ts`.
2. Agregá una entrada con `id` y `reason`. El `id` es `ruta#nombre` o `ruta#Clase.método`, con la ruta desde la raíz. El `reason` no puede quedar vacío.
3. Corré `npm run test:inventory`. Reescribe la tabla de `documentation/TEST_MATRIX.md` entre sus marcas.

Una excepción que ya no corresponde a ningún símbolo hace fallar el control: borrala.

## Sumar un motor nuevo

1. Decidí el lenguaje de su driver (Go o Java) con `documentation/specs/011-drivers-nativos-go-rust/asignacion-de-lenguajes.md`.
2. Escribí su ADR en `documentation/adr/drivers/<motor>.md` antes de codificar. Lo escribe `doc-writer-arquitectura`. Sin ese archivo, `check:forbidden` falla con `driver-without-adr`.
3. Creá la carpeta `src/backend/drivers/<go|jvm>/<motor>/`.
4. Si el nombre del motor no debe aparecer fuera de `plugins/` y `drivers/`, agregalo a `ENGINE_NAMES` en `check-forbidden/engine-names.ts` y, en el mismo cambio, a `ENGINE_NAMES` de `dev/rust_layout.py`. Son dos copias de la misma lista; `tests/unit/tooling/check-rust.hidden.test.ts` falla si difieren.

## Sumar un paquete a la lista de scripts de instalación

Un paquete npm corre sus scripts de instalación solo si está en `dev/npm-install-scripts.allow`. Agregalo solo si no funciona sin su script (por ejemplo, un módulo nativo sin binario precompilado). Hacelo en el mismo commit que lo agrega a `package.json`, y dejá el porqué en un comentario del archivo. Un paquete con scripts que no está en la lista genera un aviso de `npm-run.sh` y no se ejecuta.

## Reglas de las pruebas

- El reporter de `vitest-reporters/` hace fallar la corrida si una prueba queda salteada o pendiente por su propio código. Las pruebas que deja afuera un filtro de la corrida (`-t`, o el que arma Stryker) no cuentan.
- `check:forbidden` reconoce `test.extend(...)` y la `skip` que una prueba toma de su contexto (`({ skip }) => …`). Una API extendida que se importa de otro archivo no se reconoce: ahí la corrida la frena sola, con `allowOnly: false` en `vitest.config.ts` (una prueba enfocada hace fallar) y con el reporter (una salteada también).
- Toda prueba lleva al menos una aserción. La exige sola `vitest/expect-expect` (`eslint.config.js`), que no se apaga. Cuentan `expect`, `expectTypeOf`, `assertType`, `assert`, `fc.assert` y `bench`, escritas en el cuerpo de la prueba, sin envolver. Una propiedad de fast-check cuenta con `fc.assert`. Un benchmark compara su resultado con `expect`, por ejemplo contra su umbral.
- La escala de una función (que su costo crezca como dice su documentación) no la mide el lint. Se prueba con una prueba de escala: ver [`documentation/pruebas.md`](../documentation/pruebas.md#pruebas-de-escala).
- Los benchmarks se corren con `npm run test:bench`. El script elige la variante `bench (bench)` que Vitest 5 crea para cada proyecto; `--project bench` no elige ninguna.
- Toda prueba que lance un proceso, también las de los controles, usa `runBounded` de [`tests/support/bounded-spawn.ts`](../tests/support/bounded-spawn.ts). Al vencer el tope mata el grupo entero y falla con el comando y la salida, en vez de dejar colgado el hilo de Vitest.

## Reglas de sintaxis (`no-restricted-syntax`)

Las arma `scripts/eslint/restricted-syntax.ts` y las aplica `eslint.config.js` a todo el repositorio.

- **Identificadores en ASCII** (FR-005): el código va en inglés. ESLint rechaza un identificador con caracteres fuera de ASCII. Los comentarios y los textos quedan libres.
- **Código repetido**: bucles (`for`, `while`, `do`), callbacks de `forEach`, `map`, `flatMap`, `reduce` y `reduceRight`, manejadores de `on`, `addListener`, `addEventListener` y `subscribe`, y los métodos por trozo de un stream (`transform`, `write`, `writev` y `read`, con o sin `_`). Un stream emite un evento por fila, así que el manejador es un bucle aunque no lo parezca. Los métodos por trozo cuentan solo en las opciones de `new Transform({…})` (y de `Writable`, `Readable`, `Duplex`, `PassThrough`, `TransformStream` y `WritableStream`) o en una clase que extiende uno de ellos. `flush` y `final` corren una vez por stream y no cuentan.
- **Copia acumulativa** (FR-045): dentro de ese código, `x = [...x, y]`, `x = x.concat(y)`, `new Set([...x])`, `new Map(m).set(k, v)`, `new Set(s).add(v)`, `x.toSpliced(…)`, `x.toSorted(…)`, `x.toReversed()`, `x.with(i, v)` o `Object.assign({}, x)` copian todo lo acumulado en cada vuelta y quedan O(n²). Usá `push`, `Map.set` o una mutación local. Un objeto literal con spread cuenta solo si puede crecer: tiene una clave computada o más de un spread. `{ ...s, campo: v }` no se marca, porque es el idioma normal de Angular para actualizar una señal. Sí se marca la copia que crece dentro de una propiedad de un objeto con spread: `{ ...s, rows: [...s.rows, r] }` queda marcado, y `{ ...s, data: d }` no, porque `d` no es una copia. Un objeto sin spread (`{ items: [...state.items, x] }`) no se mira: es un límite.
- **Qué cuenta como reemplazo**: la copia tiene que ser el valor que reemplaza al acumulado. Cuentan el lado derecho de un `=`, el argumento de un `set` de una señal o de un `set` de un solo argumento, y lo que devuelve el callback de `reduce` o el de `update` de una señal. Se mira a través de `as`, `satisfies`, `!`, ternarios y `??`/`||`, hasta dos de ellos. La regla no mira si la copia incluye a `x`: `x = [...y]` en un bucle también se marca.
- **`shift()`, `unshift()` y `splice(0, n)` en código repetido** mueven todo el arreglo en cada vuelta. Usá un índice o una cola circular. Un `shift(n)` propio no se marca, y `splice(0)` solo, que vacía el arreglo, tampoco. Sin tipos no se distingue una cola propia: si tu cola tiene un `shift()` sin argumentos, nombrá su método `dequeue` o `next`.
- **Límites** (no se marcan): `+=`; una copia dentro de una función que el bucle llama; una copia detrás de más de dos pasos; un `new Map(m).set(a, b).set(c, d)` encadenado, porque solo se mira la llamada que recibe la colección nueva; y `{ ...s, campo: v }` con claves fijas, que no crece. El `with` queda exento solo si su primer argumento es un objeto literal (el de Temporal, `o.with({ a: 1 }, v)`); cualquier otro `with(i, v)` se marca. El detalle está en el TSDoc de `RESTRICTED_SYNTAX` en `restricted-syntax.ts`.

## Módulos genéricos de `lib` (FR-042)

Cada subcarpeta directa de `src/backend/lib/` es un módulo. Para pasar `check:forbidden`:

- Tiene un `README.md` con texto.
- Tiene una prueba propia en `tests/<proyecto>/lib/<módulo>/`, con al menos un caso que corra un proyecto de Vitest en modo `run`. Un `.test.ts` junto al código, dentro de `src/`, Vitest no lo corre y no cuenta. La prueba tiene que importar algo del módulo. Un caso con el cuerpo pasado por nombre (`it('x', fn)`) también cuenta.
- No hay archivos sueltos en `src/backend/lib/`.
- Ninguna carpeta lib nombra un motor: `src/backend/lib/`, `src/backend/drivers/go/internal/lib/`, `src/backend/drivers/jvm/lib/` y `src/backend/shell/crates/`.

Si `src/backend/lib/` o `tests/` existe y no se puede leer (un permiso, o un archivo en lugar de la carpeta), `check:forbidden` falla. Solo se tolera que no exista: cualquier otro error sube, porque ocultarlo daría el control por cumplido sin haberlo revisado.

El control de carpetas por módulo cubre `src/backend/lib/` (TypeScript, `check-forbidden/lib-modules.ts`) y los crates de `src/backend/shell/crates/` (Rust, `dev/rust_layout.py`, dentro de `check-rust.py check`). Las carpetas lib de Go y Java lo traen con su primer manifiesto. El control de nombres de motor ya cubre las cuatro.

## Componentes de `shared-ui` (FR-041)

Tres controles cuidan el Atomic Design de `src/frontend/shared-ui/`. Los tres corren dentro de `make verify`.

### Prueba aislada (`shared-ui-component-without-test`)

Lo corre `npm run check:forbidden`.

- **Pieza**: una clase de nivel superior con `@Component`, `@Directive` o `@Pipe`.
- Su spec (`*.spec.ts`) está en la **misma carpeta**, la importa de su archivo con un import de valor y tiene al menos un caso.
- El spec **renderiza** la pieza: `createComponent(X)`, o `X` en los `imports` de un componente anfitrión del spec, en un archivo que llama a `createComponent`. Un pipe también vale con `new X()`.
- Se sigue **un solo barrel** de la carpeta (`export … from './x'`). No se siguen cadenas de barrels.
- Una pieza declarada en cualquier archivo que no sea de prueba (`*.test.ts`, `*.spec.ts` o `*.bench.ts`) pide su spec. El spec importa la pieza por nombre (`{ X }`, o `m.X` con `* as m`). Un `export default`, un `import X` por defecto y la desestructuración de `m` no cuentan: la pieza queda sin prueba y da violación.
- Una prueba de una página que usa la pieza no cuenta: no es aislada.

Es un control contra descuidos, no contra evasiones. No mira qué comprueba la prueba: eso lo ve la revisión.

### Imports (`depcruise`, `.dependency-cruiser.cjs`)

| Regla | Qué prohíbe |
|---|---|
| `shared-ui-agnostic` | Que `shared-ui` importe algo de `src/` fuera de `shared-ui`: `features`, `app` (incluido `tauri-bridge.ts`) o `src/backend/`. Los textos le llegan desde afuera. |
| `shared-ui-no-ngrx` | Cualquier paquete `@ngrx/*`. |
| `shared-ui-<nivel>-only-lower-levels` | Importar un nivel superior. De abajo hacia arriba: `atoms`, `molecules`, `organisms`, `templates`. También, importar de `shared-ui` algo que está fuera de los cuatro niveles. |

### `OnPush` (ESLint, `eslint/on-push.ts`)

Lo corre `npm run lint`. Cada `@Component` del repositorio escribe `changeDetection: ChangeDetectionStrategy.OnPush` en un objeto literal. El mensaje nombra `prefer-on-push-component-change-detection`, pero la regla de ESLint es `no-restricted-syntax`. No usa angular-eslint (NC-015.12). También rechaza importar `Component` o `ChangeDetectionStrategy` con alias, y `import * as` de `@angular/core`.

Límite: un *spread* escrito **después** de `changeDetection` puede pisarlo, y el selector no lo ve.

## Textos visibles

La regla `dbm/no-literal-text` (010 FR-003, NC-001.6) exige que todo texto que ve el usuario salga del catálogo de i18n. Corre con `npm run lint` sobre `src/frontend/`. Qué texto cuenta lo decide `eslint/template-text.ts`.

**Qué rechaza** (todo texto con alguna letra, en cualquier alfabeto):

- Texto fijo o interpolado en una plantilla: en `@Component({ template })`, en los `.html` y en los mensajes ICU escritos sin `i18n`.
- Atributos y enlaces cuyo nombre muestra texto: su última palabra es `label`, `title`, `alt`, `placeholder`, `tooltip`, `message`, `text`, `description`, `roledescription`, `valuetext` o `badge` (por ejemplo `aria-label`, `[attr.title]` o `skipLinkLabel`). Un enlace a `textContent`, `innerText`, `innerHTML` u `outerHTML` también cuenta.
- El `value` de un `<input>` de tipo `submit`, `button` o `reset`, porque dibuja el rótulo del botón.
- Un campo de nombre de texto de una clase de `@Component` o `@Directive` que arranca con un literal con letras, también dentro de `input('…')`, `model('…')` o `signal('…')`.
- Un `@HostBinding` de nombre de texto (`@HostBinding('attr.aria-label')`) cuyo miembro arranca con un literal con letras.
- El texto de `content` en los `styles` en línea de un `@Component` (`content: 'Sin datos'`).
- Lo que la regla no puede leer, que también falla: un `host` o un `template` que no es un literal (o tiene un spread), una entrada de `host` sin clave escrita y una plantilla que el parser no lee.

**Qué permite:**

- Texto sin letras: símbolos y números, como «·», «—», «→», «%», «12», «×» o «…».
- Claves del catálogo: `'clave' | transloco` no cuenta como texto. Del pipe de Transloco solo se miran sus parámetros, que sí se muestran.
- `floatLabel` de Angular Material: su nombre termina en `Label`, pero recibe una opción, no un texto.

**Límites declarados** (la revisión los cubre):

- No sigue valores entre variables: `label = LABEL` o un campo con otro nombre que la plantilla muestra no se marca.
- No mira los argumentos de una llamada (`{{ format('Hola') }}`) ni lo que escribe un manejador de eventos.
- De `@HostBinding` mira solo un inicializador literal, no un getter.
- Un `@let` cuenta donde la plantilla muestra su nombre, buscado por nombre sin ámbitos: una variable de `@for` con el mismo nombre se toma por el `@let`.
- El `value` de un `<input>` cuenta solo con un `type` fijo de botón; un `type` enlazado no se sigue.
- Las hojas `.css` y `.scss` no pasan por ESLint, así que su `content` no se revisa.

**Exclusiones**: los `*.spec.ts` de `src/frontend/` y los dos documentos de arranque, `src/frontend/index.html` y `src/frontend/gallery/index.html`. Son los `index` de `angular.json`: solo llevan el nombre del producto en `<title>` hasta que arranca la app, y Transloco no llega a ellos.

## Privacidad del usuario (`user-data-in-request`)

**Por qué.** El User-Agent, las cabeceras y la URL de una petición salen del equipo hacia un servicio externo. Un email del usuario ahí se entrega sin que nadie lo pida (015 FR-035). El cliente se identifica como `DBMigrator/<versión>`.

**Qué rechaza.** Un email (también escrito como `%40`) que viaja en una petición:

- En TS y JS: un literal con email cuyo valor llega a una propiedad `headers`, `params` o `userAgent`, a una variable de URL, de cabecera o de User-Agent, o a un argumento de `fetch`, `new Headers`, `new URL`, `new URLSearchParams`, `new Request`, `setHeader`, `setRequestHeader`, `appendHeader`, o a un `set`/`append` de cabeceras o de parámetros de consulta.
- En el resto del texto que se revisa (código de otro lenguaje, YAML, JSON, TOML, Terraform, Dockerfile, Makefile, `.env`, PowerShell): una línea con email que nombra una petición (User-Agent, `--header`, `headers`, `From:`, o `-A`/`-H` de curl, wget o aria2c), junto con las 3 líneas que siguen; o un email dentro de una URL con esquema.

**Qué permite.**

- Un enlace `mailto:`: abre el correo del usuario y no es una petición a un servicio.
- Un email en un comentario, en `Co-Authored-By`, en una licencia o en `git config user.email`: no arma una petición.
- Las cuentas de un servidor (`ssh://git@host`, `git@github.com:org/repo`, `postgres://app@db`): nombran una cuenta, no un dato del usuario.
- Los `.md`: son documentación, no peticiones.

**Alcance.** `src/`, `tests/`, `scripts/` y las carpetas de CI, contenedores e infraestructura (`.github/`, `.devcontainer/`, `docker/`, `infra/`).

**Límites declarados.**

- No sigue el valor entre funciones ni entre variables con otro nombre. Un email que pasa por otra función no se marca.
- Fuera de TS y JS, la ventana de 3 líneas mira solo hacia abajo: un email anterior a la línea que nombra la cabecera no se marca, salvo que esté en una URL.
- Un email armado en ejecución (concatenado, leído de un archivo o de la base) no se ve. Es un control contra descuidos: detecta literales.

Si una petición necesita identificarse, usá `DBMigrator/<versión>` y no pongas datos del usuario.

## Singletons globales (`global-singleton`)

**Por qué.** Un estado global compartido hace que las pruebas se contaminen entre sí y que dos partes del código cambien lo mismo sin que se note (Art. XVIII, 015 FR-037). La instancia única se crea en el composition root (en Rust, en `main`) y se inyecta.

**Qué rechaza.** En TS y JS, dentro de `src/`:

- Un `getInstance` estático, sin parámetros o que no es una función. Un `getInstance(id)` de instancia, que busca por clave, pasa.
- Un campo `static` sin `readonly`, o con `readonly` y una colección o un acumulador mutable, o que se crea a sí mismo (`static readonly INSTANCE = new Clock()` dentro de `Clock`).
- Un `let` o `var` de módulo; una constante de módulo con `new Map`, `Set`, `WeakMap`, `WeakSet`, `Array`, `Subject`, `BehaviorSubject`, `ReplaySubject` o `EventEmitter`, con `signal` o `linkedSignal`, o un `[]` o `{}` vacío, sin tipo de solo lectura.
- Un objeto de módulo cuyas propiedades se escriben en el mismo archivo (`estado.actual += 1`).

En Rust, dentro del workspace de `src/backend/shell/`: `static mut`, `lazy_static!` y un `static` con `Mutex`, `RwLock`, `RefCell`, `Cell`, `UnsafeCell`, `SyncUnsafeCell`, `ReentrantMutex` o `Atomic*`, también dentro de `OnceLock`, `LazyLock`, `OnceCell` o `thread_local!`.

**Qué permite.**

- Constantes, `ReadonlyMap`, `Readonly<…>`, `readonly T[]`, `as const` e `InjectionToken`.
- Un inyectable de Angular con `providedIn: 'root'`: la regla no mira clases decoradas, y el inyector crea la instancia.
- Estado dentro de una función.
- En Rust, un `static` inmutable (`&str`, una tabla) y un `OnceLock<T>` sin mutabilidad interior.
- Las pruebas (`*.spec.*`, `*.test.*`, `*.d.ts`) y `src/backend/tla-tsTest/`.
- `composition-root.ts` queda fuera de la búsqueda de estado, pero no de `getInstance`.

**Límites declarados.**

- No sigue alias de tipos: `type M = Mutex<u8>; static X: M` pasa en Rust.
- No sigue valores entre funciones ni variables: `const estado = crearEstado()` no se marca, aunque `crearEstado` devuelva un `Map`.
- El objeto contenedor compara nombres sin alcances: un parámetro local con el mismo nombre que un objeto de módulo cuenta, y una escritura desde otro archivo no se ve.
- Go y Java: hoy no tienen control. Arrancan con su primer manifiesto (015 T029, hallazgo 10); para Go se prevé `gochecknoglobals`.

## Vectores dorados (`golden-*`)

**Por qué.** Los juegos de vectores (001 FR-028) son la única fuente de los casos que comparten los lenguajes. Una copia
fuera de `tests/golden/`, o una versión que no sube cuando cambia un vector, hacen que cada lenguaje pruebe otra cosa.

**Qué rechaza.** Cinco reglas. Las cuatro del manifiesto se informan en la línea 1 de `tests/golden/golden.versions.json`,
o del juego que falla, con el mensaje que sigue:

- `golden-vector-outside-golden`: un JSON que revisa `check:forbidden` fuera de `tests/golden/` tiene la clave `goldenSet`,
  la marca del sobre común. Se decide con `JSON.parse`; un JSON con comentarios o roto no cuenta.
- `golden-version-unchanged`: la huella del juego no es la que el manifiesto tiene para su versión. Cambió un vector y la
  versión no. El mensaje dice qué subir y qué agregar.
- `golden-version-unregistered`: la versión del juego no tiene huella en el manifiesto. El mensaje trae la entrada que falta.
- `golden-manifest-stale`: el manifiesto nombra un juego que no existe en `tests/golden/`.
- `golden-manifest-invalid`: el manifiesto no se puede leer o no tiene la forma `{"sets": {"<juego>": {"<versión>": "<sha256>"}}}`,
  o un juego no tiene `version` entera ni `vectors`.

**Qué permite.**

- Un JSON sin la clave `goldenSet` fuera de la carpeta (un `tsconfig` o un `package.json`, por ejemplo).
- Cambiar `description` o la sangría de un juego sin subir la versión: la huella no los mira.

**Alcance.** El manifiesto y los juegos de `tests/golden/`. La regla de copia, los archivos de texto que revisa
`check:forbidden` en `src/`, `tests/`, `scripts/` y las carpetas de CI.

**Límites declarados.**

- Es un control contra descuidos. Reescribir una huella vieja queda a la vista en el diff, pero el control no lo impide.
- El manifiesto se lee con `JSON.parse`: no ve claves repetidas. Eso lo rechaza la suite de TypeScript (`readGoldenSet`).
- Un vector escrito dentro del código de una prueba no se detecta.
- No comprueba que la suite use la versión nueva. Eso lo hace `readGoldenSet`, en la prueba que lee el juego.

Cómo se cambia un vector, paso a paso, está en `tests/golden/README.md`.

## Dependencias con override

`package.json` fija `@typescript-eslint/utils` en `8.77.0` dentro de `eslint-plugin-tsdoc` (campo `overrides`). Así el plugin usa la misma copia que el resto del lint y no se instala una segunda copia de TypeScript 5.9. Si se cambia `typescript-eslint`, revisá este override a la par.

`overrides` de `@stryker-mutator/core` → `minimatch` 11.0.33: Stryker 10.2 y 10.3 piden `~10.2.4`, que tiene avisos de OSV sin arreglo en ese rango (GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4). Stryker solo usa `minimatch()`, `Minimatch#match`, `#hasMagic` y `#negate`, que son iguales en la 11; se comprobó con la misma lista de archivos mutables y los mismos mutantes. Sacalo cuando `@stryker-mutator/core` acepte minimatch ≥ 11.0.25 en su rango.

## Excepciones de OSV-Scanner

- Una excepción es un bloque `[[IgnoredVulns]]` en un `osv-scanner.toml` junto al `package-lock.json` que analiza `osv-scan.sh`. Lleva tres campos obligatorios y no vacíos: `id` (el aviso), `ignoreUntil` (fecha TOML, hasta cuándo vale) y `reason` (el motivo). Cualquier otra clave falla.
- Un `osv-scanner.toml` fuera de ese contrato falla: otra clave de primer nivel, una excepción incompleta, un `[[PackageOverrides]]` con claves fuera de `name`, `version`, `ecosystem`, `group`, `license`, `effectiveUntil` y `reason` (en particular `ignore` o `vulnerability`, que esconden avisos sin vencimiento), o un archivo que no es TOML. Entonces `osv-scan.sh` analiza sin ninguna excepción, para mostrar todos los avisos.
- La decide Gerardo. Ningún agente ni script la agrega. Hoy no hay ninguna excepción en el producto.
- La fecha de `ignoreUntil` es obligatoria porque vence: pasada esa fecha, el aviso vuelve a fallar. Así una excepción no queda vigente para siempre.
- Los `osv-scanner.toml` de `spikes/` no cuentan: `make verify` no escanea `spikes/`.
- Si el lock no está en la raíz, su `osv-scanner.toml` tampoco va en la raíz: va junto a ese lock.
- La prueba `dev/test-osv-scan.sh` cubre una excepción vigente (el control pasa) y una vencida (falla).

## Reglas de consola y de globales de Node

- **Consola**: `no-console` de ESLint (`eslint.config.js`) prohíbe toda llamada a `console`, también a stderr. `check:forbidden` (regla `console-log`) revisa `src/`, `tests/` y `scripts/`: ninguna mención de `console` puede escribir en stdout. Solo deja pasar `console.error`, `console.warn`, `console.trace` y `console.assert`, que van a stderr, y dos excepciones: el receptor que se fija a uno de esos métodos con `bind`, `call` o `apply` (`console.error.bind(console)`), y `typeof console` dentro de un tipo, que solo existe al compilar. Para escribir en stdout o stderr, las herramientas usan `process.stdout` o `process.stderr`.
- **Globales de Node por capa**: `domain`, `application`, `shared` y `src/frontend/` (la capa renderer) no usan APIs de Node. Ahí ESLint prohíbe los globales de Node (`process`, `Buffer`, `require`, `module`, `exports`, `__dirname`, `__filename`, `global`, `setImmediate`, `clearImmediate`) y esos mismos nombres sobre `globalThis`, `window`, `self` o `global`. Falta un puerto para resolverlo.
- **`process.getBuiltinModule`**: prohibido en todo `src/`. Un módulo de Node tomado así no pasa por ningún `import`, y escapa de las reglas de capas. En las capas que pueden usar Node, el módulo se importa.

## Enlaces

- Reglas para los agentes y el flujo de verificación: [`CLAUDE.md`](../CLAUDE.md).
- Matriz de pruebas: [`documentation/TEST_MATRIX.md`](../documentation/TEST_MATRIX.md).
- Guía de pruebas, con las pruebas de escala: [`documentation/pruebas.md`](../documentation/pruebas.md).
- CI/CD y controles de seguridad: [`documentation/ci-cd.md`](../documentation/ci-cd.md).
