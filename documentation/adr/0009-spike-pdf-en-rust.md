# ADR-0009: Spike S5 — maquetador PDF en Rust: `krilla` como proceso hijo `--render-pdf`

**Estado**: Aceptado para Linux x64 (Gerardo, 2026-12-29). Medido el 2026-12-13. **Pendiente de persona**: repetir la medición en Windows (mismo código) y mirar el PDF en un visor. · **Feature**: 012, tarea S5 (NC-012.3, FR-015, NC-011.6) · **Evidencia**: `spikes/012-shell/results/s5-bench.txt`, `s5-isolation.txt`, `s5-validation.txt`.

## Contexto
NC-012.3: el PDF se genera en Rust, dentro del binario del shell, como proceso hijo (`--render-pdf`) con tiempo y memoria limitados (FR-015). Había que elegir la crate y comprobar A4, paginación, tablas largas, tipografías incrustadas y texto en español (tildes, ñ, «», ¿¡).

## Candidatas y fundamento
| Crate | Versión (fecha) | Licencia | Mantenimiento | Qué es |
|---|---|---|---|---|
| **`krilla`** | 0.8.2 (2026-06) | MIT OR Apache-2.0 | Activo; es el motor de PDF de Typst (`typst-pdf` 0.15, 2026-07) | Escritor de alto nivel: fuentes con *shaping* y **subconjunto de glifos**, PDF/A, PDF etiquetado (accesibilidad) |
| `printpdf` | 0.13.1 (2026-12) | MIT AND BSD-3-Clause (con la feature `html`, más dependencias) | Activo | Operaciones de bajo nivel; trae un maquetador HTML «aún en evolución» según su README |
| `genpdf` | 0.2.0 (2021-06) | MIT/Apache-2.0 | **Abandonado** (sin versiones desde 2021) | Maquetador con tablas y paginación; sobre `printpdf` 0.3 |
| `pdf-writer` | 0.15.0 | MIT/Apache-2.0 | Activo (Typst) | Demasiado bajo nivel (sin fuentes ni texto) |
| `typst` como biblioteca | — | Apache-2.0 | Activo | Pesado: trae todo un compilador de documentos; descartado por tamaño y superficie |

Todas se probaron con **el mismo reporte**: 5 000 y 20 000 filas × 6 columnas (tabla «Hallazgos» con textos en español, algunos largos que se parten en 2–3 líneas), tipografía DejaVu Sans normal y negrita. `krilla` y `printpdf` usan la **misma maquetación propia** (`pdf-spike/src/layout.rs`: anchos por peso, corte de líneas con las métricas reales de la fuente, encabezado repetido en cada página, filas con cebra, «Página i de n») y solo cambia el backend de dibujo; `genpdf` usa su propia maquetación.

## Resultados medidos (Linux x64, 4 núcleos, rustc 1.97.0; cada maquetación en un proceso hijo con `RLIMIT_AS` de 2 GiB)
| Crate | Filas | Páginas | Tiempo (pared) | CPU usuario | Memoria pico del hijo | PDF |
|---|---|---|---|---|---|---|
| krilla | 5 000 | 212 | 753 ms | 0,71 s | **17,8 MiB** | 0,70 MiB |
| printpdf | 5 000 | 212 | 335 ms | 0,31 s | 70,7 MiB | 1,26 MiB |
| genpdf | 5 000 | 179 | 792 ms | 0,65 s | 353,7 MiB | **13,4 MiB** |
| krilla | 20 000 | 848 | 2 918 ms | 2,85 s | **44,3 MiB** | 2,66 MiB |
| printpdf | 20 000 | 848 | 1 152 ms | 1,04 s | 237,9 MiB | 2,93 MiB |
| genpdf | 20 000 | — | 2 737 ms | 2,24 s | 1 341 MiB | 43,2 MiB |
| krilla | 100 000 | 4 243 | 14 555 ms | 14,3 s | **186 MiB** | 13,3 MiB |
| genpdf | 50 000 | — | 2 459 ms hasta morir | — | 2 023 MiB (llegó al límite: el hijo abortó con «memory allocation failed»; el padre siguió y reportó) | — |

