// Árboles de prueba en un directorio temporal: cada prueba de las herramientas arma el repositorio mínimo que
// necesita, corre la herramienta con la raíz inyectada y lo borra al terminar. Nada se escribe en el repo real.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { runBounded } from '../../support/bounded-spawn.ts';

export const REPO_ROOT = resolve(import.meta.dirname, '../../..');

const created: string[] = [];

export function makeTree(files: Readonly<Record<string, string>>): string {
  const root = mkdtempSync(join(tmpdir(), 'dbm-tooling-'));
  created.push(root);
  for (const [relativePath, content] of Object.entries(files)) {
    const target = join(root, relativePath);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  return root;
}

export function removeTrees(): void {
  for (const root of created.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

export interface ToolRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

// Corre un script de Node del repositorio (o el binario de una dependencia) con el Node actual, con el tope por defecto
// de runBounded: si no termina, lanza con el script, los argumentos y su salida en lugar de colgar la corrida.
export function runNode(script: string, args: readonly string[], cwd: string = REPO_ROOT): ToolRun {
  const result = runBounded(process.execPath, [resolve(REPO_ROOT, script), ...args], { cwd });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}
