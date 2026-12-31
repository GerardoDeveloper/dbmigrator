"""Archivos que configuran cargo, clippy o rustfmt y manifiestos del workspace, para scripts/dev/check-rust.py (015 T036d).

Por lista de lo permitido, no de lo prohibido: dentro del workspace y en sus carpetas padre dentro del repo, todo archivo
con un nombre que cargo, clippy, rustfmt o rustup leen está prohibido, salvo los de ALLOWED con su contenido permitido.
Así un agente no afloja un control sin querer con una clave que el control no conocía. Y todo Cargo.toml del workspace
es un miembro: sin `exclude`, sin workspaces anidados y sin crates que compilen fuera de los lints.
"""
import os

from rust_manifests import is_inside, load_toml, table

# Configuración de cargo (en .cargo/) y de las herramientas que corre verify-rust.sh.
CARGO_CONFIGS = frozenset({"config", "config.toml"})
TOOL_CONFIGS = frozenset({"clippy.toml", ".clippy.toml", "rustfmt.toml", ".rustfmt.toml",
                          "rust-toolchain", "rust-toolchain.toml"})
# Claves de nivel superior de la configuración de cargo que no son tablas (la documentación de cargo, `paths`).
CARGO_NON_TABLES = frozenset({"paths"})
# Carpeta de salida de cargo: la marca con este archivo, venga de CARGO_TARGET_DIR o no.
CARGO_TARGET_TAG = "CACHEDIR.TAG"
TOOLS_LOCK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "docker", "dev", "tools.lock")
RUST_PIN = "RUST_VERSION="
TOOLCHAIN_KEYS = frozenset({"channel", "components", "profile"})
# Claves que se muestran por archivo prohibido.
SHOWN_KEYS = 5


def pinned_rust():
    """RUST_VERSION de docker/dev/tools.lock. Lee en streaming. Errores: ValueError si falta; OSError si no se lee."""
    with open(TOOLS_LOCK, encoding="utf-8") as fh:
        for line in fh:
            if line.startswith(RUST_PIN):
                return line[len(RUST_PIN):].strip()
    raise ValueError(f"{TOOLS_LOCK}: no tiene {RUST_PIN}")


def toolchain_problem(path):
    """Motivo por el que un rust-toolchain.toml no vale, o None: solo [toolchain] con el canal de tools.lock."""
    data = load_toml(path)
    toolchain = table(data, "toolchain", path)
    extra = sorted(set(data) - {"toolchain"}) + sorted(set(toolchain) - TOOLCHAIN_KEYS)
    if extra:
        return f"claves fuera de [toolchain] channel, components y profile: {', '.join(extra)}"
    if toolchain.get("channel") != pinned_rust():
        return f"channel = {toolchain.get('channel')!r}: tiene que ser el RUST_VERSION de docker/dev/tools.lock"
    return None


# Archivos de configuración permitidos y su validador (devuelve el motivo del rechazo o None).
ALLOWED = {"rust-toolchain.toml": toolchain_problem}


def leaf_keys(data, prefix=""):
    """Claves hoja de una tabla TOML con su ruta («build.rustflags»). Complejidad: O(k); k = claves del archivo."""
    keys = []
    for key, value in data.items():
        name = f"{prefix}{key}"
        keys += leaf_keys(value, f"{name}.") if isinstance(value, dict) and value else [name]
    return keys


def check_cargo_config(path, report):
    """Toda configuración de cargo del repo está prohibida (lista vacía). Errores: ValueError si no tiene forma de config."""
    data = load_toml(path)
    for key, value in data.items():
        if key not in CARGO_NON_TABLES and not isinstance(value, dict):
            raise ValueError(f"{path}: «{key}» tiene que ser una tabla")
    keys = leaf_keys(data) or ["(vacío)"]
    report.add(path, "cargo-config-flags",
               f"{', '.join(keys[:SHOWN_KEYS])}: el repo no configura cargo (puede cambiar banderas, comandos o "
               "runners y apagar controles); lo que verify necesita va en scripts/dev/verify-rust.sh")


def check_tool_config(path, report):
    """Un archivo de clippy, rustfmt o rustup vale solo si está en ALLOWED y su validador no le encuentra motivo."""
    validator = ALLOWED.get(os.path.basename(path))
    problem = validator(path) if validator else "no está en la lista de configuraciones permitidas (check-rust.py)"
    if problem:
        report.add(path, "tool-config-not-allowed", f"{problem}: un umbral o una regla propia puede apagar un lint")


def check_folder(folder, files, report):
    """Revisa los archivos de configuración de una carpeta. `files` = nombres de sus archivos."""
    if os.path.basename(folder) == ".cargo":
        for name in sorted(CARGO_CONFIGS & files):
            check_cargo_config(os.path.join(folder, name), report)
    for name in sorted(TOOL_CONFIGS & files):
        check_tool_config(os.path.join(folder, name), report)


def walk(workspace):
    """Recorre el workspace sin entrar en carpetas de salida de cargo. Rinde (carpeta, nombres de archivos).

    Complejidad: O(e) tiempo; e = entradas del workspace. Memoria O(p·a); p = profundidad, a = entradas por carpeta.
    """
    for folder, dirs, files in os.walk(workspace):
        if CARGO_TARGET_TAG in files:
            dirs[:] = []
            continue
        dirs.sort()
        yield folder, set(files)


def parents(workspace):
    """Carpetas padre del workspace hasta la raíz del repo (el directorio actual), sin incluir el workspace."""
    folder, root = os.path.dirname(os.path.realpath(workspace)), os.path.realpath(os.getcwd())
    while is_inside(folder, root):
        yield folder
        if folder == root:
            return
        folder = os.path.dirname(folder)


def check_configs(workspace, report):
    """Configuración permitida en el workspace y sus padres, y sin `exclude`. Devuelve las carpetas con Cargo.toml.

    Complejidad: O(e + p) tiempo; e = entradas del workspace, p = carpetas padre. Memoria O(c); c = Cargo.toml hallados.
    """
    manifests = []
    for folder, files in walk(workspace):
        check_folder(folder, files, report)
        if "Cargo.toml" in files:
            manifests.append(folder)
    for folder in parents(workspace):
        check_folder(folder, {n for n in TOOL_CONFIGS if os.path.isfile(os.path.join(folder, n))}, report)
        cargo_dir = os.path.join(folder, ".cargo")
        check_folder(cargo_dir, {n for n in CARGO_CONFIGS if os.path.isfile(os.path.join(cargo_dir, n))}, report)
    manifest = os.path.join(workspace, "Cargo.toml")
    if "exclude" in table(load_toml(manifest), "workspace", manifest):
        report.add(manifest, "workspace-exclude", "[workspace] exclude deja crates del árbol fuera del workspace y de sus lints")
    return manifests


def check_members(manifests, member_dirs, report):
    """Toda carpeta con Cargo.toml es un miembro (sin workspaces anidados). Complejidad: O(c); c = len(manifests)."""
    for folder in manifests:
        if os.path.realpath(folder) not in member_dirs:
            report.add(folder, "crate-not-member",
                       "carpeta con Cargo.toml que no es miembro del workspace: compilaría sin sus lints")
