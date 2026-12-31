#!/usr/bin/env python3
"""Controles del workspace de Rust de make verify (015 T029, T033d y T036d; 011 T011, T012 y T032). Corre en la raíz del repo.

Uso:
  check-rust.py check <workspace> <lints.toml>   lints, configuración permitida, miembros, grafo y crates/ (sin compilar)
  check-rust.py tests <workspace>                pruebas propias de cada crate de crates/ y ninguna #[ignore] (compila)
  check-rust.py doc-flags <lints.toml> <allow|forbid>   banderas de rustc para los lints de documentación, una por línea
  check-rust.py doc-packages <workspace>         miembros con biblioteca (los que tienen ejemplos de documentación), uno por línea
  check-rust.py licenses <ci.yml> <deny.toml>    las licencias de cargo-deny (y sus excepciones) son las de ci.yml
<lints.toml> es scripts/rust/workspace-lints.toml, la fuente única de [workspace.lints]: el workspace la trae entera e
igual, solo puede sumar lints en deny o forbid, y cada miembro la hereda con `[lints] workspace = true`. El grafo es el de
`cargo metadata --locked`: hace falta el Cargo.lock al día.
Salida: 0 sin violaciones; 1 con «ruta: [regla] mensaje» en stderr; 2 si los argumentos o un archivo no sirven (forma
inválida), cargo falla o se agota un tope, con las violaciones halladas hasta ahí y un mensaje, nunca un traceback.
"""
import os
import sys

# Sin __pycache__ en scripts/dev/: el repo no guarda salidas de herramientas (L-016).
sys.dont_write_bytecode = True

from rust_config import check_configs, check_members
from rust_hidden import check_hidden
from rust_layout import check_graph, check_tests
from rust_licenses import check_licenses
from rust_singletons import check_singletons
from rust_manifests import Report, cargo_metadata, load_toml, members, normalize_lints, table

# Niveles de la fuente única: forbid rige siempre; warn son los de documentación (check:docs los sube a forbid).
FRAGMENT_LEVELS = frozenset({"forbid", "warn"})
DOC_LEVEL = "warn"
# Un lint que el workspace suma por su cuenta solo puede endurecer.
EXTRA_LEVELS = frozenset({"deny", "forbid"})
INHERITED = {"workspace": True}
DOC_FLAGS = {"allow": "-A", "forbid": "-F"}
# Tipos de destino de cargo que son bibliotecas de Rust: los únicos con ejemplos de documentación que cargo test --doc corre.
LIB_KINDS = frozenset({"lib", "rlib", "dylib", "proc-macro"})


def workspace_lints(path):
    """Tabla [workspace.lints] de un TOML como {lint: (nivel, prioridad)}. Errores: ValueError si la forma no sirve."""
    workspace = table(load_toml(path), "workspace", path)
    return normalize_lints(table(workspace, "lints", path), path)


def fragment_lints(path):
    """Lee la fuente única. Errores: ValueError si falta la tabla o un nivel no es forbid ni warn."""
    lints = workspace_lints(path)
    bad = sorted(name for name, (level, _) in lints.items() if level not in FRAGMENT_LEVELS)
    if not lints or bad:
        raise ValueError(f"{path}: la tabla [workspace.lints] falta o usa niveles fuera de forbid/warn: {bad}")
    return lints


def check_workspace_lints(workspace, expected, report):
    """El Cargo.toml del workspace trae cada lint de la fuente única igual y solo suma lints en deny o forbid.

    Complejidad: O(k); k = lints de la tabla.
    """
    manifest = os.path.join(workspace, "Cargo.toml")
    actual = workspace_lints(manifest)
    for name, value in expected.items():
        if actual.get(name) != value:
            report.add(manifest, "workspace-lints-missing",
                       f"[workspace.lints] no trae {name} = {value} de scripts/rust/workspace-lints.toml "
                       f"(tiene {actual.get(name)}): copiá la tabla entera (011 T011, 015 T036d)")
    for name, (level, _) in actual.items():
        if name not in expected and level not in EXTRA_LEVELS:
            report.add(manifest, "workspace-lints-loosened",
                       f"[workspace.lints] suma {name} en «{level}»: un lint propio del workspace solo puede ir en deny o forbid")


