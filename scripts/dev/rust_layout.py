"""Crates genéricos de `<workspace>/crates/` y pruebas del workspace (015 T033d, FR-042), para scripts/dev/check-rust.py.

Reglas: cada subcarpeta visible de crates/ es un crate miembro del workspace, con README.md con texto y pruebas propias; no
hay archivos sueltos en crates/; un crate de crates/ no declara (en ningún tipo de dependencia ni destino, renombrada o
heredada del workspace) Tauri ni un crate de la app: los que están fuera de crates/ (app-crates/ y el propio shell). Los
crates de app-crates/ no se controlan por esa regla. Y ninguna prueba del workspace queda marcada #[ignore].
"""
import json
import os
import subprocess

from rust_manifests import is_inside, load_toml, members

CRATES_DIR = "crates"
README = "README.md"
# Tauri y su runtime (ventanas y WebView): un crate genérico no los usa (FR-042).
TAURI_RUNTIME = frozenset({"tauri", "wry", "tao"})
TAURI_PREFIXES = ("tauri-", "tauri_")
# Tope de cada `<binario de prueba> --list`: no corre pruebas, solo las nombra.
LIST_TIMEOUT_S = 60
# Lectura del README en trozos: alcanza con hallar un carácter que no sea espacio.
README_CHUNK = 4096


def is_tauri(name):
    """Indica si un nombre de paquete es Tauri o parte de su runtime («tauri», «tauri-build», «wry», «tao»...)."""
    lower = name.lower()
    return lower in TAURI_RUNTIME or lower.startswith(TAURI_PREFIXES)


def has_text(path):
    """Indica si un archivo regular tiene algún carácter que no es espacio. Lee en trozos, sin cargarlo entero."""
    if not os.path.isfile(path):
        return False
    with open(path, encoding="utf-8", errors="replace") as fh:
        for chunk in iter(lambda: fh.read(README_CHUNK), ""):
            if chunk.strip():
                return True
    return False


def check_dependencies(package, app_names, report):
    """Informa las dependencias prohibidas de un crate de crates/: Tauri o un crate de la app.

    Parámetros: package (de cargo metadata, con dependencias ya resueltas), app_names (nombres de los miembros fuera de
    crates/) y report. Una dependencia `path` fuera de crates/ también es un crate de la app. Complejidad: O(d); d =
    dependencias declaradas del crate.
    """
    crates = os.path.dirname(os.path.dirname(package["manifest_path"]))
    for dep in package["dependencies"]:
        shown = dep["name"] if not dep.get("rename") else f"{dep['rename']} (package = {dep['name']})"
        path = dep.get("path")
        if is_tauri(dep["name"]):
            report.add(package["manifest_path"], "crate-depends-on-tauri",
                       f"declara {shown}: un crate genérico de crates/ no usa Tauri (FR-042)")
        elif dep["name"] in app_names or (path is not None and not is_inside(path, crates)):
            report.add(package["manifest_path"], "crate-depends-on-app",
                       f"declara {shown}: un crate de crates/ no depende de un crate de la app (FR-042)")


def check_crates(workspace, metadata, report):
    """Revisa crates/: miembros, README, archivos sueltos y dependencias. Sin carpeta crates/, no hay nada que revisar.

    Complejidad: O(c + d); c = entradas de crates/, d = dependencias declaradas por sus crates.
    """
    crates = os.path.join(workspace, CRATES_DIR)
    if not os.path.isdir(crates):
        return
    by_dir = {os.path.realpath(os.path.dirname(p["manifest_path"])): p for p in members(metadata)}
    app_names = {p["name"] for p in by_dir.values() if not is_inside(p["manifest_path"], crates)}
    for entry in sorted(e for e in os.listdir(crates) if not e.startswith(".")):
        path = os.path.join(crates, entry)
        if not os.path.isdir(path):
            report.add(path, "file-outside-crate", "archivo suelto en crates/: todo va dentro de un crate (FR-042)")
            continue
        package = by_dir.get(os.path.realpath(path))
        if package is None:
            report.add(path, "crate-not-member",
                       "carpeta de crates/ que no es un crate miembro del workspace (falta su Cargo.toml o el miembro)")
            continue
        if not has_text(os.path.join(path, README)):
            report.add(path, "crate-without-readme", "crate de crates/ sin README.md o con un README.md vacío (FR-042)")
        check_dependencies(package, app_names, report)


