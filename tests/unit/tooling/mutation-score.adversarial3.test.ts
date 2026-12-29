// Ronda 3 de test-breaker sobre mutation-score (001 T006, §16.8): archivos sin código de ejecución que no son un
// módulo (sin import ni export) y que el compilador igual emite con un «"use strict";». Un archivo vacío, uno con
// solo comentarios o una declaración ambiental no tienen nada que Stryker pueda mutar; no deben contar como faltantes
// de un reporte sin alcance. Los controles (enum, const enum) sí son código.
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { hasRuntimeCode } from '../../../scripts/mutation-score/runtime.ts';
import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const FILE = 'src/backend/domain/a.ts';
const EMPTY_REPORT = JSON.stringify({ schemaVersion: '2', thresholds: { high: 80, low: 60 }, files: {} });

afterEach(removeTrees);

describe('hasRuntimeCode on files that are not modules', () => {
  it.each([
    ['an empty file', ''],
    ['a file with only a BOM', '\uFEFF'],
    ['a file with only comments', '// Puerto pendiente.\n/** Sin código todavía. */\n'],
    ['an interface without export', 'interface Port {\n  run(): void;\n}\n'],
    ['an ambient module augmentation', "declare module 'x' {\n  export const y: number;\n}\n"],
    ['a declared const enum', 'declare const enum Mode {\n  Copy,\n}\n'],
  ])('reports no runtime code for %s', (_case, text) => {
    expect(hasRuntimeCode(FILE, text)).toBe(false);
  });

  it.each([
    ['an enum', 'export enum Mode {\n  Copy,\n}\n'],
    ['a const enum (isolatedModules keeps it)', 'export const enum Mode {\n  Copy,\n}\n'],
    ['a decorated class', 'const mark = (_c: unknown, _x: unknown): void => undefined;\n@mark\nexport class C {}\n'],
    ['a namespace with a value', 'export namespace N {\n  export const x = 1;\n}\n'],
  ])('reports runtime code for %s (control)', (_case, text) => {
    expect(hasRuntimeCode(FILE, text)).toBe(true);
  });
});

describe('mutation-score CLI on a layer whose only file is empty', () => {
  it('warns that the layer has no mutants yet instead of failing', () => {
    const root = makeTree({ [FILE]: '', 'report.json': EMPTY_REPORT });

    const result = runNode('scripts/mutation-score.ts', [join(root, 'report.json')], root);

    expect(result.stdout).toContain('AVISO: domain sin mutantes todavía');
    expect(result.status).toBe(0);
  });
});
