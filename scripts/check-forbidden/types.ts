/**
 * Una regla rota en un archivo, con su línea y el mensaje para el desarrollador.
 */
export interface Violation {
  /** Ruta relativa a la raíz, con barras «/». */
  readonly file: string;
  /** Línea donde se rompió, desde 1. Los hallazgos de ruta usan la línea 1. */
  readonly line: number;
  /** Identificador de la regla (un `RuleId`, o el de un control de drivers). */
  readonly rule: string;
  /** Texto del mensaje, en español, con lo que hay que hacer. */
  readonly message: string;
}

/**
 * Destino de las violaciones. El CLI las junta; cada revisor las informa de a una, sin armar listas intermedias.
 */
export type Report = (violation: Violation) => void;

/**
 * Compara dos violaciones para ordenar el informe: por archivo, después por línea y después por regla.
 *
 * @param a - Primera violación.
 * @param b - Segunda violación.
 * @returns Negativo, cero o positivo, como exige `Array.prototype.sort`.
 */
export function compareViolations(a: Violation, b: Violation): number {
  return a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule);
}

/**
 * Da formato a una violación con la convención «archivo:línea: [regla] mensaje».
 *
 * @param violation - Violación a formatear.
 * @returns Una línea de texto, sin salto final.
 */
export function formatViolation(violation: Violation): string {
  return `${violation.file}:${String(violation.line)}: [${violation.rule}] ${violation.message}`;
}
