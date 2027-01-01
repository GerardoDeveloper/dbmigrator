#!/usr/bin/env python3
"""Control de «Rigor, no parches» (015 FR-034, T025 (d)): valida el campo «Reescritura» de documentation/PROGRESS.md.

Qué es una entrada: cada encabezado ATX de CommonMark después de «## Entradas» (hasta 3 espacios de sangría, BOM y fin de
línea CRLF incluidos, fuera de los bloques de código con «```» o «~~~»), hasta el encabezado siguiente. Su fecha es la que
abre el encabezado (AAAA-MM-DD). Cada línea se lee en NFC, así «sí» es el mismo texto con la tilde combinante o sin ella.
Una entrada es de nivel 2 o 3; otro nivel es un error, y un bloque de código sin cerrar también, porque escondería las
entradas que siguen.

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
   «Tnnn» que le siguen; «T001 a T009», «T001 al T009» y «T001–T002» (también con «—» o «-») son rangos, y uno al revés
   es un error. «T025 (d)» es la tarea T025. Un «sí» vale para todas las tareas de la entrada, porque el texto no dice
   cuál se rehízo: si una entrada rehízo dos tareas distintas, va en dos entradas. Dos «sí» en una misma entrada también
   fallan, y un «sí» exige que el ámbito nombre al menos una tarea, también en un ODD.

Uso: check-progress.py [ruta-al-PROGRESS.md]   (por defecto documentation/PROGRESS.md del directorio actual)
Código de salida: 0 si todo cumple; 1 si hay incumplimientos (uno por línea); 2 si falta el archivo o «## Entradas».
Complejidad: O(L + E·T) en tiempo y O(E + T) en memoria; L = líneas del archivo, que se leen de a una; E = entradas;
T = tareas por entrada.
"""
import datetime
import hashlib
import re
import sys
import unicodedata
from pathlib import Path

VIGENCIA = datetime.date(2027, 1, 1)
# Encabezados de las 55 entradas anteriores a VIGENCIA, unidos con «\n» (ver legacy_digest).
LEGACY_SHA256 = "30c809232d9c963f517b751a5522a9c6da7ebbbe25c0efd775a9321f60a075b5"
ENTRIES_HEADING = "Entradas"
ENTRY_LEVELS = (2, 3)
# Encabezado ATX de CommonMark: hasta 3 espacios, de 1 a 6 «#» y después un espacio, un tabulador o el fin de la línea.
HEADING_RE = re.compile(r"^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$")
# Cerca de un bloque de código: 3 o más «`» o «~». Se acepta con cualquier sangría, porque dentro de una lista va corrida.
FENCE_RE = re.compile(r"^[ \t]*(`{3,}|~{3,})(.*)$")
DATE_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})\b")
TEMPLATE_RE = re.compile(r"^### (\d{4}-\d{2}-\d{2}) · (.+?) · (.+)$")
FIELD_RE = re.compile(r"(?:^\s*- |\s·\s)Reescritura:\s*([^·]*)")
VALUE_RE = re.compile(r"(sí|no)\b")
# Lo permitido alrededor de una feature o una tarea: el principio del ámbito o un separador. Cualquier otra cosa (un
# «FR-», un «NC-», una letra, un punto) la deja afuera.
BEFORE = r"(?:^|(?<=[\s/(,;]))"
AFTER = r"(?=$|[\s/),;:])"
FEATURE_RE = re.compile(BEFORE + r"(\d{3})" + AFTER)
TASK_RE = re.compile(BEFORE + r"T(\d{3})([a-z]?)" + AFTER)
RANGE_RE = re.compile(BEFORE + r"T(\d{3})[ \t]*(?:al|a|–|—|-)[ \t]*T(\d{3})" + AFTER)


class Entry:
    """Una entrada de PROGRESS.md: su encabezado, su nivel, su línea y el valor de cada campo «Reescritura» que trae."""

    def __init__(self, line_number: int, heading: str, level: int) -> None:
        self.line_number = line_number
        self.heading = heading
        self.level = level
        self.fields: list[str] = []


def normalize(line: str) -> str:
    """Devuelve la línea sin su fin (LF o CRLF), sin un BOM al comienzo, en forma NFC.

    Recibe una línea tal como la leyó el archivo. Por qué: «sí» con la tilde combinada tiene que comparar igual que
    con la precompuesta, y el BOM no debe pegarse al primer encabezado ni a un campo.
    """
    return unicodedata.normalize("NFC", line.rstrip("\r\n").removeprefix("\ufeff"))


