// Precarga de prueba (012 T003, FR-005 (a); test-breaker): simula una dependencia que escribe en `process.stdout` al
// importarse. Un gancho de carga antepone esa escritura al código de `src/backend/lib/uuid/index.ts`, que importa el
// composition root de core y de engine. Si la guarda de stdout se instala antes de evaluar las dependencias, el ruido
// sale por stderr; si no, el otro lado lee una marca inválida. No entra en el producto.
import { registerHooks } from 'node:module';

/** Texto del ruido; la prueba lo busca en stderr. */
export const IMPORT_NOISE = 'import-noise-from-a-dependency\n';

const TARGET = '/src/backend/lib/uuid/index.ts';

registerHooks({
  load(url, context, nextLoad) {
    const loaded = nextLoad(url, context);
    if (!url.endsWith(TARGET) || loaded.source === undefined) return loaded;
    const source = typeof loaded.source === 'string' ? loaded.source : new TextDecoder().decode(loaded.source);
    return { ...loaded, source: `process.stdout.write(${JSON.stringify(IMPORT_NOISE)});\n${source}` };
  },
});
