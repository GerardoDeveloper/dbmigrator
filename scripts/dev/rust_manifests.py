"""Lectura de los manifiestos de un workspace de Rust para scripts/dev/check-rust.py (015 T033d y T036d, 011 T011).

Dos fuentes estructuradas, nunca expresiones regulares sobre el texto (L-010): `cargo metadata --no-deps` para la lista de
crates y sus dependencias ya resueltas (renombres con `package =`, `workspace = true`, `target.*`, dev y build), y un parser
de TOML (tomllib desde Python 3.11; tomli, fijado en docker/dev/tools.lock, en el 3.10 de la imagen) para las tablas de lints
y los `.cargo/config.toml`, que cargo metadata no informa.
"""
import json
import os
import subprocess

try:
    import tomllib
except ModuleNotFoundError:  # Python 3.10 (Ubuntu 22.04): mismo parser, paquete aparte.
    import tomli as tomllib

# Tope de `cargo metadata --no-deps`: no compila ni baja nada, así que un minuto solo se agota si cargo se colgó.
METADATA_TIMEOUT_S = 60
# Prioridad de un lint escrito como texto («"warn"»): la que cargo le da por defecto.
DEFAULT_PRIORITY = 0


class Report:
    """Junta las violaciones del control con el formato «ruta: [regla] mensaje» y su total.

    Por qué una clase: cada revisión agrega lo que encuentra sin cortar la corrida, y el CLI decide el código de salida
    al final, cuando ya se listó todo. Las rutas se muestran relativas al directorio actual (la raíz del repo en verify).
    """

    def __init__(self):
        """Crea un informe vacío."""
        self.lines = []

    def add(self, path, rule, message):
        """Agrega una violación. Parámetros: path (ruta del archivo o carpeta), rule (id) y message (motivo)."""
        self.lines.append(f"{os.path.relpath(path)}: [{rule}] {message}")


def load_toml(path):
    """Lee un archivo TOML. Retorno: dict. Errores: OSError si no se lee; tomllib.TOMLDecodeError si no es TOML válido."""
    with open(path, "rb") as fh:
        return tomllib.load(fh)


def cargo_metadata(workspace):
    """Corre `cargo metadata --no-deps` sobre el workspace y devuelve el JSON ya leído.

    Parámetros: workspace, carpeta con el Cargo.toml raíz. Retorno: dict con `packages` y `workspace_members`.
    Errores: RuntimeError con la salida de cargo si falla o se agota el tope. Efectos: corre un proceso; no compila ni usa
    la red (sin dependencias no hace falta resolver el lockfile).
    """
    command = ["cargo", "metadata", "--no-deps", "--format-version", "1",
               "--manifest-path", os.path.join(workspace, "Cargo.toml")]
    try:
        done = subprocess.run(command, capture_output=True, text=True, timeout=METADATA_TIMEOUT_S, check=False)
    except subprocess.TimeoutExpired as error:
        raise RuntimeError(f"cargo metadata no terminó en {METADATA_TIMEOUT_S} s") from error
    if done.returncode != 0:
        raise RuntimeError(f"cargo metadata falló ({done.returncode}):\n{done.stderr.strip()}")
    return json.loads(done.stdout)


def members(metadata):
    """Paquetes del workspace (no sus dependencias). Retorno: lista de dicts de cargo metadata, en el orden de cargo."""
    ids = set(metadata["workspace_members"])
    return [package for package in metadata["packages"] if package["id"] in ids]


def is_inside(path, folder):
    """Indica si `path` está dentro de `folder` (o es `folder`), comparando rutas reales: un enlace no lo saca ni lo mete."""
    real, base = os.path.realpath(path), os.path.realpath(folder)
    return real == base or real.startswith(base + os.sep)


def lint_flag_name(tool, name):
    """Nombre de un lint como lo recibe rustc: `missing_docs` para rust, `clippy::perf` para las demás herramientas.

    Por qué normaliza guiones: rustc acepta `missing-docs` y `missing_docs` como el mismo lint, así que el control también.
    """
    plain = name.replace("-", "_")
    return plain if tool == "rust" else f"{tool}::{plain}"


def normalize_lints(table):
    """Pasa una tabla `[lints]` de cargo a {nombre de rustc: (nivel, prioridad)}.

    Parámetros: table, dict {herramienta: {lint: "nivel" | {level, priority}}}. Retorno: dict. Un valor que no es texto ni
    tabla queda como (None, None): el llamador lo informa como distinto. Complejidad: O(k); k = lints de la tabla.
    """
    result = {}
    for tool, lints in table.items():
        if not isinstance(lints, dict):
            continue
        for name, value in lints.items():
            if isinstance(value, str):
                level = (value, DEFAULT_PRIORITY)
            elif isinstance(value, dict):
                level = (value.get("level"), value.get("priority", DEFAULT_PRIORITY))
            else:
                level = (None, None)
            result[lint_flag_name(tool, name)] = level
    return result
