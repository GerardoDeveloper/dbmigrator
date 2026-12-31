#!/usr/bin/env python3
"""Controles del workspace de Rust de make verify (015 T033d y T036d; 011 T011, T012 y T032). Corre en la raíz del repo.

Uso:
  check-rust.py check <workspace> <lints.toml>   lints del workspace y su herencia, .cargo/config y crates/ (sin compilar)
  check-rust.py tests <workspace>                pruebas propias de cada crate de crates/ y ninguna #[ignore] (compila)
  check-rust.py doc-flags <lints.toml> <allow|forbid>   banderas de rustc para los lints de documentación, una por línea
  check-rust.py licenses <ci.yml> <deny.toml>    las licencias de cargo-deny son las de `allow-licenses` de ci.yml
<lints.toml> es scripts/rust/workspace-lints.toml, la fuente única de la tabla [workspace.lints]: el workspace la trae entera
e igual, solo puede sumar lints en deny o forbid, y cada miembro la hereda con `[lints] workspace = true`. Ningún
.cargo/config del repo cambia el compilador ni sus banderas (por ahí se apagarían los lints con --cap-lints).
Salida: 0 sin violaciones; 1 con «ruta: [regla] mensaje» en stderr; 2 si los argumentos o un archivo no sirven o cargo
falla (con las violaciones halladas hasta ahí).
"""
import os
import sys

# Sin __pycache__ en scripts/dev/: el repo no guarda salidas de herramientas (L-016).
sys.dont_write_bytecode = True

from rust_layout import check_crates, check_tests
from rust_manifests import Report, cargo_metadata, is_inside, load_toml, members, normalize_lints

# Niveles de la fuente única: forbid rige siempre; warn son los de documentación (check:docs los sube a forbid).
FRAGMENT_LEVELS = frozenset({"forbid", "warn"})
DOC_LEVEL = "warn"
# Un lint que el workspace suma por su cuenta solo puede endurecer.
EXTRA_LEVELS = frozenset({"deny", "forbid"})
INHERITED = {"workspace": True}
# Claves de .cargo/config que cambian el compilador o sus banderas (ver la documentación de configuración de cargo).
BUILD_KEYS = ("rustflags", "rustdocflags", "rustc", "rustc-wrapper", "rustc-workspace-wrapper", "rustdoc")
TARGET_KEYS = ("rustflags", "rustdocflags")
CONFIG_NAMES = ("config.toml", "config")
DOC_FLAGS = {"allow": "-A", "forbid": "-F"}
CI_KEY = "allow-licenses:"
# Indicadores de escalar de bloque de YAML: el valor sigue en las líneas de abajo.
BLOCK_MARKERS = frozenset({"", ">", ">-", ">+", "|", "|-", "|+"})


def fragment_lints(path):
    """Lee la fuente única y devuelve {lint: (nivel, prioridad)}. Errores: ValueError si un nivel no es forbid ni warn."""
    lints = normalize_lints(load_toml(path).get("workspace", {}).get("lints", {}))
    bad = sorted(name for name, (level, _) in lints.items() if level not in FRAGMENT_LEVELS)
    if not lints or bad:
        raise ValueError(f"{path}: la tabla [workspace.lints] falta o usa niveles fuera de forbid/warn: {bad}")
    return lints


def check_workspace_lints(workspace, expected, report):
    """El Cargo.toml del workspace trae cada lint de la fuente única igual y solo suma lints en deny o forbid.

    Complejidad: O(k); k = lints de la tabla.
    """
    manifest = os.path.join(workspace, "Cargo.toml")
    actual = normalize_lints(load_toml(manifest).get("workspace", {}).get("lints", {}))
    for name, value in expected.items():
        if actual.get(name) != value:
            report.add(manifest, "workspace-lints-missing",
                       f"[workspace.lints] no trae {name} = {value} de scripts/rust/workspace-lints.toml "
                       f"(tiene {actual.get(name)}): copiá la tabla entera (011 T011, 015 T036d)")
    for name, (level, _) in actual.items():
        if name not in expected and level not in EXTRA_LEVELS:
            report.add(manifest, "workspace-lints-loosened",
                       f"[workspace.lints] suma {name} en «{level}»: un lint propio del workspace solo puede ir en deny o forbid")


def check_inheritance(metadata, report):
    """Cada miembro del workspace declara exactamente `[lints] workspace = true`. Complejidad: O(m); m = miembros."""
    for package in members(metadata):
        if load_toml(package["manifest_path"]).get("lints") != INHERITED:
            report.add(package["manifest_path"], "crate-lints-not-inherited",
                       "el crate no hereda los lints del workspace: su [lints] tiene que ser solo `workspace = true`")


