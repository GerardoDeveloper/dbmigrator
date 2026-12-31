#!/usr/bin/env bash
# Controles de un workspace de Rust (011 T011, T012 y T032; 015 T033d y T036d). Lo llaman verify.sh (sin --docs) y
# check-docs.sh (con --docs) por cada raíz de Cargo.toml del producto; corre en la raíz del repo (el directorio actual: ahí
# termina la búsqueda de .cargo/config de check-rust.py), dentro del contenedor dev.
# Uso: verify-rust.sh [--docs] <workspace>
#   Sin --docs: rustfmt y cargo-deny (en paralelo con lo demás, porque no usan la carpeta target), los controles de
#     manifiestos de check-rust.py, clippy de todos los destinos con advertencias como error y los lints de documentación
#     apagados (esos son de check:docs, así SKIP_DOCS=1 los omite), cargo test de lib, bin y tests/ y el control de pruebas.
#   Con --docs: clippy con los lints de documentación de scripts/rust/workspace-lints.toml en forbid (un #[allow] en el
#     código no los apaga) y cargo test --doc.
# Las banderas de rustc de la configuración de cargo (~/.cargo o CARGO_HOME) no cuentan: CARGO_ENCODED_RUSTFLAGS vacío las
# reemplaza, para que un --cap-lints no apague los lints; las del repo las rechaza check-rust.py.
# Entorno: de las variables de cargo, rustc, rustup y clippy (CARGO*, RUST*, CLIPPY*, __CARGO*) solo pasan, por lista
#   de lo permitido, CARGO_HOME, CARGO_TARGET_DIR, CARGO_NET_OFFLINE, CARGO_HTTP_CAINFO, CARGO_HTTP_PROXY y RUSTUP_HOME;
#   el resto se borra. El proxy y la CA del sistema (HTTPS_PROXY, SSL_CERT_FILE) no son de esas familias y pasan.
# Documentación: `cargo test --doc` corre solo en los miembros con biblioteca (los que nombra `check-rust.py
#   doc-packages`). Un workspace sin ninguno (solo binarios, como el shell) no falla: imprime un AVISO y omite ese paso.
# Salida: 0 si todo pasa; 1 si algún paso falla (corre todos y los lista al final); 2 si los argumentos no sirven.
set -uo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd) || exit 1

docs=0
if [ "${1:-}" = --docs ]; then docs=1; shift; fi
[ "$#" -eq 1 ] && [ -f "$1/Cargo.toml" ] || { echo "Uso: verify-rust.sh [--docs] <carpeta con Cargo.toml>" >&2; exit 2; }
ws=$1
manifest="$ws/Cargo.toml"
lints="$here/../rust/workspace-lints.toml"
# Entorno por lista de lo permitido: de las familias que leen cargo, rustc, rustup y clippy (CARGO*, RUST*, CLIPPY*,
# __CARGO*) pasan solo las carpetas de caché y de rustup, el modo sin red y el proxy y la CA de cargo; el resto se borra
# (envoltorios de rustc, banderas por destino, runners, otro rustc, la configuración de clippy). El proxy y la CA del
# sistema (HTTPS_PROXY, SSL_CERT_FILE) no son de esas familias y pasan. Los envoltorios vacíos anulan también el de la
# configuración de cargo (~/.cargo o CARGO_HOME); cargo clippy pone su propio RUSTC_WORKSPACE_WRAPPER.
allowed_env=" CARGO_HOME CARGO_TARGET_DIR CARGO_NET_OFFLINE CARGO_HTTP_CAINFO CARGO_HTTP_PROXY RUSTUP_HOME "
for name in $(compgen -e); do
  case $name in
    CARGO*|RUST*|CLIPPY*|__CARGO*) [[ $allowed_env == *" $name "* ]] || unset "$name" ;;
  esac
done
export CARGO_ENCODED_RUSTFLAGS='' CARGO_ENCODED_RUSTDOCFLAGS='' CARGO_TERM_COLOR=never RUSTC_WRAPPER='' \
  RUSTC_WORKSPACE_WRAPPER=''

