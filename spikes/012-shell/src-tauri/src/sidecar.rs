//! Lanzamiento del sidecar Node (`core`) y lectura de su protocolo (una línea JSON por mensaje).
//!
//! Spike: el protocolo real (prefijo de longitud + Zod) es de la tarea T003; acá alcanza con
//! JSON por línea para probar el latido y el empaquetado.

use crate::hub::Hub;
use crate::report;
use std::io::{BufRead, BufReader};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Arc;

/// Nombre del binario Node empaquetado como `externalBin` (sin sufijo de *target triple*).
///
/// Se llama `dbm-node` y no `node` para no pisar `/usr/bin/node` de un Node del sistema.
const NODE_BIN_NAME: &str = "dbm-node";

/// Variable de entorno que permite apuntar a otro Node (solo para pruebas del spike).
const NODE_BIN_ENV: &str = "DBM_NODE_BIN";

/// Variables de entorno que se le pasan al sidecar (lista blanca, FR-006).
const CHILD_ENV_ALLOWLIST: &[&str] = &["DBM_HEARTBEAT_MS"];

/// Resuelve la ruta del binario Node junto al ejecutable del shell.
///
/// # Errores
/// Devuelve un error si no se puede obtener la ruta del ejecutable actual.
fn node_path() -> std::io::Result<PathBuf> {
    if let Ok(custom) = std::env::var(NODE_BIN_ENV) {
        return Ok(PathBuf::from(custom));
    }
    let exe = std::env::current_exe()?;
    let dir = exe.parent().unwrap_or_else(|| Path::new("."));
    let name = if cfg!(windows) {
        format!("{NODE_BIN_NAME}.exe")
    } else {
        NODE_BIN_NAME.to_string()
    };
    Ok(dir.join(name))
}

/// Lanza `node core.js` con entorno mínimo y `stdin` abierto (su cierre le indica que termine).
///
/// # Parámetros
/// - `core_js`: ruta del script del sidecar dentro de los recursos de la aplicación.
///
/// # Errores
/// Falla si no se encuentra el binario o no se puede crear el proceso.
///
/// # Efectos
/// Crea un proceso hijo; deja `stdout` y `stdin` en tuberías y hereda `stderr`.
fn start(core_js: &Path) -> std::io::Result<Child> {
    let mut command = Command::new(node_path()?);
    command.arg(core_js).env_clear();
    for key in CHILD_ENV_ALLOWLIST {
        if let Ok(value) = std::env::var(key) {
            command.env(key, value);
        }
    }
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit())
        .spawn()
}

/// Lanza el sidecar y arranca un hilo que publica cada línea JSON en el `Hub`.
///
/// # Parámetros
/// - `core_js`: ruta de `core.js`.
/// - `hub`: destino de los mensajes.
///
/// # Retorno
/// El `Child` (el llamador lo guarda: al soltar su `stdin` el sidecar termina).
///
/// # Errores
/// Los de [`start`].
pub fn spawn(core_js: &Path, hub: Arc<Hub>) -> std::io::Result<Child> {
    let mut child = start(core_js)?;
    report::record("sidecar_spawned", serde_json::json!({ "pid": child.id() }));
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| std::io::Error::other("sin stdout"))?;
    std::thread::spawn(move || read_lines(BufReader::new(stdout), &hub));
    Ok(child)
}

/// Lee líneas del sidecar hasta el fin del flujo; ignora las que no son JSON.
///
/// # Efectos
/// Publica en el `Hub` y registra el primer latido recibido en Rust.
fn read_lines(reader: impl BufRead, hub: &Hub) {
    let mut first_heartbeat = true;
    for line in reader.lines().map_while(Result::ok) {
        let Ok(message) = serde_json::from_str::<serde_json::Value>(&line) else {
            continue;
        };
        if first_heartbeat && message["type"] == "heartbeat" {
            first_heartbeat = false;
            report::record("first_heartbeat_rust", serde_json::Value::Null);
        }
        hub.publish(message);
    }
    report::record("sidecar_stdout_closed", serde_json::Value::Null);
}
