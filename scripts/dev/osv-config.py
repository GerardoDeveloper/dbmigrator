#!/usr/bin/env python3
"""Contrato de los osv-scanner.toml junto a cada lock (015 T027, FR-018); lo llama check_configs de osv-scan.sh.

Uso: osv-config.py <lock>...
Revisa el osv-scanner.toml de la carpeta de cada lock (el único que OSV-Scanner aplica) con tomllib (tomli en el Python
3.10 de la imagen) y una lista de lo permitido (L-020). [[IgnoredVulns]]: solo id, ignoreUntil (fecha TOML) y reason, los
tres presentes y no vacíos. [[PackageOverrides]]: solo name, version, ecosystem, group, license, effectiveUntil y reason;
las claves ignore y vulnerability quedan fuera porque esconden avisos sin vencimiento. Otra clave de primer nivel, o un
archivo ilegible, tampoco pasa.
Salida: 0 si todos cumplen (o no hay ninguno); 1 si alguno no, con un renglón FALLA por problema en stderr.
Complejidad: O(c) tiempo y memoria, c = bytes de los osv-scanner.toml; un solo proceso para todos los locks.
"""
import datetime
import os
import sys

# Sin __pycache__ en scripts/dev/: el repo no guarda salidas de herramientas (L-016).
sys.dont_write_bytecode = True

try:
    import tomllib
except ModuleNotFoundError:  # Python 3.10 de la imagen dev: tomli, fijado como en rust_manifests.py
    import tomli as tomllib

VULN_KEYS = {"id", "ignoreUntil", "reason"}
PKG_KEYS = {"name", "version", "ecosystem", "group", "license", "effectiveUntil", "reason"}
TOP_KEYS = {"IgnoredVulns", "PackageOverrides"}


def config_paths(locks):
    """Devuelve, ordenadas y sin repetir, las rutas del osv-scanner.toml de la carpeta de cada lock.

    Parámetros: locks, rutas de los locks (relativas o absolutas). Sin E/S. Complejidad: O(k log k); k = locks.
    """
    return sorted({os.path.join(os.path.dirname(os.path.abspath(lock)), "osv-scanner.toml") for lock in locks})


def check_ignored(path, i, entry, bad):
    """Agrega a bad un renglón por cada campo obligatorio de la excepción n.º i de IgnoredVulns que falte o esté vacío.

    Parámetros: path, el archivo (para el mensaje); i, número de la entrada desde 1; entry, su tabla; bad, la lista de
    problemas, que se modifica. Por qué: una excepción sin motivo o sin vencimiento no la puede auditar una persona.
    """
    for key in ("id", "reason"):
        if not isinstance(entry.get(key), str) or not entry[key].strip():
            bad.append(f"{path}: IgnoredVulns n.º {i}: falta {key} o está vacío")
    if not isinstance(entry.get("ignoreUntil"), datetime.date):
        bad.append(f"{path}: IgnoredVulns n.º {i}: falta ignoreUntil (una fecha TOML)")


def check_doc(path, doc, bad):
    """Agrega a bad los problemas del documento TOML ya leído de path contra la lista de lo permitido.

    Parámetros: path, el archivo (para el mensaje); doc, su tabla raíz; bad, la lista de problemas, que se modifica.
    Complejidad: O(e) tiempo; e = claves del documento.
    """
    for key in sorted(doc.keys() - TOP_KEYS):
        bad.append(f"{path}: clave «{key}» no permitida")
    for kind, allowed in (("IgnoredVulns", VULN_KEYS), ("PackageOverrides", PKG_KEYS)):
        entries = doc.get(kind, [])
        if not isinstance(entries, list) or not all(isinstance(e, dict) for e in entries):
            bad.append(f"{path}: {kind} tiene que ser una lista de tablas ([[{kind}]])")
            continue
        for i, entry in enumerate(entries, 1):
            for key in sorted(entry.keys() - allowed):
                bad.append(f"{path}: {kind} n.º {i}: clave «{key}» no permitida")
            if kind == "IgnoredVulns":
                check_ignored(path, i, entry, bad)


def check_configs(locks):
    """Lee el osv-scanner.toml de cada lock, si existe, y devuelve la lista de problemas (vacía si todos cumplen).

    Parámetros: locks, rutas de los locks. Efectos: lee archivos. Un archivo que no se abre o no es TOML es un problema,
    no una excepción: el script no debe cortar sin decir cuál. Complejidad: O(c); c = bytes de los osv-scanner.toml.
    """
    bad = []
    for path in config_paths(locks):
        if not os.path.lexists(path):
            continue
        try:
            with open(path, "rb") as fh:
                doc = tomllib.load(fh)
        except (OSError, tomllib.TOMLDecodeError) as err:
            bad.append(f"{path}: no se puede leer como TOML ({type(err).__name__})")
            continue
        check_doc(path, doc, bad)
    return bad


def main(argv):
    """Punto de entrada: escribe un renglón FALLA por problema en stderr y devuelve 1 si hubo alguno, 0 si no."""
    bad = check_configs(argv)
    for line in bad:
        print(f"FALLA: {line}", file=sys.stderr)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
