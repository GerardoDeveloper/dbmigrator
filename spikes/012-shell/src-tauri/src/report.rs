//! Registro de hitos del spike en un archivo JSON-lines (solo si `DBM_SPIKE_REPORT` está definida).
//!
//! Es instrumentación del spike: mide el arranque en frío y deja evidencia de los controles
//! de seguridad. No existe en el producto real.

use std::io::Write;
use std::sync::OnceLock;
use std::time::{SystemTime, UNIX_EPOCH};

/// Variable de entorno con la ruta del archivo de hitos.
const REPORT_ENV: &str = "DBM_SPIKE_REPORT";

static REPORT_PATH: OnceLock<Option<String>> = OnceLock::new();

/// Milisegundos desde la época Unix, con fracción, para comparar con el reloj del arnés.
///
/// Retorna 0.0 si el reloj del sistema está antes de 1970 (no debería pasar).
pub fn epoch_ms() -> f64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs_f64() * 1000.0)
        .unwrap_or(0.0)
}

/// Agrega una línea `{"event":..., "epoch_ms":..., ...extra}` al archivo de hitos.
///
/// # Parámetros
/// - `event`: nombre del hito (por ejemplo `main_start`).
/// - `extra`: objeto JSON con datos adicionales; si no es un objeto se guarda en `data`.
///
/// # Efectos
/// Escribe en disco. Si no hay archivo configurado o falla la escritura, no hace nada: un
/// fallo de instrumentación nunca debe afectar a la aplicación.
pub fn record(event: &str, extra: serde_json::Value) {
    let Some(path) = REPORT_PATH
        .get_or_init(|| std::env::var(REPORT_ENV).ok())
        .as_ref()
    else {
        return;
    };
    let mut line = serde_json::json!({ "event": event, "epoch_ms": epoch_ms() });
    match extra {
        serde_json::Value::Object(map) => {
            for (key, value) in map {
                line[key] = value;
            }
        }
        serde_json::Value::Null => {}
        other => line["data"] = other,
    }
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        let _ = writeln!(file, "{line}");
    }
}
