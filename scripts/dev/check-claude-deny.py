#!/usr/bin/env python3
"""Control de permisos de Claude Code (015 FR-031, T022): `.claude/settings.json` bloquea publicar y firmar.

Uso: check-claude-deny.py <settings.json> <lista de comandos>   (la lista: scripts/dev/claude-deny.required)

Comprueba, para cada línea de la lista:
  - `deny`: alguna regla `Bash(...)` de `permissions.deny` cubre el comando.
  - `allow` (control positivo): alguna regla de `permissions.allow` lo cubre y ninguna de `deny` lo tapa.
Además, la lista tiene que tener al menos un `deny` de publicación, uno de firma y un `allow`: una lista vacía o sin una
de esas clases no comprueba nada y no puede aprobar.
Cómo se interpretan las reglas: `Bash(x:*)` y `Bash(x *)` al final cubren `x` seguido de argumentos (con `:*`, también
`x` solo); `*` en otro lugar cubre cualquier texto; sin comodín, solo el comando exacto. Es nuestra lectura de la
documentación de permisos de Claude Code, no una equivalencia comprobada contra su implementación: no se probó que
Claude Code decida igual en cada caso. Por eso la lectura es estricta (una regla cubre solo lo que su texto describe) y
el control vale como red, no como garantía de que Claude Code bloquee el comando.

Salida: 0 si todo se cumple; 1 con una línea por comando que falla (o si el archivo falta o no es JSON válido).
Complejidad: O(c·r) tiempo y O(r) memoria; c = comandos de la lista, r = reglas del archivo (los dos son decenas).
"""
import json
import re
import sys

BASH_RULE = re.compile(r"^Bash\((.*)\)$", re.DOTALL)
# Clases que la lista tiene que traer al menos una vez: (tipo, categoría); None en la categoría acepta cualquiera.
REQUIRED_CLASSES = (("deny", "publicación"), ("deny", "firma"), ("allow", None))


def rule_regex(body):
    """Traduce el cuerpo de una regla `Bash(...)` a una expresión regular anclada. Retorno: re.Pattern."""
    tail = ""
    if body.endswith(":*"):
        body, tail = body[:-2], r"(?:\s.*)?"
    elif body.endswith(" *"):
        body, tail = body[:-2], r"\s.*"
    parts = [re.escape(p) for p in body.split("*")]
    return re.compile("^" + ".*".join(parts) + tail + "$", re.DOTALL)


def compile_rules(rules):
    """Compila las reglas `Bash(...)` de una lista de permisos; ignora las de otras herramientas (Read, Task…)."""
    out = []
    for rule in rules if isinstance(rules, list) else []:
        m = BASH_RULE.match(rule) if isinstance(rule, str) else None
        if m:
            out.append((rule, rule_regex(m.group(1))))
        elif rule == "Bash":
            out.append((rule, re.compile(r"^.*$", re.DOTALL)))
    return out


def first_match(rules, command):
    """Devuelve la primera regla que cubre el comando, o None."""
    return next((rule for rule, rx in rules if rx.match(command)), None)


def read_required(path):
    """Itera (tipo, categoría, comando) de la lista, saltando comentarios y líneas vacías. Errores: ValueError si una línea no tiene el formato."""
    with open(path, encoding="utf-8") as fh:
        for n, raw in enumerate(fh, 1):
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split("|", 2)
            if len(parts) != 3 or parts[0] not in ("deny", "allow") or not parts[2].strip():
                raise ValueError(f"{path}:{n}: formato inválido (se espera deny|allow|<categoría>|<comando>)")
            yield parts[0], parts[1], parts[2].strip()


def check(settings_path, required_path):
    """Compara la lista de comandos requeridos con los permisos de Claude Code y devuelve los problemas.

    Parámetros: settings_path, ruta del settings.json; required_path, ruta de la lista de comandos.
    Retorno: list[str] con una línea por falla; vacía si todo se cumple. Efectos: solo lectura.
    Errores: un settings.json que no se lee o no es JSON válido se informa como falla, no como excepción. La lista de
    comandos sí lanza OSError o ValueError si no se lee o si una línea tiene formato inválido; `main` los convierte en falla.
    Por qué devolver las fallas en vez de cortar: así se listan todas juntas. Una lista sin publicación, sin firma o sin
    control positivo no comprueba nada, y por eso también es falla.
    Complejidad: O(c·r) tiempo y O(r) memoria; c = comandos de la lista, r = reglas del archivo.
    """
    try:
        with open(settings_path, encoding="utf-8") as fh:
            perms = json.load(fh).get("permissions", {})
    except (OSError, ValueError, AttributeError) as exc:
        return [f"no se pudo leer {settings_path}: {exc}"]
    deny = compile_rules(perms.get("deny"))
    allow = compile_rules(perms.get("allow"))
    problems = []
    seen = set()
    for kind, category, command in read_required(required_path):
        seen.update(((kind, category), (kind, None)))
        denied_by = first_match(deny, command)
        if kind == "deny" and denied_by is None:
            problems.append(f"{category}: «{command}» no está bloqueado por ninguna regla de permissions.deny")
        elif kind == "allow" and denied_by is not None:
            problems.append(f"control positivo: «{command}» (ciclo) queda bloqueado por {denied_by}")
        elif kind == "allow" and first_match(allow, command) is None:
            problems.append(f"control positivo: «{command}» (ciclo) no está en permissions.allow")
    problems.extend(f"{required_path}: falta al menos una línea {kind}|{category or '<categoría>'}|<comando>"
                    for kind, category in REQUIRED_CLASSES if (kind, category) not in seen)
    return problems


def main(argv):
    """Punto de entrada: imprime los problemas y devuelve el código de salida."""
    if len(argv) != 3:
        print("Uso: check-claude-deny.py <settings.json> <lista de comandos>", file=sys.stderr)
        return 2
    try:
        problems = check(argv[1], argv[2])
    except (OSError, ValueError) as exc:
        problems = [str(exc)]
    for p in problems:
        print(f"check-claude-deny: {p}", file=sys.stderr)
    if problems:
        return 1
    print(f"check-claude-deny: {argv[1]} bloquea publicación y firma y permite el ciclo de autocorrección")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
