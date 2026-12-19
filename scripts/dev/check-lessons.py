#!/usr/bin/env python3
"""Control de la memoria viva (015 FR-032, T023): valida la sección «Lecciones aprendidas» de CLAUDE.md.

Reglas: cada línea de lección respeta el formato exacto, la fecha de «Origen» es una fecha real, los números no se repiten,
hay como máximo 40, ninguna contiene patrones de secretos, emails ni rutas de equipos personales (FR-035) y toda lección
con «Veces» >= 3 está citada por su número (por ejemplo «L-001») en documentation/DECISIONS.md: es la propuesta de
promoción que exige CLAUDE.md («Límites»).

Uso: check-lessons.py [ruta-al-CLAUDE.md]   (por defecto CLAUDE.md del directorio actual)
     DECISIONS.md se busca en <carpeta del CLAUDE.md>/documentation/DECISIONS.md.
Código de salida: 0 si todo cumple, 1 si hay incumplimientos (se listan uno por línea), 2 si falta el archivo, la sección
«Lecciones aprendidas» o su subsección «### Lista».
"""
import datetime
import re
import sys
from pathlib import Path

MAX_LESSONS = 40
PROMOTION_THRESHOLD = 3
SECTION_HEADING = "## Lecciones aprendidas"
LIST_HEADING = "### Lista"
DECISIONS_RELATIVE = Path("documentation") / "DECISIONS.md"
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


def extract_lesson_lines(text: str) -> tuple[list[tuple[int, str]] | None, str]:
    """Devuelve las líneas (número, texto) de la subsección «### Lista» de «Lecciones aprendidas».

    Parámetros: text, contenido completo de CLAUDE.md.
    Retorno: (lista de pares, "") si existen la sección y la lista; (None, encabezado que falta) si no.
    Por qué: el control mira solo esa lista; sin la lista no hay nada que validar y eso no puede pasar como «0 lecciones».
    """
    in_section = in_list = False
    found_section = found_list = False
    result: list[tuple[int, str]] = []
    for number, line in enumerate(text.splitlines(), start=1):
        if line.startswith("## "):
            in_section = line.startswith(SECTION_HEADING)
            found_section = found_section or in_section
            in_list = False
        elif in_section and line.startswith("### "):
            in_list = line.startswith(LIST_HEADING)
            found_list = found_list or in_list
        elif in_section and in_list and line.strip():
            result.append((number, line))
    if not found_section:
        return None, SECTION_HEADING
    if not found_list:
        return None, LIST_HEADING
    return result, ""


def is_real_date(value: str) -> bool:
    """Indica si value (AAAA-MM-DD) es una fecha del calendario. Por qué: el formato solo no rechaza 2026-99-99."""
    try:
        datetime.date.fromisoformat(value)
    except ValueError:
        return False
    return True


def check_line(number: int, line: str) -> list[str]:
    """Valida una línea de lección: formato exacto y ausencia de patrones prohibidos.

    Parámetros: número de línea en el archivo y su texto. Retorno: lista de problemas (vacía si cumple).
    """
    problems = []
    match = LESSON_RE.match(line)
    if not match:
        problems.append(f"línea {number}: no respeta el formato exacto de lección (CLAUDE.md, «Cómo escribir»)")
    elif not is_real_date(match.group(6)):
        problems.append(f"línea {number}: la fecha de «Origen» {match.group(6)} no existe en el calendario")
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
        problems.append(f"hay {len(lines)} lecciones y el máximo es {MAX_LESSONS}: promové alguna a regla (documentation/DECISIONS.md)")
    return problems


def check_promotions(lines: list[tuple[int, str]], decisions: Path) -> list[str]:
    """Valida que cada lección con «Veces» >= 3 esté citada por su número en DECISIONS.md (propuesta de promoción).

    Parámetros: líneas de la lista y ruta de DECISIONS.md. Retorno: lista de problemas (vacía si cumple).
    Errores: si DECISIONS.md no existe y alguna lección necesita la cita, lo informa como problema (no se puede verificar).
    """
    due = []
    for number, line in lines:
        match = LESSON_RE.match(line)
        if match and int(match.group(8)) >= PROMOTION_THRESHOLD:
            due.append((number, f"L-{match.group(1)}"))
    if not due:
        return []
    text = decisions.read_text(encoding="utf-8") if decisions.is_file() else ""
    return [
        f"línea {number}: {lesson_id} llegó a «Veces: {PROMOTION_THRESHOLD}» o más y no está citada en {decisions}:"
        " proponé su promoción ahí (CLAUDE.md, «Límites»)"
        for number, lesson_id in due
        if not re.search(rf"\b{lesson_id}\b", text)
    ]


def main(argv: list[str]) -> int:
    """Punto de entrada: lee el archivo, corre los controles e informa. Retorna el código de salida del proceso."""
    path = Path(argv[1] if len(argv) > 1 else "CLAUDE.md")
    if not path.is_file():
        print(f"check-lessons: no existe {path}", file=sys.stderr)
        return 2
    lessons, missing = extract_lesson_lines(path.read_text(encoding="utf-8"))
    if lessons is None:
        print(f"check-lessons: {path} no tiene la sección «{missing}»", file=sys.stderr)
        return 2
    problems = [p for number, line in lessons for p in check_line(number, line)]
    problems += check_numbers_and_count(lessons)
    problems += check_promotions(lessons, path.parent / DECISIONS_RELATIVE)
    for problem in problems:
        print(f"check-lessons: {path}: {problem}", file=sys.stderr)
    if not problems:
        print(f"check-lessons: {len(lessons)} lección(es) en {path}, formato y límites correctos")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
