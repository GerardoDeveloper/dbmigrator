# ADR-0008: Spike S3 — procesos huérfanos: cierre de `stdin` + `PR_SET_PDEATHSIG` (Linux) y *job object* (Windows)

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29). Medido el 2026-12-13 (100 ciclos por variante). **Pendiente de persona**: Windows (x64/ARM64), con código y script listos, y Linux ARM64. · **Feature**: 012, tarea S3 (SC-002, FR-008) · **Evidencia**: `spikes/012-shell/results/s3-orphans-linux.txt` y `results/s3-cycles/*.jsonl` (una línea por ciclo con el conteo de huérfanos).

## Contexto
FR-008 exige que ningún `core`, `engine` ni driver siga vivo ≤ 5 s después de matar el shell. La regla común es «cuando se cierra su `stdin`, el proceso termina»; Linux suma `PR_SET_PDEATHSIG` solo en `core` (Node no puede fijarlo para sus hijos) y Windows un *job object* con `KILL_ON_JOB_CLOSE`. Había que comprobar que alcanza, incluido el **nieto** (driver Go lanzado por `engine`).

## Qué se hizo
- `spikes/012-shell/s3-orphans/`: shell Rust mínimo (`s3-shell`) que lanza `core.js` (Node 24.21.0) con `env_clear()`, `stdin` en tubería y `PR_SET_PDEATHSIG(SIGKILL)` desde un `pre_exec` (con la comprobación de la carrera `getppid()` posterior al `prctl`). `core` lanza `engine.js`; `engine` lanza un driver Go estático mínimo (`s3-driver`, 1,2 MB) que solo lee `stdin` hasta EOF. Árbol: shell → core → engine → driver.
- Arnés `s3-cycles.mjs`: por ciclo arranca el árbol, espera a que existan los tres procesos, espera 1,7 s, mata con SIGKILL, y cuenta por `/proc` los procesos que llevan la marca del ciclo hasta 5 s. Se ejecutó dentro de Docker (Ubuntu 24.04, kernel 6.18, 4 núcleos) con `--init` para que los zombis se recojan.
- Variantes para encontrar los bordes de la regla: `core` o `engine` con el bucle de eventos **congelado** (no leen `stdin`), la ausencia de `PDEATHSIG`, y un *watchdog* en un `worker_thread` de `engine`.
- Windows: `src/guard.rs` (rama `cfg(windows)`: `CreateJobObjectW` + `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` + `AssignProcessToJobObject`) y `scripts/windows/s3-orphans.ps1`. `cargo check` para `x86_64-pc-windows-msvc` y `aarch64-pc-windows-msvc`: compila (`results/s3-windows-check.txt`); **no se ejecutó**.

## Resultados medidos (Linux x64)
| Variante | Qué se mata | Ciclos | Huérfanos (total) | Todo muerto: p50 / p95 / máx |
|---|---|---|---|---|
| base (solo `stdin` + `PDEATHSIG` en `core`) | shell | 100 | **0** | 25 / 26 / 26 ms |
| base | `core` (el shell sigue vivo) | 100 | **0** | 25 / 26 / 27 ms |
| `core` congelado, con `PDEATHSIG` | shell | 100 | **0** | 25 / 26 / 26 ms |
| `core` congelado, **sin** `PDEATHSIG` | shell | 20 | **60** (core + engine + driver en cada ciclo) | — |
| `engine` congelado, solo regla de `stdin` | shell | 20 | **40** (engine + driver en cada ciclo) | — |
| `engine` congelado + *watchdog* de PID del padre en un `worker_thread` | shell | 100 | **0** | 76 / 101 / 126 ms |

## Hallazgos
1. **La regla de `stdin` sola cubre el caso sano** y es muy rápida (~25 ms, el cierre se propaga por la cadena de tuberías: shell → `core` → `engine` → driver). Cumple de sobra el «≤ 2 s» de FR-008.
2. **No alcanza si el proceso Node está bloqueado**: un bucle de eventos congelado nunca lee el EOF. Con `core` congelado hace falta `PR_SET_PDEATHSIG` (sin él: 3 huérfanos por ciclo, el árbol entero). Eso confirma que FR-008 acierta al ponerlo en `core`.
3. **Hueco no previsto en FR-008: `engine` congelado.** `PDEATHSIG` solo se pone en `core`; si `core` muere (muerte del shell) y `engine` está congelado, `engine` y su driver quedan vivos (2 huérfanos por ciclo). `engine` es justamente el proceso con `worker_threads` y trabajo pesado, así que es un caso real. **Mitigación probada**: un `worker_thread` en `engine` que compara `process.ppid` con el original cada 250 ms y se mata con SIGKILL si cambió (0 huérfanos en 100 ciclos; tarda p95 101 ms). Un hilo aparte sigue corriendo aunque el principal esté bloqueado.
4. `PR_SET_PDEATHSIG` se dispara con la muerte del **hilo** que hizo el `fork`, no del proceso: el shell debe lanzar a `core` desde su hilo principal (que vive hasta el final) y no desde un hilo de un *pool*. Queda como regla en `src/backend/shell/CLAUDE.md`.
5. Hay una carrera conocida entre el `fork` y el `prctl`: se cierra comprobando `getppid()` después del `prctl` (está en el código).
6. En un contenedor sin `init` los procesos huérfanos muertos quedan como zombis (el PID 1 no los recoge); no son procesos vivos, pero un arnés de CI tiene que usar `--init` o contar el estado `Z` aparte. El arnés separa los zombis.

## Decisión propuesta
Mantener FR-008 como está **y agregarle**: (a) `engine` incorpora el *watchdog* de PID del padre en un `worker_thread` (Linux y macOS; en Windows lo cubre el *job object*); (b) el shell lanza a `core` desde el hilo principal; (c) SC-002 se verifica con este arnés adaptado en CI (Linux) y con el `.ps1` (Windows). La misma prueba se repite con el sidecar Java en la Etapa 8 (014 T016) y con `dbm-driver-go` real. Un driver Go podría además fijarse `PDEATHSIG` a sí mismo (no se probó: ya muere por `stdin` y por el *watchdog* de `engine`).

## Limitaciones
No se probó: Windows (ejecución), macOS, Linux ARM64, SIGKILL del shell durante una escritura enorme en la tubería, el driver Java, ni un `engine` real con `worker_threads` ocupados (solo bucle principal bloqueado). El *job object* depende de que el hijo no pida *breakaway*; hay una ventana mínima entre `CreateProcess` y la asignación al job (`core` no lanza nada antes de esperar su `stdin`).

## Pendiente de persona
- **Windows x64 y ARM64** (Windows 10 22H2, 11, Server 2019): `spikes\012-shell\scripts\windows\s3-orphans.ps1` con Rust, Go 1.24 y Node 24 instalados; correr también `-Variant core-hung`. Devolver `results\s3-windows-<equipo>.txt` (la última línea `RESUMEN` y cualquier `huérfanos>0`). Anotar si el antivirus interfirió.
- Probar a mano en Windows: `engine` congelado (el *job object* debería matarlo; es la hipótesis, no está medida).
