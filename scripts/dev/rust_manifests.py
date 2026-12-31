"""Lectura de un workspace de Rust para scripts/dev/check-rust.py (015 T033d y T036d, 011 T011).

Dos fuentes estructuradas, nunca expresiones regulares sobre el texto (L-010): `cargo metadata --locked` (el grafo que
cargo resuelve de verdad, con renombres, `workspace = true`, `target.*`, dev y build) y un parser de TOML (tomllib desde
Python 3.11; tomli, fijado en docker/dev/tools.lock, en el 3.10 de la imagen) para las tablas de lints y los archivos de
configuración, que cargo metadata no informa.
"""
import json
import os
import subprocess

try:
    import tomllib
except ModuleNotFoundError:  # Python 3.10 (Ubuntu 22.04): mismo parser, paquete aparte.
    import tomli as tomllib

# Tope de `cargo metadata`: la primera vez baja los manifiestos de las dependencias del Cargo.lock (lo mismo que
# después necesita clippy), así que el tope corta un cuelgue, no una descarga normal.
METADATA_TIMEOUT_S = 600
# Prioridad de un lint escrito como texto («"warn"»): la que cargo le da por defecto.
DEFAULT_PRIORITY = 0


class Report:
    """Junta las violaciones del control con el formato «ruta: [regla] mensaje»."""

    def __init__(self):
        """Crea un informe vacío."""
        self.lines = []

    def add(self, path, rule, message):
        """Agrega una violación. Parámetros: path (ruta del archivo o carpeta), rule (id) y message (motivo)."""
        self.lines.append(f"{os.path.relpath(path)}: [{rule}] {message}")


def load_toml(path):
    """Lee un archivo TOML. Errores: OSError si no se lee; ValueError (TOMLDecodeError o UnicodeDecodeError) si no es TOML."""
    with open(path, "rb") as fh:
        return tomllib.load(fh)


def table(parent, key, where):
    """Devuelve `parent[key]` si es una tabla, {} si falta. Errores: ValueError si existe y no es tabla (forma inválida)."""
    value = parent.get(key, {})
    if not isinstance(value, dict):
        raise ValueError(f"{where}: «{key}» tiene que ser una tabla")
    return value


def cargo_metadata(workspace):
    """Corre `cargo metadata --locked` sobre el workspace y devuelve el JSON leído, con `packages` y `resolve`.

    Errores: RuntimeError con la salida de cargo si falla (también si falta el Cargo.lock o está desactualizado) o si se
    agota el tope. Efectos: corre un proceso; puede bajar los manifiestos de las dependencias fijadas en el Cargo.lock.
    """
    command = ["cargo", "metadata", "--locked", "--format-version", "1",
               "--manifest-path", os.path.join(workspace, "Cargo.toml")]
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=METADATA_TIMEOUT_S, check=False)
    except subprocess.TimeoutExpired as error:
        raise RuntimeError(f"cargo metadata no terminó en {METADATA_TIMEOUT_S} s") from error
    if done.returncode != 0:
        raise RuntimeError(f"cargo metadata falló ({done.returncode}):\n{done.stderr.strip()}")
    return json.loads(done.stdout)


def members(metadata):
    """Paquetes del workspace (no sus dependencias), en el orden de cargo. Complejidad: O(p); p = paquetes del grafo."""
    ids = set(metadata["workspace_members"])
    return [package for package in metadata["packages"] if package["id"] in ids]


def is_inside(path, folder):
    """Indica si `path` está dentro de `folder` (o es `folder`), comparando rutas reales: un enlace no lo saca ni lo mete."""
    real, base = os.path.realpath(path), os.path.realpath(folder)
    return real == base or real.startswith(base + os.sep)


def lint_flag_name(tool, name):
    """Nombre de un lint como lo recibe rustc (`missing_docs`, `clippy::perf`); rustc trata `-` y `_` como iguales."""
    plain = name.replace("-", "_")
    return plain if tool == "rust" else f"{tool}::{plain}"


def normalize_lints(lints, where):
    """Pasa una tabla `[lints]` de cargo a {nombre de rustc: (nivel, prioridad)}.

    Un valor que no es texto ni tabla queda como (None, None): el llamador lo informa como distinto. Errores: ValueError si
    la tabla de una herramienta no es tabla. Complejidad: O(k); k = lints de la tabla.
    """
    result = {}
    for tool in lints:
        for name, value in table(lints, tool, where).items():
            if isinstance(value, str):
                level = (value, DEFAULT_PRIORITY)
            elif isinstance(value, dict):
                level = (value.get("level"), value.get("priority", DEFAULT_PRIORITY))
            else:
                level = (None, None)
            result[lint_flag_name(tool, name)] = level
    return result
