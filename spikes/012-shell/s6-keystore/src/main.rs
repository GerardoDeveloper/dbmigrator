//! Spike S6 (feature 012): custodia de la clave maestra del vault (NC-012.2, FR-007).
//!
//! Primero intenta el almacén de claves del sistema (`keyring`: Secret Service en Linux,
//! Credential Manager en Windows). Si no está disponible, bloqueado o niega el acceso, cae a la
//! contraseña maestra (Argon2id + XChaCha20-Poly1305) sobre un archivo.
//!
//! Subcomandos: `probe` (solo el almacén del SO, con tiempo), `store`, `load` (con respaldo) y
//! `bench-kdf`. La contraseña maestra se lee de `DBM_MASTER_PASSWORD` (solo para el spike; en la
//! aplicación la pide la UI por el shell y nunca pasa por el entorno).

mod master;
mod os_store;

use std::time::Instant;

const SERVICE: &str = "ar.dbmigrator.spike012";
const ACCOUNT: &str = "vault-master-key";
const KEY_LEN: usize = 32;

/// Imprime una línea JSON por `stdout`.
fn emit(value: serde_json::Value) {
    println!("{value}");
}

/// `store`: genera una clave de 32 bytes y la guarda en el almacén del SO o, si no se puede, en el
/// archivo protegido con contraseña maestra.
///
/// # Errores
/// Cadena con el motivo si fallan ambos caminos.
fn store(file: &str) -> Result<(), String> {
    let mut key = [0u8; KEY_LEN];
    getrandom::fill(&mut key).map_err(|e| e.to_string())?;
    let started = Instant::now();
    match os_store::save(SERVICE, ACCOUNT, &key) {
        Ok(()) => emit(serde_json::json!({ "stored_in": "os-keystore", "ms": started.elapsed().as_millis() })),
        Err(os_error) => {
            let password = std::env::var("DBM_MASTER_PASSWORD").map_err(|_| format!("sin almacén ({os_error}) y sin contraseña maestra"))?;
            master::wrap_to_file(file, &key, password.as_bytes())?;
            emit(serde_json::json!({ "stored_in": "master-password-file", "os_error": os_error.to_string(), "ms": started.elapsed().as_millis() }));
        }
    }
    zeroize::Zeroize::zeroize(&mut key);
    Ok(())
}

/// `load`: recupera la clave; devuelve solo su huella (los primeros 4 bytes en hex), nunca la clave.
///
/// # Errores
/// Cadena con el motivo si no está en ninguno de los dos lugares o la contraseña es incorrecta.
fn load(file: &str) -> Result<(), String> {
    let started = Instant::now();
    let (source, mut key) = match os_store::load(SERVICE, ACCOUNT) {
        Ok(key) => ("os-keystore", key),
        Err(os_error) => {
            let password = std::env::var("DBM_MASTER_PASSWORD").map_err(|_| format!("sin almacén ({os_error}) y sin contraseña maestra"))?;
            ("master-password-file", master::unwrap_from_file(file, password.as_bytes())?)
        }
    };
    let fingerprint: String = key.iter().take(4).map(|b| format!("{b:02x}")).collect();
    emit(serde_json::json!({ "loaded_from": source, "fingerprint": fingerprint, "ms": started.elapsed().as_millis() }));
    zeroize::Zeroize::zeroize(&mut key);
    Ok(())
}

/// Punto de entrada.
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::env::var("DBM_MASTER_FILE").unwrap_or_else(|_| "master-key.json".into());
    let result = match args.first().map(String::as_str) {
        Some("probe") => os_store::probe(SERVICE, ACCOUNT),
        Some("store") => store(&file),
        Some("load") => load(&file),
        Some("bench-kdf") => master::bench(),
        _ => Err("uso: probe | store | load | bench-kdf".into()),
    };
    if let Err(message) = result {
        eprintln!("error: {message}");
        std::process::exit(1);
    }
}
