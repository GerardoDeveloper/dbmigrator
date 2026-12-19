#!/usr/bin/env python3
"""Control de la memoria viva (015 FR-032, T023): valida la sección «Lecciones aprendidas» de CLAUDE.md.

Reglas: cada línea de lección respeta el formato exacto, los números no se repiten, hay como máximo 40 y ninguna contiene
patrones de secretos, emails ni rutas de equipos personales (FR-035).

Uso: check-lessons.py [ruta-al-CLAUDE.md]   (por defecto CLAUDE.md del directorio actual)
Código de salida: 0 si todo cumple, 1 si hay incumplimientos (se listan uno por línea), 2 si falta el archivo o la sección.
"""
import re
import sys
from pathlib import Path

MAX_LESSONS = 40
SECTION_HEADING = "## Lecciones aprendidas"
LIST_HEADING = "### Lista"
FIELD = r"([^·\n]+?)"
LESSON_RE = re.compile(
    rf"^- \*\*L-(\d{{3}})\*\* · {FIELD} · Síntoma: {FIELD} · Causa: {FIELD} · Regla: {FIELD}"
    rf" · Origen: (\d{{4}}-\d{{2}}-\d{{2}}), {FIELD} · Veces: ([1-9]\d*)$"
)
# Patrones de secretos (mismas familias que las reglas por defecto de gitleaks), emails y rutas personales.
FORBIDDEN = {
    "clave de acceso de AWS": re.compile(r"\b(AKIA|ASIA)[0-9A-Z]{16}\b"),
    "bloque de clave privada": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "token de GitHub": re.compile(r"\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b|github_pat_[A-Za-z0-9_]{22,}"),
    "token de Slack": re.compile(r"\bxox[abprs]-[A-Za-z0-9-]{10,}"),
    "clave de API de Google": re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    "clave de Stripe": re.compile(r"\b[sr]k_live_[0-9A-Za-z]{16,}\b"),
    "JWT": re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+"),
    "asignación de secreto": re.compile(
        r"(?i)\b(api[_-]?key|secret|token|passw(or)?d|clave)\b\s*[:=]\s*['\"]?[A-Za-z0-9/+_.-]{16,}"
    ),
    "email": re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}"),
    "ruta de equipo personal": re.compile(r"(/home/[^/\s]+/|/Users/[^/\s]+/|[A-Za-z]:\\Users\\)"),
}


def extract_lesson_lines(text: str) -> list[tuple[int, str]] | None:
    """Devuelve las líneas (número, texto) de la sección «Lista» de «Lecciones aprendidas».

    Parámetros: text, contenido completo de CLAUDE.md. Retorno: lista de pares, o None si no existe la sección.
    Por qué: el control mira solo esa lista; el resto del archivo es prosa de reglas.
    """
    lines = text.splitlines()
    in_section = in_list = False
    found = False
    result: list[tuple[int, str]] = []
    for number, line in enumerate(lines, start=1):
        if line.startswith("## "):
            in_section = line.startswith(SECTION_HEADING)
            found = found or in_section
            in_list = False
        elif in_section and line.startswith("### "):
            in_list = line.startswith(LIST_HEADING)
        elif in_section and in_list and line.strip():
            result.append((number, line))
    return result if found else None


def check_line(number: int, line: str) -> list[str]:
    """Valida una línea de lección: formato exacto y ausencia de patrones prohibidos.

    Parámetros: número de línea en el archivo y su texto. Retorno: lista de problemas (vacía si cumple).
    """
    problems = []
    if not LESSON_RE.match(line):
        problems.append(f"línea {number}: no respeta el formato exacto de lección (CLAUDE.md, «Cómo escribir»)")
    for label, pattern in FORBIDDEN.items():
        if pattern.search(line):
            problems.append(f"línea {number}: contiene {label} (una lección dice la regla, no pega datos sensibles)")
    return problems


def check_numbers_and_count(lines: list[tuple[int, str]]) -> list[str]:
    """Valida que los números L-NNN no se repitan y que no haya más de 40 lecciones.

    Parámetros: líneas de la lista. Retorno: lista de problemas (vacía si cumple).
    """
    problems = []
    seen: dict[str, int] = {}
    for number, line in lines:
        match = re.match(r"^- \*\*L-(\d{3})\*\*", line)
        if match and match.group(1) in seen:
            problems.append(f"línea {number}: L-{match.group(1)} repetida (ya está en la línea {seen[match.group(1)]})")
        elif match:
            seen[match.group(1)] = number
    if len(lines) > MAX_LESSONS:
        problems.append(f"hay {len(lines)} lecciones y el máximo es {MAX_LESSONS}: promové alguna a regla (Documentacion/DECISIONS.md)")
    return problems


def main(argv: list[str]) -> int:
    """Punto de entrada: lee el archivo, corre los controles e informa. Retorna el código de salida del proceso."""
    path = Path(argv[1] if len(argv) > 1 else "CLAUDE.md")
    if not path.is_file():
        print(f"check-lessons: no existe {path}", file=sys.stderr)
        return 2
    lessons = extract_lesson_lines(path.read_text(encoding="utf-8"))
    if lessons is None:
        print(f"check-lessons: {path} no tiene la sección «{SECTION_HEADING}»", file=sys.stderr)
        return 2
    problems = [p for number, line in lessons for p in check_line(number, line)]
    problems += check_numbers_and_count(lessons)
    for problem in problems:
        print(f"check-lessons: {path}: {problem}", file=sys.stderr)
    if not problems:
        print(f"check-lessons: {len(lessons)} lección(es) en {path}, formato y límites correctos")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
