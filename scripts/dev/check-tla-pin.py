#!/usr/bin/env python3
"""Control del pin de tla-ts (015 T034, FR-043, ADR-0026): tools.lock, package.json y package-lock.json dicen lo mismo.

Uso: check-tla-pin.py <tools.lock> <package.json> <package-lock.json>
Exige: TLA_TS_VERSION y TLA_TS_INTEGRITY en tools.lock; en package.json, tla-ts solo en devDependencies y con la versión
exacta (sin `^`, `~` ni rango); en package-lock.json, la misma versión en la raíz (packages[""].devDependencies) y en
packages["node_modules/tla-ts"], con la integridad de tools.lock. Por qué: tla-ts es una serie 0.0.x y su API puede cambiar
entre parches, así que subirlo es un cambio revisado (FR-043); si Dependabot o un `npm install` lo mueve sin tocar
tools.lock, este control falla.
Salida: 0 si todo coincide; 1 con un motivo por línea si algo difiere o falta; 2 si los argumentos no son tres.
Complejidad: O(l + b) tiempo; l = líneas de tools.lock, b = bytes de package-lock.json, que json.load lee entero (el
formato no se puede validar por partes sin otro parser). Memoria O(b).
"""
import json
import sys

# Sin __pycache__ en scripts/dev/: el repo no guarda salidas de herramientas (L-016).
sys.dont_write_bytecode = True

from tools_lock import read_pins

PACKAGE = "tla-ts"
VERSION_PIN = "TLA_TS_VERSION"
INTEGRITY_PIN = "TLA_TS_INTEGRITY"


def load_json(path):
    """Lee un archivo JSON y devuelve su objeto raíz. Errores: OSError si no se lee; ValueError si no es JSON válido."""
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def section(data, *keys):
    """Devuelve data[k1][k2]…, o {} si falta un tramo o no es un objeto. No lanza: un archivo raro se informa como falta."""
    for key in keys:
        data = data.get(key) if isinstance(data, dict) else None
    return data if isinstance(data, dict) else {}


def manifest_problems(manifest, version):
    """Motivos por los que package.json no fija tla-ts en <version> exacta como dependencia de desarrollo (lista vacía si
    no hay ninguno). Parámetros: manifest, el objeto de package.json; version, el pin de tools.lock."""
    problems = []
    declared = section(manifest, "devDependencies").get(PACKAGE)
    if declared != version:
        problems.append(f"package.json: devDependencies.{PACKAGE} es {declared!r}; tiene que ser exactamente {version!r}")
    for other in ("dependencies", "optionalDependencies", "peerDependencies"):
        if PACKAGE in section(manifest, other):
            problems.append(f"package.json: {PACKAGE} está en {other}; va solo en devDependencies (no entra al instalador)")
    return problems


def lock_problems(lock, version, integrity):
    """Motivos por los que package-lock.json no instala tla-ts <version> con <integrity> (lista vacía si no hay ninguno)."""
    problems = []
    root_spec = section(lock, "packages", "").get("devDependencies", {}).get(PACKAGE)
    if root_spec != version:
        problems.append(f"package-lock.json: la raíz pide {PACKAGE} {root_spec!r}; tiene que ser {version!r}")
    entry = section(lock, "packages", f"node_modules/{PACKAGE}")
    if entry.get("version") != version:
        problems.append(f"package-lock.json: instala {PACKAGE} {entry.get('version')!r}; tiene que ser {version!r}")
    if entry.get("integrity") != integrity:
        problems.append(f"package-lock.json: la integridad de {PACKAGE} no es la de {INTEGRITY_PIN} en tools.lock")
    return problems


def main(argv):
    """Punto de entrada: junta los motivos de los tres archivos, los imprime y devuelve el código de salida."""
    if len(argv) != 4:
        print("Uso: check-tla-pin.py <tools.lock> <package.json> <package-lock.json>", file=sys.stderr)
        return 2
    try:
        pins, manifest, lock = read_pins(argv[1]), load_json(argv[2]), load_json(argv[3])
    except (OSError, ValueError) as exc:
        print(f"check-tla-pin: no se pudo leer: {exc}", file=sys.stderr)
        return 1
    version, integrity = pins.get(VERSION_PIN), pins.get(INTEGRITY_PIN)
    if not version or not integrity:
        print(f"check-tla-pin: falta {VERSION_PIN} o {INTEGRITY_PIN} en {argv[1]}", file=sys.stderr)
        return 1
    problems = manifest_problems(manifest, version) + lock_problems(lock, version, integrity)
    for problem in problems:
        print(f"check-tla-pin: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(f"check-tla-pin: {PACKAGE} {version} coincide en tools.lock, package.json y package-lock.json")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
