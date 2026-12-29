// Control en tiempo de ejecución de §28.3 #4: una corrida de Vitest con alguna prueba salteada o pendiente termina con
// código distinto de 0 y dice cuáles. Ve lo que el control por nombres (check:forbidden) no puede ver: las opciones
// («{ todo: true }», «{ skip: true }»), el skip del contexto («({ skip }) => skip()»), una API armada con test.extend.
// No cuenta las pruebas que quedan afuera por un filtro de la corrida: el patrón de nombres («-t», o el que arma
// Stryker para correr solo las pruebas que cubren un mutante) se vuelve a evaluar con el mismo nombre completo que usa
// Vitest. Con un filtro por línea, id, nombre exacto o etiqueta no se puede distinguir una prueba declarada como
// salteada de una filtrada; ahí solo cuentan las pendientes y las salteadas al correr.
import type { Reporter, TestCase, TestModule, TestRunEndReason, TestSpecification, Vitest } from 'vitest/node';

/** Filtros de una corrida sobre un archivo de prueba de un proyecto. */
interface ModuleFilter {
  /** Patrón de nombres que la corrida le aplica al archivo, o `undefined` si no tiene ninguno. */
  readonly pattern: RegExp | undefined;
  /**
   * `true` si la corrida filtra por línea, id, nombre exacto o etiqueta. Con ese filtro, una prueba salteada puede
   * ser una que la corrida dejó afuera, y no se distingue.
   */
  readonly narrowed: boolean;
}

/** Filtros de un archivo sin filtro: la corrida lo corre entero. */
const NO_FILTER: ModuleFilter = { pattern: undefined, narrowed: false };

/**
 * Arma la clave de un archivo de prueba dentro de un proyecto.
 *
 * @param project - Nombre del proyecto de Vitest.
 * @param moduleId - Identificador del archivo de prueba.
 * @returns Texto único para el par. Usa un carácter nulo como separador, que no puede aparecer en una ruta.
 *
 * Por qué: el mismo archivo puede correr en dos proyectos con filtros distintos, así que la clave no alcanza con el
 * archivo.
 */
const moduleKey = (project: string, moduleId: string): string => `${project}\u0000${moduleId}`;

/**
 * Indica si una lista opcional de filtros trae algún elemento.
 *
 * @param values - Lista de filtros de la especificación, o `undefined` si la corrida no la trae.
 * @returns `true` si hay al menos un elemento.
 */
const isSet = (values: readonly unknown[] | undefined): boolean => values !== undefined && values.length > 0;

/**
 * Lee los filtros que la corrida le aplica a un archivo de prueba, tal como los recibe el runner de Vitest.
 *
 * @param specification - Especificación del archivo dentro de un proyecto.
 * @returns El patrón de nombres y si la corrida está acotada por línea, id, nombre exacto o etiqueta.
 *
 * Por qué: el reporter necesita saber de dónde viene cada salteo. Con un filtro acotado, no se puede saber.
 */
function filterOf(specification: TestSpecification): ModuleFilter {
  const narrowed =
    isSet(specification.testLines) ||
    isSet(specification.testIds) ||
    isSet(specification.testNames) ||
    isSet(specification.testTagsFilter);
  return { pattern: specification.testNamePattern, narrowed };
}

/**
 * Reporter de Vitest que hace fallar la corrida si alguna prueba quedó salteada o pendiente por su propio código.
 *
 * Por qué: §28.3 #4 pide que no haya pruebas salteadas ni pendientes. Las reglas por nombre de check:forbidden no
 * ven opciones como `{ skip: true }` ni el skip del contexto. Este reporter sí, porque mira el resultado de cada
 * prueba. Las pruebas que quedan afuera por un filtro de la corrida no cuentan.
 *
 * Memoria: O(m + o); n = m + o, archivos de la corrida más pruebas salteadas o pendientes que se listan.
 */
export class SkippedTestsReporter implements Reporter {
  readonly #filters = new Map<string, ModuleFilter>();
  /**
   * Devuelve el patrón de `-t` de la corrida. Hasta que `onInit` lo reemplaza, no hay patrón.
   *
   * @returns El patrón global de Vitest, o `undefined` si la corrida no tiene `-t`.
   *
   * Por qué: el valor vive en la instancia de Vitest, que llega después de crear el reporter.
   */
  #globalPattern: () => RegExp | undefined = () => undefined;

  /**
   * Guarda la forma de leer el patrón de `-t`, que vive en la instancia de Vitest.
   *
   * @param vitest - Instancia de Vitest de la corrida.
   *
   * Efectos: cambia `#globalPattern` para leer el patrón en cada decisión.
   */
  onInit(vitest: Vitest): void {
    /**
     * Lee el patrón de `-t` de la instancia de Vitest en cada decisión, porque puede cambiar entre corridas.
     *
     * @returns El patrón global de la corrida, o `undefined` si no tiene `-t`.
     */
    this.#globalPattern = () => vitest.getGlobalTestNamePattern();
  }

