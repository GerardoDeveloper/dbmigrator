export interface Violation {
  readonly file: string;
  readonly line: number;
  readonly rule: string;
  readonly message: string;
}

// Destino de las violaciones: el CLI las junta; cada revisor las informa de a una, sin armar listas intermedias.
export type Report = (violation: Violation) => void;

export function compareViolations(a: Violation, b: Violation): number {
  return a.file.localeCompare(b.file) || a.line - b.line || a.rule.localeCompare(b.rule);
}

export function formatViolation(violation: Violation): string {
  return `${violation.file}:${String(violation.line)}: [${violation.rule}] ${violation.message}`;
}
