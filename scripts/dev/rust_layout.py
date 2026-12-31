"""Crates genéricos de `<workspace>/crates/`, grafo de dependencias y pruebas, para scripts/dev/check-rust.py (015 T033d,
FR-042).

Reglas: cada subcarpeta de crates/ es un crate con README.md con texto y pruebas propias, y no hay archivos sueltos (los
ocultos, como .gitkeep, sí). Un crate genérico (todo miembro dentro de crates/) no alcanza en el grafo real que resuelve
cargo (directo o transitivo, en cualquier tipo de dependencia) Tauri ni su runtime, un crate de la app (miembro fuera de
crates/) ni un driver de motor. Todo paquete local del grafo es miembro del workspace, todo miembro lleva
`publish = false` y ninguna prueba del workspace queda con #[ignore].
"""
import collections
import json
import os
import subprocess

from rust_manifests import is_inside, load_toml, members

CRATES_DIR = "crates"
README = "README.md"
# Tauri y su runtime (ventanas y WebView): un crate genérico no los usa (FR-042).
TAURI_RUNTIME = frozenset({"tauri", "wry", "tao"})
TAURI_PREFIXES = ("tauri-", "tauri_")
# Drivers de motores: los nombres de motor de scripts/check-forbidden/engine-names.ts (la misma lista; la prueba
# tests/unit/tooling/check-rust.hidden.test.ts compara las dos ordenadas) y los crates de Rust que hablan con varios
# motores. Un crate genérico no habla con ninguna base (Art. II, FR-042).
ENGINE_NAMES = ("postgresql", "postgres", "mysql", "mariadb", "mssql", "sql server", "oracledb", "oracle", "sqlite",
                "mongodb", "mongo", "db2", "informix", "sybase", "sap ase", "teradata", "hana", "firebird", "dbase",
                "foxpro", "aurora", "azure sql")
RUST_DRIVER_CRATES = ("tiberius", "sqlx", "odbc", "diesel", "sea orm")
# Se comparan sin espacios, guiones ni guiones bajos: «sql server» alcanza a sql-server-rs, sql_server y sqlserver.
SEPARATORS = str.maketrans("", "", " -_")
ENGINE_WORDS = tuple(word.translate(SEPARATORS) for word in ENGINE_NAMES + RUST_DRIVER_CRATES)
RULES = {"tauri": ("crate-depends-on-tauri", "un crate genérico de crates/ no usa Tauri (FR-042)"),
         "app": ("crate-depends-on-app", "un crate de crates/ no depende de un crate de la app (FR-042)"),
         "engine": ("crate-depends-on-engine", "un crate de crates/ no usa drivers de motores (Art. II, FR-042)")}
# Paquetes que se nombran como mucho en el camino de un informe: el resto se resume con «…» (el informe no crece con el
# grafo, 015 FR-045).
SHOWN_HOPS = 4
# Tope de cada `<binario de prueba> --list`: no corre pruebas, solo las nombra.
LIST_TIMEOUT_S = 60
README_CHUNK = 4096
# Paso del camino más corto hacia un prohibido: el siguiente paquete (None en el prohibido), el prohibido y los pasos.
Hop = collections.namedtuple("Hop", ["next", "target", "length"])


def forbidden_kind(package, app_ids):
    """Clave de RULES si un crate genérico no puede alcanzar `package`, o None."""
    name = package["name"].lower()
    if name in TAURI_RUNTIME or name.startswith(TAURI_PREFIXES):
        return "tauri"
    if package["id"] in app_ids:
        return "app"
    bare = name.translate(SEPARATORS)
    return "engine" if any(word in bare for word in ENGINE_WORDS) else None


def has_text(path):
    """Indica si un archivo tiene al menos una letra o un dígito (un BOM, espacios de ancho cero o NUL no cuentan)."""
    if not os.path.isfile(path):
        return False
    with open(path, encoding="utf-8", errors="replace") as fh:
        for chunk in iter(lambda: fh.read(README_CHUNK), ""):
            if any(char.isalnum() for char in chunk):
                return True
    return False


def next_hops(metadata, app_ids):
    """Para cada paquete que alcanza uno prohibido, el siguiente paso del camino más corto hacia él (None si es él).

    Búsqueda en anchura desde todos los prohibidos sobre el grafo invertido. Complejidad: O(V + E) tiempo y memoria;
    V = paquetes del grafo, E = aristas de dependencia.
    """
    dependents = collections.defaultdict(list)
    for node in metadata["resolve"]["nodes"]:
        for dep in node["deps"]:
            dependents[dep["pkg"]].append(node["id"])
    # cargo saca del grafo la dependencia de un paquete sin lib (el bin del shell); declarada, igual cuenta.
    local = {os.path.realpath(os.path.dirname(p["manifest_path"])): p["id"] for p in metadata["packages"]
             if p["source"] is None}
    for package in metadata["packages"]:
        for dep in package["dependencies"]:
            target = local.get(os.path.realpath(dep["path"])) if dep.get("path") else None
            if target is not None:
                dependents[target].append(package["id"])
    hop = {p["id"]: Hop(None, p["id"], 0) for p in metadata["packages"] if forbidden_kind(p, app_ids)}
    queue = collections.deque(hop)
    while queue:
        current = queue.popleft()
        for parent in dependents[current]:
            if parent not in hop:
                hop[parent] = Hop(current, hop[current].target, hop[current].length + 1)
                queue.append(parent)
    return hop


def declared(package, target):
    """Cómo declara `package` la dependencia del paquete `target`: «nombre» o «alias (package = nombre)»."""
    for dep in package["dependencies"]:
        if dep["name"] == target["name"]:
            return dep["name"] if not dep.get("rename") else f"{dep['rename']} (package = {dep['name']})"
    return target["name"]


