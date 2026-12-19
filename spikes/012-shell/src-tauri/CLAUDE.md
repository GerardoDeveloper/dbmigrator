# CLAUDE.md — shell Rust (`src-tauri/`)

Guía para agentes que tocan el shell de Tauri 2. Nace en el spike S5 de la feature 012 (`spikes/012-shell/src-tauri/CLAUDE.md`) y en la Etapa 1 se mueve a `src-tauri/CLAUDE.md` (NC-011.6). Complementa al `CLAUDE.md` de la raíz: si algo choca, manda el de la raíz.

## Qué es y qué NO es el shell
El shell es un **relay y supervisor**: ventana + WebView, relay IPC hacia `core`, supervisión de procesos hijos, custodia de la clave del vault (FR-007), lanzamiento del maquetador PDF (FR-015) y aplicación de actualizaciones (FR-016).

**Prohibido en `src-tauri/` (FR-002, NC-011.6)**:
- Lógica de negocio: reglas de migración, comparación de datos, mapeo de tipos, decisiones de un Run. La **única** excepción es la maquetación del PDF, que recibe el modelo del reporte ya armado y redactado (no consulta datos ni reglas).
- Conexiones a bases de datos, lectura de credenciales de conexión, escritura en `trace.db`.
- Ver credenciales en claro. Solo la clave del vault pasa por Rust (con `zeroize`), una vez por sesión, por la tubería shell⇄core; nunca por el WebView, `argv`, entorno, archivos ni logs.
- **Claves de firma y del updater**: no se generan, no se leen, no se escriben en ningún archivo del repositorio ni de la CI que un agente pueda tocar, y no se pegan en logs. La clave privada del updater es de **una persona** (012 T015); un agente solo trabaja con la clave pública y con claves de prueba efímeras que se descartan al terminar. Tampoco aprueba releases.
- Comandos genéricos (`invoke(nombre, args)`, `shell`, `fs`, `http`, `eval`). Un comando Tauri tipado por canal (NC-012.5), generado desde `src/shared/contracts/ipc.ts`.
- Plugins de sistema de archivos, shell o HTTP habilitados para el WebView, y la feature `devtools` de Tauri en *release*.
- Abrir sockets de red locales para hablar con los sidecars: solo tuberías estándar con tramas (FR-005).

## Diseño que ya está decidido (no lo reinventes)
- **Hijos y huérfanos (FR-008)**: todo hijo termina cuando se cierra su `stdin` (≤ 2 s). En Linux, `core` se lanza con `PR_SET_PDEATHSIG(SIGKILL)` desde un `pre_exec` y desde el **hilo principal** (la señal se dispara con la muerte del hilo que hizo el `fork`); en Windows, *job object* con `KILL_ON_JOB_CLOSE`. Ver `Documentacion/adr/0008-spike-procesos-huerfanos.md`. Cualquier hijo nuevo hereda esta regla.
- **Entorno de los hijos (FR-006)**: `env_clear()` y una lista blanca explícita (en Windows suele hacer falta `SystemRoot`). Nunca heredar el entorno del shell.
- **PDF (FR-015, NC-012.3)**: el maquetador es un proceso hijo del mismo binario (`--render-pdf`), con límite de memoria (`RLIMIT_AS`/*job object*) y de tiempo; entrada: JSON versionado (`schema_version`) por `stdin`; salida: archivo. Un fallo del maquetador nunca tumba al shell. Crate elegida y cómo se usa: `Documentacion/adr/0009-spike-pdf-en-rust.md`.
- **Almacén de claves (FR-007)**: `keyring` con el almacén del SO; si no está disponible, **contraseña maestra** (Argon2id + XChaCha20-Poly1305). Ver `Documentacion/adr/0010-spike-almacen-claves-y-updater.md`.
- **Updater (FR-016, FR-017)**: descarga en cualquier momento, instalación solo con **ningún Run activo** y tras confirmación; shell y sidecars se reemplazan juntos; FR-014 detecta un sidecar viejo.

## Convenciones
- Rust del toolchain fijado en `rust-toolchain.toml` (no cambiarlo sin ADR). Edición 2021 o la que fije el toolchain.
- **Toda función con nombre, también las privadas**, lleva doc `///` con: resumen, `# Parámetros`, `# Retorno`, `# Errores`, `# Pánicos` (si puede), `# Efectos` y el porqué. Sin doc no pasa `check:docs`.
- Funciones ≤ 40 líneas y ≤ 3 parámetros (agrupá en un `struct`), archivos ≤ 300 líneas, sin números mágicos (constantes con nombre y unidad).
- Sin `unwrap()`/`expect()` fuera de `main`/arranque documentado; errores con `Result` y tipo propio. Sin `unsafe` salvo FFI con el SO (`prctl`, `setrlimit`, Win32): cada bloque lleva un comentario `SAFETY:` que explica la invariante.
- Código en inglés; comentarios, README y mensajes para la persona en español de Argentina con voseo.
- Un módulo por responsabilidad (`sidecar`, `vault_key`, `pdf`, `updater`, `commands`); `lib.rs` solo arma el `Builder`.

## Comandos (siempre dentro de Docker, nunca en el host)
```sh
make verify                       # paraguas: incluye Rust
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo deny check                  # licencias, avisos de seguridad, duplicados
cargo audit
cargo test
```
`cargo check --target x86_64-pc-windows-msvc` y `aarch64-pc-windows-msvc` desde Linux solo comprueban que compila; el comportamiento de Windows se prueba en un equipo Windows (scripts `.ps1` de `scripts/windows/`).

## Gates obligatorios para fusionar (NC-011.6)
`clippy -D warnings`, `cargo deny`, `cargo audit`, `check:docs`, test de que **no sobra ni falta** ningún comando respecto de `ipc.ts` (T004), test de huérfanos (SC-002) y vectores dorados del PDF (HTML y PDF con las mismas secciones y cifras).

## Antes de tocar nada
1. Leé `Documentacion/specs/012-shell-tauri-y-sidecar-node/{spec,plan,tasks}.md` y los ADR 0005 a 0010.
2. Si el cambio agrega un permiso, un comando o una dependencia: va con su test y con una línea en el ADR que corresponda.
3. Ante la duda entre «hacerlo en el shell» o en `core`: **en `core`**.
