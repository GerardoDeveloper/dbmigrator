//! Genera el manifiesto de permisos de los comandos propios (`allow-<comando>`).
//! Según la documentación de Tauri 2, sin esta lista los comandos de la app quedan invocables desde cualquier
//! ventana (no se midió esa variante en el spike: siempre se compiló con la lista).

/// Comandos del shell expuestos al WebView; todo lo que no esté acá no tiene permiso.
const APP_COMMANDS: &[&str] = &[
    "ping",
    "subscribe_heartbeat",
    "report_ready",
    "inspector_enabled",
];

fn main() {
    let manifest = tauri_build::AppManifest::new().commands(APP_COMMANDS);
    let attributes = tauri_build::Attributes::new().app_manifest(manifest);
    tauri_build::try_build(attributes).expect("falló la generación del manifiesto de Tauri");
}
