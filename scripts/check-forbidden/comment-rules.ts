// Reglas sobre el texto de un comentario de TS o JS: directivas que apagan el compilador y directivas de ESLint.
// Las directivas de ESLint se leen igual que ESLint 10 (shared/directives.js y plugin-kit parseDirective): la etiqueta
// al principio del comentario y la justificación después de « -- » dentro del mismo comentario. Así el código que
// sigue al comentario no puede aportar una justificación falsa.
import type { RuleId } from './rules.ts';

export interface CommentText {
  // Texto entre los delimitadores («//», «/*» y «*/»), como el `value` de un comentario de ESLint.
  readonly value: string;
  readonly block: boolean;
}

const DIRECTIVE = /^(eslint(?:-env|-enable|-dis\u0061ble(?:(?:-next)?-line)?)?|exported|globals?)(?:\s|$)/u;
const JUSTIFICATION = /\s-{2,}\s/u;
const COMPILER_DIRECTIVE = /@ts-(?:ign\u006Fre|noch\u0065ck)\b/u;
const SUPPRESSION_PREFIX = 'eslint-dis\u0061ble';
// Etiquetas que configuran ESLint desde el comentario. ESLint solo las lee en comentarios de bloque.
const INLINE_CONFIG: ReadonlySet<string> = new Set(['eslint', 'eslint-env', 'exported', 'global', 'globals']);

interface Directive {
  readonly label: string;
  readonly justified: boolean;
}

function parseDirective(value: string): Directive | undefined {
  const separator = JUSTIFICATION.exec(value);
  const directive = (separator === null ? value : value.slice(0, separator.index)).trim();
  const justification = separator === null ? '' : value.slice(separator.index + separator[0].length).trim();
  const label = DIRECTIVE.exec(directive)?.[1];
  return label === undefined ? undefined : { label, justified: justification !== '' };
}

function directiveRule(comment: CommentText): RuleId | undefined {
  const directive = parseDirective(comment.value);
  if (directive === undefined) {
    return undefined;
  }
  if (directive.label.startsWith(SUPPRESSION_PREFIX)) {
    return directive.justified ? undefined : 'unjustified-lint-suppression';
  }
  return comment.block && INLINE_CONFIG.has(directive.label) ? 'inline-lint-config' : undefined;
}

// Reglas que rompe un comentario. Complejidad: O(c), c = largo del comentario.
export function commentRules(comment: CommentText): RuleId[] {
  const rules: RuleId[] = [];
  if (COMPILER_DIRECTIVE.test(comment.value)) {
    rules.push('ts-ignore');
  }
  const directive = directiveRule(comment);
  if (directive !== undefined) {
    rules.push(directive);
  }
  return rules;
}
