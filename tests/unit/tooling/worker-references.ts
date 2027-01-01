// Busca con el parser de TypeScript (L-010) los hilos que el código de src/backend/ lanza y los compara con las entradas
// del empaquetado (001 T021): un `new Worker` tiene que apuntar a `new URL('./<nombre>.worker…', import.meta.url)`, y
// cada `<nombre>.worker` citado tiene que ser una entrada. Si aparece un hilo que el paquete no emite, la lista de
// problemas no queda vacía. Solo para pruebas.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import ts from 'typescript';

import { sidecarEntries } from '../../../scripts/sidecar-bundle/entries.ts';
import { toPosixPath, walkFiles } from '../../../scripts/tooling/files.ts';

const SIBLING_WORKER = /^\.\/([^/]+\.worker)(?:\.[jt]s)?$/;

interface FileScan {
  readonly constructsWorker: boolean;
  readonly workerNames: readonly string[];
}

// `import.meta.url`, el segundo argumento de una URL relativa al módulo.
function isImportMetaUrl(node: ts.Node | undefined): boolean {
  return (
    node !== undefined &&
    ts.isPropertyAccessExpression(node) &&
    ts.isMetaProperty(node.expression) &&
    node.name.text === 'url'
  );
}

// Texto fijo del comienzo de la ruta: el literal entero o la cabeza de un template (`./x.worker${ext}`).
function leadingText(node: ts.Node | undefined): string | undefined {
  if (node === undefined) return undefined;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  return ts.isTemplateExpression(node) ? node.head.text : undefined;
}

// Nombre del hilo si `node` es `new URL('./<nombre>.worker…', import.meta.url)`.
function workerUrlName(node: ts.NewExpression): string | undefined {
  if (!ts.isIdentifier(node.expression) || node.expression.text !== 'URL') return undefined;
  if (!isImportMetaUrl(node.arguments?.[1])) return undefined;
  return SIBLING_WORKER.exec(leadingText(node.arguments?.[0]) ?? '')?.[1];
}

function scanSource(file: string): FileScan {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const names: string[] = [];
  let constructsWorker = false;
  const visit = (node: ts.Node): void => {
    if (ts.isNewExpression(node)) {
      if (ts.isIdentifier(node.expression) && node.expression.text === 'Worker') constructsWorker = true;
      const name = workerUrlName(node);
      if (name !== undefined) names.push(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { constructsWorker, workerNames: names };
}

// Problemas encontrados en `root`: cada uno dice el archivo y qué le falta. Vacío si todo hilo sale en el paquete.
export function unbundledWorkers(root: string): string[] {
  const entries = sidecarEntries(root);
  if (!entries.ok) return [`${entries.error.code}: ${entries.error.detail}`];
  const bundled = new Set(entries.value.map((entry) => entry.out));
  const problems: string[] = [];
  for (const file of walkFiles(join(root, 'src', 'backend'))) {
    if (!file.endsWith('.ts')) continue;
    const scan = scanSource(file);
    const path = toPosixPath(root, file);
    if (scan.constructsWorker && scan.workerNames.length === 0)
      problems.push(`${path}: new Worker sin ./<nombre>.worker`);
    for (const name of scan.workerNames) {
      if (!bundled.has(name)) problems.push(`${path}: ${name} no es una entrada del paquete`);
    }
  }
  return problems;
}
