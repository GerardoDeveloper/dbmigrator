#!/usr/bin/env python3
"""Control del Chromium fijado (015 T022, FR-030): la versión de docker/dev/tools.lock es la que espera @playwright/test.

Uso: check-chromium-pin.py <tools.lock> <browsers.json de playwright-core>
Compara CHROMIUM_VERSION de tools.lock con el `browserVersion` de la entrada `chromium` de browsers.json. Por qué: el perfil
test-e2e no baja el navegador de Playwright (cdn.playwright.dev); usa el Chrome for Testing fijado por hash, y Playwright solo
garantiza el protocolo con la versión que trae. Si Dependabot sube @playwright/test sin subir el pin, este control falla.
tools.lock se lee como lo lee el shell (`.` en install-tool.sh): el valor sin sus comillas simples o dobles. Un nombre
asignado dos veces es un error en sí mismo, porque el shell se queda con la última asignación sin avisar y quien lee el
archivo ve la primera: cada pin tiene que estar una sola vez.
Salida: 0 si coinciden; 1 con el motivo si difieren, falta un dato, un nombre se repite o un archivo no se puede leer.
Complejidad: O(l) tiempo y O(k) memoria; l = líneas de tools.lock, k = nombres asignados (browsers.json es de tamaño fijo).
"""
import json
import sys

PIN = "CHROMIUM_VERSION"
QUOTES = ("'", '"')


def unquote(value):
    """Quita un par de comillas (simples o dobles) que encierra todo el valor; sin ese par, devuelve el valor tal cual.

    Parámetros: value, el texto a la derecha de `=`, sin espacios en los extremos. Retorno: str. No lanza ni escribe nada.
    Límite: no interpreta comillas concatenadas (`'a'b'`) ni escapes, que el shell sí interpreta. Por qué alcanza: el pin es
    un número de versión y no necesita la gramática completa del shell.
    """
    if len(value) >= 2 and value[0] in QUOTES and value[-1] == value[0]:
        return value[1:-1]
    return value


def pinned_version(lock_path):
    """Devuelve el valor de CHROMIUM_VERSION en tools.lock, o None si no está. Recorre el archivo en streaming.

    Parámetros: lock_path, ruta de tools.lock. Retorno: str sin comillas, o None. Efectos: solo lectura.
    Errores: ValueError si un nombre se asigna más de una vez (cualquiera, no solo el pin de Chromium), porque el shell usa
    la última asignación y quien lee el archivo ve la primera. OSError si el archivo no se puede leer.
    Complejidad: O(l) tiempo y O(k) memoria; l = líneas de tools.lock, k = nombres asignados.
    """
    seen = set()
    pinned = None
    with open(lock_path, encoding="utf-8") as fh:
        for n, line in enumerate(fh, 1):
            key, sep, value = line.strip().partition("=")
            if not sep or key.startswith("#"):
                continue
            if key in seen:
                raise ValueError(f"{lock_path}:{n}: {key} ya está asignado más arriba; dejá una sola asignación")
            seen.add(key)
            if key == PIN:
                pinned = unquote(value.strip())
    return pinned


def playwright_version(browsers_path):
    """Devuelve el browserVersion de la entrada chromium de browsers.json, o None si no está."""
    with open(browsers_path, encoding="utf-8") as fh:
        browsers = json.load(fh).get("browsers", [])
    return next((b.get("browserVersion") for b in browsers if isinstance(b, dict) and b.get("name") == "chromium"), None)


def main(argv):
    """Punto de entrada: compara las dos versiones e imprime el resultado."""
    if len(argv) != 3:
        print("Uso: check-chromium-pin.py <tools.lock> <browsers.json>", file=sys.stderr)
        return 2
    try:
        pinned, expected = pinned_version(argv[1]), playwright_version(argv[2])
    except (OSError, ValueError, AttributeError) as exc:
        print(f"check-chromium-pin: no se pudo leer: {exc}", file=sys.stderr)
        return 1
    if not pinned or not expected:
        missing = "CHROMIUM_VERSION en " + argv[1] if not pinned else "la entrada chromium en " + argv[2]
        print(f"check-chromium-pin: falta {missing}", file=sys.stderr)
        return 1
    if pinned != expected:
        print(f"check-chromium-pin: tools.lock fija Chromium {pinned} pero @playwright/test espera {expected}: "
              "subí CHROMIUM_VERSION y sus dos hashes (ver el comentario en tools.lock)", file=sys.stderr)
        return 1
    print(f"check-chromium-pin: Chromium {pinned} coincide con el de @playwright/test")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
