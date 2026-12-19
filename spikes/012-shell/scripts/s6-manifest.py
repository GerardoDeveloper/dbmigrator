#!/usr/bin/env python3
"""Genera latest.json (formato estático del updater de Tauri 2) y deja los archivos en files/.

Uso: s6-manifest.py <dir-con-artefactos-v2> <dir-de-salida> <version>
Toma cada `*.AppImage`, `*.deb`, `*.rpm` con su `.sig` y arma una entrada por formato; la entrada
`linux-x86_64` (binario suelto, sin instalador) apunta al `.deb`, el archivo más chico.
"""
import json
import os
import shutil
import sys

BASE_URL = "https://updates.dbm.test:8443/files/"
KINDS = {".AppImage": "appimage", ".deb": "deb", ".rpm": "rpm"}


def main():
    """Copia los artefactos y escribe el manifiesto."""
    source, out, version = sys.argv[1:4]
    files = os.path.join(out, "files")
    os.makedirs(files, exist_ok=True)
    platforms = {}
    for name in sorted(os.listdir(source)):
        ext = next((e for e in KINDS if name.endswith(e)), None)
        if ext is None or not os.path.exists(os.path.join(source, name + ".sig")):
            continue
        shutil.copy(os.path.join(source, name), files)
        entry = {"url": BASE_URL + name, "signature": open(os.path.join(source, name + ".sig")).read().strip()}
        platforms["linux-x86_64-" + KINDS[ext]] = entry
        if ext == ".deb":
            platforms["linux-x86_64"] = entry
    manifest = {"version": version, "notes": "spike S6", "pub_date": "2026-12-13T00:00:00Z", "platforms": platforms}
    json.dump(manifest, open(os.path.join(out, "latest.json"), "w"), indent=2)
    print("manifiesto:", sorted(platforms))


if __name__ == "__main__":
    main()
