//! Spike S5 (feature 012): maquetador PDF como proceso hijo `--render-pdf` y banco de pruebas de
//! tres crates (krilla, printpdf, genpdf) con un reporte grande.
//!
//! Subcomandos:
//! - `gen-report <filas> <salida.json>`: escribe el reporte de prueba.
//! - `--render-pdf --engine <e> --font-dir <dir> --out <pdf>`: lee el JSON por `stdin` y escribe el PDF
//!   (es el modo que el shell lanzaría como hijo de su propio binario, FR-015).
//! - `bench --engine <e> --rows <n> --font-dir <dir> --out <pdf>`: hace de «shell»: lanza el hijo con
//!   límite de memoria y de tiempo y mide tiempo, CPU y memoria pico (`wait4`).

mod backend_genpdf;
mod backend_krilla;
mod backend_printpdf;
mod bench;
mod layout;
mod model;

use std::io::Read;
use std::time::Instant;

/// Bytes de las tipografías incrustadas.
pub struct Fonts {
    pub regular: Vec<u8>,
    pub bold: Vec<u8>,
}

/// Lee `DejaVuSans.ttf` y `DejaVuSans-Bold.ttf` de un directorio.
///
/// # Errores
/// Cadena con la ruta que falló.
fn load_fonts(dir: &str) -> Result<Fonts, String> {
    let read = |name: &str| std::fs::read(format!("{dir}/{name}")).map_err(|e| format!("{dir}/{name}: {e}"));
    Ok(Fonts { regular: read("DejaVuSans.ttf")?, bold: read("DejaVuSans-Bold.ttf")? })
}

/// Valor de una opción `--nombre valor`.
pub fn opt(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned()
}

/// Modo hijo: JSON por `stdin` → PDF en `--out`; imprime una línea JSON con tiempos por `stderr`.
///
/// # Errores
/// Cadena con el motivo (JSON inválido, versión de esquema distinta, fuente o crate fallan).
fn render_pdf(args: &[String]) -> Result<(), String> {
    let t0 = Instant::now();
    let mut input = String::new();
    std::io::stdin().read_to_string(&mut input).map_err(|e| e.to_string())?;
    let report: model::Report = serde_json::from_str(&input).map_err(|e| format!("JSON inválido: {e}"))?;
    if report.schema_version != model::SCHEMA_VERSION {
        return Err(format!("schema_version {} no soportado", report.schema_version));
    }
    let fonts = load_fonts(&opt(args, "--font-dir").ok_or("falta --font-dir")?)?;
    let t_parse = t0.elapsed();
    let engine = opt(args, "--engine").unwrap_or_else(|| "krilla".into());
    let (bytes, pages, t_layout) = match engine.as_str() {
        "genpdf" => (backend_genpdf::render(&report, &fonts)?, 0, t_parse),
        other => {
            let mut metrics = layout::Metrics::new(&fonts.regular)?;
            let pages = layout::layout(&report, &mut metrics);
            let t_layout = t0.elapsed();
            let bytes = if other == "printpdf" {
                backend_printpdf::render(&pages, &fonts, &report.title)?
            } else {
                backend_krilla::render(&pages, &fonts, &report.title)?
            };
            (bytes, pages.len(), t_layout)
        }
    };
    std::fs::write(opt(args, "--out").ok_or("falta --out")?, &bytes).map_err(|e| e.to_string())?;
    eprintln!("{}", serde_json::json!({ "engine": engine, "pdf_bytes": bytes.len(), "pages_layout": pages,
        "parse_ms": t_parse.as_millis(), "layout_ms": (t_layout - t_parse).as_millis(), "total_ms": t0.elapsed().as_millis() }));
    Ok(())
}

/// Punto de entrada: despacha el subcomando; los errores salen por `stderr` con código 1.
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let result = match args.first().map(String::as_str) {
        Some("--render-pdf") => render_pdf(&args),
        Some("gen-report") => bench::gen_report(&args),
        Some("bench") => bench::run(&args),
        _ => Err("uso: gen-report | --render-pdf | bench".to_string()),
    };
    if let Err(message) = result {
        eprintln!("error: {message}");
        std::process::exit(1);
    }
}
