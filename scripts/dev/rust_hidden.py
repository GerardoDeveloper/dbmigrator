# #[doc(hidden)] en el código Rust del workspace, para scripts/dev/check-rust.py (011 T011, 015 T036d): el atributo saca
# el ítem de la documentación y rustc y clippy no le piden documentación (missing_docs y los de clippy lo saltean).
# Por qué un analizador léxico y no el parser (L-010): rustc solo expone su árbol con banderas inestables (-Zunpretty,
# rustdoc --output-format json) y la imagen no trae syn ni tree-sitter. El analizador reconoce lo que puede esconder el
# texto: comentarios de línea y de bloque anidados, cadenas normales, de bytes, C y crudas (r#"…"#), caracteres y
# lifetimes, e identificadores crudos (r#hidden). Es conservador: rechaza todo atributo (#[…] o #![…], también dentro de
# macro_rules!) que nombre el identificador `doc` y después `hidden`, aunque esté dentro de cfg_attr.
import os

from rust_config import walk

CHUNK = 4096
RULE = "doc-hidden"
MESSAGE = ("#[doc(hidden)] saca el ítem de la documentación y esquiva missing_docs: documentalo en lugar de ocultarlo "
           "(011 T011, 015 T036d)")
QUOTE = '"'
# Prefijos de literales: b"…", c"…" (con escapes) y r"…", br"…", cr"…" (crudos, con # opcionales).
ESCAPED_PREFIXES = frozenset({"b", "c"})
RAW_PREFIXES = frozenset({"r", "br", "cr"})


class Chars:
    # Caracteres de un archivo leídos por bloques, con un carácter de anticipación y el número de línea.
    def __init__(self, fh):
        self.fh, self.buf, self.pos, self.line = fh, "", 0, 1

    def peek(self):
        if self.pos >= len(self.buf):
            self.buf, self.pos = self.fh.read(CHUNK), 0
        return self.buf[self.pos] if self.buf else ""

    def take(self):
        char = self.peek()
        if char:
            self.pos += 1
            self.line += char == "\n"
        return char

    def skip_while(self, keep):
        count = 0
        while (char := self.peek()) and keep(char):
            self.take()
            count += 1
        return count

    def word(self, first):
        # Identificador que empieza con `first`: memoria O(largo del identificador).
        chars = [first]
        while (char := self.peek()) and is_ident(char):
            chars.append(self.take())
        return "".join(chars)


def is_ident(char):
    return char.isalnum() or char == "_"


def skip_block_comment(chars):
    depth = 1
    while depth and (char := chars.take()):
        if char == "/" and chars.peek() == "*":
            chars.take()
            depth += 1
        elif char == "*" and chars.peek() == "/":
            chars.take()
            depth -= 1


def skip_string(chars):
    while (char := chars.take()) and char != QUOTE:
        if char == "\\":
            chars.take()


def skip_raw_string(chars, hashes):
    # Termina en una comilla seguida de `hashes` numerales; `run` cuenta los numerales desde la última comilla.
    run = None
    while char := chars.take():
        if char == QUOTE:
            run = 0
        elif char == "#" and run is not None:
            run += 1
        else:
            run = None
        if run == hashes:
            return


def skip_char_or_lifetime(chars):
    # Después de la comilla simple: un carácter ('a', '\'', '\u{41}') o un lifetime ('a, 'static).
    first = chars.take()
    if first == "\\":
        chars.take()
        while (char := chars.take()) and char != "'":
            pass
    elif chars.peek() == "'":
        chars.take()
    else:
        chars.skip_while(is_ident)


def after_word(chars, word, line):
    # Un identificador o, si es un prefijo pegado a una comilla o a #, el literal o identificador crudo que abre.
    following = chars.peek()
    if following == QUOTE and word in ESCAPED_PREFIXES | RAW_PREFIXES:
        chars.take()
        skip_string(chars) if word in ESCAPED_PREFIXES else skip_raw_string(chars, 0)
        return ("literal", None, line)
    if following == "'" and word == "b":
        chars.take()
        skip_char_or_lifetime(chars)
        return ("literal", None, line)
    if following == "#" and word in RAW_PREFIXES:
        hashes = chars.skip_while(lambda char: char == "#")
        if chars.peek() == QUOTE:
            chars.take()
            skip_raw_string(chars, hashes)
            return ("literal", None, line)
        if word == "r" and hashes == 1 and (start := chars.take()):
            return ("ident", chars.word(start), line)
    return ("ident", word, line)


def tokens(chars):
    # Rinde (tipo, valor, línea) por cada identificador, literal o signo; saltea espacios y comentarios.
    while char := chars.take():
        line = chars.line
        if char.isspace():
            continue
        if char == "/" and chars.peek() in ("/", "*"):
            if chars.take() == "/":
                chars.skip_while(lambda c: c != "\n")
            else:
                skip_block_comment(chars)
        elif char == QUOTE:
            skip_string(chars)
            yield ("literal", None, line)
        elif char == "'":
            skip_char_or_lifetime(chars)
            yield ("literal", None, line)
        elif char.isidentifier():
            yield after_word(chars, chars.word(char), line)
        elif char.isdigit():
            chars.skip_while(is_ident)
            yield ("literal", None, line)
        else:
            yield ("punct", char, line)


def hidden_lines(chars):
    # Líneas donde empieza un atributo que nombra `doc` y después `hidden`. Complejidad: O(c) tiempo, O(1) memoria
    # además del identificador más largo; c = caracteres del archivo.
    start, depth, doc, hit = None, 0, False, False
    for kind, value, line in tokens(chars):
        if depth:
            depth += (value == "[") - (value == "]") if kind == "punct" else 0
            doc = doc or (kind, value) == ("ident", "doc")
            hit = hit or (doc and (kind, value) == ("ident", "hidden"))
            if not depth:
                if hit:
                    yield start
                start = None
        elif (kind, value) == ("punct", "#"):
            start = line
        elif start is not None and (kind, value) == ("punct", "!"):
            continue
        elif start is not None and (kind, value) == ("punct", "["):
            depth, doc, hit = 1, False, False
        else:
            start = None


def check_hidden(workspace, report):
    # Complejidad: O(e + b) tiempo, O(p·a) memoria; e = entradas del workspace, b = bytes de sus .rs (ver walk).
    for folder, files in walk(workspace):
        for name in sorted(files):
            if name.endswith(".rs"):
                path = os.path.join(folder, name)
                with open(path, encoding="utf-8", errors="replace") as fh:
                    for line in hidden_lines(Chars(fh)):
                        report.add(f"{path}:{line}", RULE, MESSAGE)