class Reader:
    """Lee PROGRESS.md de a una línea y arma sus entradas, saltando los bloques de código.

    Guarda las entradas (memoria O(E)), no el texto del archivo. Cada `feed` recibe una línea y la clasifica: cerca de
    bloque de código, encabezado (abre una entrada o una sección) o contenido de la última entrada.

    Por qué: los bloques de código de una entrada pegan salidas reales, que pueden traer «#» o «Reescritura:» sin serlo.
    """

    def __init__(self) -> None:
        self.entries: list[Entry] = []
        self.in_entries = False
        self.fence: tuple[str, int, int] | None = None  # carácter, largo y línea de la cerca que abrió el bloque

    def in_fence(self, number: int, line: str) -> bool:
        """Abre o cierra un bloque de código con esta línea. True si la línea es del bloque o es su cerca."""
        match = FENCE_RE.match(line)
        if self.fence is not None:
            char, length, _ = self.fence
            fence = match[1] if match else ""
            if fence.startswith(char) and len(fence) >= length and match[2].strip() == "":
                self.fence = None
            return True
        if match and not (match[1][0] == "`" and "`" in match[2]):
            self.fence = (match[1][0], len(match[1]), number)
            return True
        return False

    def feed(self, number: int, raw: str) -> None:
        """Procesa una línea: cerca, encabezado (que abre una entrada o una sección) o contenido de la última entrada."""
        line = normalize(raw)
        if self.in_fence(number, line):
            return
        heading = HEADING_RE.match(line)
        if heading and self.in_entries:
            self.entries.append(Entry(number, line.lstrip(" "), len(heading[1])))
        elif heading:
            self.in_entries = len(heading[1]) == 2 and heading[2] == ENTRIES_HEADING
        elif self.entries:
            self.entries[-1].fields.extend(value.strip() for value in FIELD_RE.findall(line))


def read_entries(path: Path) -> tuple[list[Entry] | None, list[str]]:
    """Lee las entradas de a una línea, sin cargar el archivo entero.

    Retorna las entradas (None si no existe «## Entradas») y los problemas de estructura: un bloque sin cerrar.
    """
    reader = Reader()
    with path.open(encoding="utf-8", newline="") as lines:
        for number, line in enumerate(lines, start=1):
            reader.feed(number, line)
    problems = []
    if reader.fence is not None:
        char, length, number = reader.fence
        problems.append(f"línea {number}: el bloque de código que abre «{char * length}» no se cierra nunca")
    return (reader.entries if reader.in_entries else None), problems


def entry_date(entry: Entry) -> datetime.date | None:
    """Devuelve la fecha con la que abre el encabezado, o None si no tiene una fecha real del calendario."""
    match = DATE_RE.match(HEADING_RE.match(entry.heading)[2] or "")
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
    match = VALUE_RE.match(value.lower())
    return None if match is None else match[1] == "sí"


def expand_range(match: re.Match[str]) -> str:
    """Reemplaza un rango de tareas por la lista de sus tareas, para que `tasks_of` las cuente.

    Recibe el `re.Match` de `RANGE_RE` y devuelve el texto «T101 T102 T103» para «T101 a T103». Un rango al revés
    («T103 a T101») da las mismas tareas: el error lo marca `scope_problems`, no esta función.
    """
    low, high = sorted((int(match[1]), int(match[2])))
    return " ".join(f"T{n:03d}" for n in range(low, high + 1))


def scope_of(entry: Entry) -> str | None:
    """Devuelve el ámbito del encabezado (entre el primer y el segundo «·»), o None si no tiene la plantilla.

    Recibe una entrada. Sin ámbito, `tasks_of` no encuentra tareas, y desde VIGENCIA `check_entry` rechaza
    el encabezado.
    """
    match = TEMPLATE_RE.match(entry.heading)
    return match[2] if match else None


def tasks_of(entry: Entry) -> set[str]:
    """Tareas («001 T007») que nombra el ámbito del encabezado; vacío si el encabezado no tiene la forma de la plantilla.

    Complejidad: O(c + r); c = caracteres del ámbito, r = tareas de sus rangos.
    """
    scope = scope_of(entry)
    if scope is None:
        return set()
    scope = RANGE_RE.sub(expand_range, scope)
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


def scope_problems(entry: Entry, where: str) -> list[str]:
    """Devuelve los problemas del ámbito de una entrada, cada uno con el lugar `where` («línea N») delante.

    Son dos: un rango al revés («T103 a T101») y un «sí» cuyo ámbito no nombra tarea. Lista vacía = ámbito correcto.

    Por qué: el FR-034 exige que una reescritura diga qué tarea rehizo. Sin esa tarea, el tope de una reescritura por
    tarea no se puede controlar.
    """
    problems = [f"{where}: el rango «{m[0]}» está al revés" for m in RANGE_RE.finditer(scope_of(entry) or "")
                if int(m[1]) > int(m[2])]
    if any(is_rewrite(value) for value in entry.fields) and not tasks_of(entry):
        problems.append(f"{where}: «Reescritura: sí» exige que el ámbito nombre la tarea rehecha (FR-034)")
    return problems


def check_entry(entry: Entry) -> list[str]:
    """Valida una entrada: fecha real, y desde VIGENCIA la forma de la plantilla y el campo con un valor válido."""
    where = f"línea {entry.line_number}"
    date = entry_date(entry)
    if date is None:
        return [f"{where}: la entrada no abre con una fecha real (AAAA-MM-DD): «{entry.heading}»"]
    problems = scope_problems(entry, where)
    if entry.level not in ENTRY_LEVELS:
        problems.append(f"{where}: una entrada es de nivel 2 o 3 («##» o «###»), no de nivel {entry.level}")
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
    entries, problems = read_entries(path)
    if entries is None:
        print(f"check-progress: {path} no tiene la sección «## {ENTRIES_HEADING}»", file=sys.stderr)
        return 2
    problems += [problem for entry in entries for problem in check_entry(entry)]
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
