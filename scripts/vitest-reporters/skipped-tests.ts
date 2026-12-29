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
  readonly pattern: RegExp | undefined;
  readonly narrowed: boolean;
}

const NO_FILTER: ModuleFilter = { pattern: undefined, narrowed: false };

// Clave de un archivo de prueba dentro de un proyecto (el mismo archivo puede correr en dos proyectos).
const moduleKey = (project: string, moduleId: string): string => `${project}\u0000${moduleId}`;

// Indica si una lista opcional de filtros tiene algún elemento.
const isSet = (values: readonly unknown[] | undefined): boolean => values !== undefined && values.length > 0;

// Filtros que la corrida le aplica a un archivo, como los recibe el runner de Vitest.
function filterOf(specification: TestSpecification): ModuleFilter {
  const narrowed =
    isSet(specification.testLines) ||
    isSet(specification.testIds) ||
    isSet(specification.testNames) ||
    isSet(specification.testTagsFilter);
  return { pattern: specification.testNamePattern, narrowed };
}

// Reporter de Vitest que hace fallar la corrida si alguna prueba quedó salteada o pendiente. Memoria: O(m + o),
// m = archivos de la corrida (sus filtros), o = pruebas salteadas o pendientes que se listan.
export class SkippedTestsReporter implements Reporter {
  readonly #filters = new Map<string, ModuleFilter>();
  #globalPattern: () => RegExp | undefined = () => undefined;

  onInit(vitest: Vitest): void {
    // El patrón de «-t» vive en la instancia de Vitest y se lee en cada corrida (puede cambiar entre corridas).
    this.#globalPattern = () => vitest.getGlobalTestNamePattern();
  }

  onTestRunStart(specifications: readonly TestSpecification[]): void {
    this.#filters.clear();
    for (const specification of specifications) {
      this.#filters.set(moduleKey(specification.project.name, specification.moduleId), filterOf(specification));
    }
  }

  // Al terminar una corrida que pasó, lista las pruebas salteadas o pendientes y fija el código de salida en 1. Si la
  // corrida ya falló no agrega nada: Vitest sale con error igual y las pruebas canceladas por `bail` no se confunden.
  // Complejidad: O(t), t = pruebas de la corrida.
  onTestRunEnd(testModules: readonly TestModule[], _errors: readonly unknown[], reason: TestRunEndReason): void {
    if (reason !== 'passed') {
      return;
    }
    const offenders: string[] = [];
    for (const testModule of testModules) {
      for (const testCase of testModule.children.allTests()) {
        if (this.#isSkippedOnPurpose(testCase)) {
          offenders.push(`  ${testModule.relativeModuleId} > ${testCase.fullName}`);
        }
      }
    }
    if (offenders.length === 0) {
      return;
    }
    process.stderr.write(
      `prueba salteada o pendiente (§28.3 #4): ninguna prueba se saltea ni se deja pendiente\n${offenders.join('\n')}\n`,
    );
    process.exitCode = 1;
  }

  // Indica si la prueba quedó salteada o pendiente por su propio código y no por un filtro de la corrida.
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
