"""Lectura de docker/dev/tools.lock como la hace el shell (`.` en install-tool.sh), para los controles de pines.

La usan check-chromium-pin.py (015 T022) y check-tla-pin.py (015 T034). No es un comando.
"""

QUOTES = ("'", '"')


def unquote(value):
    """Quita un par de comillas (simples o dobles) que encierra todo el valor; sin ese par, devuelve el valor tal cual.

    Parámetros: value, el texto a la derecha de `=`, sin espacios en los extremos. Retorno: str. No lanza ni escribe nada.
    Límite: no interpreta comillas concatenadas (`'a'b'`) ni escapes, que el shell sí interpreta. Por qué alcanza: los pines
    son versiones y hashes, y no necesitan la gramática completa del shell.
    """
    if len(value) >= 2 and value[0] in QUOTES and value[-1] == value[0]:
        return value[1:-1]
    return value


def read_pins(lock_path):
    """Devuelve un dict nombre -> valor (sin comillas) con todas las asignaciones de tools.lock. Lee en streaming.

    Parámetros: lock_path, ruta de tools.lock. Retorno: dict[str, str]. Efectos: solo lectura.
    Errores: ValueError si un nombre se asigna más de una vez, porque el shell usa la última asignación y quien lee el
    archivo ve la primera. OSError si el archivo no se puede leer.
    Complejidad: O(l) tiempo y O(k) memoria; l = líneas de tools.lock, k = nombres asignados.
    """
    pins = {}
    with open(lock_path, encoding="utf-8") as fh:
        for n, line in enumerate(fh, 1):
            key, sep, value = line.strip().partition("=")
            if not sep or key.startswith("#"):
                continue
            if key in pins:
                raise ValueError(f"{lock_path}:{n}: {key} ya está asignado más arriba; dejá una sola asignación")
            pins[key] = unquote(value.strip())
    return pins