Validación con `pdfinfo`/`pdffonts`/`pdftotext` (`results/s5-validation.txt`): las tres dan **A4** (595,28 × 841,89 pt); el texto con tildes, ñ y «» se extrae intacto (658 apariciones de «Diferencia de conversión» en las tres; 213 encabezados «Informe de migración» en `krilla` y `printpdf` y 180 en `genpdf`, uno por página más el título); `krilla` incrusta **subconjuntos** de las fuentes (`emb yes, sub yes`), `printpdf` y `genpdf` incrustan las fuentes **completas** (de ahí los 13–43 MiB de `genpdf`, que además las incrusta cuatro veces). `genpdf` escribe mal el título con tildes en los metadatos (`migraciÃ³n`).

## Hallazgos
1. **`krilla`** gana donde importa: memoria baja (crece de forma lineal con las filas porque guarda las páginas, pero con pendiente chica: ~0,002 MiB por fila, 186 MiB con 100 000 filas), PDF chico por el subconjunto de fuentes, licencia limpia, mantenimiento activo y PDF/A + etiquetado como camino hacia accesibilidad. Es más lenta que `printpdf` (2,5×), pero 20 000 filas en 3 s es aceptable para un informe.
2. **`printpdf`** es más rápida pero no recorta fuentes y usa 5× más memoria; su valor (HTML) no se necesita.
3. **`genpdf` se descarta**: sin mantenimiento desde 2021, memoria que crece sin cota (1,3 GiB con 20 000 filas) y archivos enormes.
4. **El aislamiento de FR-015 funciona**: el padre lanza `--render-pdf` con `RLIMIT_AS`, tiempo máximo y lectura de `wait4` (memoria pico real del hijo). Con `genpdf` y 50 000 filas el hijo murió por falta de memoria y el padre siguió vivo. En Windows el equivalente es un *job object* con `JOB_OBJECT_LIMIT_PROCESS_MEMORY` (no probado).
5. La maquetación (cortes, paginación, alineación, pie) es código propio de ~200 líneas **independiente de la crate**: la crate solo dibuja texto y rectángulos. Cambiar de crate cuesta un backend de ~50 líneas.
6. Las tipografías hay que **incrustar en el binario** (`include_bytes!`) de la aplicación real: el spike las lee de `/usr/share/fonts/...` (DejaVu, licencia libre) para no meter binarios en el repositorio. Propuesta: Noto Sans (OFL) o DejaVu, normal y negrita, ~1 MB; cubre español. Un tipo de letra sin los glifos de un texto del usuario (nombres de tablas en otros alfabetos) dibuja `.notdef`: hay que decidir en la Etapa 1 si se agrega una fuente de respaldo (krilla no hace *fallback* automático con `draw_text`).
7. Limitaciones del spike: el corte de líneas no usa *kerning* ni separa por sílabas; las celdas con una sola «palabra» larga (`NVARCHAR(MAX)`) se parten por carácter; no se probó RTL, imágenes ni gráficos; la comparación HTML-PDF (tests *golden*) es de la Etapa 1.

## Decisión propuesta
Adoptar **`krilla` 0.8** para el maquetador (`--render-pdf` en el mismo binario del shell), con maquetación propia sobre un modelo JSON versionado (`schema_version`), tipografías embebidas, `RLIMIT_AS`/*job object* y tiempo máximo. Fijar la versión exacta en `Cargo.lock` y pasar `cargo deny` (licencias MIT/Apache). Crear `src/backend/shell/CLAUDE.md` (hecho en este spike: `spikes/012-shell/src-tauri/CLAUDE.md`, se mueve a `src-tauri/CLAUDE.md` en la Etapa 1).

## Pendiente de persona
- **Windows x64/ARM64**: compilar `spikes/012-shell/pdf-spike` (`cargo build --release`; `bench.rs` usa `wait4`/`RLIMIT_AS` solo de Unix, hay que portarlo a *job object* en la Etapa 1) y verificar que el PDF generado abre y se ve bien en Windows. Comando para generar un PDF a mano: `dbm-pdf-spike gen-report 5000 r.json` y `dbm-pdf-spike --render-pdf --engine krilla --font-dir <dir con DejaVuSans.ttf y DejaVuSans-Bold.ttf> --out r.pdf < r.json`.
- Una persona debe mirar el PDF (apariencia de tablas, cebra, pie) abriéndolo en un visor.
