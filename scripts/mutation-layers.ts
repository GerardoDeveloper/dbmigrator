// Lista de las capas que `make test-mutation LAYER=<capa>` acepta (001 T034), tomada de scripts/quality-thresholds.ts.
// Uso: node scripts/mutation-layers.ts [--with-code], desde la raíz del repositorio.
//   - sin opciones: una capa con mutación por línea. Con ella validan el Makefile y scripts/dev/test-mutation.sh.
//   - --with-code: solo las que tienen al menos un archivo que Stryker mutaría. Con ella arma nightly.yml su matriz y
//     test-mutation.sh avisa, sin lanzar Stryker, por una capa vacía.
// Solo usa módulos de Node, así corre en el trabajo `detect` de nightly.yml sin `npm ci`. Salida: 0; 2 ante otra opción.
import { hasMutableFiles, MUTATION_LAYERS } from './mutation-score/layers.ts';

const WITH_CODE = '--with-code';

/**
 * Punto de entrada: imprime las capas pedidas, una por línea, en el orden de `LAYER_THRESHOLDS`.
 *
 * Efectos: escribe en stdout; con `--with-code`, recorre las carpetas de las capas bajo el directorio de trabajo. Ante
 * una opción desconocida escribe el uso en stderr y fija el código de salida 2.
 * Complejidad: O(f); n = f, archivos de las carpetas de las capas (cada una corta en su primer archivo mutable).
 */
function main(): void {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== WITH_CODE)) {
    process.stderr.write(`uso: node scripts/mutation-layers.ts [${WITH_CODE}]\n`);
    process.exitCode = 2;
    return;
  }
  const root = process.cwd();
  const layers = MUTATION_LAYERS.filter((layer) => args.length === 0 || hasMutableFiles(root, layer));
  process.stdout.write(layers.map((layer) => `${layer.layer}\n`).join(''));
}

main();