  /**
   * Arma los filtros de cada archivo de la corrida, al empezar.
   *
   * @param specifications - Archivos de prueba que la corrida va a correr, con su proyecto y sus filtros.
   *
   * Efectos: vacía `#filters` y lo vuelve a llenar.
   *
   * Por qué: el mapa se reinicia en cada corrida para que un filtro viejo no se aplique a un archivo nuevo.
   * Complejidad: O(m); n = m, archivos de la corrida.
   */
  onTestRunStart(specifications: readonly TestSpecification[]): void {
    this.#filters.clear();
    for (const specification of specifications) {
      this.#filters.set(moduleKey(specification.project.name, specification.moduleId), filterOf(specification));
    }
  }

  /**
   * Al terminar la corrida, lista las pruebas salteadas o pendientes por su código y fija el código de salida en 1.
   *
   * @param testModules - Archivos de prueba de la corrida, con sus pruebas.
   * @param _errors - No se usa: este reporter solo mira las pruebas.
   * @param reason - Motivo con el que terminó la corrida. Solo se listan pruebas si fue `passed`.
   *
   * Efectos: escribe en stderr la lista de pruebas y fija `process.exitCode` en 1 si hay alguna.
   *
   * Por qué: si la corrida ya falló, no agrega nada. Vitest sale con error igual, y las pruebas canceladas por `bail`
   * no se deben confundir con las salteadas.
   * Complejidad: O(t + s); n = t + s, pruebas y suites de la corrida.
   */
  onTestRunEnd(testModules: readonly TestModule[], _errors: readonly unknown[], reason: TestRunEndReason): void {
    if (reason !== 'passed') {
      return;
    }
    const offenders: string[] = [];
    for (const testModule of testModules) {
      this.#collectOffenders(testModule, offenders);
    }
    if (offenders.length === 0) {
      return;
    }
    process.stderr.write(
      `prueba salteada o pendiente (§28.3 #4): ninguna prueba se saltea ni se deja pendiente\n${offenders.join('\n')}\n`,
    );
    process.exitCode = 1;
  }

  /**
   * Agrega a `offenders` las suites pendientes y las pruebas salteadas o pendientes por su código, de un archivo.
   *
   * @param testModule - Archivo de prueba ya terminado, con sus suites y pruebas.
   * @param offenders - Lista de la corrida. Se modifica en el lugar: agrega una línea por cada hallazgo.
   *
   * Efectos: solo agrega texto a `offenders`. Lee los filtros del archivo a través de `#isSkippedOnPurpose`.
   *
   * Por qué: las suites se revisan aparte. Una suite pendiente puede no tener pruebas adentro, y entonces
   * ninguna prueba la delata.
   * Complejidad: O(s + t); n = s + t, suites y pruebas del archivo. Cada recorrido del árbol pasa una vez. Cada prueba
   * salteada suma el costo de su búsqueda de patrón (ver `#isSkippedOnPurpose`).
   */
  #collectOffenders(testModule: TestModule, offenders: string[]): void {
    // Una suite pendiente («describe('x', { todo: true })») puede no tener pruebas adentro, y entonces ninguna prueba la
    // delata. Ningún filtro de la corrida deja una suite en «todo».
    for (const testSuite of testModule.children.allSuites()) {
      if (testSuite.options.mode === 'todo') {
        offenders.push(`  ${testModule.relativeModuleId} > ${testSuite.fullName}`);
      }
    }
    for (const testCase of testModule.children.allTests()) {
      if (this.#isSkippedOnPurpose(testCase)) {
        offenders.push(`  ${testModule.relativeModuleId} > ${testCase.fullName}`);
      }
    }
  }

  /**
   * Indica si una prueba quedó salteada o pendiente por su propio código y no por un filtro de la corrida.
   *
   * @param testCase - Prueba ya terminada.
   * @returns `true` si el resultado es salteado y: el modo no es «skip» (pendiente, o el skip del contexto con el
   * modo «run»), o el modo es «skip» y ningún filtro de la corrida la dejó afuera. `false` en cualquier otro caso.
   *
   * Por qué: con el modo «skip», el mismo modo lo puede poner un filtro de la corrida. Por eso se compara el nombre
   * completo con el patrón del archivo, el de `-t` o el del proyecto, en ese orden (el mismo que usa el runner). Con
   * un filtro acotado por línea, id, nombre o etiqueta no se puede distinguir, y la prueba se da por no salteada.
   * Complejidad: O(l); n = l, largo del nombre completo. La búsqueda de un patrón regex no garantiza tiempo lineal.
   */
  #isSkippedOnPurpose(testCase: TestCase): boolean {
    if (testCase.result().state !== 'skipped') {
      return false;
    }
    // `options.mode` es el modo con el que se juntó la prueba, después de aplicar los filtros: «todo» es pendiente y
    // «run» con resultado salteado es el skip del contexto. Solo «skip» puede venir de un filtro de la corrida.
    if (testCase.options.mode !== 'skip') {
      return true;
    }
    const filter = this.#filters.get(moduleKey(testCase.project.name, testCase.module.moduleId)) ?? NO_FILTER;
    if (filter.narrowed) {
      return false;
    }
    // El mismo orden que el runner: el patrón del archivo, el de «-t» y el del proyecto (el que fija Stryker), contra el
    // nombre completo de la prueba (`fullName` es el mismo texto que el `fullTestName` que compara el runner; `search` no depende de `lastIndex`).
    const pattern = filter.pattern ?? this.#globalPattern() ?? testCase.project.config.testNamePattern;
    return pattern === undefined || testCase.fullName.search(pattern) !== -1;
  }
}
