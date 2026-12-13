#!/bin/sh
# Compila Angular y el shell Tauri en release y genera los bundles (deb, rpm, AppImage).
# Corre dentro de la imagen: scripts/dr.sh scripts/build-app.sh [bundles]   (por defecto: deb,rpm,appimage)
set -eu
BUNDLES="${1:-deb,rpm,appimage}"
cd /work/app && npx ng build
cd /work/src-tauri && /work/app/node_modules/.bin/tauri build --bundles "$BUNDLES"
