//! Flujo de actualización del spike S6, con el bloqueo por Run activo.
//!
//! En la aplicación real «Run activo» lo informa `core` por la tubería shell⇄core; acá se simula con
//! la existencia del archivo `DBM_S6_RUN_FLAG`. Regla de FR-016: se puede descargar en cualquier
//! momento, pero **instalar** solo con todo detenido.

use std::io::Write;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;

const POLL: Duration = Duration::from_millis(200);
const DEFAULT_MAX_WAIT_S: u64 = 60;
const EXIT_UPDATE_ERROR: i32 = 2;

/// Anota una línea JSON en `DBM_S6_REPORT` (o en `stderr` si no está definida).
///
/// # Parámetros
/// - `event`: nombre del hito.
/// - `detail`: datos del hito.
fn record(event: &str, detail: serde_json::Value) {
    let line = serde_json::json!({ "t_ms": epoch_ms(), "event": event, "detail": detail }).to_string();
    match std::env::var("DBM_S6_REPORT") {
        Ok(path) => {
            if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
                let _ = writeln!(file, "{line}");
            }
        }
        Err(_) => eprintln!("{line}"),
    }
}

/// Milisegundos desde la época Unix.
fn epoch_ms() -> u128 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_millis())
}

/// `true` mientras exista el archivo que simula un Run activo.
fn run_active() -> bool {
    std::env::var("DBM_S6_RUN_FLAG").map(|p| std::path::Path::new(&p).exists()).unwrap_or(false)
}

/// Arranca el modo pedido por `DBM_S6_MODE` en un hilo aparte.
///
/// # Efectos
/// Termina el proceso con `std::process::exit` al finalizar el flujo.
pub fn start(app: AppHandle) {
    let mode = std::env::var("DBM_S6_MODE").unwrap_or_default();
    std::thread::spawn(move || {
        let code = match mode.as_str() {
            "update" => tauri::async_runtime::block_on(update(app)),
            "report" => report(&app),
            _ => 0,
        };
        std::process::exit(code);
    });
}

/// Busca, descarga, espera a que no haya Run activo e instala.
///
/// # Retorno
/// Código de salida: 0 si no hay actualización, solo se descargó o se instaló; 2 ante un error.
async fn update(app: AppHandle) -> i32 {
    record("start", serde_json::json!({ "version": app.package_info().version.to_string(), "exe": std::env::current_exe().ok(),
        "appimage": std::env::var("APPIMAGE").ok(), "target": tauri_plugin_updater::target() }));
    let updater = match app.updater() {
        Ok(updater) => updater,
        Err(e) => return fail("updater_build", &e),
    };
    let found = match updater.check().await {
        Ok(found) => found,
        Err(e) => return fail("check", &e),
    };
    let Some(update) = found else {
        record("no_update", serde_json::Value::Null);
        return 0;
    };
    record("update_found", serde_json::json!({ "version": update.version, "download_url": update.download_url.as_str() }));
    let started = Instant::now();
    let bytes = match update.download(|_, _| {}, || {}).await {
        Ok(bytes) => bytes,
        Err(e) => return fail("download", &e),
    };
    record("downloaded_and_signature_verified", serde_json::json!({ "bytes": bytes.len(), "ms": started.elapsed().as_millis() }));
    if std::env::var("DBM_S6_NO_INSTALL").is_ok() {
        return 0;
    }
    wait_for_idle();
    match update.install(bytes) {
        Ok(()) => {
            record("installed", serde_json::Value::Null);
            0
        }
        Err(e) => fail("install", &e),
    }
}

/// Bloquea hasta que no haya Run activo (o hasta `DBM_S6_MAX_WAIT_S`); registra el bloqueo.
fn wait_for_idle() {
    let max = std::env::var("DBM_S6_MAX_WAIT_S").ok().and_then(|s| s.parse().ok()).unwrap_or(DEFAULT_MAX_WAIT_S);
    let started = Instant::now();
    let mut announced = false;
    while run_active() && started.elapsed().as_secs() < max {
        if !announced {
            record("install_blocked_run_active", serde_json::Value::Null);
            announced = true;
        }
        std::thread::sleep(POLL);
    }
    record("install_allowed", serde_json::json!({ "waited_ms": started.elapsed().as_millis() }));
}

/// Registra un error y devuelve el código de salida de fallo.
fn fail(stage: &str, error: &dyn std::error::Error) -> i32 {
    record("error", serde_json::json!({ "stage": stage, "error": error.to_string(), "debug": format!("{error:?}") }));
    EXIT_UPDATE_ERROR
}

/// Informa el ejecutable, la AppImage, el sidecar (junto al ejecutable) y la marca de versión.
fn report(app: &AppHandle) -> i32 {
    let exe = std::env::current_exe().unwrap_or_default();
    let dir = exe.parent().map(std::path::Path::to_path_buf).unwrap_or_default();
    let sidecar = std::process::Command::new(dir.join("dbm-fake-node")).output().map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    let marker = app.path().resource_dir().ok().and_then(|d| std::fs::read_to_string(d.join("marker.txt")).ok());
    println!("{}", serde_json::json!({ "exe": exe, "appimage": std::env::var("APPIMAGE").ok(), "sidecar_says": sidecar.ok(), "marker": marker.map(|m| m.trim().to_string()) }));
    0
}
