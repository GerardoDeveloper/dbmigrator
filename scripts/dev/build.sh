#!/usr/bin/env bash
# `npm run build` (012 T001, 001 T021): compila la UI de Angular (dist/frontend/browser, el frontendDist de
# tauri.conf.json), empaqueta los sidecars core y engine con sus hilos (dist/backend, scripts/build-sidecars.ts) y compila
# el shell Tauri en release con el protocolo propio de Tauri. Corre en la raíz del repo (npm la fija), dentro del
# contenedor dev.
# Sin src/backend/shell/Cargo.toml todavía no hay shell: falla con el mensaje de tarea pendiente (pending.sh), sin simular éxito.
# Salida: la de ng build, build-sidecars o cargo build; 1 si falta el shell.
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
manifest=src/backend/shell/Cargo.toml

if [ ! -f "$manifest" ]; then
  exec bash "$here/pending.sh" build "012 T001 (shell Tauri en src/backend/shell/)"
fi
ng build
node scripts/build-sidecars.ts
cargo build --release --locked --manifest-path "$manifest" --features tauri/custom-protocol