def path_names(packages, hop, start):
    """Nombres del camino más corto de `start` al prohibido, separados por « → ».

    Parámetros: packages, paquetes por id; hop, siguiente paso por paquete (ver next_hops); start, id del crate genérico.
    Retorna: el camino completo si tiene como mucho SHOWN_HOPS paquetes antes del prohibido. Si no, los primeros
    SHOWN_HOPS, «…» y el prohibido, para que el mensaje no crezca con el grafo (015 FR-045).

    Complejidad: O(SHOWN_HOPS), sin importar el largo del camino.
    """
    names, current = [], start
    while current is not None and len(names) < SHOWN_HOPS:
        names.append(packages[current]["name"])
        current = hop[current].next
    target = hop[start].target
    if current is not None:
        names += [packages[target]["name"]] if current == target else ["…", packages[target]["name"]]
    return " → ".join(names)


def check_reach(metadata, generic, report):
    """Agrega al informe una violación por cada crate genérico que alcanza un paquete prohibido, con el camino.

    Parámetros: metadata, salida de `cargo metadata --locked`; generic, miembros que están dentro de crates/; report,
    informe de check-rust.py. Los crates de la app son los miembros que no están en `generic`. La regla y el motivo
    salen de forbidden_kind (Tauri, app o motor). Efectos: solo escribe en `report`. Un crate genérico que no alcanza
    ningún prohibido no genera nada.

    Complejidad: O(V + E + g·SHOWN_HOPS) tiempo y O(V + E) memoria; V = paquetes, E = aristas, g = crates genéricos.
    """
    packages = {p["id"]: p for p in metadata["packages"]}
    app_ids = {p["id"] for p in members(metadata)} - {p["id"] for p in generic}
    hop = next_hops(metadata, app_ids)
    for package in generic:
        if package["id"] not in hop:
            continue
        found = hop[package["id"]]
        target = packages[found.target]
        rule, why = RULES[forbidden_kind(target, app_ids)]
        if found.length == 0:
            what = f"se llama {target['name']}"
        elif found.length == 1:
            what = f"declara {declared(package, target)}"
        else:
            what = f"alcanza {target['name']} por {path_names(packages, hop, package['id'])}"
        report.add(package["manifest_path"], rule, f"{what}: {why}")


def check_crates_folder(crates, member_dirs, report):
    """Cada entrada visible de crates/ es una carpeta con Cargo.toml (la membresía la revisa rust_config) y README."""
    for entry in sorted(os.listdir(crates)):
        path = os.path.join(crates, entry)
        if not os.path.isdir(path):
            if not entry.startswith("."):
                report.add(path, "file-outside-crate", "archivo suelto en crates/: todo va dentro de un crate (FR-042)")
        elif not os.path.isfile(os.path.join(path, "Cargo.toml")):
            report.add(path, "crate-not-member", "carpeta de crates/ sin Cargo.toml: no es un crate del workspace")
        elif os.path.realpath(path) in member_dirs and not has_text(os.path.join(path, README)):
            report.add(path, "crate-without-readme", "crate de crates/ sin README.md o con un README.md sin texto (FR-042)")


def check_graph(workspace, metadata, report):
    """Paquetes locales miembros, `publish = false`, crates/ y alcance de los genéricos. Complejidad: O(V + E + c)."""
    crates = os.path.join(workspace, CRATES_DIR)
    own = members(metadata)
    member_ids = {p["id"] for p in own}
    for package in metadata["packages"]:
        if package["source"] is None and package["id"] not in member_ids:
            report.add(package["manifest_path"], "path-dependency-not-member",
                       "paquete local del grafo que no es miembro del workspace: compila sin sus lints")
    for package in own:
        if package.get("publish") != []:
            report.add(package["manifest_path"], "crate-publishable", "el crate propio tiene que llevar publish = false")
    generic = [p for p in own if is_inside(p["manifest_path"], crates)]
    if os.path.isdir(crates):
        check_crates_folder(crates, {os.path.realpath(os.path.dirname(p["manifest_path"])) for p in own}, report)
    check_reach(metadata, generic, report)


def harness_off(package):
    """Nombres de los destinos con `harness = false` de un paquete: su binario no entiende `--list` y no se corre."""
    manifest = load_toml(package["manifest_path"])
    sections = [manifest.get("lib")] + list(manifest.get("bin", [])) + list(manifest.get("test", []))
    return {s.get("name") for s in sections if isinstance(s, dict) and s.get("harness") is False}


def test_binaries(workspace):
    """Compila las pruebas del workspace sin correrlas y devuelve [(package_id, destino, ejecutable)].

    Lee en streaming los mensajes JSON de cargo. Errores: RuntimeError si cargo falla. Complejidad: O(m) memoria; m =
    binarios de prueba.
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
    """Nombres de las pruebas de un binario (las ignoradas si `ignored`). Errores: RuntimeError si falla o no termina."""
    args = [executable, "--list", "--format", "terse"] + (["--ignored"] if ignored else [])
    try:
        done = subprocess.run(args, capture_output=True, text=True, timeout=LIST_TIMEOUT_S, check=False)
    except subprocess.TimeoutExpired as error:
        raise RuntimeError(f"{executable} --list no terminó en {LIST_TIMEOUT_S} s") from error
    if done.returncode != 0:
        raise RuntimeError(f"{executable} --list falló ({done.returncode}): {done.stderr.strip()}")
    return [line[: -len(": test")] for line in done.stdout.splitlines() if line.endswith(": test")]


def check_tests(workspace, metadata, report):
    """Cada crate de crates/ tiene al menos una prueba que corre; ninguna prueba del workspace está con #[ignore].

    Complejidad: O(b) procesos; b = binarios de prueba del workspace.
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
