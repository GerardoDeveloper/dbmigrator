import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import type { Report, Violation } from './types.ts';

const DRIVERS_DIR = 'src/backend/drivers';
const ADR_DIR = 'documentation/adr/drivers';

// Carpetas de soporte por lenguaje que no son motores (011 plan y 014 plan). Cualquier otra carpeta directa de
// src/backend/drivers/<lenguaje>/ se trata como un motor y exige su ADR: una carpeta nueva que no es motor tiene que
// sumarse acá a propósito, con su porqué, en lugar de pasar sin control.
const SUPPORT_DIRS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  // Go: binarios (cmd), paquetes internos con internal/lib/ (ADR-0023) y datos de prueba de `go test`.
  ['go', new Set(['cmd', 'internal', 'testdata'])],
  // Java/Gradle: módulos genéricos (lib/, ADR-0023), wrapper y lógica de build de Gradle y sus salidas.
  ['jvm', new Set(['lib', 'gradle', 'buildSrc', 'src', 'build'])],
]);

// drivers/proto/ es el contrato Protobuf compartido: no es un lenguaje con motores.
const SHARED_DIRS: ReadonlySet<string> = new Set(['proto']);

/**
 * Lista las subcarpetas directas de un directorio, sin las ocultas, en orden alfabético.
 *
 * @param dir - Ruta del directorio.
 * @returns Los nombres de las subcarpetas. Vacío si `dir` no existe: una carpeta de drivers que aún no
 * está creada no es un error.
 *
 * Efectos: lee el sistema de archivos. Complejidad: O(e log e), e = entradas de `dir`.
 */
function childDirectories(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * Arma la violación de un motor que no tiene su ADR de lenguaje.
 *
 * @param root - Raíz del repositorio, para buscar `documentation/adr/drivers/<motor>.md`.
 * @param language - Carpeta de lenguaje donde está el motor (`go` o `jvm`).
 * @param engine - Nombre de la carpeta del motor.
 * @returns La violación `driver-without-adr`, o `undefined` si el ADR existe.
 *
 * Por qué: el Art. XII exige fijar el lenguaje antes de codificar; sin ADR no hay decisión que revisar.
 */
function missingAdr(root: string, language: string, engine: string): Violation | undefined {
  const adr = `${ADR_DIR}/${engine}.md`;
  if (existsSync(join(root, adr))) {
    return undefined;
  }
  return {
    file: `${DRIVERS_DIR}/${language}/${engine}`,
    line: 1,
    rule: 'driver-without-adr',
    message: `el driver «${engine}» no tiene ${adr} (Art. XII: la decisión de lenguaje se registra antes de codificar)`,
  };
}

/**
 * Arma la violación de una carpeta bajo `src/backend/drivers/` que no es un lenguaje de drivers.
 *
 * @param language - Nombre de la carpeta.
 * @returns La violación `driver-unknown-language`.
 *
 * Por qué: solo Go y Java escriben drivers (Art. XII). Una carpeta nueva se suma a SUPPORT_DIRS o a
 * SHARED_DIRS a propósito, no pasa sin control.
 */
function unknownLanguage(language: string): Violation {
  return {
    file: `${DRIVERS_DIR}/${language}`,
    line: 1,
    rule: 'driver-unknown-language',
    message: `«${language}» no es un lenguaje de drivers (Go o Java, Art. XII); proto/ es el contrato compartido`,
  };
}

/**
 * Revisa los motores de un lenguaje de drivers y reporta los que no tienen su ADR.
 *
 * @param root - Raíz del repositorio.
 * @param language - Carpeta de lenguaje dentro de `src/backend/drivers/`.
 * @param report - Destino de las violaciones.
 *
 * Efectos: lee el sistema de archivos. Las carpetas de soporte (`cmd`, `lib`, etc.) no exigen ADR.
 */
function checkLanguage(root: string, language: string, report: Report): void {
  const support = SUPPORT_DIRS.get(language);
  if (support === undefined) {
    if (!SHARED_DIRS.has(language)) {
      report(unknownLanguage(language));
    }
    return;
  }
  for (const engine of childDirectories(join(root, DRIVERS_DIR, language))) {
    const violation = support.has(engine) ? undefined : missingAdr(root, language, engine);
    if (violation !== undefined) {
      report(violation);
    }
  }
}

/**
 * Revisa que cada driver de `src/backend/drivers/` tenga su ADR de lenguaje antes de codificar.
 *
 * @param root - Raíz del repositorio.
 * @param report - Destino de las violaciones: una por motor sin ADR o por lenguaje desconocido.
 *
 * Complejidad: O(d), d = carpetas directas de src/backend/drivers/ y de cada lenguaje.
 */
export function checkDriverAdrs(root: string, report: Report): void {
  for (const language of childDirectories(join(root, DRIVERS_DIR))) {
    checkLanguage(root, language, report);
  }
}
