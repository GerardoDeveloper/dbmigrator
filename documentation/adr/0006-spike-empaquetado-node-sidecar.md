# ADR-0006: Spike S2 — Node 24.21.0 oficial + `better-sqlite3` como `externalBin`

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29). Medido el 2026-12-13. **Pendiente de persona**: Windows x64/ARM64, Linux ARM64 y la reinstalación NSIS, con scripts listos. · **Feature**: 012, tarea S2 · **Evidencia**: `spikes/012-shell/results/s2-*.txt`.

## Contexto
FR-010/FR-011 piden empaquetar el binario oficial de Node 24.21.0 como sidecar (`bundle.externalBin`), con `better-sqlite3` como módulo nativo, en las 4 plataformas, y que una reinstalación reemplace los sidecars (issue de NSIS tauri#15134, R-3).

## Qué se hizo
- Node: tarball oficial `node-v24.21.0-linux-x64.tar.xz` de nodejs.org, **verificado contra `SHASUMS256.txt`** en el `Dockerfile`; se copia sin tocar como `src/backend/shell/binaries/dbm-node-x86_64-unknown-linux-gnu`.
- `better-sqlite3` **13.2.0**: este paquete npm trae adentro los `.node` de las 8 plataformas en `prebuilds/` (`linux-x64/arm64`, `linuxmusl-x64/arm64`, `darwin-x64/arm64`, `win32-x64/arm64`). Se empaqueta solo el de la plataforma (`lib/` + `package.json` + `prebuilds/<plataforma>.node`) como recurso `sidecar/` junto a `core.js`. No compila nada.
- El shell lanza `dbm-node` (junto a su ejecutable) con `sidecar/core.js`, entorno vacío más una lista blanca (FR-006).

## Resultados medidos (Linux x64)
| Medida | Valor |
|---|---|
| Node oficial (`externalBin`) | **126 595 440 B** (120,7 MiB); dependencias dinámicas: solo `libstdc++`, `libm`, `libgcc_s`, `libc` (glibc ≥ 2.28) |
| Node con `strip --strip-all` (solo informativo) | 108 512 048 B; **no se usa**: cambia el hash del binario oficial y rompe FR-010 |
| Shell Rust (release, `lto`, `strip`, sin Node) | 4 808 136 B |
| Recursos del sidecar (`core.js` + `better-sqlite3` + 1 prebuild) | 2 309 153 B (el `.node` de Linux x64 pesa 2 275 768 B) |
| `.deb` | **49 054 956 B** (46,8 MiB; instalado: 130 841 KiB) |
| `.rpm` | **49 059 570 B** (instalado: 133 908 275 B) |
| `AppImage` | **122 759 672 B** (117 MiB; lleva WebKitGTK adentro, ver ADR-0005) |
| `better-sqlite3` con el Node empaquetado, ya instalado el `.deb` | Carga y ejecuta (`sqlite 3.54.1`): `results/s2-installed-check.txt` |
| `win32-arm64.node` presente en el paquete | Sí, `PE32+ executable (DLL) Aarch64`, 1 968 128 B (solo verificado el formato del archivo; **no ejecutado**) |

El Node pesa ~2,6 veces el resto de la app junta: el tamaño del instalador lo domina él. Con los dos procesos Node (`core` y `engine`) usando **un único binario** (plan.md) no se duplica.

## Hallazgos
1. **No llamar `node` al `externalBin`.** El `.deb` instala los `externalBin` en `/usr/bin`; uno llamado `node` pisaría el Node del sistema. Se llama `dbm-node` (queda en `/usr/bin/dbm-node`).
2. **Tauri exige un archivo por *target triple*** (`dbm-node-<triple>[.exe]`): sin él falla `build.rs`, también en `cargo check`.
3. **`better-sqlite3` 13 ya no compila en el `npm install`** (trae los binarios): desaparece la dependencia de `node-gyp`/MSVC para este módulo y la sección «reconstruir con el mismo Node» de `CLAUDE.md` pasa a ser solo para otros nativos. Los `.node` son de Node-API (`node-addon-api`), por lo que no atan a una versión de Node. *Esto último es lo que dice el paquete; no se probó con otra versión de Node.*
4. El `Dockerfile` y `build-sidecar.sh` eligen `arm64` o `x64` con `uname -m`; **no se ejecutaron en ARM64** (no hay hardware).

## Decisión propuesta
Adoptar `externalBin` con `dbm-node` + recursos `sidecar/` y `better-sqlite3` 13.x con su prebuild por plataforma; hash del Node fijado contra `SHASUMS256.txt`; no usar `strip`. Cerrar S2 cuando vuelvan: `better-sqlite3` ejecutándose en Windows ARM64, los instaladores de Windows x64/ARM64, Linux ARM64 y la reinstalación NSIS.

## Pendiente de persona
- **Windows x64 y ARM64**: `scripts/windows/build-windows.ps1` (descarga el Node oficial, verifica el SHA-256, arma el sidecar, **prueba que `better-sqlite3` carga** y genera NSIS y MSI). Devolver tamaños (salen impresos) y la línea `hello`.
- **Reinstalación NSIS** (el caso de tauri#15134): `build-windows.ps1` dos veces (`-Marker B` la segunda) y `s2-nsis-reinstall.ps1 -A … -B …`; PASA si el `dbm-node.exe` instalado es el de B. Si falla, probar el workaround `installerHooks` y registrarlo.
- **Linux ARM64**: mismos comandos del README en un host ARM64 con Docker.
