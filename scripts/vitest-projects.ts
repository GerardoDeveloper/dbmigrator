// Fuente única de los proyectos de Vitest (§16.1, FR-025): la usan vitest.config.ts y scripts/vitest-project.ts.
// `unit` no carga módulos nativos; las pruebas que cargan better-sqlite3 se nombran *.native.test.ts y corren en
// `native`, con el mismo Node 24.21.0 que se empaqueta como sidecar (supersede.md: sin ELECTRON_RUN_AS_NODE).

/**
 * Un proyecto de Vitest: qué archivos incluye y cómo se corre.
 */
export interface VitestProject {
  /** Nombre del proyecto, el que se pasa a `--project`. */
  readonly name: string;
  /** Patrones de archivos que incluye, relativos a la raíz. */
  readonly include: readonly string[];
  /** Patrones que excluye de `include`. */
  readonly exclude: readonly string[];
  /** `run` para pruebas; `bench` para benchmarks. */
  readonly mode: 'run' | 'bench';
  /** Tarea que trae las primeras pruebas del proyecto, para el aviso de proyecto vacío. */
  readonly enabledBy: string;
}

const NATIVE_SUFFIX = '**/*.native.test.ts';

/**
 * Los proyectos de Vitest del repositorio, en orden. Fuente única para `vitest.config.ts` y para el CLI.
 *
 * Por qué: `unit` excluye los `*.native.test.ts` para no cargar módulos nativos; esos corren en `native`, con el
 * mismo Node que se empaqueta como sidecar.
 */
export const VITEST_PROJECTS: readonly VitestProject[] = [
  { name: 'unit', include: ['tests/unit/**/*.test.ts'], exclude: [NATIVE_SUFFIX], mode: 'run', enabledBy: '001 T001' },
  {
    name: 'native',
    include: ['tests/unit/**/*.native.test.ts'],
    exclude: [],
    mode: 'run',
    enabledBy: '001 T042 y 002 (App DB y TraceStore con better-sqlite3)',
  },
  {
    name: 'contract',
    include: ['tests/contract/**/*.test.ts'],
    exclude: [],
    mode: 'run',
    enabledBy: '002 y 004 (suites de contrato)',
  },
  {
    name: 'integration',
    include: ['tests/integration/**/*.test.ts'],
    exclude: [],
    mode: 'run',
    enabledBy: 'las pruebas de integración de cada feature (motores de make db-up)',
  },
  { name: 'chaos', include: ['tests/chaos/**/*.test.ts'], exclude: [], mode: 'run', enabledBy: '007 (matriz 15.5)' },
  { name: 'bench', include: ['tests/bench/**/*.bench.ts'], exclude: [], mode: 'bench', enabledBy: '007 T027' },
];
