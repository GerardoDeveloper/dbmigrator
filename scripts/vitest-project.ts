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
// En `vitest bench`, Vitest 5 corre una variante de cada proyecto llamada «<nombre> (bench)» y descarta el original, así
// que el filtro tiene que nombrar la variante: `--project bench` no elige ninguna.
const BENCH_VARIANT_SUFFIX = ' (bench)';

/**
 * Lista los archivos de prueba de un proyecto de Vitest.
 *
 * @param project - Proyecto con sus patrones de inclusión y exclusión.
 * @param cwd - Directorio desde el que se resuelven los patrones.
 * @returns Las rutas que coinciden. Vacío si el proyecto todavía no tiene pruebas.
 *
 * Efectos: lee el sistema de archivos. Complejidad: O(f), f = archivos bajo tests/ que recorre el glob.
 */
function projectFiles(project: VitestProject, cwd: string): string[] {
  return globSync([...project.include], { cwd, exclude: [...project.exclude] });
}

/**
 * Arma los argumentos de Vitest para un proyecto: `run` o `bench` según el modo, más lo que pasó el usuario.
 *
 * @param project - Proyecto a correr.
 * @param extra - Argumentos adicionales, que se pasan sin cambios.
 * @returns La lista para `spawnSync`, empezando por la ruta de Vitest.
 */
function vitestArgs(project: VitestProject, extra: readonly string[]): string[] {
  if (project.mode === 'bench') {
    return [VITEST, 'bench', '--run', '--project', `${project.name}${BENCH_VARIANT_SUFFIX}`, ...extra];
  }
  return [VITEST, 'run', '--project', project.name, ...extra];
}

/**
 * Punto de entrada: elige el proyecto, avisa si no tiene pruebas y corre Vitest.
 *
 * Uso: `node scripts/vitest-project.ts <proyecto> [argumentos de vitest]`. Código de salida: el de Vitest;
 * 0 si el proyecto está vacío (con aviso); 1 si el proyecto no existe.
 *
 * Por qué: un proyecto sin archivos sale con 0 para no romper `make verify` antes de su feature; con archivos,
 * Vitest corre sin `passWithNoTests`, así que cualquier falla cuenta.
 */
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
