"""Licencias de cargo-deny contra `allow-licenses` de ci.yml, para scripts/dev/check-rust.py (011 T032).

Por qué sin parser de YAML: el python de la imagen no trae uno y sumarlo es una dependencia nueva. Se lee solo el valor
de la clave `allow-licenses`, con las tres formas de escalar que YAML permite para una lista de una línea o plegada: plano,
entre comillas (simples o dobles) y de bloque (`>-`, `|`… con un comentario opcional después del indicador).
"""
from rust_manifests import load_toml, table

CI_KEY = "allow-licenses:"
# Sin valor en la línea de la clave («»), el escalar sigue abajo, igual que con un indicador de bloque.
BLOCK_MARKERS = frozenset({"", ">", ">-", ">+", "|", "|-", "|+"})
QUOTES = ("'", '"')
COMMENT = " #"


def inline_value(rest):
    """Valor de un escalar escrito en la línea de la clave: sin comillas ni comentario. «''» es una comilla simple."""
    if rest[:1] in QUOTES:
        quote = rest[0]
        end = rest.find(quote, 1)
        while quote == "'" and end != -1 and rest[end + 1:end + 2] == "'":
            end = rest.find(quote, end + 2)
        if end == -1:
            raise ValueError(f"la comilla de {CI_KEY} no se cierra en la misma línea")
        return rest[1:end].replace("''", "'") if quote == "'" else rest[1:end]
    cut = rest.find(COMMENT)
    return (rest if cut == -1 else rest[:cut]).strip()


def ci_licenses(path):
    """Licencias de `allow-licenses` de ci.yml. Lee en streaming; un bloque termina al volver a la sangría de la clave.

    Errores: ValueError si no está la clave o su comilla no se cierra. Complejidad: O(l); l = líneas de ci.yml.
    """
    found, key_depth, parts = False, 0, []
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            stripped, depth = line.strip(), len(line) - len(line.lstrip())
            if not found:
                if stripped.startswith(CI_KEY):
                    found, key_depth = True, depth
                    rest = stripped[len(CI_KEY):].strip()
                    value = inline_value(rest)
                    if rest[:1] in QUOTES or value not in BLOCK_MARKERS:
                        parts.append(value)
                        break
                continue
            if stripped and depth <= key_depth:
                break
            parts.append(stripped)
    if not found:
        raise ValueError(f"{path}: no tiene la clave {CI_KEY}")
    return {item.strip() for item in " ".join(parts).split(",") if item.strip()}


def string_list(parent, key, where):
    """Lista de textos `parent[key]` ([] si falta). Errores: ValueError si no es una lista de textos."""
    value = parent.get(key, [])
    if not isinstance(value, list) or not all(isinstance(item, str) for item in value):
        raise ValueError(f"{where}: «{key}» tiene que ser una lista de textos")
    return value


def check_licenses(ci_path, deny_path, report):
    """Subcomando `licenses`: `allow` es igual a ci.yml y ninguna excepción por crate permite una licencia que CI no tiene.

    Una licencia nueva la decide Gerardo y va en las dos listas. Complejidad: O(l + e); e = licencias de deny.toml.
    """
    ci = ci_licenses(ci_path)
    licenses = table(load_toml(deny_path), "licenses", deny_path)
    deny = set(string_list(licenses, "allow", deny_path))
    for name in sorted(deny - ci):
        report.add(deny_path, "license-not-in-ci", f"permite {name}, que no está en allow-licenses de {ci_path}")
    for name in sorted(ci - deny):
        report.add(deny_path, "license-missing", f"no permite {name}, que sí está en allow-licenses de {ci_path}")
    exceptions = licenses.get("exceptions", [])
    if not isinstance(exceptions, list) or not all(isinstance(item, dict) for item in exceptions):
        raise ValueError(f"{deny_path}: [[licenses.exceptions]] tiene que ser una lista de tablas")
    for exception in exceptions:
        for name in sorted(set(string_list(exception, "allow", deny_path)) - ci):
            report.add(deny_path, "license-exception-not-in-ci",
                       f"la excepción de {exception.get('crate')} permite {name}, que CI no permite ({ci_path})")
