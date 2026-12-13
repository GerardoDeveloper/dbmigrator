//! Comandos Tauri expuestos al WebView. Cada uno necesita su permiso `allow-<nombre>`.

use crate::hub::Hub;
use crate::report;
use std::sync::Arc;
use tauri::ipc::Channel;
use tauri::State;

/// Comando de humo: confirma que el canal IPC y su permiso funcionan.
///
/// # Retorno
/// Siempre `"pong"`.
#[tauri::command]
pub fn ping() -> &'static str {
    "pong"
}

/// Suscribe al WebView a los mensajes del sidecar (latidos incluidos).
///
/// # Parámetros
/// - `channel`: canal creado por el WebView.
/// - `hub`: concentrador compartido.
#[tauri::command]
pub fn subscribe_heartbeat(channel: Channel<serde_json::Value>, hub: State<'_, Arc<Hub>>) {
    hub.subscribe(channel);
}

/// El WebView avisa que ya mostró el primer latido (fin de la medición de arranque).
///
/// # Parámetros
/// - `seq`: número del latido mostrado.
/// - `ui_ms`: `performance.now()` del WebView en ese instante.
///
/// # Efectos
/// Registra el hito y, si `DBM_SPIKE_EXIT_ON_READY=1`, cierra la aplicación (para repetir corridas).
#[tauri::command]
pub fn report_ready(seq: u64, ui_ms: f64, app: tauri::AppHandle) {
    report::record(
        "ui_first_heartbeat",
        serde_json::json!({ "seq": seq, "ui_ms": ui_ms }),
    );
    if std::env::var("DBM_SPIKE_EXIT_ON_READY").is_ok_and(|v| v == "1") {
        app.exit(0);
    }
}

/// Informa si el inspector del WebView (DevTools) está habilitado en esta compilación.
///
/// # Retorno
/// `true` si el ajuste `enable-developer-extras` de WebKitGTK está activo.
///
/// # Errores
/// Texto de error si no se pudo consultar el WebView (o la plataforma no está soportada acá).
#[tauri::command]
pub fn inspector_enabled(window: tauri::WebviewWindow) -> Result<bool, String> {
    probe_inspector(&window)
}

/// Lee el ajuste del inspector en WebKitGTK (Linux) por medio de `with_webview`.
///
/// # Errores
/// Si el hilo principal no responde o no hay WebView.
#[cfg(target_os = "linux")]
fn probe_inspector(window: &tauri::WebviewWindow) -> Result<bool, String> {
    use webkit2gtk::{SettingsExt, WebViewExt};
    let (tx, rx) = std::sync::mpsc::channel();
    window
        .with_webview(move |platform| {
            let enabled = platform
                .inner()
                .settings()
                .map(|settings| settings.enables_developer_extras())
                .unwrap_or(false);
            let _ = tx.send(enabled);
        })
        .map_err(|e| e.to_string())?;
    rx.recv_timeout(std::time::Duration::from_secs(5))
        .map_err(|e| e.to_string())
}

/// Lee `AreDevToolsEnabled` de WebView2 (Windows) por medio de `with_webview`.
///
/// # Errores
/// Si el hilo principal no responde o no hay WebView. Sin ejecutar en Windows real: la persona la
/// corre con `scripts/windows/s4-run.ps1` (pendiente de validar fuera de Linux).
#[cfg(windows)]
fn probe_inspector(window: &tauri::WebviewWindow) -> Result<bool, String> {
    let (tx, rx) = std::sync::mpsc::channel();
    window
        .with_webview(move |platform| {
            let _ = tx.send(read_dev_tools_flag(&platform));
        })
        .map_err(|e| e.to_string())?;
    rx.recv_timeout(std::time::Duration::from_secs(5))
        .map_err(|e| e.to_string())?
}

/// Consulta `ICoreWebView2Settings::AreDevToolsEnabled` del WebView2 de la ventana.
///
/// # Errores
/// Texto del `HRESULT` si falla alguna llamada COM.
#[cfg(windows)]
fn read_dev_tools_flag(platform: &tauri::webview::PlatformWebview) -> Result<bool, String> {
    // SAFETY: llamadas COM sobre el controlador vivo que entrega Tauri, en el hilo de la UI.
    unsafe {
        let view = platform
            .controller()
            .CoreWebView2()
            .map_err(|e| e.to_string())?;
        let settings = view.Settings().map_err(|e| e.to_string())?;
        let mut flag = Default::default();
        settings
            .AreDevToolsEnabled(&mut flag)
            .map_err(|e| e.to_string())?;
        Ok(flag.as_bool())
    }
}

/// En macOS la sonda queda pendiente (fuera del alcance de la feature 012).
#[cfg(not(any(target_os = "linux", windows)))]
fn probe_inspector(_window: &tauri::WebviewWindow) -> Result<bool, String> {
    Err("sonda solo implementada para WebKitGTK".to_string())
}
