//! Creación de la ventana principal con navegación y ventanas nuevas bloqueadas.

use crate::report;
use tauri::webview::NewWindowResponse;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

/// Orígenes propios del WebView que sirven el *build* de Angular (Linux/macOS y Windows).
const OWN_ORIGINS: &[(&str, &str)] = &[("tauri", "localhost"), ("http", "tauri.localhost")];

/// Indica si una URL pertenece al origen de la propia aplicación.
///
/// # Parámetros
/// - `url`: destino al que el WebView quiere navegar.
///
/// # Retorno
/// `true` solo para el protocolo propio de la aplicación; cualquier otro origen se bloquea.
fn is_own_origin(url: &tauri::Url) -> bool {
    OWN_ORIGINS
        .iter()
        .any(|(scheme, host)| url.scheme() == *scheme && url.host_str() == Some(*host))
}

/// Crea la ventana `main` y registra los manejadores de navegación y de ventanas nuevas.
///
/// # Errores
/// Si Tauri no puede crear el WebView.
///
/// # Efectos
/// Abre una ventana; registra en el reporte cada navegación o ventana denegada.
pub fn create_main(app: &AppHandle) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
        .title("DBMigrator spike 012")
        .inner_size(900.0, 700.0)
        .on_navigation(|url| {
            let allowed = is_own_origin(url);
            if !allowed {
                report::record(
                    "navigation_denied",
                    serde_json::json!({ "scheme": url.scheme() }),
                );
            }
            allowed
        })
        .on_new_window(|url, _features| {
            report::record(
                "new_window_denied",
                serde_json::json!({ "scheme": url.scheme() }),
            );
            NewWindowResponse::Deny
        })
        .on_page_load(|_window, payload| {
            report::record(
                "page_load",
                serde_json::json!({ "state": format!("{:?}", payload.event()) }),
            );
        })
        .build()?;
    Ok(())
}