def check_inheritance(own, report):
    """Cada miembro del workspace declara exactamente `[lints] workspace = true`. Complejidad: O(m); m = miembros."""
    for package in own:
        if load_toml(package["manifest_path"]).get("lints") != INHERITED:
            report.add(package["manifest_path"], "crate-lints-not-inherited",
                       "el crate no hereda los lints del workspace: su [lints] tiene que ser solo `workspace = true`")


def run_check(workspace, fragment, report):
    """Subcomando `check`. Lints y configuración se revisan antes de cargo metadata: si cargo rechaza el workspace, esas
    violaciones se ven igual."""
    check_workspace_lints(workspace, fragment_lints(fragment), report)
    manifests = check_configs(workspace, report)
    metadata = cargo_metadata(workspace)
    own = members(metadata)
    check_members(manifests, {os.path.realpath(os.path.dirname(p["manifest_path"])) for p in own}, report)
    check_inheritance(own, report)
    check_graph(workspace, metadata, report)
    check_hidden(workspace, report)
    check_singletons(workspace, report)


def doc_flags(fragment, mode):
    """Subcomando `doc-flags`: imprime «-A lint» o «-F lint» (una palabra por línea) por cada lint de documentación."""
    for name, (level, _) in fragment_lints(fragment).items():
        if level == DOC_LEVEL:
            print(DOC_FLAGS[mode])
            print(name)


def doc_packages(workspace):
    """Imprime el nombre de cada miembro con biblioteca (lib, rlib, dylib o proc-macro) y pruebas de documentación.

    Parámetros: workspace, carpeta con el Cargo.toml raíz. Efectos: escribe un nombre por línea en stdout. Sin ningún
    miembro con biblioteca, no imprime nada: verify-rust.sh avisa y omite `cargo test --doc`, porque cargo falla con
    «no library targets» en un workspace solo con binarios. Errores: RuntimeError si cargo metadata falla.

    Complejidad: O(t) tiempo, O(1) memoria además del JSON de cargo; t = destinos de los miembros.
    """
    for package in members(cargo_metadata(workspace)):
        if any(target.get("doctest") and LIB_KINDS & set(target["kind"]) for target in package["targets"]):
            print(package["name"])


# Subcomandos que imprimen un resultado en stdout en lugar de un informe de violaciones. Cada valor es (cantidad de
# argumentos después del subcomando, función). La función recibe los argumentos y el informe (que no usa). main()
# devuelve 0 si termina sin error, sin mirar el informe: lo que imprimen no son violaciones, va a stdout. Con error, 2.
PRINTERS = {
    "doc-flags": (2, lambda fragment, mode, _report: doc_flags(fragment, mode)),
    "doc-packages": (1, lambda workspace, _report: doc_packages(workspace)),
}
COMMANDS = {
    "check": (2, run_check),
    "tests": (1, lambda workspace, report: check_tests(workspace, cargo_metadata(workspace), report)),
    "licenses": (2, check_licenses),
}


def finish(report, error, command):
    """Imprime las violaciones y el error (si hubo) y devuelve el código de salida: 2 con error, 1 con violaciones, 0."""
    for line in report.lines:
        print(line, file=sys.stderr)
    if error is not None:
        print(f"check-rust: {error}", file=sys.stderr)
        return 2
    print(f"check-rust {command}: {len(report.lines)} violación(es)", file=sys.stderr if report.lines else sys.stdout)
    return 1 if report.lines else 0


def main(argv):
    """Punto de entrada: elige el subcomando, corre los controles y fija el código de salida (0, 1 o 2)."""
    report = Report()
    name = argv[0] if argv else ""
    arity, command = COMMANDS.get(name) or PRINTERS.get(name) or (None, None)
    if command is None or len(argv) != arity + 1 or (name == "doc-flags" and argv[2] not in DOC_FLAGS):
        print(__doc__, file=sys.stderr)
        return 2
    try:
        command(*argv[1:], report)
    except (OSError, ValueError, RuntimeError) as error:
        return finish(report, error, name)
    return 0 if name in PRINTERS else finish(report, None, name)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
