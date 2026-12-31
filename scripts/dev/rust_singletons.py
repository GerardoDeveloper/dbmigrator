"""Detecta singletons globales en el código Rust del workspace, para scripts/dev/check-rust.py (015 T029, FR-037).

Rechaza `static mut`, `lazy_static!` y un `static` cuyo tipo tiene mutabilidad interior (Mutex, RwLock, RefCell, Cell,
UnsafeCell o un Atomic*), también envuelto en OnceLock, LazyLock u OnceCell y también dentro de thread_local!. Permite
un `static` inmutable (`&str`, una tabla) y un `OnceLock<T>` sin mutabilidad interior, que se escribe una sola vez. La
instancia única se crea en main y se inyecta (Tauri `manage`). Reusa el analizador léxico de rust_hidden.py (L-010):
el texto de comentarios y cadenas nunca cuenta como código. Es un control contra descuidos: no sigue alias de tipos.
"""
import os

from rust_config import walk
from rust_hidden import Chars, tokens

RULE = "global-singleton"
MESSAGE = ("singleton global (015 FR-037): static mut, lazy_static! o static con mutabilidad interior; creá la instancia "
           "única en main e inyectala")
# Tipos con mutabilidad interior: con ellos, un static es estado global mutable.
INTERIOR = frozenset({"Mutex", "RwLock", "RefCell", "Cell", "UnsafeCell", "SyncUnsafeCell", "ReentrantMutex"})
ATOMIC_PREFIX = "Atomic"
# Fin del tipo de un static: el valor inicial o el fin de la declaración (extern).
TYPE_END = frozenset({"=", ";"})


def is_interior(name):
    """Indica si un identificador de un tipo nombra mutabilidad interior.

    Parámetros: name, identificador ya leído (sin ruta, sin genéricos).

    Devuelve True para Mutex, RwLock, RefCell, Cell, UnsafeCell, SyncUnsafeCell, ReentrantMutex y para cualquier Atomic
    seguido de más letras (AtomicUsize, AtomicBool). Un nombre que es solo «Atomic» no cuenta.
    """
    return name in INTERIOR or (name.startswith(ATOMIC_PREFIX) and len(name) > len(ATOMIC_PREFIX))


def singleton_lines(chars):
    """Rinde la línea de cada singleton global del archivo: el `static` o el `lazy_static`.

    Parámetros: chars, lector Chars del archivo. Lee `static mut`, `lazy_static !` y `static NOMBRE :` seguido de su
    tipo hasta `=` o `;`. Cuenta cualquier identificador de mutabilidad interior de ese tramo, también anidado
    (`Option<Mutex<…>>`), y no sigue alias de tipos. Una línea se rinde una vez por declaración.

    Errores: los que lance la lectura de `chars`; no los captura.

    Complejidad: O(c) tiempo, O(1) memoria además del identificador más largo; c = caracteres del archivo.
    """
    # state: None fuera de una declaración; "static" tras la palabra; "name" tras su nombre; "type" leyendo el tipo.
    state, start, previous = None, None, None
    for kind, value, line in tokens(chars):
        token = (kind, value)
        if previous == ("ident", "lazy_static") and token == ("punct", "!"):
            yield line
        previous = token
        if state == "type":
            if kind == "ident" and is_interior(value):
                yield start
                state = None
            elif kind == "punct" and value in TYPE_END:
                state = None
        elif state == "static":
            if token == ("ident", "mut"):
                yield start
            state = "name" if kind == "ident" and value != "mut" else None
        elif state == "name":
            state = "type" if token == ("punct", ":") else None
        elif token == ("ident", "static"):
            state, start = "static", line


def check_singletons(workspace, report):
    """Registra en `report` cada singleton global de los .rs del workspace, con su ruta y su línea.

    Parámetros: workspace, carpeta raíz del workspace; report, informe con add(ruta, regla, mensaje). Efectos: solo
    lectura de los .rs, con reemplazo de bytes inválidos. Errores: OSError si un .rs no se puede abrir; check-rust.py
    lo convierte en código de salida 2.

    Complejidad: O(e + b) tiempo; e = entradas del workspace, b = bytes de sus .rs (ver walk).
    """
    for folder, files in walk(workspace):
        for name in sorted(files):
            if name.endswith(".rs"):
                path = os.path.join(folder, name)
                with open(path, encoding="utf-8", errors="replace") as fh:
                    for line in singleton_lines(Chars(fh)):
                        report.add(f"{path}:{line}", RULE, MESSAGE)
