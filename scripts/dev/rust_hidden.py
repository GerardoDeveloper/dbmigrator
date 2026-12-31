"""Detecta `#[doc(hidden)]` en el código Rust del workspace, para scripts/dev/check-rust.py (011 T011, 015 T036d).

El atributo saca el ítem de la documentación, así que rustc y clippy no piden documentarlo (missing_docs y los de
clippy lo saltean). Por qué un analizador léxico y no el parser (L-010): rustc solo expone su árbol con banderas
inestables (-Zunpretty, rustdoc --output-format json), y la imagen no trae syn ni tree-sitter.

El analizador reconoce lo que puede esconder el texto: comentarios de línea y de bloque anidados, cadenas normales,
de bytes, C y crudas (r#"…"#), caracteres y lifetimes, e identificadores crudos (r#hidden). Es conservador: rechaza
todo atributo (#[…] o #![…], también dentro de macro_rules!) que nombre el identificador `doc` y después `hidden`,
aunque esté dentro de cfg_attr.
"""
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
    """Caracteres de un archivo, leídos por bloques de CHUNK, con anticipación de uno y el número de línea.

    Por qué: el analizador necesita mirar el siguiente carácter sin consumirlo y saber en qué línea está. Memoria
    O(CHUNK), no O(tamaño del archivo).
    """

    def __init__(self, fh):
        """Arranca en la línea 1 con el búfer vacío. Parámetros: fh, archivo abierto en modo texto.

        Efectos: ninguno; no lee nada hasta el primer peek o take.
        """
        self.fh, self.buf, self.pos, self.line = fh, "", 0, 1

    def peek(self):
        """Devuelve el próximo carácter sin consumirlo, o "" al llegar al final del archivo.

        Lee un bloque nuevo solo cuando se agotó el anterior.
        """
        if self.pos >= len(self.buf):
            self.buf, self.pos = self.fh.read(CHUNK), 0
        return self.buf[self.pos] if self.buf else ""

    def take(self):
        """Consume y devuelve el próximo carácter, o "" al final. Suma una línea al consumir un salto de línea."""
        char = self.peek()
        if char:
            self.pos += 1
            self.line += char == "\n"
        return char

    def skip_while(self, keep):
        """Consume caracteres mientras `keep(char)` sea verdadero y devuelve cuántos consumió.

        Parámetros: keep, función de un carácter que devuelve un bool. Se detiene antes del primer carácter que no
        cumple `keep`, y ese no se consume.
        """
        count = 0
        while (char := self.peek()) and keep(char):
            self.take()
            count += 1
        return count

    def word(self, first):
        """Lee el identificador que empieza con `first`, que ya fue consumido, y lo devuelve completo.

        Complejidad: O(largo del identificador) memoria.
        """
        chars = [first]
        while (char := self.peek()) and is_ident(char):
            chars.append(self.take())
        return "".join(chars)


def is_ident(char):
    """Indica si un carácter puede formar parte de un identificador: una letra o un dígito (también no ASCII) o `_`."""
    return char.isalnum() or char == "_"


def skip_block_comment(chars):
    """Consume un comentario de bloque después de su «/*», hasta cerrar el último «*/».

    Rust permite anidarlos, así que lleva la cuenta de la profundidad. Si el archivo termina antes, se detiene sin
    error: el resto del archivo queda como comentario.
    """
    depth = 1
    while depth and (char := chars.take()):
        if char == "/" and chars.peek() == "*":
            chars.take()
            depth += 1
        elif char == "*" and chars.peek() == "/":
            chars.take()
            depth -= 1


def skip_string(chars):
    """Consume una cadena con escapes después de su comilla de apertura, hasta la comilla de cierre.

    Una barra invertida saltea el carácter siguiente, así que una comilla escapada no cierra la cadena. Si el archivo
    termina antes, se detiene.
    """
    while (char := chars.take()) and char != QUOTE:
        if char == "\\":
            chars.take()


def skip_raw_string(chars, hashes):
    """Consume una cadena cruda después de su comilla de apertura, hasta una comilla seguida de `hashes` numerales.

    Parámetros: hashes, cantidad de numerales de la apertura (0 para r"…", 1 para r#"…"#). Con 0 cierra en la primera
    comilla. Si el archivo termina antes, se detiene.
    """
    # `run` cuenta los numerales que siguen a la última comilla; None si desde esa comilla hubo otro carácter.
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
    """Consume lo que sigue a una comilla simple: un carácter (con o sin escape) o un lifetime.

    Un carácter termina con su propia comilla de cierre; un lifetime no tiene, así que si no hay segunda comilla se
    consume su identificador. Un escape se lee hasta la comilla de cierre, para que cubra escapes largos como los
    Unicode.
    """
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
    """Decide qué es un identificador recién leído: un prefijo de literal, un identificador crudo o solo el nombre.

    Parámetros: chars, lector del archivo; word, identificador ya consumido; line, línea donde empezó.
    Retorna: (tipo, valor, línea) como tokens(). Un prefijo pegado a una comilla o a # abre un literal (b"…", c"…",
    r"…", br"…", cr"…", b'…', r#"…"#) que se consume entero y sale como ("literal", None, línea). r#nombre es un
    identificador crudo y sale como ("ident", "nombre", línea), sin el r#.
    Efectos: consume el literal o el identificador crudo del archivo.
    """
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
    """Rinde (tipo, valor, línea) por cada token del archivo, con tipo "ident", "literal" o "punct".

    Saltea espacios y comentarios de línea y de bloque. Cadenas, caracteres, lifetimes y números salen como "literal"
    con valor None, así que su texto nunca se confunde con código. Un signo sale como "punct" con el carácter.

    Complejidad: O(c) tiempo, O(1) memoria además del identificador más largo; c = caracteres del archivo.
    """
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
    """Rinde el número de línea del «#» de cada atributo que tiene `doc` seguido de `hidden` entre sus corchetes.

    Un atributo es «#[…]» o «#![…]»; se lee hasta su corchete de cierre, así que cfg_attr(…, doc(hidden)) también
    cuenta. Una línea se rinde una sola vez por atributo.

    Complejidad: O(c) tiempo, O(1) memoria además del identificador más largo; c = caracteres del archivo.
    """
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
    """Registra en `report` cada `#[doc(hidden)]` de los .rs del workspace, con su ruta y su línea.

    Parámetros: workspace, carpeta raíz del workspace (se recorre con walk de rust_config); report, informe con
    add(ruta, regla, mensaje). Efectos: solo lectura de los archivos .rs, en texto con reemplazo de bytes inválidos,
    así que un UTF-8 roto no corta el control. Errores: OSError si un .rs no se puede abrir; check-rust.py lo
    convierte en código de salida 2.

    Complejidad: O(e + b) tiempo, O(p·a) memoria; e = entradas del workspace, b = bytes de sus .rs (ver walk).
    """
    for folder, files in walk(workspace):
        for name in sorted(files):
            if name.endswith(".rs"):
                path = os.path.join(folder, name)
                with open(path, encoding="utf-8", errors="replace") as fh:
                    for line in hidden_lines(Chars(fh)):
                        report.add(f"{path}:{line}", RULE, MESSAGE)