def harness_off(package):
    """Nombres de los destinos con `harness = false` de un paquete: su binario no entiende `--list` y no se corre."""
    manifest = load_toml(package["manifest_path"])
    sections = [manifest.get("lib")] + list(manifest.get("bin", [])) + list(manifest.get("test", []))
    return {s.get("name") for s in sections if isinstance(s, dict) and s.get("harness") is False}


def test_binaries(workspace):
    """Compila las pruebas del workspace sin correrlas y devuelve [(package_id, destino, ejecutable)].

    Lee en streaming los mensajes JSON de `cargo test --workspace --tests --no-run --locked`. Errores: RuntimeError si cargo
    falla. Sin tope propio: compila el workspace (en make verify ya lo compiló `cargo test`), y el tope lo pone quien llama.
    Complejidad: O(m) memoria; m = binarios de prueba.
    """
    command = ["cargo", "test", "--manifest-path", os.path.join(workspace, "Cargo.toml"), "--workspace", "--tests",
               "--no-run", "--locked", "--message-format", "json"]
    found = []
    with subprocess.Popen(command, stdout=subprocess.PIPE, text=True) as proc:
        for line in proc.stdout:
            message = json.loads(line) if line.startswith("{") else {}
            if message.get("reason") == "compiler-artifact" and message.get("executable") \
                    and message.get("profile", {}).get("test"):
                found.append((message["package_id"], message["target"]["name"], message["executable"]))
        code = proc.wait()
    if code != 0:
        raise RuntimeError(f"cargo test --no-run falló ({code}); ver la salida de cargo arriba")
    return found


def listed(executable, ignored):
    """Nombres de las pruebas de un binario (las ignoradas si `ignored`).

    Errores: RuntimeError si el binario sale con error. subprocess.TimeoutExpired si no termina en LIST_TIMEOUT_S: no se
    captura aquí ni en check-rust.py, así que el control sale con traceback (no con código 2).
    """
    args = [executable, "--list", "--format", "terse"] + (["--ignored"] if ignored else [])
    done = subprocess.run(args, capture_output=True, text=True, timeout=LIST_TIMEOUT_S, check=False)
    if done.returncode != 0:
        raise RuntimeError(f"{executable} --list falló ({done.returncode}): {done.stderr.strip()}")
    return [line[: -len(": test")] for line in done.stdout.splitlines() if line.endswith(": test")]


def check_tests(workspace, metadata, report):
    """Cada crate de crates/ tiene al menos una prueba que corre; ninguna prueba del workspace está con #[ignore].

    Cuentan las pruebas de la lib, los bin y tests/ del crate (`--tests`); los ejemplos de la documentación no (los corre
    check:docs). Complejidad: O(b) procesos; b = binarios de prueba del workspace.
    """
    crates = os.path.join(workspace, CRATES_DIR)
    packages = {p["id"]: p for p in members(metadata)}
    counts = {pid: 0 for pid, p in packages.items() if is_inside(p["manifest_path"], crates)}
    skipped = {pid: harness_off(p) for pid, p in packages.items()}
    for pid, target, executable in test_binaries(workspace):
        if target in skipped.get(pid, ()):
            continue
        ignored = listed(executable, ignored=True)
        if ignored:
            report.add(packages[pid]["manifest_path"], "ignored-test",
                       f"prueba con #[ignore] ({', '.join(ignored[:5])}): no se saltean pruebas (§16)")
        if pid in counts:
            counts[pid] += len(listed(executable, ignored=False)) - len(ignored)
    for pid, total in counts.items():
        if total == 0:
            report.add(packages[pid]["manifest_path"], "crate-without-tests",
                       "crate de crates/ sin pruebas propias que corran (#[test] en el crate o en su tests/) (FR-042)")
