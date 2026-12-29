// Umbrales por capa de §16.8 (fuente única): los usan vitest.config.ts (cobertura) y scripts/mutation-score.ts
// (mutation score de Stryker). `mutation: undefined` = la tabla no fija mutación para esa capa (renderer).
// `lib` no figura: §16.8 no la incluye y NC-015.8 solo fija el 80 % para la lib de Go, Java y Rust (duda abierta).

export interface LayerThreshold {
  readonly layer: string;
  readonly glob: string;
  readonly lines: number;
  readonly branches: number;
  readonly mutation: number | undefined;
}

export const LAYER_THRESHOLDS: readonly LayerThreshold[] = [
  { layer: 'domain', glob: 'src/backend/domain/**', lines: 98, branches: 95, mutation: 85 },
  { layer: 'application', glob: 'src/backend/application/**', lines: 95, branches: 90, mutation: 80 },
  { layer: 'infrastructure', glob: 'src/backend/infrastructure/**', lines: 85, branches: 80, mutation: 70 },
  { layer: 'plugins', glob: 'src/backend/plugins/**', lines: 85, branches: 80, mutation: 70 },
  { layer: 'renderer', glob: 'src/frontend/**', lines: 80, branches: 75, mutation: undefined },
];
