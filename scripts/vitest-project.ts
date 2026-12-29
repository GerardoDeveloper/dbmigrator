// Corre un proyecto de Vitest (§5.1). Si el proyecto todavía no tiene archivos de prueba, lo avisa en una línea con la
// tarea que trae las primeras y sale con 0; con al menos un archivo, corre Vitest sin `passWithNoTests`, así que
// cualquier falla cuenta. Uso: node scripts/vitest-project.ts <proyecto> [argumentos de vitest]. Salida: la de Vitest;
// 1 si el proyecto no existe.
import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { VITEST_PROJECTS, type VitestProject } from './vitest-projects.ts';

const require = createRequire(import.meta.url);
// vitest no exporta su binario como subruta: se ubica desde su package.json, que sí exporta.
const VITEST = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');

// Complejidad: O(f), f = archivos bajo tests/ que recorre el glob.
function projectFiles(project: VitestProject, cwd: string): string[] {
  return globSync([...project.include], { cwd, exclude: [...project.exclude] });
}

function vitestArgs(project: VitestProject, extra: readonly string[]): string[] {
  const command = project.mode === 'bench' ? ['bench', '--run'] : ['run'];
  return [VITEST, ...command, '--project', project.name, ...extra];
}

function main(): void {
  const [name, ...extra] = process.argv.slice(2);
  const project = VITEST_PROJECTS.find((candidate) => candidate.name === name);
  if (project === undefined) {
    const names = VITEST_PROJECTS.map((candidate) => candidate.name).join(', ');
    process.stderr.write(`Proyecto de Vitest desconocido: ${String(name)} (proyectos: ${names})\n`);
    process.exitCode = 1;
    return;
  }
  if (projectFiles(project, process.cwd()).length === 0) {
    process.stdout.write(
      `AVISO: el proyecto ${project.name} no tiene pruebas todavía (las trae ${project.enabledBy})\n`,
    );
    return;
  }
  const result = spawnSync(process.execPath, vitestArgs(project, extra), { stdio: 'inherit' });
  process.exitCode = result.status ?? 1;
}

main();
