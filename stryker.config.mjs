// Stryker (001 T006, §16.1): mutación de src/ con el runner de Vitest sobre el proyecto `unit`. Stryker solo tiene
// un umbral global; los de §16.8 son por capa y los revisa scripts/mutation-score.ts sobre el reporte JSON
// (`npm run test:mutation` corre los dos). Por eso acá `break` queda en null.
const config = {
  testRunner: 'vitest',
  // vitest.mutation.config.ts es la configuración del repositorio sin las pruebas de tests/unit/tooling/: esas prueban
  // scripts/ y el repositorio entero, no el código que se muta, y dentro del sandbox ven una copia incompleta.
  vitest: { configFile: 'vitest.mutation.config.ts', related: false },
  plugins: ['@stryker-mutator/vitest-runner'],
  // Sin los modelos de tla-ts (015 T034): los comprueba `make test-tla` y ninguna prueba de Vitest mataría sus mutantes.
  mutate: [
    'src/**/*.{ts,mts,cts}',
    '!src/**/*.d.{ts,mts,cts}',
    '!src/**/*.spec.ts',
    '!src/frontend/**',
    '!src/backend/tla-tsTest/**',
  ],
  coverageAnalysis: 'perTest',
  // Vitest no verifica tipos, así que Stryker no necesita anteponer su directiva que apaga el compilador; además,
  // check:forbidden la rechaza y la prueba que revisa el repositorio fallaría dentro del sandbox.
  disableTypeChecks: false,
  reporters: ['clear-text', 'progress', 'json'],
  jsonReporter: { fileName: 'reports/mutation/mutation.json' },
  tempDirName: 'reports/stryker-tmp',
  // El sandbox copia solo lo que corre; reportes, documentación y spikes no.
  ignorePatterns: ['reports', 'documentation', 'spikes', 'infra', 'docker', '.claude', '.specify'],
  cleanTempDir: 'always',
  thresholds: { high: 85, low: 70, break: null },
};

export default config;
