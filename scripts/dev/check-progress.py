#!/usr/bin/env python3
"""Control de «Rigor, no parches» (015 FR-034, T025 (d)): valida el campo «Reescritura» de documentation/PROGRESS.md.

Qué es una entrada: cada encabezado de nivel 2 o 3 después de «## Entradas» (fuera de los bloques de código), hasta el
encabezado siguiente. Su fecha es la que abre el encabezado (AAAA-MM-DD).

Reglas:
1. Toda entrada tiene fecha. Sin fecha no se puede saber si rige la plantilla, así que no se acepta.
2. Desde VIGENCIA (2027-01-01) rige la plantilla para **toda** entrada: encabezado «### <fecha> · <ámbito> · <título>» y al
   menos un campo «Reescritura: no…» o «Reescritura: sí…», en su propia línea de la lista («- Reescritura: …») o dentro de
   otra («… · Reescritura: …»). Es la primera fecha desde la que todas las entradas cumplen; antes hay entradas de otras
   formas («## <fecha> — …») y una de ODD sin el campo, que no se reescriben.
3. Las entradas anteriores a VIGENCIA quedan fijas: el SHA-256 de sus encabezados, en orden, tiene que ser LEGACY_SHA256.
   Así una entrada nueva no escapa de la regla 2 con una fecha vieja, ni se agrega una entrada antigua a mano.
4. Una tarea declara como máximo una reescritura («sí»), sumando todas las entradas, viejas y nuevas. Las tareas de una
   entrada salen de su ámbito: cada «NNN» (feature, no precedido de «FR-», «NC-» ni otra palabra) fija la feature de los
   «Tnnn» que le siguen; «T001 a T009» y «T001–T002» son rangos. Un «sí» vale para todas las tareas de la entrada, porque
   el texto no dice cuál se rehízo: si una entrada rehízo dos tareas distintas, va en dos entradas. Dos «sí» en una misma
   entrada también fallan.

Uso: check-progress.py [ruta-al-PROGRESS.md]   (por defecto documentation/PROGRESS.md del directorio actual)
Código de salida: 0 si todo cumple; 1 si hay incumplimientos (uno por línea); 2 si falta el archivo o «## Entradas».
Complejidad: O(L + E·T) en tiempo y O(E + T) en memoria; L = líneas del archivo, que se leen de a una; E = entradas;
T = tareas por entrada.
"""
import datetime
import hashlib
import re
import sys
from pathlib import Path

VIGENCIA = datetime.date(2027, 1, 1)
# Encabezados de las 55 entradas anteriores a VIGENCIA, unidos con «\n» (ver legacy_digest).
LEGACY_SHA256 = "30c809232d9c963f517b751a5522a9c6da7ebbbe25c0efd775a9321f60a075b5"
ENTRIES_HEADING = "## Entradas"
HEADING_RE = re.compile(r"^(##|###) (.*)$")
DATE_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})\b")
TEMPLATE_RE = re.compile(r"^### (\d{4}-\d{2}-\d{2}) · (.+?) · (.+)$")
FIELD_RE = re.compile(r"(?:^\s*- |\s·\s)Reescritura:\s*([^·]*)")
FEATURE_RE = re.compile(r"(?<![\w.-])(\d{3})(?![\w.-])")
TASK_RE = re.compile(r"(?<![\w-])T(\d{3})([a-z]?)(?!\w)")
RANGE_RE = re.compile(r"(?<![\w-])T(\d{3})\s*(?:a|–|-)\s*T(\d{3})(?!\w)")


class Entry:
    """Una entrada de PROGRESS.md: su encabezado, su línea y el valor de cada campo «Reescritura» que trae."""

    def __init__(self, line_number: int, heading: str) -> None:
        self.line_number = line_number
        self.heading = heading
        self.fields: list[str] = []


def read_entries(path: Path) -> list[Entry] | None:
    """Lee las entradas de a una línea, sin cargar el archivo entero. Retorna None si no existe «## Entradas».

    Por qué: los bloques de código de una entrada pegan salidas reales, que pueden traer «#» o «Reescritura:» sin serlo.
    """
    entries: list[Entry] = []
    in_entries = in_code = False
    with path.open(encoding="utf-8") as lines:
        for number, line in enumerate(lines, start=1):
            line = line.rstrip("\n")
            if line.strip().startswith("```"):
                in_code = not in_code
                continue
            heading = None if in_code else HEADING_RE.match(line)
            if heading and in_entries:
                entries.append(Entry(number, line))
            elif heading:
                in_entries = line.strip() == ENTRIES_HEADING
            elif entries and not in_code:
                entries[-1].fields.extend(value.strip() for value in FIELD_RE.findall(line))
    return entries if in_entries else None


