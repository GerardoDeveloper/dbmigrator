//! Respaldo con contraseña maestra (NC-012.2): Argon2id deriva una clave de cifrado de la contraseña
//! y XChaCha20-Poly1305 envuelve la clave del vault. La contraseña nunca se guarda.

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::aead::{Aead, KeyInit};
use chacha20poly1305::{Key, XChaCha20Poly1305, XNonce};
use serde::{Deserialize, Serialize};
use std::time::Instant;
use zeroize::Zeroize;

/// Costos de Argon2id: 64 MiB, 3 pasadas, 1 hilo (por encima del mínimo de OWASP: 19 MiB/2/1).
const MEMORY_KIB: u32 = 64 * 1024;
const ITERATIONS: u32 = 3;
const LANES: u32 = 1;
const SALT_LEN: usize = 16;
const NONCE_LEN: usize = 24;
const KEK_LEN: usize = 32;

/// Contenido del archivo del respaldo (todo en hexadecimal; sin secretos en claro).
#[derive(Serialize, Deserialize)]
struct Wrapped {
    version: u32,
    kdf: String,
    memory_kib: u32,
    iterations: u32,
    lanes: u32,
    salt: String,
    nonce: String,
    ciphertext: String,
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn unhex(text: &str) -> Result<Vec<u8>, String> {
    (0..text.len() / 2)
        .map(|i| u8::from_str_radix(&text[2 * i..2 * i + 2], 16).map_err(|e| e.to_string()))
        .collect()
}

/// Deriva la clave de cifrado con Argon2id.
fn derive(password: &[u8], salt: &[u8], memory: u32, iterations: u32, lanes: u32) -> Result<[u8; KEK_LEN], String> {
    let params = Params::new(memory, iterations, lanes, Some(KEK_LEN)).map_err(|e| e.to_string())?;
    let mut out = [0u8; KEK_LEN];
    Argon2::new(Algorithm::Argon2id, Version::V0x13, params)
        .hash_password_into(password, salt, &mut out)
        .map_err(|e| e.to_string())?;
    Ok(out)
}

/// Cifra `key` con la contraseña y escribe el archivo.
///
/// # Errores
/// Cadena con el motivo si falla el azar, la derivación o la escritura.
pub fn wrap_to_file(path: &str, key: &[u8], password: &[u8]) -> Result<(), String> {
    let (mut salt, mut nonce) = ([0u8; SALT_LEN], [0u8; NONCE_LEN]);
    getrandom::fill(&mut salt).map_err(|e| e.to_string())?;
    getrandom::fill(&mut nonce).map_err(|e| e.to_string())?;
    let mut kek = derive(password, &salt, MEMORY_KIB, ITERATIONS, LANES)?;
    let cipher = XChaCha20Poly1305::new(Key::from_slice(&kek));
    let ciphertext = cipher.encrypt(XNonce::from_slice(&nonce), key).map_err(|e| e.to_string())?;
    kek.zeroize();
    let wrapped = Wrapped { version: 1, kdf: "argon2id".into(), memory_kib: MEMORY_KIB, iterations: ITERATIONS, lanes: LANES,
        salt: hex(&salt), nonce: hex(&nonce), ciphertext: hex(&ciphertext) };
    std::fs::write(path, serde_json::to_vec_pretty(&wrapped).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

/// Lee el archivo y descifra la clave con la contraseña.
///
/// # Errores
/// Cadena con el motivo; una contraseña incorrecta devuelve «contraseña incorrecta o archivo alterado».
pub fn unwrap_from_file(path: &str, password: &[u8]) -> Result<Vec<u8>, String> {
    let wrapped: Wrapped = serde_json::from_slice(&std::fs::read(path).map_err(|e| format!("{path}: {e}"))?).map_err(|e| e.to_string())?;
    let mut kek = derive(password, &unhex(&wrapped.salt)?, wrapped.memory_kib, wrapped.iterations, wrapped.lanes)?;
    let cipher = XChaCha20Poly1305::new(Key::from_slice(&kek));
    let plain = cipher.decrypt(XNonce::from_slice(&unhex(&wrapped.nonce)?), unhex(&wrapped.ciphertext)?.as_ref());
    kek.zeroize();
    plain.map_err(|_| "contraseña incorrecta o archivo alterado".to_string())
}

/// `bench-kdf`: mide cuánto tarda Argon2id con los costos elegidos (5 repeticiones).
///
/// # Errores
/// Cadena con el motivo si falla la derivación.
pub fn bench() -> Result<(), String> {
    let mut times = Vec::new();
    for i in 0..5u8 {
        let started = Instant::now();
        derive(b"contrasena-de-prueba", &[i; SALT_LEN], MEMORY_KIB, ITERATIONS, LANES)?;
        times.push(started.elapsed().as_millis());
    }
    println!("{}", serde_json::json!({ "kdf": "argon2id", "memory_kib": MEMORY_KIB, "iterations": ITERATIONS, "lanes": LANES, "ms": times }));
    Ok(())
}