def check_cargo_configs(workspace, report):
    """Ningún .cargo/config del workspace o de sus carpetas padre dentro del repo cambia el compilador o sus banderas."""
    folder, root = os.path.realpath(workspace), os.path.realpath(os.getcwd())
    while is_inside(folder, root):
        for name in CONFIG_NAMES:
            path = os.path.join(folder, ".cargo", name)
            if os.path.isfile(path):
                config = load_toml(path)
                keys = [f"build.{k}" for k in BUILD_KEYS if k in config.get("build", {})]
                keys += [f"target.{t}.{k}" for t, table in config.get("target", {}).items()
                         if isinstance(table, dict) for k in TARGET_KEYS if k in table]
                if keys:
                    report.add(path, "cargo-config-flags",
                               f"{', '.join(keys)}: cambia el compilador o sus banderas y puede apagar los lints")
        if folder == root:
            break
        folder = os.path.dirname(folder)


def run_check(workspace, fragment, report):
    """Subcomando `check`: lints, herencia, .cargo/config y crates/, con una sola corrida de cargo metadata.

    La tabla del workspace se revisa antes de cargo metadata: sin [workspace.lints], cargo no lee un miembro que la hereda,
    y la violación tiene que verse igual.
    """
    check_workspace_lints(workspace, fragment_lints(fragment), report)
    metadata = cargo_metadata(workspace)
    check_inheritance(metadata, report)
    check_cargo_configs(workspace, report)
    check_crates(workspace, metadata, report)


def doc_flags(fragment, mode):
    """Subcomando `doc-flags`: imprime «-A lint» o «-F lint» (una palabra por línea) por cada lint de documentación."""
    for name, (level, _) in fragment_lints(fragment).items():
        if level == DOC_LEVEL:
            print(DOC_FLAGS[mode])
            print(name)


def ci_licenses(path):
    """Licencias del bloque `allow-licenses: >-` de ci.yml. Lee en streaming; el bloque termina al bajar la sangría.

    Por qué sin parser de YAML: el python de la imagen no trae uno, y el bloque es un escalar plegado de una sola clave.
    Errores: ValueError si no está la clave. Complejidad: O(l); l = líneas de ci.yml.
    """
    found, key_depth, parts = False, 0, []
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            stripped, depth = line.strip(), len(line) - len(line.lstrip())
            if not found:
                found, key_depth = stripped.startswith(CI_KEY), depth
                inline = stripped[len(CI_KEY):].strip()
                if found and inline not in BLOCK_MARKERS:
                    parts.append(inline)
                continue
            if stripped and depth <= key_depth:
                break
            parts.append(stripped)
    if not found:
        raise ValueError(f"{path}: no tiene la clave {CI_KEY}")
    return {item.strip() for item in " ".join(parts).split(",") if item.strip()}


def check_licenses(ci_path, deny_path, report):
    """Subcomando `licenses`: las dos listas son iguales; una licencia nueva la decide Gerardo y va en las dos."""
    ci = ci_licenses(ci_path)
    deny = set(load_toml(deny_path).get("licenses", {}).get("allow", []))
    for name in sorted(deny - ci):
        report.add(deny_path, "license-not-in-ci", f"permite {name}, que no está en allow-licenses de {ci_path}")
    for name in sorted(ci - deny):
        report.add(deny_path, "license-missing", f"no permite {name}, que sí está en allow-licenses de {ci_path}")


COMMANDS = {
    "check": (2, run_check),
    "tests": (1, lambda workspace, report: check_tests(workspace, cargo_metadata(workspace), report)),
    "licenses": (2, check_licenses),
}


def main(argv):
    """Punto de entrada: elige el subcomando, corre los controles y fija el código de salida (0, 1 o 2)."""
    if len(argv) == 3 and argv[0] == "doc-flags" and argv[2] in DOC_FLAGS:
        try:
            doc_flags(argv[1], argv[2])
        except (OSError, ValueError) as error:
            print(f"check-rust: {error}", file=sys.stderr)
            return 2
        return 0
    arity, command = COMMANDS.get(argv[0] if argv else "", (None, None))
    if command is None or len(argv) != arity + 1:
        print(__doc__, file=sys.stderr)
        return 2
    report = Report()
    try:
        command(*argv[1:], report)
    except (OSError, ValueError, RuntimeError) as error:
        for line in report.lines:
            print(line, file=sys.stderr)
        print(f"check-rust: {error}", file=sys.stderr)
        return 2
    for line in report.lines:
        print(line, file=sys.stderr)
    print(f"check-rust {argv[0]}: {len(report.lines)} violación(es)", file=sys.stderr if report.lines else sys.stdout)
    return 1 if report.lines else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
