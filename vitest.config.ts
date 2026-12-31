// Vitest (001 T006, §16.1, FR-025): un proyecto por tipo de prueba, definidos en scripts/vitest-projects.ts, y
// umbrales de cobertura por capa de §16.8 (scripts/quality-thresholds.ts). Las pruebas de componentes de Angular
// corren con el builder @angular/build:unit-test de angular.json (NC-001.12), no con esta configuración.
import { defineConfig } from 'vitest/config';

import { LAYER_THRESHOLDS } from './scripts/quality-thresholds.ts';
import { VITEST_PROJECTS } from './scripts/vitest-projects.ts';
import { SkippedTestsReporter } from './scripts/vitest-reporters/skipped-tests.ts';

const coverageThresholds = Object.fromEntries(
  LAYER_THRESHOLDS.map((threshold) => [threshold.glob, { lines: threshold.lines, branches: threshold.branches }]),
);

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // §28.3 #4: una prueba enfocada hace fallar la corrida en lugar de ocultar al resto.
    allowOnly: false,
    // §28.3 #4: una prueba salteada o pendiente (por su API, sus opciones o el skip del contexto) también hace fallar la
    // corrida, en todos los proyectos. Las que quedan afuera por un filtro (-t, Stryker) no cuentan.
    reporters: ['default', new SkippedTestsReporter()],
    // Solo corta una prueba colgada; ninguna mide tiempo. Con cobertura, un bucle largo tarda unas 10 veces más y los 5 s
    // por defecto cortaban en CI pruebas sanas (la de escala O(n²) y las que arman un proyecto de TypeScript).
    testTimeout: 30_000,
    // Lo mismo para beforeAll y afterAll: con 10 s por defecto, un gancho sano cortaba en CI cuando otras pruebas
    // ocupaban los núcleos (ODD 015, «las pruebas de test-tla saturan la suite»).
    hookTimeout: 30_000,
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    projects: VITEST_PROJECTS.map((project) => ({
      extends: true,
      test:
        project.mode === 'bench'
          ? {
              name: project.name,
              include: [],
              benchmark: { include: [...project.include], exclude: [...project.exclude] },
            }
          : {
              name: project.name,
              include: [...project.include],
              exclude: [...project.exclude],
              benchmark: { include: [] },
            },
    })),
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,mts,cts}'],
      // El frontend lo mide `npm run test:components` con sus propios umbrales (angular.json) y los modelos de tla-ts los
      // comprueba `make test-tla` (015 T034): acá contarían como código sin cubrir.
      exclude: ['src/**/*.d.{ts,mts,cts}', 'src/**/*.spec.ts', 'src/frontend/**', 'src/backend/tla-tsTest/**'],
      reportsDirectory: 'reports/coverage',
      reporter: ['text-summary', 'json-summary'],
      thresholds: coverageThresholds,
    },
  },
});
