// Reglas de check:forbidden (001 T007, §28.3 #3 y #4, §28.5) y el informe por archivo. Los mensajes viven acá para
// que los revisores (texto, comentarios, código, rutas y enlaces) solo digan qué regla se rompió y en qué línea.
import type { Report } from './types.ts';

/**
 * Identificador de cada regla de check:forbidden. Cada uno tiene su mensaje en `RULE_MESSAGES`.
 */
export type RuleId =
  | 'pending-marker'
  | 'focused-or-skipped-test'
  | 'console-log'
  | 'ts-ignore'
  | 'unjustified-lint-suppression'
  | 'inline-lint-config'
  | 'engine-name-outside-plugins'
  | 'symlink-outside-repo'
  | 'user-data-in-request'
  | 'global-singleton'
  | 'golden-vector-outside-golden';

const RULE_MESSAGES: Readonly<Record<RuleId, string>> = {
  'pending-marker':
    'marcador de pendiente prohibido en el código (§28.3 #3): resolvelo o registralo en documentation/IDEAS.md',
  'focused-or-skipped-test': 'prueba enfocada, salteada o pendiente (§28.3 #4): ninguna prueba se saltea ni se aísla',
  'console-log':
    'salida por consola a stdout prohibida: stdout es solo del protocolo (012 FR-005); usá el logger inyectado',
  'ts-ignore': 'directiva que apaga el compilador de TypeScript: corregí el tipo en lugar de silenciarlo',
  'unjustified-lint-suppression':
    'desactivación de una regla de ESLint sin justificación: agregá « -- <motivo>» dentro del mismo comentario',
  'inline-lint-config':
    'configuración de ESLint en un comentario: apaga o cambia reglas sin que nada lo vea; va en eslint.config.js',
  'engine-name-outside-plugins':
    'nombre de motor fuera de src/backend/plugins y src/backend/drivers, o dentro de una carpeta lib (Art. II, ' +
    'FR-042): falta un puerto o una capability',
  'symlink-outside-repo':
    'enlace simbólico roto o que sale del repositorio: check:forbidden no puede revisar lo que apunta',
  'user-data-in-request':
    'email en un User-Agent, una cabecera HTTP o una URL (015 FR-035): usá el nombre genérico DBMigrator/<versión> ' +
    'y no mandes datos personales del usuario',
  'global-singleton':
    'singleton global (015 FR-037): getInstance, campo estático mutable o estado mutable de módulo; creá la ' +
    'instancia única en el composition root e inyectala',
  'golden-vector-outside-golden':
    'juego de vectores dorados fuera de tests/golden/ (001 FR-028): cada suite los lee de ahí y ningún lenguaje ' +
    'guarda copias propias',
};

/**
 * Informa una regla rota en una línea del archivo.
 *
 * @param rule - Regla rota.
 * @param line - Línea donde se rompió, desde 1.
 * @param detail - Lo encontrado, por ejemplo el nombre del motor. Se agrega al mensaje.
 */
export type Hit = (rule: RuleId, line: number, detail?: string) => void;

/**
 * Crea el informador de un archivo: una violación por regla y línea.
 *
 * @param file - Ruta del archivo, relativa a la raíz.
 * @param report - Destino de las violaciones.
 * @returns El `Hit` del archivo. Descarta los repetidos de la misma regla en la misma línea.
 *
 * Por qué: una línea puede romper la misma regla varias veces (dos nombres de motor); el informe la cuenta una vez.
 * Complejidad: O(1) por llamada; memoria O(v), v = violaciones distintas del archivo.
 */
export function fileReporter(file: string, report: Report): Hit {
  const seen = new Set<string>();
  return (rule, line, detail) => {
    const key = `${String(line)}|${rule}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);
    const message = detail === undefined ? RULE_MESSAGES[rule] : `${RULE_MESSAGES[rule]}: «${detail}»`;
    report({ file, line, rule, message });
  };
}
