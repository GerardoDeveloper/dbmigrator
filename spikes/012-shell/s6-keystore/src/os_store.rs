//! Acceso al almacén de claves del sistema con la crate `keyring` 4 (API v1).

use keyring::Entry;
use std::time::Instant;

/// Guarda un secreto binario.
///
/// # Errores
/// El error de `keyring` (`NoStorageAccess`, `PlatformFailure`, etc.).
pub fn save(service: &str, account: &str, secret: &[u8]) -> Result<(), keyring::Error> {
    Entry::new(service, account)?.set_secret(secret)
}

/// Lee un secreto binario.
///
/// # Errores
/// El error de `keyring` (incluido `NoEntry` si no existe).
pub fn load(service: &str, account: &str) -> Result<Vec<u8>, keyring::Error> {
    Entry::new(service, account)?.get_secret()
}

/// `probe`: guarda, lee, compara y borra un secreto de prueba; imprime el resultado y los tiempos.
///
/// # Errores
/// Cadena con el motivo si algún paso falla (la línea JSON también sale por `stdout`).
pub fn probe(service: &str, account: &str) -> Result<(), String> {
    let secret = [7u8; 32];
    let started = Instant::now();
    let step = |name: &str, r: Result<(), keyring::Error>| -> Result<(), String> {
        r.map_err(|e| {
            println!("{}", serde_json::json!({ "step": name, "ok": false, "error": e.to_string(), "kind": format!("{e:?}").chars().take(60).collect::<String>(), "ms": started.elapsed().as_millis() }));
            format!("{name}: {e}")
        })
    };
    step("set", save(service, account, &secret))?;
    let back = load(service, account).map_err(|e| format!("get: {e}"))?;
    let equal = back == secret;
    step("delete", Entry::new(service, account).and_then(|e| e.delete_credential()))?;
    println!("{}", serde_json::json!({ "ok": equal, "roundtrip_equal": equal, "ms": started.elapsed().as_millis() }));
    if equal { Ok(()) } else { Err("el secreto leído no coincide".into()) }
}
