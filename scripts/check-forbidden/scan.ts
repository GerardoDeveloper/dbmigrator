import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { extensionOf, listRootFiles, toPosixPath, walkFiles } from '../tooling/files.ts';
import { findEngineName } from './engine-names.ts';
import { CODE_EXTENSIONS, TEXT_RULES } from './text-rules.ts';
import type { Violation } from './types.ts';

// Raíces revisadas: el código de la app, sus pruebas y las herramientas TS; más los archivos sueltos de la raíz
// (configuraciones). documentation/, .specify/, spikes/ e infra/ no son código del producto.
const SCANNED_DIRS: readonly string[] = ['src', 'tests', 'scripts'];

// Donde los nombres de motores están permitidos (T007; 015 T033(e) se alinea).
const ENGINE_ALLOWED_PREFIXES: readonly string[] = ['src/backend/plugins/', 'src/backend/drivers/'];

function engineRuleApplies(relativePath: string): boolean {
  return relativePath.startsWith('src/') && !ENGINE_ALLOWED_PREFIXES.some((prefix) => relativePath.startsWith(prefix));
}

interface FileContext {
  readonly relativePath: string;
  readonly extension: string;
}

function scanLine(context: FileContext, text: string, line: number): Violation[] {
  const found: Violation[] = [];
  for (const rule of TEXT_RULES) {
    if (rule.extensions.has(context.extension) && rule.pattern.test(text)) {
      found.push({ file: context.relativePath, line, rule: rule.id, message: rule.message });
    }
  }
  return found;
}

function engineViolation(relativePath: string, text: string, line: number): Violation | undefined {
  const name = findEngineName(text);
  if (name === undefined) {
    return undefined;
  }
  return {
    file: relativePath,
    line,
    rule: 'engine-name-outside-plugins',
    message: `nombre de motor «${name}» fuera de src/backend/plugins y src/backend/drivers (Art. II): falta un puerto o una capability`,
  };
}

// Complejidad: O(c), c = caracteres del archivo (una pasada por línea con un número fijo de reglas).
export function scanFile(root: string, absolutePath: string): Violation[] {
  const extension = extensionOf(absolutePath);
  if (!CODE_EXTENSIONS.has(extension)) {
    return [];
  }
  const relativePath = toPosixPath(root, absolutePath);
  const checksEngines = engineRuleApplies(relativePath);
  const violations: Violation[] = [];
  const lines = readFileSync(absolutePath, 'utf8').split(/\r?\n/);
  lines.forEach((text, index) => {
    violations.push(...scanLine({ relativePath, extension }, text, index + 1));
    const engine = checksEngines ? engineViolation(relativePath, text, index + 1) : undefined;
    if (engine !== undefined) {
      violations.push(engine);
    }
  });
  return violations;
}

export function* scannedFiles(root: string): Generator<string> {
  yield* listRootFiles(root);
  for (const dir of SCANNED_DIRS) {
    yield* walkFiles(join(root, dir));
  }
}
