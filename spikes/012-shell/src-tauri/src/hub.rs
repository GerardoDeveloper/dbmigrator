//! Concentrador de mensajes `core` → UI: guarda un historial corto y reparte a los suscriptores.

use std::sync::Mutex;
use tauri::ipc::Channel;

/// Cantidad máxima de mensajes que se guardan para quien se suscribe tarde.
const BACKLOG_LIMIT: usize = 8;

/// Estado compartido entre el lector del sidecar y los comandos del WebView.
#[derive(Default)]
pub struct Hub {
    subscribers: Mutex<Vec<Channel<serde_json::Value>>>,
    backlog: Mutex<Vec<serde_json::Value>>,
}

impl Hub {
    /// Publica un mensaje del sidecar a todos los suscriptores y lo guarda en el historial.
    ///
    /// # Parámetros
    /// - `message`: objeto JSON ya validado como línea del protocolo.
    ///
    /// # Efectos
    /// Envía por los canales IPC; descarta los suscriptores cuyo canal ya no existe.
    pub fn publish(&self, message: serde_json::Value) {
        if let Ok(mut backlog) = self.backlog.lock() {
            backlog.push(message.clone());
            if backlog.len() > BACKLOG_LIMIT {
                backlog.remove(0);
            }
        }
        if let Ok(mut subscribers) = self.subscribers.lock() {
            subscribers.retain(|channel| channel.send(message.clone()).is_ok());
        }
    }

    /// Registra un suscriptor nuevo y le reenvía el historial.
    ///
    /// # Parámetros
    /// - `channel`: canal que creó el WebView con `new Channel()`.
    ///
    /// # Por qué un `Channel` y no un evento global
    /// El WebView solo recibe lo que la propia llamada le entrega; no necesita el permiso
    /// `core:event:allow-listen`, así que la lista de capacidades queda sin permisos de `core`.
    pub fn subscribe(&self, channel: Channel<serde_json::Value>) {
        if let Ok(backlog) = self.backlog.lock() {
            for message in backlog.iter() {
                let _ = channel.send(message.clone());
            }
        }
        if let Ok(mut subscribers) = self.subscribers.lock() {
            subscribers.push(channel);
        }
    }
}
