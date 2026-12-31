// Pruebas de componentes de Angular (NC-001.12, 001 T036): corre `ng test` con cobertura y los umbrales de
// angular.json. Mientras src/frontend no tenga ningún .spec.ts, avisa en una línea y sale con 0; con el primero se
// activa sola. Código sin prueba no pasa en silencio: lo marca test:inventory.
// Uso: node scripts/component-tests.ts [argumentos de ng test]. Salida: la de ng test.
import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
// @angular/cli no exporta su binario: se ubica desde su package.json, que sí exporta.
const NG = join(dirname(require.resolve('@angular/cli/package.json')), 'bin/ng.js');
// Mismo patrón que `include` de la opción `test` en angular.json.
const COMPONENT_SPECS = 'src/frontend/**/*.spec.ts';

/**
 * Punto de entrada: avisa si no hay pruebas de componentes y, si hay, corre `ng test` una sola vez con cobertura.
 *
 * Uso: `node scripts/component-tests.ts [argumentos de ng test]`. Código de salida: el de `ng test`; 0 si todavía no
 * hay ningún `.spec.ts` en `src/frontend` (con aviso).
 *
 * Por qué: `ng test` falla si no encuentra pruebas, y `npm run verify` tiene que pasar antes de la primera pantalla.
 * Complejidad: O(f); f = archivos de src/frontend que recorre el glob.
 */
function main(): void {
  if (globSync(COMPONENT_SPECS, { cwd: process.cwd() }).length === 0) {
    process.stdout.write('AVISO: src/frontend no tiene pruebas de componentes (ningún src/frontend/**/*.spec.ts)\n');
    return;
  }
  const args = [NG, 'test', '--no-watch', '--coverage', ...process.argv.slice(2)];
  const result = spawnSync(process.execPath, args, { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
}

main();