failed=()
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# part <nombre> <comando...>: corre un paso, muestra su salida y registra la falla sin cortar la corrida.
part() {
  local name=$1; shift
  echo "-- $name ($ws)"
  "$@" || { echo "   FALLA: $name" >&2; failed+=("$name"); }
}

# background <archivo> <comando...>: corre el comando en segundo plano con su salida a <archivo>; el código queda en
# <archivo>.code. Lo lee collect.
background() {
  local out=$1; shift
  ( "$@" >"$out" 2>&1; echo $? >"$out.code" ) &
}

# collect <nombre> <archivo>: espera el paso en segundo plano de <archivo>, muestra su salida y registra su falla.
collect() {
  local name=$1 out=$2
  wait
  echo "-- $name ($ws)"
  cat "$out"
  [ "$(cat "$out.code")" = 0 ] || { echo "   FALLA: $name" >&2; failed+=("$name"); }
}

# deny: cargo-deny con la configuración única del repo; falla con un mensaje si la imagen no lo trae.
deny() {
  command -v cargo-deny >/dev/null || { echo "Falta cargo-deny: reconstruí la imagen dev (docker/dev/tools.lock)" >&2; return 1; }
  cargo deny --manifest-path "$manifest" --config "$here/../rust/deny.toml" --locked check
}

# doc_lint_flags <allow|forbid>: deja en el arreglo `flags` las banderas de los lints de documentación.
doc_lint_flags() {
  local out
  out=$(python3 "$here/check-rust.py" doc-flags "$lints" "$1") || return 1
  mapfile -t flags <<< "$out"
}

# doc_tests: cargo test --doc de los miembros con biblioteca (cargo falla con «no library targets» en un workspace solo
# con binarios, como el shell); sin ninguno, lo omite con un aviso.
doc_tests() {
  local out
  if ! out=$(python3 "$here/check-rust.py" doc-packages "$ws"); then
    failed+=("paquetes con biblioteca (check-rust.py doc-packages)"); return
  fi
  if [ -z "$out" ]; then
    echo "-- cargo test --doc ($ws): AVISO: ningún miembro tiene biblioteca, no hay ejemplos de documentación que correr"
    return
  fi
  local packages=() name
  while IFS= read -r name; do packages+=(-p "$name"); done <<< "$out"
  part "cargo test --doc (check:docs)" cargo test --manifest-path "$manifest" "${packages[@]}" --doc --locked
}

flags=()
if [ "$docs" = 1 ]; then
  if doc_lint_flags forbid; then
    part "clippy con los lints de documentación (check:docs)" \
      cargo clippy --manifest-path "$manifest" --workspace --all-targets --locked -- -D warnings "${flags[@]}"
  else
    failed+=("lints de documentación de $lints")
  fi
  doc_tests
else
  background "$tmp/fmt" cargo fmt --manifest-path "$manifest" --all --check
  background "$tmp/deny" deny
  part "manifiestos, lints y crates/ (check-rust.py check)" python3 "$here/check-rust.py" check "$ws" "$lints"
  if doc_lint_flags allow; then
    part "clippy (advertencias como error, clippy::perf en forbid)" \
      cargo clippy --manifest-path "$manifest" --workspace --all-targets --locked -- -D warnings "${flags[@]}"
  else
    failed+=("lints de documentación de $lints")
  fi
  part "cargo test" cargo test --manifest-path "$manifest" --workspace --tests --locked
  part "pruebas propias de crates/ y sin #[ignore] (check-rust.py tests)" python3 "$here/check-rust.py" tests "$ws"
  collect "cargo fmt --check" "$tmp/fmt"
  collect "cargo deny check" "$tmp/deny"
fi

if [ "${#failed[@]}" -gt 0 ]; then
  echo "verify-rust ($ws): FALLARON ${#failed[@]} paso(s):" >&2; printf '  - %s\n' "${failed[@]}" >&2
  exit 1
fi
echo "verify-rust ($ws): todo pasó"
