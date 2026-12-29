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
    // Una prueba sin ninguna aserción falla al correr: la cobertura sola no distingue una prueba que verifica de una que
    // solo ejecuta el código (ESLint lo avisa en el editor con vitest/expect-expect; esto lo cierra en la corrida).
    expect: { requireAssertions: true },
    restoreMocks: true,
    unstubEnvs: true,
    unstubGlobals: true,
    projects: VITEST_PROJECTS.map((project) => ({
      extends: true,
      test:
        project.mode === 'bench'
          ? { name: project.name, benchmark: { include: [...project.include], exclude: [...project.exclude] } }
          : { name: project.name, include: [...project.include], exclude: [...project.exclude] },
    })),
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,mts,cts}'],
      exclude: ['src/**/*.d.{ts,mts,cts}', 'src/**/*.spec.ts'],
      reportsDirectory: 'reports/coverage',
      reporter: ['text-summary', 'json-summary'],
      thresholds: coverageThresholds,
    },
  },
});