def entry_date(entry: Entry) -> datetime.date | None:
    """Devuelve la fecha con la que abre el encabezado, o None si no tiene una fecha real del calendario."""
    match = DATE_RE.match(HEADING_RE.match(entry.heading).group(2))
    if not match:
        return None
    try:
        return datetime.date.fromisoformat(match.group(1))
    except ValueError:
        return None


def legacy_digest(entries: list[Entry]) -> str:
    """SHA-256 de los encabezados anteriores a VIGENCIA, en orden. Las entradas sin fecha ya fallan por la regla 1."""
    headings = [e.heading for e in entries if (d := entry_date(e)) is not None and d < VIGENCIA]
    return hashlib.sha256("\n".join(headings).encode("utf-8")).hexdigest()


def is_rewrite(value: str) -> bool | None:
    """True para «sí…», False para «no…» y None para cualquier otro valor (el campo no dice si hubo reescritura)."""
    lowered = value.lower()
    if lowered.startswith("sí"):
        return True
    if re.match(r"no\b", lowered):
        return False
    return None


def tasks_of(entry: Entry) -> set[str]:
    """Tareas («001 T007») que nombra el ámbito del encabezado; vacío si el encabezado no tiene la forma de la plantilla.

    Complejidad: O(c + r); c = caracteres del ámbito, r = tareas de sus rangos.
    """
    match = TEMPLATE_RE.match(entry.heading)
    if not match:
        return set()
    scope = RANGE_RE.sub(lambda m: " ".join(f"T{n:03d}" for n in range(int(m[1]), int(m[2]) + 1)), match.group(2))
    tokens = sorted([(m.start(), "f", m[1]) for m in FEATURE_RE.finditer(scope)]
                    + [(m.start(), "t", m[1] + m[2]) for m in TASK_RE.finditer(scope)])
    tasks: set[str] = set()
    feature = None
    for _, kind, value in tokens:
        if kind == "f":
            feature = value
        elif feature is not None:
            tasks.add(f"{feature} T{value}")
    return tasks


def check_entry(entry: Entry) -> list[str]:
    """Valida una entrada: fecha real, y desde VIGENCIA la forma de la plantilla y el campo con un valor válido."""
    where = f"línea {entry.line_number}"
    date = entry_date(entry)
    if date is None:
        return [f"{where}: la entrada no abre con una fecha real (AAAA-MM-DD): «{entry.heading}»"]
    problems = []
    if date >= VIGENCIA and not TEMPLATE_RE.match(entry.heading):
        problems.append(f"{where}: desde {VIGENCIA} el encabezado es «### <fecha> · <ámbito> · <título>»")
    if date >= VIGENCIA and not entry.fields:
        problems.append(f"{where}: falta el campo «Reescritura: <no | sí: motivo>» (FR-034)")
    for value in entry.fields:
        if date >= VIGENCIA and is_rewrite(value) is None:
            problems.append(f"{where}: «Reescritura: {value}» no empieza con «no» ni con «sí»")
    if sum(1 for value in entry.fields if is_rewrite(value)) > 1:
        problems.append(f"{where}: la entrada declara más de una reescritura; se permite una sola por tarea (FR-034)")
    return problems


def check_rewrites_per_task(entries: list[Entry]) -> list[str]:
    """Valida que ninguna tarea tenga «sí» en dos entradas distintas. Complejidad: O(E·T); memoria O(tareas)."""
    first: dict[str, int] = {}
    problems = []
    for entry in entries:
        if not any(is_rewrite(value) for value in entry.fields):
            continue
        for task in sorted(tasks_of(entry)):
            if task in first:
                problems.append(f"línea {entry.line_number}: {task} ya declaró una reescritura en la línea {first[task]}:"
                                " se permite una sola por tarea; la segunda se le pide a una persona (FR-034)")
            else:
                first[task] = entry.line_number
    return problems


def main(argv: list[str]) -> int:
    """Punto de entrada: lee el archivo, corre los controles e informa. Retorna el código de salida del proceso."""
    path = Path(argv[1] if len(argv) > 1 else "documentation/PROGRESS.md")
    if not path.is_file():
        print(f"check-progress: no existe {path}", file=sys.stderr)
        return 2
    entries = read_entries(path)
    if entries is None:
        print(f"check-progress: {path} no tiene la sección «{ENTRIES_HEADING}»", file=sys.stderr)
        return 2
    problems = [problem for entry in entries for problem in check_entry(entry)]
    if legacy_digest(entries) != LEGACY_SHA256:
        problems.append(f"las entradas anteriores a {VIGENCIA} cambiaron o hay una nueva con fecha vieja: una entrada nueva"
                        " lleva la fecha del día y la plantilla; si se corrigió un encabezado viejo, actualizá LEGACY_SHA256")
    problems += check_rewrites_per_task(entries)
    for problem in problems:
        print(f"check-progress: {path}: {problem}", file=sys.stderr)
    if not problems:
        print(f"check-progress: {len(entries)} entrada(s) en {path}, campo «Reescritura» y una sola por tarea")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
