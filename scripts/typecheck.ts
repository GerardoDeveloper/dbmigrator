// typecheck (§5.1): corre `tsc --noEmit -p <config>` por cada tsconfig recibido. Una configuración cuyo `include`
// todavía no encuentra archivos (por ejemplo, tsconfig.web.json antes de la primera pantalla) se avisa en una línea
// y no se compila: tsc fallaría con TS18003 sin que haya nada que revisar. Apenas aparece el primer archivo, la
// configuración se compila sola. Cualquier otro error de la configuración es falla.
// Uso: node scripts/typecheck.ts <tsconfig>... Salida: 0 si todas pasan; 1 si alguna falla.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

import ts from 'typescript';

// TS18003: «No inputs were found in config file».
const NO_INPUTS_CODE = 18003;
const require = createRequire(import.meta.url);
const TSC = require.resolve('typescript/bin/tsc');

/**
 * Estado de una configuración de TypeScript: sin archivos todavía, lista para compilar, o inválida.
 */
type ConfigState = 'empty' | 'ready' | 'invalid';

/**
 * Clasifica una configuración de TypeScript antes de compilarla.
 *
 * @param configPath - Ruta del tsconfig.
 * @returns `'empty'` si el `include` no encuentra archivos (TS18003 se ignora); `'invalid'` si tiene errores
 * distintos de ese; `'ready'` en otro caso.
 *
 * Por qué: sin esta lectura, tsc falla con TS18003 aunque no haya nada que revisar.
 */
function configState(configPath: string): ConfigState {
  const host: ts.ParseConfigFileHost = {
    ...ts.sys,
    /**
     * Descarta el diagnóstico de un tsconfig que no se puede leer.
     *
     * @returns `undefined`: no se reporta nada desde acá.
     *
     * Por qué: `getParsedCommandLineOfConfigFile` devuelve `undefined` en ese caso, y `configState` lo cuenta como
     * inválido. Así `tsc` muestra el error con su formato habitual.
     */
    onUnRecoverableConfigFileDiagnostic: () => undefined,
  };
  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, {}, host);
  if (parsed === undefined) {
    return 'invalid';
  }
  const otherErrors = parsed.errors.filter((diagnostic) => diagnostic.code !== NO_INPUTS_CODE);
  if (otherErrors.length > 0) {
    return 'invalid';
  }
  return parsed.fileNames.length === 0 ? 'empty' : 'ready';
}

/**
 * Compila una configuración con `tsc --noEmit`, salvo que no tenga archivos todavía.
 *
 * @param configPath - Ruta del tsconfig.
 * @returns `true` si pasa o si se omite con aviso; `false` si `tsc` falla.
 *
 * Efectos: escribe un aviso en stdout si omite la configuración. `tsc` hereda stdout y stderr.
 */
function typecheck(configPath: string): boolean {
  if (configState(configPath) === 'empty') {
    process.stdout.write(`AVISO: typecheck sin archivos todavía en ${configPath} (se activa con el primer .ts)\n`);
    return true;
  }
  // Una configuración inválida también pasa por tsc, para que el error salga con su formato habitual.
  const result = spawnSync(process.execPath, [TSC, '--noEmit', '-p', configPath], { stdio: 'inherit' });
  return result.status === 0;
}

/**
 * Punto de entrada: compila cada configuración recibida y fija el código de salida.
 *
 * Uso: `node scripts/typecheck.ts <tsconfig>...`. Sin argumentos sale con 1 y un mensaje de uso. Código de
 * salida: 0 si todas pasan; 1 si alguna falla.
 */
function main(): void {
  const configs = process.argv.slice(2);
  if (configs.length === 0) {
    process.stderr.write('Uso: node scripts/typecheck.ts <tsconfig>...\n');
    process.exitCode = 1;
    return;
  }
  const failed = configs.filter((config) => !typecheck(config));
  if (failed.length > 0) {
    process.stderr.write(`typecheck: falló ${failed.join(', ')}\n`);
    process.exitCode = 1;
  }
}

main();
