//! Shell mínimo del spike S3: lanza `core` (Node) con la regla de cierre FR-008 y espera.
//!
//! Qué prueba: que al matar este proceso con SIGKILL (o cerrar su job object en Windows) no queda
//! ningún `core`, `engine` ni driver Go vivo. No tiene ventana ni lógica de negocio.
//!
//! Uso: `s3-shell --tag <id> --sidecar-dir <dir> --driver <ruta> [--variant <v>] [--no-pdeathsig]`

mod guard;

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};

/// Opciones de la línea de comandos del shell del spike.
struct Options {
    tag: String,
    sidecar_dir: String,
    driver: String,
    variant: String,
    pdeathsig: bool,
}

/// Interpreta los argumentos.
///
/// # Parámetros
/// - `args`: argumentos sin el nombre del programa.
///
/// # Retorno
/// Las opciones, o un mensaje de uso si falta algo obligatorio.
fn parse(args: &[String]) -> Result<Options, String> {
    let get = |name: &str| args.iter().position(|a| a == name).and_then(|i| args.get(i + 1)).cloned();
    Ok(Options {
        tag: get("--tag").ok_or("falta --tag")?,
        sidecar_dir: get("--sidecar-dir").ok_or("falta --sidecar-dir")?,
        driver: get("--driver").ok_or("falta --driver")?,
        variant: get("--variant").unwrap_or_else(|| "base".into()),
        pdeathsig: !args.iter().any(|a| a == "--no-pdeathsig"),
    })
}

/// Lanza `core` con entorno mínimo (solo las dos variables del spike, FR-006), `stdin` en tubería y la protección de `guard`.
///
/// # Errores
/// Si no se puede crear el proceso o aplicar la protección del sistema operativo.
///
/// # Efectos
/// Crea el proceso hijo. En Linux, `PR_SET_PDEATHSIG` en el hijo (si `pdeathsig`); en Windows,
/// lo asigna al *job object* con `KILL_ON_JOB_CLOSE`.
fn spawn_core(opts: &Options) -> std::io::Result<Child> {
    let node = std::env::var("DBM_NODE_BIN").unwrap_or_else(|_| "/usr/local/bin/node".into());
    let mut command = Command::new(node);
    command
        .arg(format!("{}/core.js", opts.sidecar_dir))
        .arg(format!("--s3-tag={}", opts.tag))
        .env_clear()
        .env("DBM_S3_VARIANT", &opts.variant)
        .env("DBM_S3_DRIVER", &opts.driver)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::inherit());
    // Windows: sin SystemRoot Node no arranca (winsock/crypto); es la única variable heredada.
    if cfg!(windows) {
        if let Ok(root) = std::env::var("SystemRoot") {
            command.env("SystemRoot", root);
        }
    }
    guard::protect(&mut command, opts.pdeathsig);
    let child = command.spawn()?;
    guard::adopt(&child)?;
    Ok(child)
}

/// Punto de entrada: lanza `core`, reenvía sus líneas a `stdout` y termina cuando `core` cierra.
fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let opts = match parse(&args) {
        Ok(opts) => opts,
        Err(message) => {
            eprintln!("{message}");
            std::process::exit(2);
        }
    };
    let mut child = match spawn_core(&opts) {
        Ok(child) => child,
        Err(error) => {
            eprintln!("no se pudo lanzar core: {error}");
            std::process::exit(1);
        }
    };
    println!("{}", serde_json::json!({ "type": "shell_started", "pid": std::process::id(), "core_pid": child.id() }));
    if let Some(stdout) = child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            println!("{line}");
        }
    }
    let _ = child.wait();
}
