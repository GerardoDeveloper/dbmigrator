// hasRuntimeCode sobre archivos que no son módulo (001 T006, devolución 3, M3): la directiva «"use strict";» que el
// compilador agrega no cuenta como código, pero un archivo sin import ni export con código sí.
import { describe, expect, it } from 'vitest';

import { hasRuntimeCode } from '../../../scripts/mutation-score/runtime.ts';

describe('hasRuntimeCode on scripts that are not modules', () => {
  it.each([
    ['a statement', 'const total = 1 + 1;\nglobalThis.total = total;\n'],
    ['a directive followed by a call', "'use strict';\nsetTimeout(() => undefined, 0);\n"],
    ['a function', 'function add(a: number, b: number): number {\n  return a + b;\n}\n'],
  ])('reports runtime code for %s', (_case, text) => {
    expect(hasRuntimeCode('src/backend/domain/a.ts', text)).toBe(true);
  });

  it('reports no runtime code for a file with only the directive', () => {
    expect(hasRuntimeCode('src/backend/domain/a.ts', "'use strict';\n")).toBe(false);
  });
});
