// Preparación global de Playwright (010 T002, T004 y T016): arma una sola vez, uno detrás del otro, los builds que
// sirven csp.spec.ts (`production`) y gallery.spec.ts (`gallery`). Por qué acá y no en un beforeAll de cada prueba: con
// dos workers los dos `ng build` corrían a la vez y se peleaban los núcleos; así cada uno corre una vez y con la
// máquina para él. Si un build falla, no corre ninguna prueba y el error trae la salida de `ng build`.
import { buildOutputDir, buildRenderer } from './static-build.ts';

// Configuraciones que exigen cero advertencias: en la galería, un componente importado y sin usar o un presupuesto
// también es una falla (gallery.spec.ts).
const NO_WARNINGS: ReadonlySet<string> = new Set(['gallery']);
const BUILDS = ['production', 'gallery'] as const;

/**
 * Arma los builds de `BUILDS` en serie.
 *
 * @throws {Error} Si un `ng build` termina con un código distinto de 0, o si una configuración de `NO_WARNINGS` escribe
 * `WARNING`; el mensaje trae la salida del build.
 * @throws SpawnTimeoutError si un `ng build` pasa el tope `NG_BUILD_TIMEOUT_MS` de static-build.ts (3 minutos); el
 * mensaje trae el comando y la cola de su salida, y no corre ninguna prueba.
 * Efectos: corre `ng build` por cada configuración (bloquea mientras compila, con ese tope) y escribe en
 * `buildOutputDir`.
 */
export default function globalSetup(): void {
  for (const configuration of BUILDS) {
    const build = buildRenderer(configuration, buildOutputDir(configuration));
    if (build.status !== 0) {
      throw new Error(`ng build --configuration ${configuration} falló (${String(build.status)}):\n${build.output}`);
    }
    if (NO_WARNINGS.has(configuration) && build.output.includes('WARNING')) {
      throw new Error(`advertencias de ng build --configuration ${configuration}:\n${build.output}`);
    }
  }
}
