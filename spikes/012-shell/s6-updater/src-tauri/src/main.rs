//! Spike S6 (feature 012): shell mínimo con el updater de Tauri 2.
//!
//! Modos (variable `DBM_S6_MODE`): `update` (busca, descarga, espera a que no haya Run activo e
//! instala) y `report` (informa qué ejecutable, sidecar y marca de versión hay). Sin ventanas.

mod flow;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            flow::start(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error al ejecutar la aplicación Tauri");
}
