// Lista de las capas que `make test-mutation LAYER=<capa>` acepta (001 T034), tomada de scripts/quality-thresholds.ts.
// Uso: node scripts/mutation-layers.ts [--with-code], desde la raíz del repositorio.
//   - sin opciones: una capa con mutación por línea. Con ella validan el Makefile y scripts/dev/test-mutation.sh.
//   - --with-code: solo las que tienen al menos un archivo que Stryker mutaría. Con ella arma nightly.yml su matriz y
//     test-mutation.sh avisa, sin lanzar Stryker, por una capa vacía.
// En los dos modos, si un archivo que la corrida completa muta no está en ninguna capa, no imprime capas: los nombra en
// stderr y sale con 1, así fallan la validación de LAYER, la corrida por capa y el --ready de nightly.yml.
// Solo usa módulos de Node, así corre en el trabajo `detect` de nightly.yml sin `npm ci`. Salida: 0; 1 ante un archivo
// sin capa; 2 ante otra opción.
import { hasMutableFiles, MUTATION_LAYERS, unownedFiles, unownedMessage } from './mutation-score/layers.ts';

const WITH_CODE = '--with-code';

/**
 * Punto de entrada: imprime las capas pedidas, una por línea, en el orden de `LAYER_THRESHOLDS`.
 *
 * Efectos: recorre `src/` bajo el directorio de trabajo y escribe en stdout; con `--with-code`, además recorre las
 * carpetas de las capas. Ante una opción desconocida escribe el uso en stderr y fija el código de salida 2; ante archivos
 * mutables sin capa (`unownedFiles`), los nombra en stderr, no imprime ninguna capa y fija el código 1.
 * Complejidad: O(f); n = f, archivos de `src/`.
 */
function main(): void {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== WITH_CODE)) {
    process.stderr.write(`uso: node scripts/mutation-layers.ts [${WITH_CODE}]\n`);
    process.exitCode = 2;
    return;
  }
  const root = process.cwd();
  const unowned = unownedFiles(root);
  if (unowned.length > 0) {
    process.stderr.write(unownedMessage(unowned));
    process.exitCode = 1;
    return;
  }
  const layers = MUTATION_LAYERS.filter((layer) => args.length === 0 || hasMutableFiles(root, layer));
  process.stdout.write(layers.map((layer) => `${layer.layer}\n`).join(''));
}

main();
