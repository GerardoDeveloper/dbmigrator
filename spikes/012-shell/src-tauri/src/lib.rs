//! Shell Tauri 2 mínimo del spike 012: ventana, relay del sidecar y controles de seguridad (S1/S2/S4).
//!
//! Sin lógica de negocio. Los controles que se prueban: capacidades mínimas, navegación y ventanas
//! nuevas bloqueadas, instancia única y comandos no registrados rechazados.

mod commands;
mod hub;
mod report;
mod sidecar;
mod window;

use std::sync::{Arc, Mutex};
use tauri::Manager;

/// Hijo del sidecar guardado en el estado de la aplicación para que viva mientras viva el shell.
struct SidecarHandle(#[allow(dead_code)] Mutex<Option<std::process::Child>>);

/// Arranca la aplicación.
///
/// # Efectos
/// Abre la ventana, lanza el sidecar y no retorna hasta que se cierra la aplicación.
///
/// # Pánicos
/// Si Tauri no puede iniciar el bucle de eventos (por ejemplo, sin pantalla), termina con un mensaje.
pub fn run() {
    report::record("main_start", serde_json::Value::Null);
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(on_second_instance))
        .manage(Arc::new(hub::Hub::default()))
        .invoke_handler(tauri::generate_handler![
            commands::ping,
            commands::subscribe_heartbeat,
            commands::report_ready,
            commands::inspector_enabled
        ])
        .setup(|app| {
            window::create_main(app.handle())?;
            start_sidecar(app)?;
            report::record("setup_done", serde_json::Value::Null);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al ejecutar la aplicación Tauri");
}

/// Atiende el intento de abrir una segunda instancia: registra el hito y enfoca la ventana.
///
/// # Parámetros
/// - `app`: aplicación de la primera instancia.
/// - `args`: argumentos de la segunda instancia (no se usan para nada sensible).
/// - `_cwd`: directorio de la segunda instancia.
fn on_second_instance(app: &tauri::AppHandle, args: Vec<String>, _cwd: String) {
    report::record(
        "second_instance_blocked",
        serde_json::json!({ "argc": args.len() }),
    );
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.set_focus();
    }
}

/// Lanza el sidecar con los recursos empaquetados y guarda su `Child` en el estado.
///
/// # Errores
/// Si no se resuelve el directorio de recursos o no se puede lanzar Node.
fn start_sidecar(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let core_js = match std::env::var("DBM_CORE_JS") {
        Ok(custom) => std::path::PathBuf::from(custom),
        Err(_) => app.path().resource_dir()?.join("sidecar").join("core.js"),
    };
    let hub = app.state::<Arc<hub::Hub>>().inner().clone();
    let child = sidecar::spawn(&core_js, hub)?;
    app.manage(SidecarHandle(Mutex::new(Some(child))));
    Ok(())
}
