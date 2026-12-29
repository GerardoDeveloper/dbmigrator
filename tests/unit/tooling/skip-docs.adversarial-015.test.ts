// test-breaker sobre SKIP_DOCS (015 T008, NC-015.9): en CI check:docs no se puede omitir. La guarda de check-docs.sh
// lee solo .github/workflows/, y GITHUB_ACTIONS llega al contenedor solo porque docker/compose.yaml lo reenvía.
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { makeTree, removeTrees, REPO_ROOT } from './fixture-tree.ts';

const CONTROL = join(REPO_ROOT, 'scripts/dev/check-docs.sh');
// npm falso: deja una marca si le piden check:docs, así se ve si el control lo corrió.
const FAKE_NPM = '#!/usr/bin/env bash\n: > "$DBM_TEST_MARK"\nexit 0\n';

interface ControlRun {
  readonly status: number | null;
  readonly ranDocs: boolean;
}

function runControl(files: Readonly<Record<string, string>>): ControlRun {
  const root = makeTree({ 'package.json': '{"scripts":{"check:docs":"x"}}\n', ...files });
  const bin = join(root, '.fake-bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'npm'), FAKE_NPM);
  chmodSync(join(bin, 'npm'), 0o755);
  const mark = join(root, '.mark');
  // Entorno limpio de CI: lo que importa es si la guarda de texto ve la evasión antes de que llegue a CI.
  const env = { PATH: `${bin}:${process.env['PATH'] ?? ''}`, DBM_TEST_MARK: mark, HOME: root };
  const { status } = spawnSync('bash', [CONTROL], { cwd: root, env, encoding: 'utf8' });
  return { status, ranDocs: existsSync(mark) };
}

afterEach(removeTrees);

describe('SKIP_DOCS cannot be smuggled into CI', () => {
  it('rejects a composite action that unsets GITHUB_ACTIONS and sets SKIP_DOCS', () => {
    // Una acción compuesta en .github/actions/ corre dentro del job igual que un paso del workflow, que solo la nombra.
    const action =
      'name: verify\nruns:\n  using: composite\n  steps:\n    - shell: bash\n      run: env -u GITHUB_ACTIONS SKIP_DOCS=1 make verify\n';
    const workflow =
      'name: CI\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: ./.github/actions/verify\n';

    const result = runControl({
      '.github/workflows/ci.yml': workflow,
      '.github/actions/verify/action.yml': action,
    });

    expect(result.status).toBe(1);
    expect(result.ranDocs).toBe(false);
  });

  it('keeps forwarding GITHUB_ACTIONS and SKIP_DOCS to the dev container', () => {
    // Sin GITHUB_ACTIONS en el contenedor, check-docs.sh no sabe que corre en CI y acepta SKIP_DOCS=1.
    const compose = readFileSync(join(REPO_ROOT, 'docker/compose.yaml'), 'utf8');

    expect(compose).toMatch(/^\s+GITHUB_ACTIONS:\s*$/mu);
    expect(compose).toMatch(/^\s+SKIP_DOCS:\s*$/mu);
  });
});
